import "server-only"

import { and, eq, isNotNull, ne, or, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  stampTransactions,
  storeBills,
  storeSettings,
} from "@/db/schema"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import {
  evaluateMembershipInactivity,
  type MembershipInactivityEvaluation,
} from "@/lib/membership-inactivity"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx =
  | DbInstance
  | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

const SWEEP_COOLDOWN_MS = 5 * 60_000
let lastSweepAtMs = 0

export interface MembershipActivitySyncResult {
  membershipStatus: "active" | "inactive" | "suspended" | "archived"
  isMembershipActive: boolean
  wasTransitionedToInactive: boolean
  lastQualifyingActivityAt: Date | null
  inactivatedAt: Date | null
  evaluation: MembershipInactivityEvaluation
}

/**
 * Computes the authoritative last qualifying store/membership activity timestamp from
 * server-side transaction tables (never affected by customer app opens or logins):
 *   MAX(qualifying store_bills, non-rejected stamp_transactions,
 *       membership_tier_assignments, loyalty_memberships.last_qualifying_activity_at,
 *       loyalty_memberships.tier_assigned_at, loyalty_memberships.created_at)
 */
export async function resolveAuthoritativeLastActivityAt(
  customerId: string,
  membership: {
    lastQualifyingActivityAt: Date | null
    tierAssignedAt: Date | null
    createdAt: Date
  },
  dbOrTx?: DbOrTx
): Promise<Date> {
  const db = dbOrTx ?? getDb()

  const [billMaxRows, stampMaxRows, assignMaxRows] = await Promise.all([
    db
      .select({
        latest: sql<string | null>`MAX(${storeBills.billedAt})`,
      })
      .from(storeBills)
      .where(
        and(
          eq(storeBills.customerId, customerId),
          or(
            eq(storeBills.badgeEarned, true),
            isNotNull(storeBills.rewardRedemptionId)
          )
        )
      ),
    db
      .select({
        latest: sql<string | null>`MAX(${stampTransactions.issuedAt})`,
      })
      .from(stampTransactions)
      .where(
        and(
          eq(stampTransactions.customerId, customerId),
          ne(stampTransactions.status, "rejected")
        )
      ),
    db
      .select({
        latest: sql<string | null>`MAX(${membershipTierAssignments.assignedAt})`,
      })
      .from(membershipTierAssignments)
      .where(eq(membershipTierAssignments.customerId, customerId)),
  ])

  const candidates: Date[] = [new Date(membership.createdAt)]
  if (membership.tierAssignedAt) {
    candidates.push(new Date(membership.tierAssignedAt))
  }
  if (membership.lastQualifyingActivityAt) {
    candidates.push(new Date(membership.lastQualifyingActivityAt))
  }
  const billLatest = billMaxRows[0]?.latest
  if (billLatest) candidates.push(new Date(billLatest))
  const stampLatest = stampMaxRows[0]?.latest
  if (stampLatest) candidates.push(new Date(stampLatest))
  const assignLatest = assignMaxRows[0]?.latest
  if (assignLatest) candidates.push(new Date(assignLatest))

  let latest = candidates[0]
  for (const dt of candidates) {
    if (!Number.isNaN(dt.getTime()) && dt.getTime() > latest.getTime()) {
      latest = dt
    }
  }
  return latest
}

export const membershipInactivityService = {
  /**
   * Automatically evaluates and persists 6-calendar-month inactivity for a single
   * customer membership using authoritative Neon transaction timestamps.
   * Preserves all historical records, tier snapshots, bills, and payments.
   */
  async evaluateAndSyncForCustomer(params: {
    customerId: string
    now?: Date
    timeZone?: string
    dbOrTx?: DbOrTx
  }): Promise<MembershipActivitySyncResult | null> {
    const db = params.dbOrTx ?? getDb()
    const now = params.now ?? new Date()

    const [membership] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, params.customerId))
      .limit(1)

    if (!membership) return null

    let tz = params.timeZone
    if (!tz) {
      const [settings] = await db
        .select({ storeTimezone: storeSettings.storeTimezone })
        .from(storeSettings)
        .where(eq(storeSettings.storeKey, "vastra_flagship"))
        .limit(1)
      tz = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE
    }

    const lastActivityAt = await resolveAuthoritativeLastActivityAt(
      params.customerId,
      membership,
      db
    )

    const evaluation = evaluateMembershipInactivity({
      lastQualifyingActivityAt: lastActivityAt,
      now,
      timeZone: tz,
    })

    let status = membership.status
    let inactivatedAt = membership.inactivatedAt
    let wasTransitionedToInactive = false

    if (status === "active" && evaluation.isInactiveByPolicy) {
      status = "inactive"
      inactivatedAt = now
      wasTransitionedToInactive = true

      await db
        .update(loyaltyMemberships)
        .set({
          status: "inactive",
          lastQualifyingActivityAt: lastActivityAt,
          inactivatedAt: now,
          updatedAt: now,
        })
        .where(eq(loyaltyMemberships.id, membership.id))

      await db
        .update(customerProfiles)
        .set({
          status: "inactive",
          updatedAt: now,
        })
        .where(eq(customerProfiles.id, params.customerId))
    } else if (
      !membership.lastQualifyingActivityAt ||
      Math.abs(
        membership.lastQualifyingActivityAt.getTime() - lastActivityAt.getTime()
      ) > 1000
    ) {
      // Keep cached lastQualifyingActivityAt accurate without changing status
      await db
        .update(loyaltyMemberships)
        .set({
          lastQualifyingActivityAt: lastActivityAt,
        })
        .where(eq(loyaltyMemberships.id, membership.id))
    }

    return {
      membershipStatus: status,
      isMembershipActive: status === "active",
      wasTransitionedToInactive,
      lastQualifyingActivityAt: lastActivityAt,
      inactivatedAt: inactivatedAt ?? null,
      evaluation,
    }
  },

  /**
   * Batch automatic inactivity sweep across active memberships that have not
   * had recent activity. Throttled to avoid repeated full-table N+1 sweeps on
   * hot customer-list endpoints.
   */
  async sweepInactiveMemberships(
    now: Date = new Date(),
    options?: { force?: boolean }
  ): Promise<{
    checked: number
    inactivated: number
  }> {
    const nowMs = now.getTime()
    if (!options?.force && nowMs - lastSweepAtMs < SWEEP_COOLDOWN_MS) {
      return { checked: 0, inactivated: 0 }
    }
    lastSweepAtMs = nowMs

    const db = getDb()
    const [settings] = await db
      .select({ storeTimezone: storeSettings.storeTimezone })
      .from(storeSettings)
      .where(eq(storeSettings.storeKey, "vastra_flagship"))
      .limit(1)
    const tz = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE

    const activeMemberships = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.status, "active"))

    // Fast skip: memberships with recorded activity within the last 160 days cannot
    // possibly breach the 6-calendar-month inactivity window.
    const cutoffHintMs = nowMs - 160 * 24 * 60 * 60 * 1000
    const candidates = activeMemberships.filter((mem) => {
      const refDate =
        mem.lastQualifyingActivityAt ?? mem.tierAssignedAt ?? mem.createdAt
      return new Date(refDate).getTime() <= cutoffHintMs
    })

    let inactivated = 0
    for (const mem of candidates) {
      const res = await this.evaluateAndSyncForCustomer({
        customerId: mem.customerId,
        now,
        timeZone: tz,
        dbOrTx: db,
      })
      if (res?.wasTransitionedToInactive) {
        inactivated += 1
      }
    }

    return { checked: candidates.length, inactivated }
  },
}
