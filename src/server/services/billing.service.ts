import "server-only"

import crypto from "node:crypto"
import { and, desc, eq, gte, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayBenefitRedemptions,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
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
  isQualifyingPurchase,
  normalizeTierCode,
} from "@/lib/membership-rules"
import {
  buildRedemptionCode,
  buildTransactionCode,
  mintEligibleVouchersInTx,
} from "@/server/services/loyalty-transaction.service"
import { membershipService } from "@/server/services/membership.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import {
  mapEligibleVoucherSummary,
  mapStoreBillToDto,
} from "@/server/mappers"
import type { MembershipRewardType } from "@/types/membership"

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
      | "INVALID_AMOUNT"
      | "AMOUNT_MISMATCH"
      | "INVALID_DISCOUNT"
      | "DISCOUNT_EXCEEDS_BILL"
      | "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER"
      | "DUPLICATE_RECENT"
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
    regularItemsAmountInr?: number
    offerItemsAmountInr?: number
    originalAmountInr?: number
    manharOfferDiscountInr?: number
    itemDescription?: string
    applyVoucherCode?: string
    applyBirthdayBenefit?: boolean
    staffUserId?: string
    staffName: string
    staffRole: "admin" | "staff"
    source?: "qr_scan" | "manual_lookup"
    idempotencyKey?: string
    bypassDuplicateCooldown?: boolean
  }) {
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
        "MANHAR Offer Discount cannot be negative."
      )
    }
    const manharOfferDiscount = roundCurrencyInr(rawOfferDiscount)
    if (manharOfferDiscount > originalAmount) {
      throw new BillingServiceError(
        "DISCOUNT_EXCEEDS_BILL",
        "MANHAR Offer Discount cannot exceed Total Bill."
      )
    }

    const normalizedVoucherCodeInput = params.applyVoucherCode
      ?.trim()
      .toUpperCase()
    if (normalizedVoucherCodeInput && params.applyBirthdayBenefit) {
      throw new BillingServiceError(
        "CANNOT_COMBINE_BIRTHDAY_AND_VOUCHER",
        "Birthday benefit and 8-badge completion voucher cannot be combined on the same bill. Select one benefit per bill."
      )
    }
    if (normalizedVoucherCodeInput && manharOfferDiscount > 0) {
      throw new BillingServiceError(
        "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER",
        "Manual MANHAR Offer Discount cannot be combined with an 8-badge reward voucher on the same bill."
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
          const [mem] = await tx
            .select()
            .from(loyaltyMemberships)
            .where(eq(loyaltyMemberships.id, existingBill.membershipId))
            .limit(1)
          const activeVouchers = await tx
            .select()
            .from(rewardVouchers)
            .where(
              and(
                eq(rewardVouchers.customerId, existingBill.customerId),
                eq(rewardVouchers.status, "eligible"),
                gte(rewardVouchers.expiryDate, todayIso)
              )
            )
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

      // 2. Load store cooldown, timezone, & birthday mode settings
      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.storeKey, "vastra_flagship"))
        .limit(1)
      const cooldownSeconds = settings?.duplicateStampCooldownSeconds ?? 45
      const storeTimezone = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE
      const birthdayBenefitMode: BirthdayBenefitMode =
        settings?.birthdayBenefitMode === "discount"
          ? "discount"
          : "capped_credit"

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

      if (!customer || customer.isArchived) {
        throw new BillingServiceError(
          "UNKNOWN_CUSTOMER",
          "Customer profile not found or archived."
        )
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

      // 5. Load customer's assigned membership tier config (never auto-upgrades)
      const tierCode = normalizeTierCode(membership.tier)
      const tierConfig = await membershipService.getTierConfig(tierCode, tx)
      const effectiveBadgesRequired =
        membership.stampsPerCard || tierConfig.badgesRequired
      const itemDesc =
        params.itemDescription?.trim() ||
        (offerItems > 0
          ? `Regular ₹${regularItems.toLocaleString("en-IN")} + Offer ₹${offerItems.toLocaleString("en-IN")}`
          : "Regular Items Bill")
      const billCode = buildBillCode()
      const now = new Date()

      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customer.id))
        .limit(1)
      const allowLoyaltyNotifs = prefs?.loyaltyUpdates !== false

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

        const nextStamps = shouldResetCycle ? 0 : membership.currentStamps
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
      // Preserves any existing 8-badge voucher untouched.
      // =========================================================================
      const categoryCalc = calculateCategoryBill({
        regularItemsAmountInr: regularItems,
        offerItemsAmountInr: offerItems,
        manharOfferDiscountInr: manharOfferDiscount,
        tier: tierCode,
      })

      if (categoryCalc.totalSavedInr > originalAmount) {
        throw new BillingServiceError(
          "DISCOUNT_EXCEEDS_BILL",
          `Total discount (MANHAR Offer ₹${categoryCalc.manharOfferDiscountInr.toLocaleString("en-IN")} + ${tierConfig.displayName} Membership ₹${categoryCalc.membershipDiscountInr.toLocaleString("en-IN")} = ₹${categoryCalc.totalSavedInr.toLocaleString("en-IN")}) cannot exceed Total Bill (₹${originalAmount.toLocaleString("en-IN")}).`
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

      const qualifiesForBadge = isQualifyingPurchase(
        originalAmount,
        tierConfig.minQualifyingPurchaseInr
      )
      const hasCardRoom = membership.currentStamps < effectiveBadgesRequired

      let badgeEarned = false
      let stampTransactionId: string | null = null
      let newStamps = membership.currentStamps
      let cardCompleted = false
      let mintedVouchers: (typeof rewardVouchers.$inferSelect)[] = []
      let statusMessage = ""

      if (qualifiesForBadge && hasCardRoom) {
        const previousStamps = membership.currentStamps
        const stampsDelta = 1
        newStamps = previousStamps + stampsDelta
        cardCompleted = newStamps >= effectiveBadgesRequired
        const transactionCode = buildTransactionCode()
        const completionRewardTitle = `${tierConfig.displayName} · ${tierConfig.rewardTitle}`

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
            invoiceNumber: billCode,
            rewardUnlockedTitleSnapshot: cardCompleted
              ? completionRewardTitle
              : null,
            idempotencyKey: params.idempotencyKey
              ? `bill-stamp:${params.idempotencyKey}`
              : null,
            issuedAt: now,
          })
          .returning()

        stampTransactionId = txnRow.id
        badgeEarned = true

        await tx
          .update(loyaltyMemberships)
          .set({
            currentStamps: newStamps,
            lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + 1`,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.id, membership.id))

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
                ? `Reward Unlocked: ${tierConfig.rewardTitle}!`
                : `Badge #${newStamps} Earned on ${billCode}`,
              preview: cardCompleted
                ? `All ${effectiveBadgesRequired} ${tierConfig.displayName} badges completed! Your reward is ready for your next bill.`
                : `Bill ₹${originalAmount.toLocaleString("en-IN")} earned 1 badge (${newStamps}/${effectiveBadgesRequired}). ${remaining} more qualifying ${remaining === 1 ? "purchase" : "purchases"} (min ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}) to unlock ${tierConfig.rewardTitle}.`,
              details: `${itemDesc} (₹${originalAmount.toLocaleString("en-IN")}) billed by ${params.staffName} (${billCode}). ${
                cardCompleted
                  ? `You completed all ${effectiveBadgesRequired} ${tierConfig.displayName} badges and unlocked ${tierConfig.rewardTitle}!`
                  : `Progress: ${newStamps}/${effectiveBadgesRequired} badges.`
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
          ? `Bill confirmed & Badge ${newStamps}/${effectiveBadgesRequired} issued — ${tierConfig.rewardTitle} is now unlocked!`
          : `Bill confirmed & +1 ${tierConfig.displayName} badge issued (${newStamps}/${effectiveBadgesRequired}).`
      } else if (!qualifiesForBadge) {
        statusMessage = `Bill recorded (₹${originalAmount.toLocaleString("en-IN")}). Minimum qualifying purchase for ${tierConfig.displayName} is ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}, so no badge was earned.`
      } else {
        // Card is already full (8/8) and customer chose not to redeem yet
        statusMessage = `Bill recorded (₹${originalAmount.toLocaleString("en-IN")}). Badge card is already full (${membership.currentStamps}/${effectiveBadgesRequired}) — existing reward remains available.`
      }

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
