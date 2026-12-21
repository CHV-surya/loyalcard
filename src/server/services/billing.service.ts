import "server-only"

import crypto from "node:crypto"
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayBenefitRedemptions,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
  storeSettings,
} from "@/db/schema"
import {
  calculateCategoryBill,
  DEFAULT_STORE_TIMEZONE,
  evaluateBirthdayBenefitWindow,
  roundCurrencyInr,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import {
  calculateRewardRedemption,
  getTierDefaultMinNinthPurchaseInr,
  getTierDefaultRewardCreditInr,
  isQualifyingPurchase,
  normalizeTierCode,
} from "@/lib/membership-rules"
import {
  buildRedemptionCode,
  buildTransactionCode,
  buildVoucherCode,
  mintEligibleVouchersInTx,
} from "@/server/services/loyalty-transaction.service"
import {
  ensureMembershipTierDefaults,
  getTierRewardSlug,
  membershipService,
} from "@/server/services/membership.service"
import { storeSettingsService } from "@/server/services/store-settings.service"
import {
  computeBadgeExpiryDateIso,
  evaluateBadgeExpiry,
  toStoreCalendarDateIso,
} from "@/lib/badge-expiry"
import { badgeExpiryService } from "@/server/services/badge-expiry.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import {
  dbTierToUi,
  mapEligibleVoucherSummary,
  mapStoreBillToDto,
  toTimeLabel,
} from "@/server/mappers"
import type { SearchBillResultDto } from "@/types/billing"
import type {
  MembershipRewardType,
  MembershipTierCode,
} from "@/types/membership"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx =
  | DbInstance
  | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

/**
 * Determines from authoritative server-side transaction history (never frontend
 * badge count) whether a Silver member has NOT yet completed a prior qualifying
 * purchase.
 *
 * Rules:
 * - Applies ONLY to Silver (`tierCode === "silver"`). Gold & Platinum are unaffected.
 * - Counts committed non-rejected qualifying regular purchases (`store_bills` with
 *   `badgeEarned = true` and `isExchangePurchase = false`, or `stamp_transactions`
 *   with `source IN ('qr_scan', 'manual_lookup')` and `status != 'rejected'`).
 * - Exchange purchases, below-threshold bills, and birthday bonus grants do NOT
 *   satisfy the first qualifying purchase requirement.
 */
export async function isFirstSilverPurchaseDiscountExcluded(params: {
  customerId: string
  tierCode: MembershipTierCode
  dbOrTx: DbOrTx
}): Promise<boolean> {
  if (params.tierCode !== "silver") return false

  const [priorQualifyingBills, priorQualifyingStamps] = await Promise.all([
    params.dbOrTx
      .select({ id: storeBills.id })
      .from(storeBills)
      .where(
        and(
          eq(storeBills.customerId, params.customerId),
          eq(storeBills.badgeEarned, true),
          eq(storeBills.isExchangePurchase, false)
        )
      )
      .limit(1),
    params.dbOrTx
      .select({ id: stampTransactions.id })
      .from(stampTransactions)
      .where(
        and(
          eq(stampTransactions.customerId, params.customerId),
          ne(stampTransactions.status, "rejected"),
          inArray(stampTransactions.source, ["qr_scan", "manual_lookup"])
        )
      )
      .limit(1),
  ])

  return priorQualifyingBills.length === 0 && priorQualifyingStamps.length === 0
}

function formatTodayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function buildBillCode(): string {
  const year = new Date().getUTCFullYear()
  const num = crypto.randomInt(1000, 9999)
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase()
  return `BILL-${year}-${num}${rand.slice(0, 2)}`
}

export class BillingServiceError extends Error {
  constructor(
    public readonly code:
      | "UNKNOWN_CUSTOMER"
      | "MISSING_BILL_NUMBER"
      | "DUPLICATE_BILL_NUMBER"
      | "INVALID_AMOUNT"
      | "AMOUNT_MISMATCH"
      | "INVALID_DISCOUNT"
      | "DISCOUNT_EXCEEDS_BILL"
      | "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER"
      | "DUPLICATE_RECENT"
      | "MEMBERSHIP_INACTIVE"
      | "NINTH_REWARD_NOT_ELIGIBLE"
      | "NINTH_REWARD_MIN_PURCHASE_NOT_MET"
      | "NINTH_REWARD_ALREADY_REDEEMED"
      | "VOUCHER_NOT_FOUND"
      | "VOUCHER_ALREADY_REDEEMED"
      | "VOUCHER_EXPIRED"
      | "VOUCHER_CUSTOMER_MISMATCH"
      | "BIRTHDAY_NOT_ELIGIBLE"
      | "BIRTHDAY_ALREADY_REDEEMED"
      | "CANNOT_COMBINE_BIRTHDAY_AND_VOUCHER",
    message: string
  ) {
    super(message)
  }
}

