import "server-only"

import crypto from "node:crypto"
import { and, desc, eq, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import {
  calculateRewardRedemption,
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  isQualifyingPurchase,
  normalizeTierCode,
} from "@/lib/membership-rules"
import { ATTACH_BUSINESS_ID, BUSINESS_PRESETS } from "@/constants/businesses"
import { computeBadgeExpiryDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import { badgeExpiryService } from "@/server/services/badge-expiry.service"
import {
  ensureMembershipTierDefaults,
  membershipService,
} from "@/server/services/membership.service"
import { storeSettingsService } from "@/server/services/store-settings.service"
import { isCustomerNotificationsEnabled } from "@/server/services/notification-preferences.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import type { MembershipRewardType } from "@/types/membership"

type DbInstance = ReturnType<typeof getDb>
type DbTransaction = Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

function formatTodayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function addDaysIso(startIso: string, days: number): string {
  const dt = new Date(`${startIso}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

function makeCodeSuffix(): string {
  const num = crypto.randomInt(1000, 9999)
  return `${num}`
}

export function buildTransactionCode(): string {
  const year = new Date().getUTCFullYear()
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase()
  return `TXN-${year}-${makeCodeSuffix()}${rand.slice(0, 2)}`
}

export function buildRedemptionCode(): string {
  const year = new Date().getUTCFullYear()
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase()
  return `RDM-${year}-${makeCodeSuffix()}${rand.slice(0, 2)}`
}

export function buildVoucherCode(
  rewardName: string,
  membershipCode: string,
  cycleNumber: number
): string {
  const letters = rewardName.replace(/[^A-Za-z]/g, "").toUpperCase()
  const prefix = (letters.slice(0, 4) || "RWRD").padEnd(4, "X")
  const memberDigits = membershipCode.replace(/[^0-9]/g, "").slice(-4) || "0000"
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase()
  return `VST-${prefix}-${memberDigits}-C${cycleNumber}-${rand}`
}

/**
 * Inside an active transaction (with membership locked), mints unique eligible vouchers
 * for every active reward whose threshold is met by `currentStamps`.
 * Uses `ON CONFLICT (customer_id, reward_id, cycle_number) DO NOTHING` so duplicate
 * vouchers are impossible even under concurrency.
 */
export async function mintEligibleVouchersInTx(
  tx: DbTransaction,
  params: {
    customer: typeof customerProfiles.$inferSelect
    membership: {
      id: string
      membershipCode: string
      tier?: string | null
      currentStamps: number
      currentCycleNumber: number
    }
    notifyCustomer: boolean
    createdNotificationIds?: string[]
    includeTierCompletionRewards?: boolean
  }
): Promise<(typeof rewardVouchers.$inferSelect)[]> {
  const tierCode = normalizeTierCode(params.membership.tier)
  const effectiveBizId = params.customer.businessId
  const tierMap = await ensureMembershipTierDefaults(tx, effectiveBizId)
  const tierConfig =
    tierMap.get(tierCode) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode]
  const includeTierRewards = params.includeTierCompletionRewards ?? true

  const activeRewards = await tx
    .select()
    .from(rewardDefinitions)
    .where(
      effectiveBizId
        ? and(
            eq(rewardDefinitions.businessId, effectiveBizId),
            eq(rewardDefinitions.status, "active")
          )
        : eq(rewardDefinitions.status, "active")
    )

  const eligibleDefs = activeRewards.filter((r) => {
    // Only evaluate general rewards (membershipTierCode IS NULL) or rewards belonging to this customer's tier
    if (r.membershipTierCode) {
      if (!includeTierRewards) return false
      if (r.membershipTierCode !== tierCode) return false
    }
    return params.membership.currentStamps >= r.requiredStamps
  })

  if (eligibleDefs.length === 0) return []

  const [prefs] = await tx
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.customerId, params.customer.id))
    .limit(1)

  const allowLoyaltyNotifs = isCustomerNotificationsEnabled(prefs)
  const todayIso = formatTodayIso()
  const newlyMinted: (typeof rewardVouchers.$inferSelect)[] = []

  for (const reward of eligibleDefs) {
    const isTierReward = reward.membershipTierCode === tierCode
    const voucherCode = buildVoucherCode(
      reward.name,
      params.membership.membershipCode,
      params.membership.currentCycleNumber
    )

    const inserted = await tx
      .insert(rewardVouchers)
      .values({
        ...(effectiveBizId ? { businessId: effectiveBizId } : {}),
        locationId: params.customer.locationId ?? null,
        voucherCode,
        rewardId: reward.id,
        customerId: params.customer.id,
        membershipId: params.membership.id,
        cycleNumber: params.membership.currentCycleNumber,
        rewardNameSnapshot: reward.name,
        rewardCategorySnapshot: reward.category,
        requiredStampsSnapshot: reward.requiredStamps,
        resetsLoyaltyCycleSnapshot: reward.resetsLoyaltyCycle,
        membershipTierSnapshot: tierCode,
        rewardTypeSnapshot: isTierReward ? tierConfig.rewardType : "catalogue",
        rewardPercentSnapshot:
          isTierReward &&
          tierConfig.rewardType === "percentage_discount" &&
          tierConfig.rewardPercent !== null
            ? tierConfig.rewardPercent.toFixed(2)
            : null,
        rewardMaxValueSnapshotInr:
          isTierReward &&
          tierConfig.rewardType === "free_purchase_cap" &&
          tierConfig.rewardMaxValueInr !== null
            ? tierConfig.rewardMaxValueInr.toFixed(2)
            : null,
        status: "eligible",
        issuedDate: todayIso,
        expiryDate: addDaysIso(todayIso, reward.validityDays),
      })
      .onConflictDoNothing({
        target: [
          rewardVouchers.customerId,
          rewardVouchers.rewardId,
          rewardVouchers.cycleNumber,
        ],
      })
      .returning()

    const voucher = inserted[0]
    if (!voucher) continue
    newlyMinted.push(voucher)

    if (params.notifyCustomer && allowLoyaltyNotifs) {
      const biz =
        effectiveBizId === ATTACH_BUSINESS_ID
          ? BUSINESS_PRESETS.ATTACH
          : BUSINESS_PRESETS.MANHAR
      const insertedNotif = await tx
        .insert(customerNotifications)
        .values({
          ...(effectiveBizId ? { businessId: effectiveBizId } : {}),
          customerId: params.customer.id,
          category: "loyalty_updates",
          categoryLabel: "Reward Unlocked",
          title: `New Reward Voucher Ready: ${reward.name}`,
          preview: `Use code ${voucher.voucherCode} at ${biz.displayName} before ${voucher.expiryDate}.`,
          details: `Congratulations! Reaching ${reward.requiredStamps} badges unlocked ${reward.name}. Present voucher code ${voucher.voucherCode} at the ${biz.name} billing counter to redeem.`,
          actionLabel: "View Voucher",
          actionHref: "/customer/rewards",
          isRead: false,
          dedupeKey: `voucher:${voucher.id}`,
        })
        .onConflictDoNothing({ target: customerNotifications.dedupeKey })
        .returning({ id: customerNotifications.id })
      if (insertedNotif[0]?.id && params.createdNotificationIds) {
        params.createdNotificationIds.push(insertedNotif[0].id)
      }
    }
  }

  return newlyMinted
}

export class LoyaltyServiceError extends Error {
  constructor(
    public readonly code:
      | "MEMBERSHIP_NOT_FOUND"
      | "CUSTOMER_NOT_FOUND"
      | "CARD_ALREADY_FULL"
      | "DUPLICATE_RECENT"
      | "NON_QUALIFYING_PURCHASE"
      | "INVALID_PURCHASE_AMOUNT"
      | "VOUCHER_NOT_FOUND"
      | "VOUCHER_ALREADY_REDEEMED"
      | "VOUCHER_EXPIRED",
    message: string
  ) {
    super(message)
  }
}

/**
 * Transactional loyalty engine backed by Neon PostgreSQL with `FOR UPDATE` row locks.
 */
export const loyaltyTransactionService = {
  async issueStampAtomic(params: {
    businessId?: string
    customerOrMembershipId: string
    staffName: string
    staffRole: "admin" | "manager" | "staff"
    staffUserId?: string
    purchaseAmountInr?: number
    purchaseNote?: string
    invoiceNumber?: string
    source?: "qr_scan" | "manual_lookup" | "birthday_bonus" | "adjustment"
    idempotencyKey?: string
    bypassDuplicateCooldown?: boolean
  }) {
    const db = getDb()
    const createdNotificationIds: string[] = []
    const txResult = await db.transaction(async (tx) => {
      // 1. Idempotency check (safe retries never double-stamp)
      if (params.idempotencyKey) {
        const [existingByKey] = await tx
          .select()
          .from(stampTransactions)
          .where(eq(stampTransactions.idempotencyKey, params.idempotencyKey))
          .limit(1)
        if (existingByKey) {
          return {
            transaction: existingByKey,
            cardCompleted: existingByKey.status === "card_completed",
            mintedVouchers: [] as (typeof rewardVouchers.$inferSelect)[],
            idempotentReplay: true,
          }
        }
      }

      // 2. Locate & row-lock membership (accepts either customerProfile UUID or VST-XXXX code)
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          params.customerOrMembershipId.trim()
        )

      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(
          params.businessId
            ? and(
                eq(loyaltyMemberships.businessId, params.businessId),
                isUuid
                  ? eq(loyaltyMemberships.customerId, params.customerOrMembershipId.trim())
                  : eq(
                      loyaltyMemberships.membershipCode,
                      params.customerOrMembershipId.trim().toUpperCase()
                    )
              )
            : isUuid
              ? eq(loyaltyMemberships.customerId, params.customerOrMembershipId.trim())
              : eq(
                  loyaltyMemberships.membershipCode,
                  params.customerOrMembershipId.trim().toUpperCase()
                )
        )
        .for("update")

      if (!membership) {
        throw new LoyaltyServiceError(
          "MEMBERSHIP_NOT_FOUND",
          "Unknown customer membership ID. Badges cannot be issued to unregistered accounts."
        )
      }

      const [customer] = await tx
        .select()
        .from(customerProfiles)
        .where(
          params.businessId
            ? and(
                eq(customerProfiles.id, membership.customerId),
                eq(customerProfiles.businessId, params.businessId)
              )
            : eq(customerProfiles.id, membership.customerId)
        )
        .for("update")

      if (!customer || customer.isArchived || customer.approvalStatus !== "APPROVED") {
        throw new LoyaltyServiceError(
          "CUSTOMER_NOT_FOUND",
          "Customer profile not found, archived, or pending Admin approval."
        )
      }

      // 3. Load authoritative business-scoped store configuration
      const settings = await storeSettingsService.getStoreSettings(
        tx,
        customer.businessId
      )
      const cooldownSeconds = settings.duplicateStampCooldownSeconds
      const configuredStampsPerCard = settings.stampsPerCard
      const configuredStampsPerPurchase = settings.stampsPerPurchase
      const storeTimezone = settings.storeTimezone || DEFAULT_STORE_TIMEZONE
      const now = new Date()

      // 3b. Resolve customer's assigned membership tier configuration (never auto-upgrades)
      const tierCode = normalizeTierCode(membership.tier)
      const tierConfig = await membershipService.getTierConfig(
        tierCode,
        tx,
        customer.businessId
      )
      const effectiveBadgesRequired = configuredStampsPerCard
      const completionRewardTitle = `${tierConfig.displayName} · ${tierConfig.rewardTitle}`

      // 3c. Enforce strict qualifying purchase amount (> threshold) for counter purchases
      const source = params.source ?? "qr_scan"
      if (source === "qr_scan" || source === "manual_lookup") {
        if (
          typeof params.purchaseAmountInr !== "number" ||
          !Number.isFinite(params.purchaseAmountInr) ||
          params.purchaseAmountInr <= 0
        ) {
          throw new LoyaltyServiceError(
            "NON_QUALIFYING_PURCHASE",
            `Enter a valid purchase amount. ${tierConfig.displayName} members must spend at least ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")} to earn a badge.`
          )
        }
        if (
          !isQualifyingPurchase(
            params.purchaseAmountInr,
            tierConfig.minQualifyingPurchaseInr
          )
        ) {
          throw new LoyaltyServiceError(
            "NON_QUALIFYING_PURCHASE",
            `Purchase amount ₹${params.purchaseAmountInr.toLocaleString("en-IN")} does not qualify for a ${tierConfig.displayName} badge. Minimum qualifying purchase is ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}.`
          )
        }
      }

      // 3d. Enforce individual 1-calendar-year badge expiry under row lock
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

      // 4. Enforce badge cap
      if (activeCurrentStamps >= effectiveBadgesRequired) {
        throw new LoyaltyServiceError(
          "CARD_ALREADY_FULL",
          `${customer.fullName} already has ${activeCurrentStamps}/${effectiveBadgesRequired} badges and unlocked ${completionRewardTitle}. Redeem their voucher in Admin Rewards to start a new cycle.`
        )
      }

      // 5. Enforce duplicate cooldown under row lock (prevents concurrent double-stamps!)
      if (!params.bypassDuplicateCooldown && cooldownSeconds > 0) {
        const [latestTxn] = await tx
          .select()
          .from(stampTransactions)
          .where(
            and(
              eq(stampTransactions.customerId, customer.id),
              eq(stampTransactions.source, source)
            )
          )
          .orderBy(desc(stampTransactions.issuedAt))
          .limit(1)

        if (latestTxn && latestTxn.status !== "rejected") {
          const elapsedSec = Math.floor(
            (Date.now() - new Date(latestTxn.issuedAt).getTime()) / 1000
          )
          if (elapsedSec >= 0 && elapsedSec < cooldownSeconds) {
            const waitRemaining = cooldownSeconds - elapsedSec
            throw new LoyaltyServiceError(
              "DUPLICATE_RECENT",
              `A badge was already issued to ${customer.fullName} ${elapsedSec}s ago (${latestTxn.transactionCode}). Wait ${waitRemaining}s to prevent accidental duplicate issuance.`
            )
          }
        }
      }

      const previousStamps = activeCurrentStamps
      // Award configured stamps per qualifying purchase (capped at stampsPerCard)
      const stampsDelta = Math.min(
        configuredStampsPerPurchase,
        Math.max(0, effectiveBadgesRequired - previousStamps)
      )
      const newStamps = previousStamps + stampsDelta
      const cardCompleted = newStamps >= effectiveBadgesRequired
      const transactionCode = buildTransactionCode()
      const badgeExpiryDateIso = computeBadgeExpiryDateIso(now, storeTimezone)
      const invoiceNumber =
        params.invoiceNumber?.trim() ||
        `INV-${new Date().getUTCFullYear().toString().slice(-2)}-${transactionCode.slice(-4)}`
      const note = params.purchaseNote?.trim() || "Flagship Boutique Purchase"

      // 6. Append immutable stamp/badge transaction with frozen tier & threshold snapshot
      const [transactionRow] = await tx
        .insert(stampTransactions)
        .values({
          businessId: customer.businessId,
          locationId: customer.locationId,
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
          source,
          status: cardCompleted ? "card_completed" : "completed",
          staffUserId: params.staffUserId ?? null,
          staffNameSnapshot: params.staffName,
          staffRoleSnapshot: params.staffRole,
          purchaseAmountInr:
            typeof params.purchaseAmountInr === "number"
              ? params.purchaseAmountInr.toFixed(2)
              : null,
          purchaseNote: note,
          invoiceNumber,
          rewardUnlockedTitleSnapshot: cardCompleted
            ? completionRewardTitle
            : null,
          idempotencyKey: params.idempotencyKey ?? null,
          issuedAt: now,
          expiryDate: badgeExpiryDateIso,
        })
        .returning()

      // 7. Update membership & customer counters (tier is NEVER auto-modified)
      await tx
        .update(loyaltyMemberships)
        .set({
          currentStamps: newStamps,
          stampsPerCard: effectiveBadgesRequired,
          lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + ${stampsDelta}`,
          updatedAt: new Date(),
        })
        .where(eq(loyaltyMemberships.id, membership.id))

      await tx
        .update(customerProfiles)
        .set({
          totalVisits: sql`${customerProfiles.totalVisits} + 1`,
          lastVisitDate: formatTodayIso(),
          status: customer.status === "inactive" ? "active" : customer.status,
          updatedAt: new Date(),
        })
        .where(eq(customerProfiles.id, customer.id))

      // 8. Mint unique eligible vouchers for newly reached thresholds (tier-aware)
      const mintedVouchers = await mintEligibleVouchersInTx(tx, {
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

      // 9. Notify customer of badge update (respecting loyalty_updates preference)
      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customer.id))
        .limit(1)

      if (isCustomerNotificationsEnabled(prefs)) {
        const biz =
          customer.businessId === ATTACH_BUSINESS_ID
            ? BUSINESS_PRESETS.ATTACH
            : BUSINESS_PRESETS.MANHAR
        const remaining = Math.max(0, effectiveBadgesRequired - newStamps)
        const insertedStampNotif = await tx
          .insert(customerNotifications)
          .values({
            businessId: customer.businessId,
            customerId: customer.id,
            category: "loyalty_updates",
            categoryLabel: "Loyalty Update",
            title: cardCompleted
              ? `Reward Unlocked: ${completionRewardTitle}!`
              : `Badge #${newStamps} Added to Your ${tierConfig.displayName} Card`,
            preview: cardCompleted
              ? `You completed all ${effectiveBadgesRequired} ${tierConfig.displayName} badges at ${biz.displayName}!`
              : `You now have ${newStamps}/${effectiveBadgesRequired} badges — ${remaining} more qualifying ${
                  remaining === 1 ? "purchase" : "purchases"
                } (min ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}) to unlock ${tierConfig.rewardTitle}.`,
            details: `${note}${
              typeof params.purchaseAmountInr === "number" &&
              params.purchaseAmountInr > 0
                ? ` (₹${params.purchaseAmountInr.toLocaleString("en-IN")})`
                : ""
            } was credited by ${params.staffName} (${transactionCode}). ${
              cardCompleted
                ? `Your ${effectiveBadgesRequired}-badge ${tierConfig.displayName} card is complete and ${tierConfig.rewardTitle} is now unlocked!`
                : `Collect ${remaining} more ${
                    remaining === 1 ? "badge" : "badges"
                  } to complete your ${tierConfig.displayName} card.`
            }`,
            actionLabel: cardCompleted
              ? "View Unlocked Reward"
              : "Open Loyalty Card",
            actionHref: cardCompleted ? "/customer/rewards" : "/customer/card",
            isRead: false,
            dedupeKey: `stamp:${transactionRow.id}`,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
          .returning({ id: customerNotifications.id })
        if (insertedStampNotif[0]?.id) {
          createdNotificationIds.push(insertedStampNotif[0].id)
        }
      }

      return {
        transaction: transactionRow,
        cardCompleted,
        mintedVouchers,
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

  async redeemVoucherAtomic(params: {
    businessId?: string
    voucherCode: string
    staffName: string
    staffRole: "admin" | "manager" | "staff"
    staffUserId?: string
    originalPurchaseAmountInr?: number
    notes?: string
  }) {
    const db = getDb()
    const normalizedCode = params.voucherCode.trim().toUpperCase()
    const createdNotificationIds: string[] = []

    const txResult = await db.transaction(async (tx) => {
      const [voucher] = await tx
        .select()
        .from(rewardVouchers)
        .where(
          params.businessId
            ? and(
                eq(rewardVouchers.voucherCode, normalizedCode),
                eq(rewardVouchers.businessId, params.businessId)
              )
            : eq(rewardVouchers.voucherCode, normalizedCode)
        )
        .for("update")

      if (!voucher) {
        throw new LoyaltyServiceError(
          "VOUCHER_NOT_FOUND",
          `Voucher code "${normalizedCode}" was not found.`
        )
      }

      if (voucher.status === "redeemed") {
        throw new LoyaltyServiceError(
          "VOUCHER_ALREADY_REDEEMED",
          `Voucher ${voucher.voucherCode} has already been redeemed and cannot be reused.`
        )
      }

      const todayIso = formatTodayIso()
      if (voucher.status === "expired" || voucher.expiryDate < todayIso) {
        if (voucher.status !== "expired") {
          await tx
            .update(rewardVouchers)
            .set({ status: "expired", updatedAt: new Date() })
            .where(eq(rewardVouchers.id, voucher.id))
        }
        throw new LoyaltyServiceError(
          "VOUCHER_EXPIRED",
          `Voucher ${voucher.voucherCode} expired on ${voucher.expiryDate} and can no longer be redeemed.`
        )
      }

      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.id, voucher.membershipId))
        .for("update")

      const [customer] = await tx
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, voucher.customerId))
        .for("update")

      if (!membership || !customer) {
        throw new LoyaltyServiceError(
          "CUSTOMER_NOT_FOUND",
          "Associated customer profile could not be found."
        )
      }

      const rewardType = (voucher.rewardTypeSnapshot ?? "catalogue") as
        | MembershipRewardType
        | "catalogue"
      const requiresPurchaseAmount =
        rewardType === "percentage_discount" ||
        rewardType === "free_purchase_cap"

      if (requiresPurchaseAmount) {
        if (
          typeof params.originalPurchaseAmountInr !== "number" ||
          !Number.isFinite(params.originalPurchaseAmountInr) ||
          params.originalPurchaseAmountInr <= 0
        ) {
          throw new LoyaltyServiceError(
            "INVALID_PURCHASE_AMOUNT",
            "Enter the customer's original purchase amount in ₹ (greater than ₹0) to calculate the reward discount and final payable amount."
          )
        }
      }

      const hasPurchaseAmount =
        typeof params.originalPurchaseAmountInr === "number" &&
        Number.isFinite(params.originalPurchaseAmountInr) &&
        params.originalPurchaseAmountInr >= 0

      const calc = hasPurchaseAmount
        ? calculateRewardRedemption({
            originalPurchaseAmountInr: params.originalPurchaseAmountInr!,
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
        : null

      const tierConfig = await membershipService.getTierConfig(
        membership.tier,
        tx,
        customer.businessId
      )

      const shouldResetCycle =
        voucher.resetsLoyaltyCycleSnapshot ||
        voucher.requiredStampsSnapshot >= membership.stampsPerCard

      const now = new Date()
      const redemptionCode = buildRedemptionCode()

      const [updatedVoucher] = await tx
        .update(rewardVouchers)
        .set({
          status: "redeemed",
          redeemedAt: now,
          updatedAt: now,
        })
        .where(eq(rewardVouchers.id, voucher.id))
        .returning()

      const [redemption] = await tx
        .insert(rewardRedemptions)
        .values({
          businessId: customer.businessId,
          locationId: customer.locationId,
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
            voucher.membershipTierSnapshot ?? normalizeTierCode(membership.tier),
          rewardTypeSnapshot: rewardType,
          originalPurchaseAmountInr: calc
            ? calc.originalPurchaseAmountInr.toFixed(2)
            : null,
          discountOrRewardValueInr: calc
            ? calc.discountOrRewardValueInr.toFixed(2)
            : null,
          finalPayableAmountInr: calc
            ? calc.finalPayableAmountInr.toFixed(2)
            : null,
          staffUserId: params.staffUserId ?? null,
          staffNameSnapshot: params.staffName,
          staffRoleSnapshot: params.staffRole,
          notes: params.notes?.trim() || null,
          redeemedAt: now,
        })
        .returning()

      await tx
        .update(loyaltyMemberships)
        .set({
          currentStamps: shouldResetCycle ? 0 : membership.currentStamps,
          stampsPerCard: shouldResetCycle
            ? tierConfig.badgesRequired
            : membership.stampsPerCard,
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
          lastVisitDate: todayIso,
          updatedAt: now,
        })
        .where(eq(customerProfiles.id, customer.id))

      // Notify customer in-app
      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customer.id))
        .limit(1)

      if (isCustomerNotificationsEnabled(prefs)) {
        const biz =
          customer.businessId === ATTACH_BUSINESS_ID
            ? BUSINESS_PRESETS.ATTACH
            : BUSINESS_PRESETS.MANHAR
        const calcSummary = calc
          ? ` Bill ₹${calc.originalPurchaseAmountInr.toLocaleString("en-IN")} · Reward applied ₹${calc.discountOrRewardValueInr.toLocaleString("en-IN")} · Final paid ₹${calc.finalPayableAmountInr.toLocaleString("en-IN")}.`
          : ""
        const insertedRedeemNotif = await tx
          .insert(customerNotifications)
          .values({
            businessId: customer.businessId,
            customerId: customer.id,
            category: "loyalty_updates",
            categoryLabel: "Reward Redeemed",
            title: `Reward Redeemed: ${voucher.rewardNameSnapshot}`,
            preview: shouldResetCycle
              ? `Voucher ${voucher.voucherCode} redeemed! A fresh ${tierConfig.badgesRequired}-badge cycle has started.`
              : `Voucher ${voucher.voucherCode} was redeemed at ${biz.displayName}.`,
            details: `Thank you for redeeming ${voucher.rewardNameSnapshot} (${voucher.voucherCode}) with ${params.staffName} (${redemptionCode}).${calcSummary}${
              shouldResetCycle
                ? ` Your completed badge cycle has been reset to 0/${tierConfig.badgesRequired} while all historical visits and redemptions remain preserved.`
                : ""
            }`,
            actionLabel: shouldResetCycle ? "View Fresh Card" : "View History",
            actionHref: shouldResetCycle ? "/customer/card" : "/customer/rewards",
            isRead: false,
            dedupeKey: `redemption:${redemption.id}`,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
          .returning({ id: customerNotifications.id })
        if (insertedRedeemNotif[0]?.id) {
          createdNotificationIds.push(insertedRedeemNotif[0].id)
        }
      }

      return {
        redemption,
        voucher: updatedVoucher,
        customer,
        membership,
        cycleResetApplied: shouldResetCycle,
        calculation: calc,
      }
    })

    if (createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        createdNotificationIds
      )
    }

    return txResult
  },

  async evaluateActiveRewardForAllPatrons(rewardId: string) {
    const db = getDb()
    const [reward] = await db
      .select()
      .from(rewardDefinitions)
      .where(eq(rewardDefinitions.id, rewardId))
      .limit(1)

    if (!reward || reward.status !== "active") return 0

    const memberships = await db.query.loyaltyMemberships.findMany({
      with: { customer: true },
    })

    let mintedCount = 0
    for (const m of memberships) {
      if (!m.customer || m.customer.isArchived) continue
      if (m.currentStamps < reward.requiredStamps) continue
      const minted = await db.transaction((tx) =>
        mintEligibleVouchersInTx(tx, {
          customer: m.customer,
          membership: {
            id: m.id,
            membershipCode: m.membershipCode,
            tier: m.tier,
            currentStamps: m.currentStamps,
            currentCycleNumber: m.currentCycleNumber,
          },
          notifyCustomer: false,
        })
      )
      mintedCount += minted.length
    }
    return mintedCount
  },
}
