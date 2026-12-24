import "server-only"

import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import {
  customerProfiles,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
} from "@/db/schema"
import {
  dbRewardCategoryToUi,
  dbTierToUi,
  resolveLocationShortNameById,
  toIsoDate,
  toRelativeTimestamp,
} from "@/server/mappers"
import type {
  ChartGranularity,
  CustomDateRange,
  CustomerInsightItem,
  DashboardActivityItem,
  DashboardDataset,
  DateRangePreset,
  OperationalAreaBreakdown,
  TopRewardMetric,
  VisitTrendPoint,
} from "@/types/dashboard"

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

function resolveWindow(
  preset: DateRangePreset,
  customRange?: CustomDateRange
): { start: Date; end: Date; prevStart: Date; periodLabel: string; comparisonLabel: string } {
  const now = new Date()
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  )

  if (preset === "custom" && customRange?.from && customRange?.to) {
    const start = new Date(`${customRange.from}T00:00:00Z`)
    const customEnd = new Date(`${customRange.to}T23:59:59.999Z`)
    const spanMs = Math.max(24 * 60 * 60 * 1000, customEnd.getTime() - start.getTime())
    const prevStart = new Date(start.getTime() - spanMs)
    return {
      start,
      end: customEnd,
      prevStart,
      periodLabel: `${customRange.from} to ${customRange.to}`,
      comparisonLabel: "vs. prior period",
    }
  }

  const days =
    preset === "today" ? 1 : preset === "7d" ? 7 : preset === "90d" ? 90 : 30
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000 + 1)
  const prevStart = new Date(start.getTime() - days * 24 * 60 * 60 * 1000)

  const labelMap: Record<Exclude<DateRangePreset, "custom">, { period: string; comp: string }> = {
    today: { period: "Today", comp: "vs. yesterday" },
    "7d": { period: "Last 7 Days", comp: "vs. prior 7 days" },
    "30d": { period: "Last 30 Days", comp: "vs. prior 30 days" },
    "90d": { period: "Last 90 Days", comp: "vs. prior 90 days" },
  }

  const meta = labelMap[preset === "custom" ? "30d" : preset]
  return {
    start,
    end,
    prevStart,
    periodLabel: meta.period,
    comparisonLabel: meta.comp,
  }
}

function formatTrendDelta(current: number, previous: number): {
  trendPercent: string
  trendDirection: "up" | "down"
} {
  if (previous === 0) {
    return {
      trendPercent: current > 0 ? `+100%` : "0%",
      trendDirection: "up",
    }
  }
  const pct = Math.round(((current - previous) / previous) * 100)
  return {
    trendPercent: `${pct >= 0 ? "+" : ""}${pct}%`,
    trendDirection: pct >= 0 ? "up" : "down",
  }
}

