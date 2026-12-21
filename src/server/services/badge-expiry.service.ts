import "server-only"

import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { getDb } from "@/db"
import {
  loyaltyMemberships,
  stampTransactions,
  storeBills,
  storeSettings,
} from "@/db/schema"
import {
  partitionCurrentCycleBadges,
  toStoreCalendarDateIso,
} from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import { toTimeLabel } from "@/server/mappers"
import type { BadgeBillSummary } from "@/types/loyalty"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx =
  | DbInstance
  | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

/**
 * Converts a real persisted `store_bills` row into the exact customer/admin
 * Badge Bill Summary DTO. Never invents or fabricates missing bill values.
 */
export function mapStoreBillToBadgeSummary(
  bill: typeof storeBills.$inferSelect,
  timeZone: string = DEFAULT_STORE_TIMEZONE
): BadgeBillSummary {
  const originalAmount = Number(bill.originalAmountInr)
  const storedRegular = Number(bill.regularItemsAmountInr ?? 0)
  const storedOffer = Number(bill.offerItemsAmountInr ?? 0)
  const hasCategoryBreakdown = storedRegular > 0 || storedOffer > 0
  const totalSaved = Number(bill.discountAmountInr ?? 0)

  return {
    billId: bill.id,
    billCode: bill.manualBillNumber || bill.billCode,
    purchaseDate: toStoreCalendarDateIso(bill.billedAt, timeZone),
    purchaseTime: toTimeLabel(bill.billedAt),
    regularItemsAmountInr: hasCategoryBreakdown ? storedRegular : originalAmount,
    manharOfferDiscountInr: Number(bill.manharOfferDiscountInr ?? 0),
    offerItemsAmountInr: hasCategoryBreakdown ? storedOffer : 0,
    offerItemDiscountInr: Number(bill.offerItemDiscountInr ?? 0),
    membershipDiscountInr: Number(bill.manharMemberDiscountInr ?? 0),
    totalBillInr: originalAmount,
    totalSavedInr: totalSaved,
    finalPayableAmountInr: Number(bill.finalPayableAmountInr),
    membershipTier: bill.membershipTierSnapshot,
    birthdayBenefitAmountInr: Number(bill.birthdayBenefitAmountInr ?? 0),
  }
}

/**
 * Builds a customer-scoped lookup from a `stamp_transactions` record to its
 * associated `store_bills` record. Enforces `bill.customerId === customerId`
 * so one customer can never access another customer's bill.
 */
export function createCustomerBillLookup(
  customerId: string,
  bills: (typeof storeBills.$inferSelect)[],
  timeZone: string = DEFAULT_STORE_TIMEZONE
): {
  findForStamp: (
    stamp: Pick<typeof stampTransactions.$inferSelect, "id" | "invoiceNumber">
  ) => BadgeBillSummary | null
} {
  const byStampId = new Map<string, typeof storeBills.$inferSelect>()
  const byBillCode = new Map<string, typeof storeBills.$inferSelect>()

  for (const bill of bills) {
    if (bill.customerId !== customerId) continue
    if (bill.stampTransactionId && !byStampId.has(bill.stampTransactionId)) {
      byStampId.set(bill.stampTransactionId, bill)
    }
    if (bill.billCode && !byBillCode.has(bill.billCode.toUpperCase())) {
      byBillCode.set(bill.billCode.toUpperCase(), bill)
    }
    if (
      bill.manualBillNumber &&
      !byBillCode.has(bill.manualBillNumber.trim().toUpperCase())
    ) {
      byBillCode.set(bill.manualBillNumber.trim().toUpperCase(), bill)
    }
  }

  return {
    findForStamp(stamp) {
      const direct = byStampId.get(stamp.id)
      if (direct) return mapStoreBillToBadgeSummary(direct, timeZone)
      if (stamp.invoiceNumber) {
        const byCode = byBillCode.get(stamp.invoiceNumber.trim().toUpperCase())
        if (byCode) return mapStoreBillToBadgeSummary(byCode, timeZone)
      }
      return null
    },
  }
}

export interface ActiveBadgeSyncResult {
  activeStamps: number
  expiredStampsCount: number
  stampsPerCard: number
  currentCycleNumber: number
  hasCycleStampRecords: boolean
  activeBadges: ReturnType<
    typeof partitionCurrentCycleBadges<typeof stampTransactions.$inferSelect>
  >["activeBadges"]
  expiredBadges: ReturnType<
    typeof partitionCurrentCycleBadges<typeof stampTransactions.$inferSelect>
  >["expiredBadges"]
  syncedToDb: boolean
}

