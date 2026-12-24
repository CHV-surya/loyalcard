import "server-only"

import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import {
  campaigns,
  customerNotifications,
  customerProfiles,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import { dbTierToUi, toIsoDate } from "@/server/mappers"

export type ReportDatePreset = "7d" | "30d" | "90d" | "all" | "custom"
export type ReportCsvDataset =
  | "summary"
  | "customers"
  | "stamps"
  | "redemptions"
  | "campaigns"

export interface StoreReportData {
  periodLabel: string
  fromDate: string | null
  toDate: string | null
  generatedAt: string
  summary: {
    totalCustomers: number
    newCustomerRegistrations: number
    totalVisits: number
    totalPurchasesCount: number
    totalPurchaseRevenueInr: number
    stampsIssued: number
    rewardsRedeemed: number
    eligibleVouchersActive: number
    repeatCustomerCount: number
    repeatCustomerPercentage: number
  }
  retention: {
    activeCustomers: number
    vipCustomers: number
    inactiveCustomers: number
    nearCompletionCustomers: number
    averageStampsPerCard: number
    cohorts: {
      oneVisit: number
      twoToThreeVisits: number
      fourPlusVisits: number
    }
  }
  campaigns: Array<{
    id: string
    name: string
    category: string
    status: string
    targetedCount: number
    notificationsCreated: number
    readCount: number
    readPercentage: number
    skippedByPreferences: number
    lastExecutionStatus: string | null
    lastExecutedAt: string | null
  }>
  topPatrons: Array<{
    id: string
    memberCode: string
    fullName: string
    tier: string
    status: string
    totalVisits: number
    currentStamps: number
    stampsPerCard: number
    lifetimeStamps: number
    rewardsRedeemed: number
    lastVisitDate: string
  }>
}

function resolveReportWindow(
  preset: ReportDatePreset,
  from?: string,
  to?: string
): { startMs: number | null; endMs: number | null; periodLabel: string; fromDate: string | null; toDate: string | null } {
  const now = new Date()
  const todayIso = now.toISOString().slice(0, 10)
  const endOfTodayMs = new Date(`${todayIso}T23:59:59.999Z`).getTime()

  if (preset === "all") {
    return {
      startMs: null,
      endMs: null,
      periodLabel: "All Time",
      fromDate: null,
      toDate: todayIso,
    }
  }

  if (preset === "custom" && from && to) {
    const startMs = new Date(`${from}T00:00:00Z`).getTime()
    const endMs = new Date(`${to}T23:59:59.999Z`).getTime()
    return {
      startMs: Number.isNaN(startMs) ? null : startMs,
      endMs: Number.isNaN(endMs) ? null : endMs,
      periodLabel: `${from} to ${to}`,
      fromDate: from,
      toDate: to,
    }
  }

  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : 30
  const startDt = new Date(endOfTodayMs - days * 24 * 60 * 60 * 1000 + 1)
  const fromIso = startDt.toISOString().slice(0, 10)

  return {
    startMs: startDt.getTime(),
    endMs: endOfTodayMs,
    periodLabel: `Last ${days} Days`,
    fromDate: fromIso,
    toDate: todayIso,
  }
}

/**
 * Escapes CSV cells safely, neutralizing spreadsheet formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ]
  return `\uFEFF${lines.join("\r\n")}`
}

export const reportsService = {
  async generateReport(params: {
    businessId?: string
    locationId?: string | null
    preset: ReportDatePreset
    from?: string
    to?: string
  }): Promise<StoreReportData> {
    const db = getDb()
    const businessId = params.businessId || MANHAR_BUSINESS_ID
    const locationId = params.locationId || null
    const window = resolveReportWindow(params.preset, params.from, params.to)

    const inWindow = (dt: Date | string | null | undefined): boolean => {
      if (!dt) return false
      if (window.startMs === null && window.endMs === null) return true
      const ms = new Date(dt).getTime()
      if (Number.isNaN(ms)) return false
      if (window.startMs !== null && ms < window.startMs) return false
      if (window.endMs !== null && ms > window.endMs) return false
      return true
    }

    const [
      profiles,
      allStamps,
      allVouchers,
      allRedemptions,
      allCampaigns,
      allNotifications,
    ] = await Promise.all([
      db.query.customerProfiles.findMany({
        where: and(
          eq(customerProfiles.businessId, businessId),
          locationId ? eq(customerProfiles.locationId, locationId) : undefined,
          eq(customerProfiles.isArchived, false),
          eq(customerProfiles.approvalStatus, "APPROVED")
        ),
        with: { loyaltyMembership: true },
        orderBy: [desc(customerProfiles.totalVisits)],
      }),
      db
        .select()
        .from(stampTransactions)
        .where(
          and(
            eq(stampTransactions.businessId, businessId),
            locationId ? eq(stampTransactions.locationId, locationId) : undefined
          )
        )
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(
          and(
            eq(rewardVouchers.businessId, businessId),
            locationId ? eq(rewardVouchers.locationId, locationId) : undefined
          )
        ),
      db
        .select()
        .from(rewardRedemptions)
        .where(
          and(
            eq(rewardRedemptions.businessId, businessId),
            locationId ? eq(rewardRedemptions.locationId, locationId) : undefined
          )
        )
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      db.query.campaigns.findMany({
        where: eq(campaigns.businessId, businessId),
        with: { audiences: true },
        orderBy: [desc(campaigns.createdAt)],
      }),
      db
        .select()
        .from(customerNotifications)
        .where(eq(customerNotifications.businessId, businessId)),
    ])

    const filteredStamps = allStamps.filter((s) => inWindow(s.issuedAt))
    const filteredRedemptions = allRedemptions.filter((r) =>
      inWindow(r.redeemedAt)
    )
    const newRegistrations = profiles.filter((p) =>
      inWindow(`${p.registrationDate}T00:00:00Z`)
    ).length

    const totalCustomers = profiles.length
    const totalVisits = profiles.reduce((acc, p) => acc + p.totalVisits, 0)
    const totalPurchaseRevenueInr = filteredStamps.reduce(
      (acc, s) => acc + (s.purchaseAmountInr ? Number(s.purchaseAmountInr) : 0),
      0
    )
    const stampsIssued = filteredStamps.reduce(
      (acc, s) => acc + s.stampsIssued,
      0
    )
    const repeatCustomerCount = profiles.filter((p) => p.totalVisits >= 2).length
    const repeatCustomerPercentage =
      totalCustomers > 0
        ? Math.round((repeatCustomerCount / totalCustomers) * 100)
        : 0

    const activeCustomers = profiles.filter((p) => p.status === "active").length
    const vipCustomers = profiles.filter((p) => p.status === "vip").length
    const inactiveCustomers = profiles.filter(
      (p) => p.status === "inactive"
    ).length
    const nearCompletionCustomers = profiles.filter((p) => {
      const m = p.loyaltyMembership
      if (!m) return false
      return (
        m.currentStamps >= Math.max(1, m.stampsPerCard - 2) &&
        m.currentStamps < m.stampsPerCard
      )
    }).length

    const totalCurrentStamps = profiles.reduce(
      (acc, p) => acc + (p.loyaltyMembership?.currentStamps ?? 0),
      0
    )
    const averageStampsPerCard =
      totalCustomers > 0
        ? Number((totalCurrentStamps / totalCustomers).toFixed(1))
        : 0

    const oneVisit = profiles.filter((p) => p.totalVisits <= 1).length
    const twoToThreeVisits = profiles.filter(
      (p) => p.totalVisits >= 2 && p.totalVisits <= 3
    ).length
    const fourPlusVisits = profiles.filter((p) => p.totalVisits >= 4).length

    // Map campaign notifications for read-rate reporting
    const notifsByCampaign = new Map<
      string,
      { total: number; read: number }
    >()
    for (const n of allNotifications) {
      if (!n.campaignId) continue
      const entry = notifsByCampaign.get(n.campaignId) ?? { total: 0, read: 0 }
      entry.total += 1
      if (n.isRead) entry.read += 1
      notifsByCampaign.set(n.campaignId, entry)
    }

    const campaignMetrics = allCampaigns.map((c) => {
      const stats = notifsByCampaign.get(c.id) ?? { total: 0, read: 0 }
      const readPct =
        stats.total > 0 ? Math.round((stats.read / stats.total) * 100) : 0
      return {
        id: c.id,
        name: c.name,
        category: c.category,
        status: c.status,
        targetedCount: c.audiences.length,
        notificationsCreated: stats.total,
        readCount: stats.read,
        readPercentage: readPct,
        skippedByPreferences: c.skippedByPreferencesCount,
        lastExecutionStatus: c.lastExecutionStatus ?? null,
        lastExecutedAt: c.lastExecutedAt ? c.lastExecutedAt.toISOString() : null,
      }
    })

    const topPatrons = profiles.slice(0, 15).map((p) => ({
      id: p.id,
      memberCode: p.loyaltyMembership?.membershipCode ?? "VST-0000",
      fullName: p.fullName,
      tier: dbTierToUi(p.loyaltyMembership?.tier),
      status: p.status,
      totalVisits: p.totalVisits,
      currentStamps: p.loyaltyMembership?.currentStamps ?? 0,
      stampsPerCard: p.loyaltyMembership?.stampsPerCard ?? 8,
      lifetimeStamps: p.loyaltyMembership?.lifetimeStampsEarned ?? 0,
      rewardsRedeemed: p.loyaltyMembership?.lifetimeRewardsRedeemed ?? 0,
      lastVisitDate: toIsoDate(p.lastVisitDate ?? p.registrationDate),
    }))

    return {
      periodLabel: window.periodLabel,
      fromDate: window.fromDate,
      toDate: window.toDate,
      generatedAt: new Date().toISOString(),
      summary: {
        totalCustomers,
        newCustomerRegistrations: newRegistrations,
        totalVisits,
        totalPurchasesCount: filteredStamps.length,
        totalPurchaseRevenueInr: Number(totalPurchaseRevenueInr.toFixed(2)),
        stampsIssued,
        rewardsRedeemed: filteredRedemptions.length,
        eligibleVouchersActive: allVouchers.filter(
          (v) => v.status === "eligible"
        ).length,
        repeatCustomerCount,
        repeatCustomerPercentage,
      },
      retention: {
        activeCustomers,
        vipCustomers,
        inactiveCustomers,
        nearCompletionCustomers,
        averageStampsPerCard,
        cohorts: {
          oneVisit,
          twoToThreeVisits,
          fourPlusVisits,
        },
      },
      campaigns: campaignMetrics,
      topPatrons,
    }
  },

  async generateCsv(params: {
    businessId?: string
    locationId?: string | null
    dataset: ReportCsvDataset
    preset: ReportDatePreset
    from?: string
    to?: string
  }): Promise<{ filename: string; csv: string }> {
    const db = getDb()
    const businessId = params.businessId || MANHAR_BUSINESS_ID
    const locationId = params.locationId || null
    const window = resolveReportWindow(params.preset, params.from, params.to)
    const stamp = new Date().toISOString().slice(0, 10)
    const inWindow = (dt: Date | string | null | undefined): boolean => {
      if (!dt) return false
      if (window.startMs === null && window.endMs === null) return true
      const ms = new Date(dt).getTime()
      if (Number.isNaN(ms)) return false
      if (window.startMs !== null && ms < window.startMs) return false
      if (window.endMs !== null && ms > window.endMs) return false
      return true
    }

    if (params.dataset === "summary") {
      const report = await this.generateReport(params)
      return {
        filename: `manhar-report-summary-${stamp}.csv`,
        csv: buildCsvDocument(
          ["Metric", "Value", "Period"],
          [
            ["Total Customers", report.summary.totalCustomers, report.periodLabel],
            [
              "New Registrations",
              report.summary.newCustomerRegistrations,
              report.periodLabel,
            ],
            ["Total Visits", report.summary.totalVisits, report.periodLabel],
            [
              "Purchases Recorded",
              report.summary.totalPurchasesCount,
              report.periodLabel,
            ],
            [
              "Purchase Revenue (INR)",
              report.summary.totalPurchaseRevenueInr,
              report.periodLabel,
            ],
            ["Stamps Issued", report.summary.stampsIssued, report.periodLabel],
            [
              "Rewards Redeemed",
              report.summary.rewardsRedeemed,
              report.periodLabel,
            ],
            [
              "Repeat Customer %",
              `${report.summary.repeatCustomerPercentage}%`,
              report.periodLabel,
            ],
            [
              "Average Stamps per Card",
              report.retention.averageStampsPerCard,
              report.periodLabel,
            ],
          ]
        ),
      }
    }

    if (params.dataset === "customers") {
      const profiles = await db.query.customerProfiles.findMany({
        where: and(
          eq(customerProfiles.businessId, businessId),
          locationId ? eq(customerProfiles.locationId, locationId) : undefined,
          eq(customerProfiles.isArchived, false),
          eq(customerProfiles.approvalStatus, "APPROVED")
        ),
        with: { loyaltyMembership: true },
        orderBy: [desc(customerProfiles.createdAt)],
      })
      return {
        filename: `manhar-customers-${stamp}.csv`,
        csv: buildCsvDocument(
          [
            "Membership ID",
            "Full Name",
            "Phone",
            "Email",
            "Status",
            "Tier",
            "Total Visits",
            "Current Stamps",
            "Lifetime Stamps",
            "Rewards Redeemed",
            "Registration Date",
            "Last Visit Date",
          ],
          profiles.map((p) => [
            p.loyaltyMembership?.membershipCode ?? "",
            p.fullName,
            p.phone,
            p.email,
            p.status,
            dbTierToUi(p.loyaltyMembership?.tier),
            p.totalVisits,
            p.loyaltyMembership?.currentStamps ?? 0,
            p.loyaltyMembership?.lifetimeStampsEarned ?? 0,
            p.loyaltyMembership?.lifetimeRewardsRedeemed ?? 0,
            p.registrationDate,
            p.lastVisitDate ?? "",
          ])
        ),
      }
    }

    if (params.dataset === "stamps") {
      const stamps = (
        await db
          .select()
          .from(stampTransactions)
          .where(
            and(
              eq(stampTransactions.businessId, businessId),
              locationId ? eq(stampTransactions.locationId, locationId) : undefined
            )
          )
          .orderBy(desc(stampTransactions.issuedAt))
      ).filter((s) => inWindow(s.issuedAt))

      return {
        filename: `manhar-stamp-transactions-${stamp}.csv`,
        csv: buildCsvDocument(
          [
            "Transaction Code",
            "Issued At (ISO)",
            "Membership ID",
            "Customer Name",
            "Stamps Issued",
            "Previous Balance",
            "New Balance",
            "Purchase Amount (INR)",
            "Invoice",
            "Source",
            "Staff Name",
            "Status",
          ],
          stamps.map((s) => [
            s.transactionCode,
            s.issuedAt.toISOString(),
            s.membershipCodeSnapshot,
            s.customerNameSnapshot,
            s.stampsIssued,
            s.previousStamps,
            s.newStamps,
            s.purchaseAmountInr ?? "",
            s.invoiceNumber ?? "",
            s.source,
            s.staffNameSnapshot,
            s.status,
          ])
        ),
      }
    }

    if (params.dataset === "redemptions") {
      const redemptions = (
        await db
          .select()
          .from(rewardRedemptions)
          .where(
            and(
              eq(rewardRedemptions.businessId, businessId),
              locationId ? eq(rewardRedemptions.locationId, locationId) : undefined
            )
          )
          .orderBy(desc(rewardRedemptions.redeemedAt))
      ).filter((r) => inWindow(r.redeemedAt))

      return {
        filename: `manhar-reward-redemptions-${stamp}.csv`,
        csv: buildCsvDocument(
          [
            "Redemption Code",
            "Redeemed At (ISO)",
            "Voucher Code",
            "Reward Name",
            "Membership ID",
            "Customer Name",
            "Stamps Used",
            "Cycle Reset",
            "Staff Name",
            "Notes",
          ],
          redemptions.map((r) => [
            r.redemptionCode,
            r.redeemedAt.toISOString(),
            r.voucherCodeSnapshot,
            r.rewardNameSnapshot,
            r.membershipCodeSnapshot,
            r.customerNameSnapshot,
            r.stampsUsedSnapshot,
            r.cycleResetApplied ? "Yes" : "No",
            r.staffNameSnapshot,
            r.notes ?? "",
          ])
        ),
      }
    }

    const report = await this.generateReport(params)
    return {
      filename: `manhar-campaigns-report-${stamp}.csv`,
      csv: buildCsvDocument(
        [
          "Campaign Name",
          "Category",
          "Status",
          "Targeted Customers",
          "Notifications Created",
          "Read Count",
          "Read %",
          "Skipped by Preferences",
          "Last Execution Status",
          "Last Executed At",
        ],
        report.campaigns.map((c) => [
          c.name,
          c.category,
          c.status,
          c.targetedCount,
          c.notificationsCreated,
          c.readCount,
          `${c.readPercentage}%`,
          c.skippedByPreferences,
          c.lastExecutionStatus ?? "",
          c.lastExecutedAt ?? "",
        ])
      ),
    }
  },
}