function buildVisitSeries(
  stamps: (typeof stampTransactions.$inferSelect)[],
  profiles: { registrationDate: string }[],
  start: Date,
  end: Date
): Record<ChartGranularity, VisitTrendPoint[]> {
  const dailyMap = new Map<string, VisitTrendPoint>()
  const dayCount = Math.min(
    30,
    Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)))
  )

  for (let i = dayCount - 1; i >= 0; i -= 1) {
    const dt = new Date(end.getTime() - i * 24 * 60 * 60 * 1000)
    const iso = dt.toISOString().slice(0, 10)
    const label = dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
    dailyMap.set(iso, {
      label,
      totalVisits: 0,
      repeatVisits: 0,
      newMembers: 0,
      stampsIssued: 0,
    })
  }

  for (const p of profiles) {
    const bucket = dailyMap.get(p.registrationDate)
    if (bucket) {
      bucket.newMembers += 1
      bucket.totalVisits += 1
    }
  }

  for (const st of stamps) {
    const iso = toIsoDate(st.issuedAt)
    const bucket = dailyMap.get(iso)
    if (bucket) {
      bucket.stampsIssued += st.stampsIssued
      bucket.totalVisits += 1
      if (st.previousStamps > 0) {
        bucket.repeatVisits += 1
      }
    }
  }

  const daily = Array.from(dailyMap.values())

  // Aggregate weekly buckets from daily
  const weekly: VisitTrendPoint[] = []
  for (let i = 0; i < daily.length; i += 7) {
    const slice = daily.slice(i, i + 7)
    weekly.push({
      label: `Wk ${weekly.length + 1}`,
      totalVisits: slice.reduce((s, x) => s + x.totalVisits, 0),
      repeatVisits: slice.reduce((s, x) => s + x.repeatVisits, 0),
      newMembers: slice.reduce((s, x) => s + x.newMembers, 0),
      stampsIssued: slice.reduce((s, x) => s + x.stampsIssued, 0),
    })
  }

  // Aggregate monthly buckets across all transactions in window
  const monthlyMap = new Map<string, VisitTrendPoint>()
  for (const st of stamps) {
    const dt = new Date(st.issuedAt)
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`
    const label = dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
    const cur = monthlyMap.get(key) ?? {
      label,
      totalVisits: 0,
      repeatVisits: 0,
      newMembers: 0,
      stampsIssued: 0,
    }
    cur.totalVisits += 1
    cur.stampsIssued += st.stampsIssued
    if (st.previousStamps > 0) cur.repeatVisits += 1
    monthlyMap.set(key, cur)
  }
  for (const p of profiles) {
    const key = p.registrationDate.slice(0, 7)
    const dt = new Date(`${p.registrationDate}T00:00:00Z`)
    const label = Number.isNaN(dt.getTime())
      ? key
      : dt.toLocaleDateString("en-IN", { month: "short", year: "2-digit" })
    const cur = monthlyMap.get(key) ?? {
      label,
      totalVisits: 0,
      repeatVisits: 0,
      newMembers: 0,
      stampsIssued: 0,
    }
    cur.newMembers += 1
    cur.totalVisits += 1
    monthlyMap.set(key, cur)
  }

  const monthly =
    monthlyMap.size > 0
      ? Array.from(monthlyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-6)
          .map(([, v]) => v)
      : [
          {
            label: new Date().toLocaleDateString("en-IN", {
              month: "short",
              year: "2-digit",
            }),
            totalVisits: 0,
            repeatVisits: 0,
            newMembers: 0,
            stampsIssued: 0,
          },
        ]

  return { daily, weekly, monthly }
}

export const dashboardService = {
  async getLiveDashboardData(
    preset: DateRangePreset,
    customRange?: CustomDateRange,
    scope?: {
      businessId?: string
      locationId?: string | null
      overall?: boolean
    }
  ): Promise<DashboardDataset> {
    const db = getDb()
    const isOverall = Boolean(scope?.overall)
    const businessId = scope?.businessId || MANHAR_BUSINESS_ID
    const locationId = isOverall ? null : (scope?.locationId || null)
    const { start, end, prevStart, periodLabel, comparisonLabel } = resolveWindow(
      preset,
      customRange
    )

    const [
      profiles,
      allStamps,
      allRewards,
      allVouchers,
      allRedemptions,
      allBills,
    ] = await Promise.all([
      db.query.customerProfiles.findMany({
        where: and(
          isOverall ? undefined : eq(customerProfiles.businessId, businessId),
          locationId ? eq(customerProfiles.locationId, locationId) : undefined,
          eq(customerProfiles.isArchived, false),
          eq(customerProfiles.approvalStatus, "APPROVED")
        ),
        with: { loyaltyMembership: true },
        orderBy: [desc(customerProfiles.createdAt)],
      }),
      db
        .select()
        .from(stampTransactions)
        .where(
          isOverall
            ? undefined
            : and(
                eq(stampTransactions.businessId, businessId),
                locationId
                  ? eq(stampTransactions.locationId, locationId)
                  : undefined
              )
        )
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardDefinitions)
        .where(isOverall ? undefined : eq(rewardDefinitions.businessId, businessId)),
      db
        .select()
        .from(rewardVouchers)
        .where(
          isOverall
            ? undefined
            : and(
                eq(rewardVouchers.businessId, businessId),
                locationId
                  ? eq(rewardVouchers.locationId, locationId)
                  : undefined
              )
        ),
      db
        .select()
        .from(rewardRedemptions)
        .where(
          isOverall
            ? undefined
            : and(
                eq(rewardRedemptions.businessId, businessId),
                locationId
                  ? eq(rewardRedemptions.locationId, locationId)
                  : undefined
              )
        )
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      isOverall
        ? db.select().from(storeBills)
        : Promise.resolve([] as (typeof storeBills.$inferSelect)[]),
    ])

    const homeLocByCustomerId = new Map<string, string | null>()
    if (locationId) {
      const bizCustRows = await db
        .select({
          id: customerProfiles.id,
          locationId: customerProfiles.locationId,
        })
        .from(customerProfiles)
        .where(eq(customerProfiles.businessId, businessId))
      for (const c of bizCustRows) {
        homeLocByCustomerId.set(c.id, c.locationId ?? null)
      }
    } else {
      for (const p of profiles) {
        homeLocByCustomerId.set(p.id, p.locationId ?? null)
      }
    }

    const inCurrent = (dt: Date | string) => {
      const ms = new Date(dt).getTime()
      return ms >= start.getTime() && ms <= end.getTime()
    }
    const inPrev = (dt: Date | string) => {
      const ms = new Date(dt).getTime()
      return ms >= prevStart.getTime() && ms < start.getTime()
    }

    const totalCustomers = profiles.length
    const newCustomersInWindow = profiles.filter((p) =>
      inCurrent(`${p.registrationDate}T00:00:00Z`)
    ).length
    const newCustomersInPrev = profiles.filter((p) =>
      inPrev(`${p.registrationDate}T00:00:00Z`)
    ).length

    const stampsInWindow = allStamps
      .filter((s) => inCurrent(s.issuedAt))
      .reduce((acc, s) => acc + s.stampsIssued, 0)
    const stampsInPrev = allStamps
      .filter((s) => inPrev(s.issuedAt))
      .reduce((acc, s) => acc + s.stampsIssued, 0)

    const redemptionsInWindow = allRedemptions.filter((r) =>
      inCurrent(r.redeemedAt)
    ).length
    const redemptionsInPrev = allRedemptions.filter((r) =>
      inPrev(r.redeemedAt)
    ).length

    const repeatCustomersCount = profiles.filter((p) => p.totalVisits >= 2).length
    const repeatPct =
      totalCustomers > 0
        ? Math.round((repeatCustomersCount / totalCustomers) * 100)
        : 0

    const custTrend = formatTrendDelta(newCustomersInWindow, newCustomersInPrev)
    const stampTrend = formatTrendDelta(stampsInWindow, stampsInPrev)
    const redeemTrend = formatTrendDelta(redemptionsInWindow, redemptionsInPrev)

    const eligibleVouchers = allVouchers.filter((v) => v.status === "eligible")
    const nearCompletion = profiles.filter((p) => {
      const m = p.loyaltyMembership
      if (!m) return false
      return m.currentStamps >= Math.max(1, m.stampsPerCard - 2) && m.currentStamps < m.stampsPerCard
    })
    const totalCurrentStamps = profiles.reduce(
      (sum, p) => sum + (p.loyaltyMembership?.currentStamps ?? 0),
      0
    )
    const averageStampsPerCard =
      totalCustomers > 0
        ? Number((totalCurrentStamps / totalCustomers).toFixed(1))
        : 0

    const totalVouchersIssued = allVouchers.length
    const redemptionRate =
      totalVouchersIssued > 0
        ? Math.round((allRedemptions.length / totalVouchersIssued) * 100)
        : 0

    // Top rewards computed from live reward_definitions + reward_redemptions
    const redemptionCountsByReward = new Map<string, number>()
    for (const r of allRedemptions) {
      redemptionCountsByReward.set(
        r.rewardId,
        (redemptionCountsByReward.get(r.rewardId) ?? 0) + 1
      )
    }

    const topRewards: TopRewardMetric[] = allRewards
      .map((r) => {
        const count = redemptionCountsByReward.get(r.id) ?? 0
        return {
          id: r.id,
          name: r.name,
          category: dbRewardCategoryToUi(r.category),
          requiredStamps: r.requiredStamps,
          redemptions: count,
          status:
            r.status !== "active"
              ? ("paused" as const)
              : r.availability === "seasonal"
                ? ("seasonal" as const)
                : count >= 2
                  ? ("popular" as const)
                  : ("active" as const),
          avgDaysToRedeem: Math.min(r.validityDays, 18),
        }
      })
      .sort((a, b) => b.redemptions - a.redemptions || a.requiredStamps - b.requiredStamps)
      .slice(0, 5)

    // Recent activities merged from stamps, redemptions, and new registrations
    const recentActivities: DashboardActivityItem[] = [
      ...allStamps.slice(0, 12).map((s) => {
        const homeLocId = homeLocByCustomerId.get(s.customerId) ?? null
        const txnLocName = resolveLocationShortNameById(s.locationId)
        const homeLocName = resolveLocationShortNameById(homeLocId)
        const crossLocTag =
          txnLocName && homeLocName && s.locationId !== homeLocId
            ? ` · Home: ${homeLocName} → Purchased at ${txnLocName}`
            : txnLocName
              ? ` · ${txnLocName}`
              : ""
        return {
          id: `st-${s.id}`,
          customerName: s.customerNameSnapshot,
          customerInitials: getInitials(s.customerNameSnapshot),
          memberCode: s.membershipCodeSnapshot,
          type: "stamp" as const,
          summary: `${s.stampsIssued} stamp issued (${s.newStamps}/${s.stampsThresholdSnapshot}) · ${s.purchaseNote ?? "Store Purchase"}${crossLocTag}`,
          timestamp: toRelativeTimestamp(s.issuedAt),
          status:
            s.status === "card_completed"
              ? ("verified" as const)
              : ("completed" as const),
        }
      }),
      ...allRedemptions.slice(0, 10).map((r) => ({
        id: `rdm-${r.id}`,
        customerName: r.customerNameSnapshot,
        customerInitials: getInitials(r.customerNameSnapshot),
        memberCode: r.membershipCodeSnapshot,
        type: "reward" as const,
        summary: `Redeemed ${r.rewardNameSnapshot} (${r.voucherCodeSnapshot}) with ${r.staffNameSnapshot}`,
        timestamp: toRelativeTimestamp(r.redeemedAt),
        status: "redeemed" as const,
      })),
      ...profiles.slice(0, 8).map((p) => {
        const locLabel = resolveLocationShortNameById(p.locationId)
        const bizLabel =
          p.businessId === ATTACH_BUSINESS_ID
            ? `ATTACH${locLabel ? ` ${locLabel}` : ""}`
            : "MANHAR"
        return {
          id: `reg-${p.id}`,
          customerName: p.fullName,
          customerInitials: getInitials(p.fullName),
          memberCode: p.loyaltyMembership?.membershipCode ?? "VST-NEW",
          type: "registration" as const,
          summary: `Joined ${bizLabel} (${dbTierToUi(p.loyaltyMembership?.tier)} Tier)`,
          timestamp: toRelativeTimestamp(p.createdAt),
          status: "new" as const,
        }
      }),
    ].slice(0, 16)

    // Customer insight segments
    const mapInsight = (
      p: (typeof profiles)[number],
      primaryMetric: string,
      secondaryNote: string,
      badgeText: string
    ): CustomerInsightItem => ({
      id: p.id,
      name: p.fullName,
      initials: getInitials(p.fullName),
      memberCode: p.loyaltyMembership?.membershipCode ?? "VST-0000",
      tier: dbTierToUi(p.loyaltyMembership?.tier),
      primaryMetric,
      secondaryNote,
      stampsEarned: p.loyaltyMembership?.currentStamps ?? 0,
      stampsRequired: p.loyaltyMembership?.stampsPerCard ?? 8,
      badgeText,
    })

    const activeInsights = [...profiles]
      .sort((a, b) => b.totalVisits - a.totalVisits)
      .slice(0, 4)
      .map((p) =>
        mapInsight(
          p,
          `${p.totalVisits} visits`,
          `${p.loyaltyMembership?.lifetimeStampsEarned ?? 0} lifetime stamps`,
          dbTierToUi(p.loyaltyMembership?.tier)
        )
      )

    const nearRewardInsights = nearCompletion
      .sort(
        (a, b) =>
          (b.loyaltyMembership?.currentStamps ?? 0) -
          (a.loyaltyMembership?.currentStamps ?? 0)
      )
      .slice(0, 4)
      .map((p) => {
        const cur = p.loyaltyMembership?.currentStamps ?? 0
        const req = p.loyaltyMembership?.stampsPerCard ?? 8
        const rem = Math.max(0, req - cur)
        return mapInsight(
          p,
          `${cur}/${req} stamps`,
          `${rem} more ${rem === 1 ? "stamp" : "stamps"} to unlock reward`,
          `${rem} away`
        )
      })

    const recentInsights = [...profiles]
      .sort((a, b) => b.registrationDate.localeCompare(a.registrationDate))
      .slice(0, 4)
      .map((p) =>
        mapInsight(
          p,
          `Joined ${p.registrationDate}`,
          `${p.loyaltyMembership?.currentStamps ?? 0}/${p.loyaltyMembership?.stampsPerCard ?? 8} stamps`,
          "New Member"
        )
      )

    const ninetyDaysAgoIso = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    const inactiveInsights = profiles
      .filter(
        (p) =>
          p.status === "inactive" ||
          (p.lastVisitDate && p.lastVisitDate < ninetyDaysAgoIso)
      )
      .slice(0, 4)
      .map((p) =>
        mapInsight(
          p,
          `Last visit ${p.lastVisitDate ?? p.registrationDate}`,
          `${p.loyaltyMembership?.currentStamps ?? 0}/${p.loyaltyMembership?.stampsPerCard ?? 8} stamps saved`,
          "Re-engage"
        )
      )

    let overallBreakdown: OperationalAreaBreakdown[] | undefined
    if (isOverall) {
      const computeBreakdown = (
        targetScope: OperationalAreaBreakdown["scope"],
        label: string,
        bizCode: "MANHAR" | "ATTACH",
        targetBizId: string,
        targetLocId: string | null
      ): OperationalAreaBreakdown => {
        const custCount = profiles.filter(
          (p) =>
            p.businessId === targetBizId &&
            (targetLocId ? p.locationId === targetLocId : true)
        ).length
        const areaStamps = allStamps.filter(
          (s) =>
            s.businessId === targetBizId &&
            (targetLocId ? s.locationId === targetLocId : true)
        )
        const areaBills = allBills.filter(
          (b) =>
            b.businessId === targetBizId &&
            (targetLocId ? b.locationId === targetLocId : true)
        )
        const areaRedemptions = allRedemptions.filter(
          (r) =>
            r.businessId === targetBizId &&
            (targetLocId ? r.locationId === targetLocId : true)
        )
        return {
          scope: targetScope,
          label,
          businessCode: bizCode,
          customersCount: custCount,
          stampsIssued: areaStamps.reduce((sum, s) => sum + s.stampsIssued, 0),
          billsCount: areaBills.length,
          salesInr: Math.round(
            areaBills.reduce(
              (sum, b) => sum + Number(b.finalPayableAmountInr ?? 0),
              0
            )
          ),
          rewardsRedeemed: areaRedemptions.length,
        }
      }

      overallBreakdown = [
        computeBreakdown("MANHAR", "MANHAR Shopping Mall", "MANHAR", MANHAR_BUSINESS_ID, null),
        computeBreakdown(
          "ATTACH_VIZAG",
          "ATTACH · Vizag",
          "ATTACH",
          ATTACH_BUSINESS_ID,
          ATTACH_VIZAG_LOCATION_ID
        ),
        computeBreakdown(
          "ATTACH_BOBBILI",
          "ATTACH · Bobbili",
          "ATTACH",
          ATTACH_BUSINESS_ID,
          ATTACH_BOBBILI_LOCATION_ID
        ),
      ]
    }

    return {
      periodLabel,
      comparisonLabel,
      overallBreakdown,
      kpis: [
        {
          id: "total-customers",
          title: "Total Customers",
          value: totalCustomers.toLocaleString("en-IN"),
          previousComparison: `+${newCustomersInWindow} joined (${periodLabel})`,
          trendPercent: custTrend.trendPercent,
          trendDirection: custTrend.trendDirection,
          iconKey: "customers",
          footnote: `${profiles.filter((p) => p.status !== "inactive").length} active members in Neon`,
        },
        {
          id: "stamps-issued",
          title: "Stamps Issued",
          value: (stampsInWindow > 0
            ? stampsInWindow
            : allStamps.reduce((s, t) => s + t.stampsIssued, 0)
          ).toLocaleString("en-IN"),
          previousComparison: `${stampsInWindow} in ${periodLabel.toLowerCase()}`,
          trendPercent: stampTrend.trendPercent,
          trendDirection: stampTrend.trendDirection,
          iconKey: "stamps",
          footnote: `${allStamps.length} verified stamp ledger entries`,
        },
        {
          id: "rewards-redeemed",
          title: "Rewards Redeemed",
          value: allRedemptions.length.toLocaleString("en-IN"),
          previousComparison: `${redemptionsInWindow} in ${periodLabel.toLowerCase()}`,
          trendPercent: redeemTrend.trendPercent,
          trendDirection: redeemTrend.trendDirection,
          iconKey: "rewards",
          footnote: `${eligibleVouchers.length} eligible vouchers awaiting redemption`,
        },
        {
          id: "repeat-rate",
          title: "Repeat Customers",
          value: `${repeatPct}%`,
          previousComparison: `${repeatCustomersCount} of ${totalCustomers} patrons`,
          trendPercent: `${repeatPct}%`,
          trendDirection: repeatPct >= 50 ? "up" : "down",
          iconKey: "repeat",
          footnote: "Patrons with 2+ recorded flagship visits",
        },
      ],
      visitSeries: buildVisitSeries(allStamps, profiles, start, end),
      loyaltyStats: {
        stampsIssued: allStamps.reduce((s, t) => s + t.stampsIssued, 0),
        stampsGoal: Math.max(50, totalCustomers * 8),
        rewardsAvailable: eligibleVouchers.length,
        activeRewardTiers: allRewards.filter((r) => r.status === "active").length,
        rewardsRedeemed: allRedemptions.length,
        redemptionRate,
        nearCompletionCount: nearCompletion.length,
        nearCompletionShare:
          totalCustomers > 0
            ? Math.round((nearCompletion.length / totalCustomers) * 100)
            : 0,
        averageStampsPerCard,
      },
      topRewards,
      recentActivities,
      insights: {
        active: activeInsights,
        near_reward: nearRewardInsights,
        recent: recentInsights,
        inactive: inactiveInsights,
      },
    }
  },
}