export const badgeExpiryService = {
  /**
   * Computes individual 1-calendar-year badge validity for all stamps in the
   * customer's current loyalty cycle (`Asia/Kolkata` timezone) and synchronizes
   * `loyalty_memberships.current_stamps` when expired badges reduce active progress.
   *
   * Never deletes historical stamp, bill, or redemption records.
   */
  async computeAndSyncActiveStampsForCustomer(params: {
    customerId: string
    membership: {
      id: string
      currentStamps: number
      stampsPerCard: number
      currentCycleNumber: number
    }
    now?: Date
    timeZone?: string
    dbOrTx?: DbOrTx
  }): Promise<ActiveBadgeSyncResult> {
    const db = params.dbOrTx ?? getDb()
    const now = params.now ?? new Date()

    let tz = params.timeZone
    if (!tz) {
      const [settings] = await db
        .select({ storeTimezone: storeSettings.storeTimezone })
        .from(storeSettings)
        .where(eq(storeSettings.storeKey, "vastra_flagship"))
        .limit(1)
      tz = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE
    }

    const cycleStamps = await db
      .select()
      .from(stampTransactions)
      .where(
        and(
          eq(stampTransactions.customerId, params.customerId),
          eq(stampTransactions.cycleNumber, params.membership.currentCycleNumber),
          ne(stampTransactions.status, "rejected")
        )
      )
      .orderBy(asc(stampTransactions.issuedAt))

    const evaluated = partitionCurrentCycleBadges({
      stamps: cycleStamps,
      currentCycleNumber: params.membership.currentCycleNumber,
      stampsPerCard: params.membership.stampsPerCard || 8,
      now,
      timeZone: tz,
    })

    const effectiveCardLimit = Math.max(1, params.membership.stampsPerCard || 8)
    const hasCycleStampRecords = cycleStamps.length > 0
    const activeStamps = hasCycleStampRecords
      ? evaluated.activeCount
      : Math.min(effectiveCardLimit, Math.max(0, params.membership.currentStamps))

    let syncedToDb = false
    if (
      (hasCycleStampRecords && params.membership.currentStamps !== activeStamps) ||
      params.membership.currentStamps > effectiveCardLimit
    ) {
      await db
        .update(loyaltyMemberships)
        .set({
          currentStamps: activeStamps,
          stampsPerCard: effectiveCardLimit,
          updatedAt: now,
        })
        .where(eq(loyaltyMemberships.id, params.membership.id))
      syncedToDb = true
    }

    return {
      activeStamps,
      expiredStampsCount: evaluated.expiredCount,
      stampsPerCard: params.membership.stampsPerCard || 8,
      currentCycleNumber: params.membership.currentCycleNumber,
      hasCycleStampRecords,
      activeBadges: evaluated.activeBadges,
      expiredBadges: evaluated.expiredBadges,
      syncedToDb,
    }
  },

  /**
   * Computes the authoritative count of active, non-expired qualifying regular
   * purchase badges in the customer's current loyalty cycle for upgrade
   * eligibility.
   *
   * Strictly excludes:
   * - Expired badges (Asia/Kolkata calendar-date expiry)
   * - Exchange purchases (even if manually seeded with a bill link)
   * - 9th-purchase reward redemptions
   * - Non-purchase bonus stamps (`birthday_bonus`)
   */
  async computeActiveQualifyingRegularBadgesForUpgrade(params: {
    customerId: string
    membership: {
      id: string
      currentStamps: number
      stampsPerCard: number
      currentCycleNumber: number
    }
    now?: Date
    timeZone?: string
    dbOrTx?: DbOrTx
  }): Promise<number> {
    const db = params.dbOrTx ?? getDb()
    const sync = await badgeExpiryService.computeAndSyncActiveStampsForCustomer(
      params
    )
    if (!sync.hasCycleStampRecords) {
      return sync.activeStamps
    }

    const activeStampRows = sync.activeBadges.map((b) => b.item)
    if (activeStampRows.length === 0) return 0

    const stampIds = Array.from(new Set(activeStampRows.map((s) => s.id)))
    const linkedBills = await db
      .select({
        stampTransactionId: storeBills.stampTransactionId,
        isExchangePurchase: storeBills.isExchangePurchase,
        rewardRedemptionId: storeBills.rewardRedemptionId,
      })
      .from(storeBills)
      .where(
        and(
          eq(storeBills.customerId, params.customerId),
          inArray(storeBills.stampTransactionId, stampIds)
        )
      )

    const excludedStampIds = new Set<string>()
    for (const bill of linkedBills) {
      if (
        bill.stampTransactionId &&
        (bill.isExchangePurchase || bill.rewardRedemptionId !== null)
      ) {
        excludedStampIds.add(bill.stampTransactionId)
      }
    }

    let qualifyingCount = 0
    for (const entry of sync.activeBadges) {
      if (entry.item.source === "birthday_bonus") continue
      if (excludedStampIds.has(entry.item.id)) continue
      qualifyingCount += 1
    }

    return Math.min(sync.stampsPerCard, qualifyingCount)
  },
}