export const billingService = {
  async listRecentBills(limit = 100) {
    const db = getDb()
    const rows = await db
      .select()
      .from(storeBills)
      .orderBy(desc(storeBills.billedAt))
      .limit(limit)
    return rows.map(mapStoreBillToDto)
  },

  /**
   * Exact-match lookup of a stored bill by its manually entered Bill Number
   * (case-insensitive) or, for preserved historical bills without a manual bill
   * number, by its system bill code. Returns the exact original stored snapshot
   * with ZERO recalculation against current membership rules.
   */
  async searchBillByNumber(
    rawBillNumber: string
  ): Promise<SearchBillResultDto | null> {
    const trimmed = rawBillNumber.trim()
    if (!trimmed) return null
    const normalized = trimmed.toUpperCase()
    const db = getDb()

    let [bill] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.manualBillNumberNormalized, normalized))
      .limit(1)

    if (!bill) {
      ;[bill] = await db
        .select()
        .from(storeBills)
        .where(eq(storeBills.billCode, normalized))
        .limit(1)
    }

    if (!bill) return null

    const [customerRows, stampRows, settingsRows] = await Promise.all([
      bill.customerId
        ? db
            .select({
              phone: customerProfiles.phone,
            })
            .from(customerProfiles)
            .where(eq(customerProfiles.id, bill.customerId))
            .limit(1)
        : Promise.resolve([]),
      bill.stampTransactionId
        ? db
            .select()
            .from(stampTransactions)
            .where(eq(stampTransactions.id, bill.stampTransactionId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({ storeTimezone: storeSettings.storeTimezone })
        .from(storeSettings)
        .where(eq(storeSettings.storeKey, "vastra_flagship"))
        .limit(1),
    ])

    const storeTimezone =
      settingsRows[0]?.storeTimezone || DEFAULT_STORE_TIMEZONE
    const stamp = stampRows[0] ?? null
    const expiryEval = stamp
      ? evaluateBadgeExpiry({
          issuedAt: stamp.issuedAt,
          storedExpiryDateIso: stamp.expiryDate,
          timeZone: storeTimezone,
        })
      : null

    const originalAmount = Number(bill.originalAmountInr)
    const storedRegular = Number(bill.regularItemsAmountInr ?? 0)
    const storedOffer = Number(bill.offerItemsAmountInr ?? 0)
    const hasCategoryBreakdown = storedRegular > 0 || storedOffer > 0
    const billedAt = new Date(bill.billedAt)

    return {
      billId: bill.id,
      billCode: bill.billCode,
      manualBillNumber: bill.manualBillNumber ?? null,
      displayBillNumber: bill.manualBillNumber || bill.billCode,
      isHistoricalWithoutManualNumber: !bill.manualBillNumber,
      customerId: bill.customerId ?? "",
      membershipId: bill.membershipCodeSnapshot,
      customerName: bill.customerNameSnapshot,
      customerPhone: customerRows[0]?.phone ?? "—",
      purchaseDate: toStoreCalendarDateIso(billedAt, storeTimezone),
      purchaseTime: toTimeLabel(billedAt),
      timestampIso: billedAt.toISOString(),
      regularItemsAmountInr: hasCategoryBreakdown
        ? storedRegular
        : originalAmount,
      manharOfferDiscountInr: Number(bill.manharOfferDiscountInr ?? 0),
      offerItemsAmountInr: hasCategoryBreakdown ? storedOffer : 0,
      offerItemDiscountInr: Number(bill.offerItemDiscountInr ?? 0),
      membershipDiscountInr: Number(bill.manharMemberDiscountInr ?? 0),
      membershipBenefitSharePercent: Number(
        bill.membershipBenefitSharePercentSnapshot ?? 0
      ),
      birthdayBenefitApplied: Boolean(bill.birthdayBenefitApplied),
      birthdayBenefitAmountInr: Number(bill.birthdayBenefitAmountInr ?? 0),
      voucherDiscountAmountInr: Number(bill.voucherDiscountAmountInr ?? 0),
      appliedVoucherCode: bill.appliedVoucherCodeSnapshot ?? null,
      appliedRewardName: bill.appliedRewardNameSnapshot ?? null,
      totalBillInr: originalAmount,
      totalSavedInr: Number(bill.discountAmountInr ?? 0),
      finalPayableAmountInr: Number(bill.finalPayableAmountInr),
      membershipTier: dbTierToUi(bill.membershipTierSnapshot),
      isExchangePurchase: Boolean(bill.isExchangePurchase),
      badgeInfo: {
        badgeEarned: Boolean(bill.badgeEarned),
        stampTransactionId: bill.stampTransactionId ?? null,
        earnedDateIso: expiryEval?.earnedDateIso ?? null,
        expiryDateIso: expiryEval?.expiryDateIso ?? null,
        isExpired: expiryEval?.isExpired ?? false,
        cycleNumber: stamp?.cycleNumber ?? null,
      },
      staffName: bill.staffNameSnapshot,
      staffRole: bill.staffRoleSnapshot,
    }
  },

  async getEligibleVouchersForCustomer(customerId: string) {
    const db = getDb()
    const todayIso = formatTodayIso()
    const rows = await db
      .select()
      .from(rewardVouchers)
      .where(
        and(
          eq(rewardVouchers.customerId, customerId),
          eq(rewardVouchers.status, "eligible"),
          gte(rewardVouchers.expiryDate, todayIso)
        )
      )
      .orderBy(desc(rewardVouchers.createdAt))
    return rows.map(mapEligibleVoucherSummary)
  },

  /**
   * Single atomic PostgreSQL transaction for counter billing:
   * - Validates customer, purchase amount, idempotency, and duplicate cooldown.
   * - If `applyVoucherCode` is provided, atomically validates & redeems the voucher,
   *   calculates discount & final payable server-side, resets badge progress for the next cycle,
   *   and records the bill (`badgeEarned = false`; the next qualifying purchase starts the new cycle).
   * - If no voucher is applied, preserves any available voucher untouched, checks inclusive
   *   `originalAmountInr >= minQualifyingPurchaseInr`, automatically issues 1 badge if qualified
   *   and card has room (minting a unique voucher when 8/8 is reached), and permanently records
   *   every bill (including non-qualifying bills) in `store_bills`.
   */
  async confirmBillAtomic(params: {
    customerOrMembershipId: string
    manualBillNumber: string
    regularItemsAmountInr?: number
    offerItemsAmountInr?: number
    originalAmountInr?: number
    manharOfferDiscountInr?: number
    offerItemDiscountInr?: number
    itemDescription?: string
    applyVoucherCode?: string
    applyNinthPurchaseReward?: boolean
    applyBirthdayBenefit?: boolean
    isExchangePurchase?: boolean
    staffUserId?: string
    staffName: string
    staffRole: "admin" | "staff"
    source?: "qr_scan" | "manual_lookup"
    idempotencyKey?: string
    bypassDuplicateCooldown?: boolean
  }) {
    const manualBillNumber = (params.manualBillNumber ?? "").trim()
    if (!manualBillNumber) {
      throw new BillingServiceError(
        "MISSING_BILL_NUMBER",
        "Bill Number is required. Please enter the counter bill number."
      )
    }
    if (manualBillNumber.length > 64) {
      throw new BillingServiceError(
        "MISSING_BILL_NUMBER",
        "Bill Number cannot exceed 64 characters."
      )
    }
    const manualBillNumberNormalized = manualBillNumber.toUpperCase()

    const hasCategoryInputs =
      params.regularItemsAmountInr !== undefined ||
      params.offerItemsAmountInr !== undefined

    let regularItems = 0
    let offerItems = 0
    let originalAmount = 0

    if (hasCategoryInputs) {
      const rawRegular = params.regularItemsAmountInr ?? 0
      const rawOffer = params.offerItemsAmountInr ?? 0
      if (
        !Number.isFinite(rawRegular) ||
        rawRegular < 0 ||
        !Number.isFinite(rawOffer) ||
        rawOffer < 0
      ) {
        throw new BillingServiceError(
          "INVALID_AMOUNT",
          "Regular Items and Offer Items amounts must be ₹0 or greater."
        )
      }
      regularItems = roundCurrencyInr(rawRegular)
      offerItems = roundCurrencyInr(rawOffer)
      originalAmount = roundCurrencyInr(regularItems + offerItems)

      if (params.originalAmountInr !== undefined) {
        const providedTotal = roundCurrencyInr(params.originalAmountInr)
        if (Math.abs(providedTotal - originalAmount) > 0.005) {
          throw new BillingServiceError(
            "AMOUNT_MISMATCH",
            `Regular Items (₹${regularItems.toLocaleString("en-IN")}) + Offer Items (₹${offerItems.toLocaleString("en-IN")}) = ₹${originalAmount.toLocaleString("en-IN")}, which does not match Total Bill ₹${providedTotal.toLocaleString("en-IN")}.`
          )
        }
      }
    } else {
      originalAmount = roundCurrencyInr(params.originalAmountInr ?? 0)
      regularItems = originalAmount
      offerItems = 0
    }

    if (!Number.isFinite(originalAmount) || originalAmount <= 0) {
      throw new BillingServiceError(
        "INVALID_AMOUNT",
        "Total Bill (Regular Items + Offer Items) must be greater than ₹0."
      )
    }

    const rawOfferDiscount = params.manharOfferDiscountInr ?? 0
    if (!Number.isFinite(rawOfferDiscount) || rawOfferDiscount < 0) {
      throw new BillingServiceError(
        "INVALID_DISCOUNT",
        "MANHAR Discount cannot be negative."
      )
    }
    const manharOfferDiscount = roundCurrencyInr(rawOfferDiscount)

    const rawOfferItemDiscount = params.offerItemDiscountInr ?? 0
    if (!Number.isFinite(rawOfferItemDiscount) || rawOfferItemDiscount < 0) {
      throw new BillingServiceError(
        "INVALID_DISCOUNT",
        "Offer Discount cannot be negative."
      )
    }
    const offerItemDiscount = roundCurrencyInr(rawOfferItemDiscount)

    if (manharOfferDiscount + offerItemDiscount > originalAmount) {
      throw new BillingServiceError(
        "DISCOUNT_EXCEEDS_BILL",
        "Combined manual discounts cannot exceed Total Bill."
      )
    }

    const isExchangePurchase = Boolean(params.isExchangePurchase)
    const normalizedVoucherCodeInput = params.applyVoucherCode
      ?.trim()
      .toUpperCase()
    const wantsCycleReward = Boolean(
      params.applyNinthPurchaseReward || normalizedVoucherCodeInput
    )
    if (wantsCycleReward && params.applyBirthdayBenefit) {
      throw new BillingServiceError(
        "CANNOT_COMBINE_BIRTHDAY_AND_VOUCHER",
        "Birthday benefit and 9th-purchase / loyalty reward cannot be combined on the same bill. Select one benefit per bill."
      )
    }
    if (
      wantsCycleReward &&
      (manharOfferDiscount > 0 || offerItemDiscount > 0)
    ) {
      throw new BillingServiceError(
        "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER",
        "Manual discounts cannot be combined with a 9th-purchase / loyalty reward on the same bill."
      )
    }

    const db = getDb()
    const todayIso = formatTodayIso()
    const createdNotificationIds: string[] = []

    const txResult = await db.transaction(async (tx) => {
      // 1. Idempotency replay guard (safe network/button retries never double-bill or double-stamp)
      if (params.idempotencyKey) {
        const [existingBill] = await tx
          .select()
          .from(storeBills)
          .where(eq(storeBills.idempotencyKey, params.idempotencyKey))
          .limit(1)

        if (existingBill) {
          const [mem] = existingBill.membershipId
            ? await tx
                .select()
                .from(loyaltyMemberships)
                .where(eq(loyaltyMemberships.id, existingBill.membershipId))
                .limit(1)
            : []
          const activeVouchers = existingBill.customerId
            ? await tx
                .select()
                .from(rewardVouchers)
                .where(
                  and(
                    eq(rewardVouchers.customerId, existingBill.customerId),
                    eq(rewardVouchers.status, "eligible"),
                    gte(rewardVouchers.expiryDate, todayIso)
                  )
                )
            : []
          return {
            bill: mapStoreBillToDto(existingBill),
            badgeEarned: existingBill.badgeEarned,
            statusMessage: "Duplicate submission prevented — returning confirmed bill.",
            rewardRedeemed: Boolean(existingBill.rewardRedemptionId),
            birthdayBenefitRedeemed: Boolean(existingBill.birthdayBenefitApplied),
            cycleResetApplied: Boolean(existingBill.rewardRedemptionId),
            rewardJustCompleted: false,
            mintedVoucherCodes: [] as string[],
            currentStamps: mem?.currentStamps ?? 0,
            stampsPerCard: mem?.stampsPerCard ?? 8,
            eligibleVouchers: activeVouchers.map(mapEligibleVoucherSummary),
            idempotentReplay: true,
          }
        }
      }

      // 1b. Enforce server-side uniqueness on manually entered Bill Number
      const [duplicateBill] = await tx
        .select({
          id: storeBills.id,
          manualBillNumber: storeBills.manualBillNumber,
        })
        .from(storeBills)
        .where(
          eq(storeBills.manualBillNumberNormalized, manualBillNumberNormalized)
        )
        .limit(1)

      if (duplicateBill) {
        throw new BillingServiceError(
          "DUPLICATE_BILL_NUMBER",
          `Bill Number "${manualBillNumber}" has already been recorded. Enter a unique bill number.`
        )
      }

      // 2. Load authoritative store configuration (cooldown, stamp rules, timezone, birthday mode)
      const settings = await storeSettingsService.getStoreSettings(tx)
      const cooldownSeconds = settings.duplicateStampCooldownSeconds
      const configuredStampsPerCard = settings.stampsPerCard
      const configuredStampsPerPurchase = settings.stampsPerPurchase
      const storeTimezone = settings.storeTimezone || DEFAULT_STORE_TIMEZONE
      const birthdayBenefitMode: BirthdayBenefitMode =
        settings.birthdayBenefitMode

      // 3. Locate & row-lock membership + customer profile
      const trimmedId = params.customerOrMembershipId.trim()
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          trimmedId
        )

      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(
          isUuid
            ? eq(loyaltyMemberships.customerId, trimmedId)
            : eq(loyaltyMemberships.membershipCode, trimmedId.toUpperCase())
        )
        .for("update")

      if (!membership) {
        throw new BillingServiceError(
          "UNKNOWN_CUSTOMER",
          "Customer membership not found. Scan a valid MANHAR QR code or enter a registered Membership ID."
        )
      }

      const [customer] = await tx
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, membership.customerId))
        .for("update")

      if (!customer || customer.isArchived || customer.approvalStatus !== "APPROVED") {
        throw new BillingServiceError(
          "UNKNOWN_CUSTOMER",
          customer && !customer.isArchived && customer.approvalStatus !== "APPROVED"
            ? "Customer registration is pending Admin approval and cannot be billed yet."
            : "Customer profile not found or archived."
        )
      }

      // 3b. Check if this manual bill number is reserved as a first-purchase bill reference
      //     (Scenario B: customer approved before bill entered in billing ledger).
      const [reservedFirstBillOwner] = await tx
        .select({
          id: customerProfiles.id,
          firstPurchaseBillId: customerProfiles.firstPurchaseBillId,
        })
        .from(customerProfiles)
        .where(
          eq(
            customerProfiles.firstPurchaseBillNumberNormalized,
            manualBillNumberNormalized
          )
        )
        .limit(1)

      if (reservedFirstBillOwner && reservedFirstBillOwner.id !== customer.id) {
        throw new BillingServiceError(
          "DUPLICATE_BILL_NUMBER",
          `Bill Number "${manualBillNumber}" is already assigned as the first-purchase bill for another customer.`
        )
      }

      let pendingFirstPurchaseApprovalBadge:
        | typeof stampTransactions.$inferSelect
        | null = null
      if (
        reservedFirstBillOwner &&
        reservedFirstBillOwner.id === customer.id &&
        reservedFirstBillOwner.firstPurchaseBillId === null
      ) {
        const [approvalBadge] = await tx
          .select()
          .from(stampTransactions)
          .where(
            and(
              eq(stampTransactions.customerId, customer.id),
              eq(stampTransactions.source, "REGISTRATION_APPROVAL")
            )
          )
          .limit(1)
        if (approvalBadge) {
          pendingFirstPurchaseApprovalBadge = approvalBadge
        }
      }

      // 4. Duplicate rapid submission guard under row lock
      if (!params.bypassDuplicateCooldown && cooldownSeconds > 0) {
        const [latestBill] = await tx
          .select()
          .from(storeBills)
          .where(eq(storeBills.customerId, customer.id))
          .orderBy(desc(storeBills.billedAt))
          .limit(1)

        if (latestBill) {
          const elapsedSec = Math.floor(
            (Date.now() - new Date(latestBill.billedAt).getTime()) / 1000
          )
          if (elapsedSec >= 0 && elapsedSec < cooldownSeconds) {
            const waitRemaining = cooldownSeconds - elapsedSec
            throw new BillingServiceError(
              "DUPLICATE_RECENT",
              `A bill (${latestBill.billCode}) was already confirmed for ${customer.fullName} ${elapsedSec}s ago. Wait ${waitRemaining}s to prevent duplicate billing.`
            )
          }
        }
      }

      // 5. Evaluate 6-calendar-month inactivity automatically under row lock
      const now = new Date()
      const activitySync =
        await membershipInactivityService.evaluateAndSyncForCustomer({
          customerId: customer.id,
          now,
          timeZone: storeTimezone,
          dbOrTx: tx,
        })
      const isMembershipActive = activitySync
        ? activitySync.isMembershipActive
        : membership.status === "active"

      if (
        !isMembershipActive &&
        (params.applyNinthPurchaseReward ||
          normalizedVoucherCodeInput ||
          params.applyBirthdayBenefit)
      ) {
        throw new BillingServiceError(
          "MEMBERSHIP_INACTIVE",
          "Membership is inactive (no qualifying activity for more than 6 calendar months). Active membership rewards and birthday benefits cannot be applied."
        )
      }

      // 6. Load customer's assigned membership tier config (never auto-upgrades)
      const tierCode = normalizeTierCode(membership.tier)
      const tierConfig = await membershipService.getTierConfig(tierCode, tx)
      const effectiveBadgesRequired = configuredStampsPerCard

      // 6a. Authoritative first-Silver-qualifying-purchase check under row lock
      // (prevents concurrent requests from both applying or bypassing the rule).
      const firstSilverPurchaseDiscountExcluded =
        await isFirstSilverPurchaseDiscountExcluded({
          customerId: customer.id,
          tierCode,
          dbOrTx: tx,
        })

      // 6b. Enforce individual 1-calendar-year badge expiry under row lock
      const badgeSync =
        await badgeExpiryService.computeAndSyncActiveStampsForCustomer({
          customerId: customer.id,
          membership: {
            id: membership.id,
            currentStamps: membership.currentStamps,
            stampsPerCard: effectiveBadgesRequired,
            currentCycleNumber: membership.currentCycleNumber,
          },
          now,
          timeZone: storeTimezone,
          dbOrTx: tx,
        })
      const activeCurrentStamps = badgeSync.activeStamps
      const itemDesc =
        params.itemDescription?.trim() ||
        (offerItems > 0
          ? `Regular ₹${regularItems.toLocaleString("en-IN")} + Offer ₹${offerItems.toLocaleString("en-IN")}`
          : "Regular Items Bill")
      const billCode = buildBillCode()

      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customer.id))
        .limit(1)
      const allowLoyaltyNotifs = prefs?.loyaltyUpdates !== false

      // =========================================================================
      // BRANCH A0: 9th-Purchase Reward Redemption (9-Position Loyalty Card)
      // Earned & recorded atomically ON the 9th purchase (never on the 8th).
      // Silver: ₹500 credit (min bill ₹1,500) | Gold: ₹750 credit (min bill ₹2,250) | Platinum: ₹1,000 credit (min bill ₹2,999).
      // =========================================================================
      if (params.applyNinthPurchaseReward) {
        if (activeCurrentStamps < effectiveBadgesRequired) {
          throw new BillingServiceError(
            activeCurrentStamps === 0 &&
              badgeSync.expiredStampsCount === 0 &&
              membership.lifetimeRewardsRedeemed > 0
              ? "NINTH_REWARD_ALREADY_REDEEMED"
              : "NINTH_REWARD_NOT_ELIGIBLE",
            activeCurrentStamps === 0 &&
              badgeSync.expiredStampsCount === 0 &&
              membership.lifetimeRewardsRedeemed > 0
              ? "The 9th-purchase reward for the completed cycle was already redeemed and the card has been reset."
              : badgeSync.expiredStampsCount > 0
                ? `Customer has ${activeCurrentStamps}/${effectiveBadgesRequired} active badges (${badgeSync.expiredStampsCount} expired). Expired badges cannot be used toward the 9th-purchase reward.`
                : `Customer has ${activeCurrentStamps}/${effectiveBadgesRequired} qualifying purchases. Complete all ${effectiveBadgesRequired} outer badges first to unlock the 9th-purchase reward.`
          )
        }

        const minNinthBillInr =
          tierConfig.minNinthPurchaseInr ??
          getTierDefaultMinNinthPurchaseInr(tierCode)
        const rewardCapInr =
          tierConfig.rewardMaxValueInr ?? getTierDefaultRewardCreditInr(tierCode)
        if (originalAmount < minNinthBillInr) {
          throw new BillingServiceError(
            "NINTH_REWARD_MIN_PURCHASE_NOT_MET",
            `${tierConfig.displayName} 9th-purchase reward (₹${rewardCapInr.toLocaleString("en-IN")} Free Purchase Credit) requires a minimum bill of ₹${minNinthBillInr.toLocaleString("en-IN")}. Current bill is ₹${originalAmount.toLocaleString("en-IN")}.`
          )
        }

        await ensureMembershipTierDefaults(tx)
        const tierRewardSlug = getTierRewardSlug(tierCode)
        const [tierRewardDef] = await tx
          .select()
          .from(rewardDefinitions)
          .where(eq(rewardDefinitions.slug, tierRewardSlug))
          .limit(1)

        if (!tierRewardDef) {
          throw new BillingServiceError(
            "VOUCHER_NOT_FOUND",
            `Tier reward definition (${tierRewardSlug}) not configured.`
          )
        }

        const calc = calculateRewardRedemption({
          originalPurchaseAmountInr: originalAmount,
          rewardType: tierConfig.rewardType,
          rewardPercent: tierConfig.rewardPercent,
          rewardMaxValueInr: tierConfig.rewardMaxValueInr,
        })

        const rewardDisplayName = `${tierConfig.displayName} · ${tierConfig.rewardTitle}`
        const voucherCode = buildVoucherCode(
          rewardDisplayName,
          membership.membershipCode,
          membership.currentCycleNumber
        )

        // Atomically record the cycle voucher as redeemed on this 9th purchase.
        // UNIQUE(customer_id, reward_id, cycle_number) makes duplicate 9th-purchase rewards impossible.
        const insertedVouchers = await tx
          .insert(rewardVouchers)
          .values({
            voucherCode,
            rewardId: tierRewardDef.id,
            customerId: customer.id,
            membershipId: membership.id,
            cycleNumber: membership.currentCycleNumber,
            rewardNameSnapshot: rewardDisplayName,
            rewardCategorySnapshot: tierRewardDef.category,
            requiredStampsSnapshot: effectiveBadgesRequired,
            resetsLoyaltyCycleSnapshot: true,
            membershipTierSnapshot: tierCode,
            rewardTypeSnapshot: tierConfig.rewardType,
            rewardPercentSnapshot:
              tierConfig.rewardType === "percentage_discount" &&
              tierConfig.rewardPercent !== null
                ? tierConfig.rewardPercent.toFixed(2)
                : null,
            rewardMaxValueSnapshotInr:
              tierConfig.rewardType === "free_purchase_cap" &&
              tierConfig.rewardMaxValueInr !== null
                ? tierConfig.rewardMaxValueInr.toFixed(2)
                : null,
            status: "redeemed",
            issuedDate: todayIso,
            expiryDate: todayIso,
            redeemedAt: now,
          })
          .onConflictDoNothing({
            target: [
              rewardVouchers.customerId,
              rewardVouchers.rewardId,
              rewardVouchers.cycleNumber,
            ],
          })
          .returning()

        const ninthVoucher = insertedVouchers[0]
        if (!ninthVoucher) {
          throw new BillingServiceError(
            "NINTH_REWARD_ALREADY_REDEEMED",
            `Cycle #${membership.currentCycleNumber} 9th-purchase reward was already redeemed for ${customer.fullName}.`
          )
        }

        const redemptionCode = buildRedemptionCode()
        const [redemptionRow] = await tx
          .insert(rewardRedemptions)
          .values({
            redemptionCode,
            voucherId: ninthVoucher.id,
            voucherCodeSnapshot: ninthVoucher.voucherCode,
            rewardId: tierRewardDef.id,
            rewardNameSnapshot: rewardDisplayName,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            stampsUsedSnapshot: effectiveBadgesRequired,
            cycleNumber: membership.currentCycleNumber,
            cycleResetApplied: true,
            membershipTierSnapshot: tierCode,
            rewardTypeSnapshot: tierConfig.rewardType,
            originalPurchaseAmountInr: calc.originalPurchaseAmountInr.toFixed(2),
            discountOrRewardValueInr: calc.discountOrRewardValueInr.toFixed(2),
            finalPayableAmountInr: calc.finalPayableAmountInr.toFixed(2),
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            notes: `9th-purchase reward redeemed on ${billCode}${itemDesc ? ` · ${itemDesc}` : ""}`,
            redeemedAt: now,
          })
          .returning()

        const nextStampsPerCard = effectiveBadgesRequired
        await tx
          .update(loyaltyMemberships)
          .set({
            currentStamps: 0,
            stampsPerCard: nextStampsPerCard,
            currentCycleNumber: sql`${loyaltyMemberships.currentCycleNumber} + 1`,
            lifetimeRewardsRedeemed: sql`${loyaltyMemberships.lifetimeRewardsRedeemed} + 1`,
            lastQualifyingActivityAt: now,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.id, membership.id))

        await tx
          .update(customerProfiles)
          .set({
            totalVisits: sql`${customerProfiles.totalVisits} + 1`,
            lastVisitDate: todayIso,
            status: customer.status === "inactive" ? "active" : customer.status,
            updatedAt: now,
          })
          .where(eq(customerProfiles.id, customer.id))

        const [billRow] = await tx
          .insert(storeBills)
          .values({
            billCode,
            manualBillNumber,
            manualBillNumberNormalized,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            membershipTierSnapshot: tierCode,
            qualifyingThresholdSnapshotInr:
              tierConfig.minQualifyingPurchaseInr.toFixed(2),
            originalAmountInr: calc.originalPurchaseAmountInr.toFixed(2),
            regularItemsAmountInr: regularItems.toFixed(2),
            offerItemsAmountInr: offerItems.toFixed(2),
            manharOfferDiscountInr: "0.00",
            offerItemDiscountInr: "0.00",
            itemDescription: itemDesc,
            appliedVoucherId: ninthVoucher.id,
            appliedVoucherCodeSnapshot: ninthVoucher.voucherCode,
            appliedRewardNameSnapshot: rewardDisplayName,
            manharDiscountPercentSnapshot: "0.00",
            membershipBenefitSharePercentSnapshot: "0.00",
            manharBaseDiscountInr: "0.00",
            manharMemberDiscountInr: "0.00",
            birthdayBenefitApplied: false,
            birthdayBenefitModeSnapshot: null,
            birthdayBenefitAmountInr: "0.00",
            voucherDiscountAmountInr: calc.discountOrRewardValueInr.toFixed(2),
            discountAmountInr: calc.discountOrRewardValueInr.toFixed(2),
            finalPayableAmountInr: calc.finalPayableAmountInr.toFixed(2),
            isExchangePurchase,
            badgeEarned: false,
            stampTransactionId: null,
            rewardRedemptionId: redemptionRow.id,
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            idempotencyKey: params.idempotencyKey ?? null,
            billedAt: now,
          })
          .returning()

        if (allowLoyaltyNotifs) {
          const insertedRedeemNotif = await tx
            .insert(customerNotifications)
            .values({
              customerId: customer.id,
              category: "loyalty_updates",
              categoryLabel: "9th Purchase Reward Redeemed",
              title: `9th-Purchase Reward Applied on ${billCode}!`,
              preview: `${rewardDisplayName} saved ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")} · Final payable ₹${calc.finalPayableAmountInr.toLocaleString("en-IN")}. Cycle reset to 0/${nextStampsPerCard}.`,
              details: `Your 9th-purchase ${rewardDisplayName} was redeemed on bill ${billCode} by ${params.staffName}. Original bill: ₹${calc.originalPurchaseAmountInr.toLocaleString("en-IN")} · Credit applied: ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")} · Final paid: ₹${calc.finalPayableAmountInr.toLocaleString("en-IN")}. Your loyalty card is now reset to 0/${nextStampsPerCard} for your next cycle.`,
              actionLabel: "Open Loyalty Card",
              actionHref: "/customer/card",
              isRead: false,
              dedupeKey: `redemption:${redemptionRow.id}`,
            })
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })
          if (insertedRedeemNotif[0]?.id) {
            createdNotificationIds.push(insertedRedeemNotif[0].id)
          }
        }

        const remainingVouchers = await tx
          .select()
          .from(rewardVouchers)
          .where(
            and(
              eq(rewardVouchers.customerId, customer.id),
              eq(rewardVouchers.status, "eligible"),
              gte(rewardVouchers.expiryDate, todayIso)
            )
          )

        return {
          bill: mapStoreBillToDto(billRow),
          badgeEarned: false,
          statusMessage: `9th-purchase reward applied (${rewardDisplayName} · saved ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")}). Card cycle reset to 0/${nextStampsPerCard} for the next round.`,
          rewardRedeemed: true,
          birthdayBenefitRedeemed: false,
          cycleResetApplied: true,
          rewardJustCompleted: false,
          mintedVoucherCodes: [] as string[],
          currentStamps: 0,
          stampsPerCard: nextStampsPerCard,
          isEligibleForNinthReward: false,
          isMembershipActive: true,
          eligibleVouchers: remainingVouchers.map(mapEligibleVoucherSummary),
          idempotentReplay: false,
        }
      }

      // =========================================================================
      // BRANCH A: Staff explicitly applied an available reward voucher to this bill
      // =========================================================================
      const normalizedVoucherCode = params.applyVoucherCode?.trim().toUpperCase()
      if (normalizedVoucherCode) {
        const [voucher] = await tx
          .select()
          .from(rewardVouchers)
          .where(eq(rewardVouchers.voucherCode, normalizedVoucherCode))
          .for("update")

        if (!voucher) {
          throw new BillingServiceError(
            "VOUCHER_NOT_FOUND",
            `Reward voucher "${normalizedVoucherCode}" was not found.`
          )
        }
        if (voucher.customerId !== customer.id) {
          throw new BillingServiceError(
            "VOUCHER_CUSTOMER_MISMATCH",
            "This reward voucher belongs to a different customer."
          )
        }
        if (voucher.status === "redeemed") {
          throw new BillingServiceError(
            "VOUCHER_ALREADY_REDEEMED",
            `Voucher ${voucher.voucherCode} has already been redeemed and cannot be reused.`
          )
        }
        if (voucher.status === "expired" || voucher.expiryDate < todayIso) {
          if (voucher.status !== "expired") {
            await tx
              .update(rewardVouchers)
              .set({ status: "expired", updatedAt: now })
              .where(eq(rewardVouchers.id, voucher.id))
          }
          throw new BillingServiceError(
            "VOUCHER_EXPIRED",
            `Voucher ${voucher.voucherCode} expired on ${voucher.expiryDate}.`
          )
        }

        const rewardType = (voucher.rewardTypeSnapshot ?? "catalogue") as
          | MembershipRewardType
          | "catalogue"

        const calc = calculateRewardRedemption({
          originalPurchaseAmountInr: originalAmount,
          rewardType,
          rewardPercent:
            voucher.rewardPercentSnapshot !== null
              ? Number(voucher.rewardPercentSnapshot)
              : null,
          rewardMaxValueInr:
            voucher.rewardMaxValueSnapshotInr !== null
              ? Number(voucher.rewardMaxValueSnapshotInr)
              : null,
        })

        const shouldResetCycle =
          voucher.resetsLoyaltyCycleSnapshot ||
          voucher.requiredStampsSnapshot >= effectiveBadgesRequired

        const redemptionCode = buildRedemptionCode()

        await tx
          .update(rewardVouchers)
          .set({ status: "redeemed", redeemedAt: now, updatedAt: now })
          .where(eq(rewardVouchers.id, voucher.id))

        const [redemptionRow] = await tx
          .insert(rewardRedemptions)
          .values({
            redemptionCode,
            voucherId: voucher.id,
            voucherCodeSnapshot: voucher.voucherCode,
            rewardId: voucher.rewardId,
            rewardNameSnapshot: voucher.rewardNameSnapshot,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            stampsUsedSnapshot: voucher.requiredStampsSnapshot,
            cycleNumber: voucher.cycleNumber,
            cycleResetApplied: shouldResetCycle,
            membershipTierSnapshot:
              voucher.membershipTierSnapshot ?? tierCode,
            rewardTypeSnapshot: rewardType,
            originalPurchaseAmountInr: calc.originalPurchaseAmountInr.toFixed(2),
            discountOrRewardValueInr: calc.discountOrRewardValueInr.toFixed(2),
            finalPayableAmountInr: calc.finalPayableAmountInr.toFixed(2),
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            notes: `Applied on ${billCode}${itemDesc ? ` · ${itemDesc}` : ""}`,
            redeemedAt: now,
          })
          .returning()

        const nextStamps = shouldResetCycle ? 0 : activeCurrentStamps
        const nextStampsPerCard = shouldResetCycle
          ? tierConfig.badgesRequired
          : effectiveBadgesRequired

        await tx
          .update(loyaltyMemberships)
          .set({
            currentStamps: nextStamps,
            stampsPerCard: nextStampsPerCard,
            currentCycleNumber: shouldResetCycle
              ? sql`${loyaltyMemberships.currentCycleNumber} + 1`
              : membership.currentCycleNumber,
            lifetimeRewardsRedeemed: sql`${loyaltyMemberships.lifetimeRewardsRedeemed} + 1`,
            lastQualifyingActivityAt: now,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.id, membership.id))

        await tx
          .update(customerProfiles)
          .set({
            totalVisits: sql`${customerProfiles.totalVisits} + 1`,
            lastVisitDate: todayIso,
            status: customer.status === "inactive" ? "active" : customer.status,
            updatedAt: now,
          })
          .where(eq(customerProfiles.id, customer.id))

        const [billRow] = await tx
          .insert(storeBills)
          .values({
            billCode,
            manualBillNumber,
            manualBillNumberNormalized,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            membershipTierSnapshot: tierCode,
            qualifyingThresholdSnapshotInr:
              tierConfig.minQualifyingPurchaseInr.toFixed(2),
            originalAmountInr: calc.originalPurchaseAmountInr.toFixed(2),
            regularItemsAmountInr: regularItems.toFixed(2),
            offerItemsAmountInr: offerItems.toFixed(2),
            manharOfferDiscountInr: "0.00",
            offerItemDiscountInr: "0.00",
            itemDescription: itemDesc,
            appliedVoucherId: voucher.id,
            appliedVoucherCodeSnapshot: voucher.voucherCode,
            appliedRewardNameSnapshot: voucher.rewardNameSnapshot,
            manharDiscountPercentSnapshot: "0.00",
            membershipBenefitSharePercentSnapshot: "0.00",
            manharBaseDiscountInr: "0.00",
            manharMemberDiscountInr: "0.00",
            birthdayBenefitApplied: false,
            birthdayBenefitModeSnapshot: null,
            birthdayBenefitAmountInr: "0.00",
            voucherDiscountAmountInr: calc.discountOrRewardValueInr.toFixed(2),
            discountAmountInr: calc.discountOrRewardValueInr.toFixed(2),
            finalPayableAmountInr: calc.finalPayableAmountInr.toFixed(2),
            isExchangePurchase,
            badgeEarned: false,
            stampTransactionId: null,
            rewardRedemptionId: redemptionRow.id,
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            idempotencyKey: params.idempotencyKey ?? null,
            billedAt: now,
          })
          .returning()

        if (allowLoyaltyNotifs) {
          const insertedRedeemNotif = await tx
            .insert(customerNotifications)
            .values({
              customerId: customer.id,
              category: "loyalty_updates",
              categoryLabel: "Reward Redeemed",
              title: `Reward Applied on ${billCode}: ${voucher.rewardNameSnapshot}`,
              preview: `Saved ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")} · Final payable ₹${calc.finalPayableAmountInr.toLocaleString("en-IN")}.${
                shouldResetCycle
                  ? ` Badge progress reset to 0/${nextStampsPerCard} for your next cycle.`
                  : ""
              }`,
              details: `Your ${voucher.rewardNameSnapshot} (${voucher.voucherCode}) was applied on bill ${billCode} by ${params.staffName}. Original bill: ₹${calc.originalPurchaseAmountInr.toLocaleString("en-IN")} · Reward applied: ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")} · Final paid: ₹${calc.finalPayableAmountInr.toLocaleString("en-IN")}.${
                shouldResetCycle
                  ? ` Your ${tierConfig.displayName} badge card is now reset to 0/${nextStampsPerCard} — your next qualifying purchase (₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}+) will earn Badge #1.`
                  : ""
              }`,
              actionLabel: "Open Loyalty Card",
              actionHref: "/customer/card",
              isRead: false,
              dedupeKey: `redemption:${redemptionRow.id}`,
            })
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })
          if (insertedRedeemNotif[0]?.id) {
            createdNotificationIds.push(insertedRedeemNotif[0].id)
          }
        }

        const remainingVouchers = await tx
          .select()
          .from(rewardVouchers)
          .where(
            and(
              eq(rewardVouchers.customerId, customer.id),
              eq(rewardVouchers.status, "eligible"),
              gte(rewardVouchers.expiryDate, todayIso)
            )
          )

        return {
          bill: mapStoreBillToDto(billRow),
          badgeEarned: false,
          statusMessage: shouldResetCycle
            ? `Bill confirmed with ${voucher.rewardNameSnapshot} (saved ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")}). Badge progress reset to 0/${nextStampsPerCard} for the next cycle.`
            : `Bill confirmed with ${voucher.rewardNameSnapshot} (saved ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")}).`,
          rewardRedeemed: true,
          birthdayBenefitRedeemed: false,
          cycleResetApplied: shouldResetCycle,
          rewardJustCompleted: false,
          mintedVoucherCodes: [] as string[],
          currentStamps: nextStamps,
          stampsPerCard: nextStampsPerCard,
          eligibleVouchers: remainingVouchers.map(mapEligibleVoucherSummary),
          idempotentReplay: false,
        }
      }

      // =========================================================================
      // BRANCH B: Category-Based Bill (Manual MANHAR Offer Discount + Membership Share + Optional Birthday Benefit)
      // - Inactive memberships receive 0% active membership discount and no badges.
      // - Newly registered Silver members receive 0% membership discount until they have
      //   completed their first qualifying purchase (starting 50% from 2nd qualifying purchase).
      // =========================================================================
      const excludeMembershipDiscount =
        !isMembershipActive || firstSilverPurchaseDiscountExcluded
      const categoryCalc = calculateCategoryBill({
        regularItemsAmountInr: regularItems,
        offerItemsAmountInr: offerItems,
        manharOfferDiscountInr: manharOfferDiscount,
        offerItemDiscountInr: offerItemDiscount,
        tier: tierCode,
        excludeMembershipDiscount,
      })

      if (categoryCalc.totalSavedInr > originalAmount) {
        throw new BillingServiceError(
          "DISCOUNT_EXCEEDS_BILL",
          `Combined discounts (MANHAR Discount ₹${categoryCalc.manharOfferDiscountInr.toLocaleString("en-IN")} + ${tierConfig.displayName} Membership ₹${categoryCalc.membershipDiscountInr.toLocaleString("en-IN")}${categoryCalc.offerItemDiscountInr > 0 ? ` + Offer Discount ₹${categoryCalc.offerItemDiscountInr.toLocaleString("en-IN")}` : ""} = ₹${categoryCalc.totalSavedInr.toLocaleString("en-IN")}) cannot exceed Total Bill (₹${originalAmount.toLocaleString("en-IN")}).`
        )
      }

      // Evaluate birthday benefit status under row lock
      const existingBirthdayRedemptions = await tx
        .select({ birthdayYear: birthdayBenefitRedemptions.birthdayYear })
        .from(birthdayBenefitRedemptions)
        .where(eq(birthdayBenefitRedemptions.customerId, customer.id))

      const redeemedYears = existingBirthdayRedemptions.map(
        (r) => r.birthdayYear
      )
      const birthdayEligibility = evaluateBirthdayBenefitWindow({
        birthdayIso: customer.birthday,
        tier: tierCode,
        timeZone: storeTimezone,
        benefitMode: birthdayBenefitMode,
        now,
        redeemedYears,
      })

      let birthdayBenefitApplied = false
      let birthdayBenefitAmountInr = 0

      if (params.applyBirthdayBenefit) {
        if (birthdayEligibility.alreadyRedeemedForYear) {
          throw new BillingServiceError(
            "BIRTHDAY_ALREADY_REDEEMED",
            `Birthday benefit for ${birthdayEligibility.birthdayYear} was already redeemed for ${customer.fullName}.`
          )
        }
        if (!birthdayEligibility.isEligibleNow) {
          throw new BillingServiceError(
            "BIRTHDAY_NOT_ELIGIBLE",
            birthdayEligibility.statusMessage
          )
        }
        const remainingAfterOfferAndMember = roundCurrencyInr(
          Math.max(0, originalAmount - categoryCalc.totalSavedInr)
        )
        birthdayBenefitAmountInr = roundCurrencyInr(
          Math.min(
            remainingAfterOfferAndMember,
            birthdayEligibility.benefitCapInr
          )
        )
        birthdayBenefitApplied = true
      }

      const totalDiscountInr = roundCurrencyInr(
        Math.min(
          originalAmount,
          categoryCalc.totalSavedInr + birthdayBenefitAmountInr
        )
      )
      const finalPayableInr = roundCurrencyInr(
        Math.max(0, originalAmount - totalDiscountInr)
      )

      const qualifiesForBadge =
        !isExchangePurchase &&
        isMembershipActive &&
        isQualifyingPurchase(originalAmount, tierConfig.minQualifyingPurchaseInr)
      const hasCardRoom = activeCurrentStamps < effectiveBadgesRequired

      let badgeEarned = false
      let stampTransactionId: string | null = null
      let newStamps = activeCurrentStamps
      let cardCompleted = false
      let mintedVouchers: (typeof rewardVouchers.$inferSelect)[] = []
      let statusMessage = ""

      if (pendingFirstPurchaseApprovalBadge) {
        // Scenario B: First-purchase bill entered after Admin approval.
        // Associate this bill with the customer's existing 1st approval badge ONCE
        // without issuing a duplicate badge.
        stampTransactionId = pendingFirstPurchaseApprovalBadge.id
        badgeEarned = true
        newStamps = activeCurrentStamps
        if (pendingFirstPurchaseApprovalBadge.purchaseAmountInr === null) {
          await tx
            .update(stampTransactions)
            .set({
              purchaseAmountInr: originalAmount.toFixed(2),
              purchaseNote: itemDesc,
            })
            .where(eq(stampTransactions.id, pendingFirstPurchaseApprovalBadge.id))
        }
        statusMessage = `First-purchase bill ${manualBillNumber} recorded and automatically linked to Badge #1 (${activeCurrentStamps}/${effectiveBadgesRequired}).`
      } else if (qualifiesForBadge && hasCardRoom) {
        const previousStamps = activeCurrentStamps
        const stampsDelta = Math.min(
          configuredStampsPerPurchase,
          Math.max(0, effectiveBadgesRequired - previousStamps)
        )
        newStamps = previousStamps + stampsDelta
        cardCompleted = newStamps >= effectiveBadgesRequired
        const transactionCode = buildTransactionCode()
        const completionRewardTitle = `${tierConfig.displayName} · ${tierConfig.rewardTitle}`
        const badgeExpiryDateIso = computeBadgeExpiryDateIso(now, storeTimezone)

        const [txnRow] = await tx
          .insert(stampTransactions)
          .values({
            transactionCode,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            cycleNumber: membership.currentCycleNumber,
            stampsIssued: stampsDelta,
            previousStamps,
            newStamps,
            stampsThresholdSnapshot: effectiveBadgesRequired,
            membershipTierSnapshot: tierCode,
            qualifyingThresholdSnapshotInr:
              tierConfig.minQualifyingPurchaseInr.toFixed(2),
            source: params.source ?? "qr_scan",
            status: cardCompleted ? "card_completed" : "completed",
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            purchaseAmountInr: originalAmount.toFixed(2),
            purchaseNote: itemDesc,
            invoiceNumber: manualBillNumber,
            rewardUnlockedTitleSnapshot: cardCompleted
              ? completionRewardTitle
              : null,
            idempotencyKey: params.idempotencyKey
              ? `bill-stamp:${params.idempotencyKey}`
              : null,
            issuedAt: now,
            expiryDate: badgeExpiryDateIso,
          })
          .returning()

        stampTransactionId = txnRow.id
        badgeEarned = true

        await tx
          .update(loyaltyMemberships)
          .set({
            currentStamps: newStamps,
            stampsPerCard: effectiveBadgesRequired,
            lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + ${stampsDelta}`,
            lastQualifyingActivityAt: now,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.id, membership.id))

        // Only mint non-tier custom catalogue rewards here; the 9th-purchase tier reward is
        // earned & recorded atomically ON the 9th purchase, never automatically on the 8th!
        mintedVouchers = await mintEligibleVouchersInTx(tx, {
          customer,
          membership: {
            id: membership.id,
            membershipCode: membership.membershipCode,
            tier: membership.tier,
            currentStamps: newStamps,
            currentCycleNumber: membership.currentCycleNumber,
          },
          notifyCustomer: true,
          createdNotificationIds,
          includeTierCompletionRewards: false,
        })

        if (allowLoyaltyNotifs) {
          const remaining = Math.max(0, effectiveBadgesRequired - newStamps)
          const insertedStampNotif = await tx
            .insert(customerNotifications)
            .values({
              customerId: customer.id,
              category: "loyalty_updates",
              categoryLabel: "Loyalty Update",
              title: cardCompleted
                ? `8/8 Badges Complete! 9th Purchase Unlocks ${tierConfig.rewardTitle}`
                : `Badge #${newStamps} Earned on ${billCode}`,
              preview: cardCompleted
                ? `All ${effectiveBadgesRequired} outer badges collected! Your 9th purchase is now eligible for ${tierConfig.rewardTitle}.`
                : `Bill ₹${originalAmount.toLocaleString("en-IN")} earned 1 badge (${newStamps}/${effectiveBadgesRequired}). ${remaining} more qualifying ${remaining === 1 ? "purchase" : "purchases"} (min ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}) to unlock your 9th-purchase ${tierConfig.rewardTitle}.`,
              details: `${itemDesc} (₹${originalAmount.toLocaleString("en-IN")}) billed by ${params.staffName} (${billCode}). ${
                cardCompleted
                  ? `You have filled all ${effectiveBadgesRequired} outer badges! Present your QR pass on your 9th purchase to redeem ${tierConfig.rewardTitle}.`
                  : `Progress: ${newStamps}/${effectiveBadgesRequired} outer badges.`
              }`,
              actionLabel: "Open Loyalty Card",
              actionHref: "/customer/card",
              isRead: false,
              dedupeKey: `stamp:${txnRow.id}`,
            })
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })
          if (insertedStampNotif[0]?.id) {
            createdNotificationIds.push(insertedStampNotif[0].id)
          }
        }

        statusMessage = cardCompleted
          ? `Bill confirmed & Badge ${newStamps}/${effectiveBadgesRequired} issued — customer is now eligible for the 9th-purchase ${tierConfig.rewardTitle}!`
          : firstSilverPurchaseDiscountExcluded
            ? `First qualifying Silver purchase confirmed — +1 Silver badge issued (${newStamps}/${effectiveBadgesRequired}). Silver 50% membership discount starts from the 2nd qualifying purchase.`
            : `Bill confirmed & +1 ${tierConfig.displayName} badge issued (${newStamps}/${effectiveBadgesRequired}).`
      } else if (isExchangePurchase) {
        statusMessage = `Exchange bill recorded (₹${originalAmount.toLocaleString("en-IN")}). Exchange purchases are not eligible for loyalty badges and do not count toward the next loyalty reward cycle.`
      } else if (!isMembershipActive) {
        statusMessage = `Bill recorded (₹${originalAmount.toLocaleString("en-IN")}). Membership is inactive (6+ months without qualifying activity), so active membership discounts and badges were not applied.`
      } else if (!qualifiesForBadge) {
        statusMessage = `Bill recorded (₹${originalAmount.toLocaleString("en-IN")}). Minimum qualifying purchase for ${tierConfig.displayName} is ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}, so no badge was earned.`
      } else {
        // Card already has 8/8 outer badges filled and customer chose not to redeem 9th-purchase reward yet
        statusMessage = `Bill recorded (₹${originalAmount.toLocaleString("en-IN")}). All ${effectiveBadgesRequired} outer badges are already collected — 9th-purchase ${tierConfig.rewardTitle} remains eligible for redemption.`
      }

      await tx
        .update(customerProfiles)
        .set({
          totalVisits: sql`${customerProfiles.totalVisits} + 1`,
          lastVisitDate: todayIso,
          status: isMembershipActive
            ? customer.status === "inactive"
              ? "active"
              : customer.status
            : "inactive",
          updatedAt: now,
        })
        .where(eq(customerProfiles.id, customer.id))

      const [billRow] = await tx
        .insert(storeBills)
        .values({
          billCode,
          manualBillNumber,
          manualBillNumberNormalized,
          customerId: customer.id,
          membershipId: membership.id,
          membershipCodeSnapshot: membership.membershipCode,
          customerNameSnapshot: customer.fullName,
          membershipTierSnapshot: tierCode,
          qualifyingThresholdSnapshotInr:
            tierConfig.minQualifyingPurchaseInr.toFixed(2),
          originalAmountInr: originalAmount.toFixed(2),
          regularItemsAmountInr: regularItems.toFixed(2),
          offerItemsAmountInr: offerItems.toFixed(2),
          manharOfferDiscountInr: categoryCalc.manharOfferDiscountInr.toFixed(2),
          offerItemDiscountInr: categoryCalc.offerItemDiscountInr.toFixed(2),
          itemDescription: itemDesc,
          appliedVoucherId: null,
          appliedVoucherCodeSnapshot: null,
          appliedRewardNameSnapshot: null,
          manharDiscountPercentSnapshot: "0.00",
          membershipBenefitSharePercentSnapshot:
            categoryCalc.membershipSharePercent.toFixed(2),
          manharBaseDiscountInr: categoryCalc.manharOfferDiscountInr.toFixed(2),
          manharMemberDiscountInr:
            categoryCalc.membershipDiscountInr.toFixed(2),
          birthdayBenefitApplied,
          birthdayBenefitModeSnapshot: birthdayBenefitApplied
            ? birthdayBenefitMode
            : null,
          birthdayBenefitAmountInr: birthdayBenefitAmountInr.toFixed(2),
          voucherDiscountAmountInr: "0.00",
          discountAmountInr: totalDiscountInr.toFixed(2),
          finalPayableAmountInr: finalPayableInr.toFixed(2),
          isExchangePurchase,
          badgeEarned,
          stampTransactionId,
          rewardRedemptionId: null,
          staffUserId: params.staffUserId ?? null,
          staffNameSnapshot: params.staffName,
          staffRoleSnapshot: params.staffRole,
          idempotencyKey: params.idempotencyKey ?? null,
          billedAt: now,
        })
        .returning()

      // Complete Scenario B one-time association on customer_profiles
      if (pendingFirstPurchaseApprovalBadge) {
        await tx
          .update(customerProfiles)
          .set({
            firstPurchaseBillId: billRow.id,
            updatedAt: now,
          })
          .where(eq(customerProfiles.id, customer.id))
      }

      if (birthdayBenefitApplied) {
        await tx.insert(birthdayBenefitRedemptions).values({
          customerId: customer.id,
          membershipId: membership.id,
          billId: billRow.id,
          birthdayYear: birthdayEligibility.birthdayYear,
          membershipTierSnapshot: tierCode,
          benefitModeSnapshot: birthdayBenefitMode,
          benefitCapInr: birthdayEligibility.benefitCapInr.toFixed(2),
          benefitAppliedInr: birthdayBenefitAmountInr.toFixed(2),
          staffUserId: params.staffUserId ?? null,
          staffNameSnapshot: params.staffName,
          redeemedAt: now,
        })

        if (prefs?.birthdayGifts !== false) {
          const insertedBdayNotif = await tx
            .insert(customerNotifications)
            .values({
              customerId: customer.id,
              category: "birthday_gifts",
              categoryLabel: "Birthday Benefit",
              title: `Birthday Benefit Applied on ${billCode}!`,
              preview: `Happy Birthday! ₹${birthdayBenefitAmountInr.toLocaleString("en-IN")} ${tierConfig.displayName} birthday benefit was applied to your bill.`,
              details: `Your annual ₹${birthdayEligibility.benefitCapInr.toLocaleString("en-IN")} ${tierConfig.displayName} birthday benefit (${birthdayBenefitMode === "discount" ? "Discount" : "Capped Bill Credit"}) saved ₹${birthdayBenefitAmountInr.toLocaleString("en-IN")} on bill ${billCode}. Final payable: ₹${finalPayableInr.toLocaleString("en-IN")}.`,
              actionLabel: "Open Loyalty Card",
              actionHref: "/customer/card",
              isRead: false,
              dedupeKey: `bday-benefit:${birthdayEligibility.birthdayYear}:${customer.id}`,
            })
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })
          if (insertedBdayNotif[0]?.id) {
            createdNotificationIds.push(insertedBdayNotif[0].id)
          }
        }
      }

      const updatedBirthdayEligibility = evaluateBirthdayBenefitWindow({
        birthdayIso: customer.birthday,
        tier: tierCode,
        timeZone: storeTimezone,
        benefitMode: birthdayBenefitMode,
        now,
        redeemedYears: birthdayBenefitApplied
          ? [...redeemedYears, birthdayEligibility.birthdayYear]
          : redeemedYears,
      })

      const currentVouchers = await tx
        .select()
        .from(rewardVouchers)
        .where(
          and(
            eq(rewardVouchers.customerId, customer.id),
            eq(rewardVouchers.status, "eligible"),
            gte(rewardVouchers.expiryDate, todayIso)
          )
        )

      return {
        bill: mapStoreBillToDto(billRow),
        badgeEarned,
        statusMessage: birthdayBenefitApplied
          ? `${statusMessage} Birthday benefit (₹${birthdayBenefitAmountInr.toLocaleString("en-IN")}) applied.`
          : statusMessage,
        rewardRedeemed: false,
        birthdayBenefitRedeemed: birthdayBenefitApplied,
        cycleResetApplied: false,
        rewardJustCompleted: cardCompleted,
        mintedVoucherCodes: mintedVouchers.map((v) => v.voucherCode),
        currentStamps: newStamps,
        stampsPerCard: effectiveBadgesRequired,
        isEligibleForNinthReward:
          isMembershipActive && newStamps >= effectiveBadgesRequired,
        isMembershipActive,
        firstSilverPurchaseDiscountExcluded,
        isFirstSilverPurchaseDiscountExcludedNext:
          firstSilverPurchaseDiscountExcluded && !badgeEarned,
        eligibleVouchers: currentVouchers.map(mapEligibleVoucherSummary),
        birthdayBenefit: updatedBirthdayEligibility,
        idempotentReplay: false,
      }
    })

    if (!txResult.idempotentReplay && createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        createdNotificationIds
      )
    }

    return txResult
  },
}
