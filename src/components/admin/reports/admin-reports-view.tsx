"use client"

import * as React from "react"
import {
  AlertCircle,
  Award,
  BarChart3,
  Download,
  Loader2,
  Megaphone,
  RefreshCw,
  Repeat,
  ShoppingBag,
  Stamp,
  Users,
} from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BRAND } from "@/constants/brand"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import { vastraToast } from "@/lib/toast"
import type {
  ReportCsvDataset,
  ReportDatePreset,
  StoreReportData,
} from "@/server/services/reports.service"

const PRESET_OPTIONS: { value: ReportDatePreset; label: string }[] = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
  { value: "all", label: "All Time" },
  { value: "custom", label: "Custom" },
]

const CSV_EXPORTS: { dataset: ReportCsvDataset; label: string }[] = [
  { dataset: "summary", label: "Summary CSV" },
  { dataset: "customers", label: "Customers CSV" },
  { dataset: "stamps", label: "Stamps CSV" },
  { dataset: "redemptions", label: "Redemptions CSV" },
  { dataset: "campaigns", label: "Campaigns CSV" },
]

export function AdminReportsView() {
  const [preset, setPreset] = React.useState<ReportDatePreset>("30d")
  const [customFrom, setCustomFrom] = React.useState(() =>
    new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  )
  const [customTo, setCustomTo] = React.useState(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [report, setReport] = React.useState<StoreReportData | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [exporting, setExporting] = React.useState<ReportCsvDataset | null>(
    null
  )

  const buildQueryParams = React.useCallback(
    (
      targetPreset: ReportDatePreset,
      from: string,
      to: string
    ): URLSearchParams => {
      const qs = new URLSearchParams({ preset: targetPreset })
      if (targetPreset === "custom" && from && to) {
        qs.set("from", from)
        qs.set("to", to)
      }
      return qs
    },
    []
  )

  const fetchReport = React.useCallback(
    async (
      targetPreset: ReportDatePreset,
      from: string,
      to: string
    ): Promise<{ data: StoreReportData | null; err: string | null }> => {
      try {
        const qs = buildQueryParams(targetPreset, from, to)
        const res = await fetch(`/api/admin/reports?${qs.toString()}`, {
          credentials: "include",
          cache: "no-store",
        })
        const json = (await res.json().catch(() => null)) as {
          report?: StoreReportData
          error?: string
        } | null
        if (!res.ok || !json?.report) {
          return {
            data: null,
            err: json?.error || "Unable to load store reports from Neon.",
          }
        }
        return { data: json.report, err: null }
      } catch {
        return {
          data: null,
          err: "Network error while loading store reports.",
        }
      }
    },
    [buildQueryParams]
  )

  React.useEffect(() => {
    let cancelled = false
    fetchReport(preset, customFrom, customTo).then(({ data, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (data) {
        setError(null)
        setReport(data)
      }
      setIsLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [preset, customFrom, customTo, fetchReport])

  const handleRefresh = async () => {
    setIsLoading(true)
    const { data, err } = await fetchReport(preset, customFrom, customTo)
    if (err) {
      setError(err)
      vastraToast.error("Report refresh failed", err)
    } else if (data) {
      setError(null)
      setReport(data)
      vastraToast.success("Reports updated", "Live Neon PostgreSQL figures loaded.")
    }
    setIsLoading(false)
  }

  const handleExportCsv = async (dataset: ReportCsvDataset) => {
    setExporting(dataset)
    try {
      const qs = buildQueryParams(preset, customFrom, customTo)
      qs.set("format", "csv")
      qs.set("dataset", dataset)

      const res = await fetch(`/api/admin/reports?${qs.toString()}`, {
        credentials: "include",
      })
      if (!res.ok) {
        vastraToast.error("Export failed", "Unable to generate CSV export.")
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `manhar-${dataset}-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      vastraToast.success("CSV exported", `Downloaded ${dataset} report.`)
    } catch {
      vastraToast.error("Export failed", "Network error while downloading CSV.")
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${BRAND.name} Executive Reporting · Live Neon Data`}
        title="Reports & Retention Analytics"
        description="Real-time PostgreSQL performance metrics, cohort retention, campaign read rates, and CSV exports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading}
              onClick={() => void handleRefresh()}
              className="rounded-xl"
            >
              <RefreshCw
                className={`size-3.5 ${isLoading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={exporting !== null}
              onClick={() => void handleExportCsv("summary")}
              className="rounded-xl"
            >
              <Download className="size-3.5 text-[#D9AD52]" />
              <span>Export Summary CSV</span>
            </Button>
          </div>
        }
      />

      {/* Date Range Filters & Quick CSV Exports */}
      <SurfaceCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setIsLoading(true)
                  setPreset(opt.value)
                }}
                className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  preset === opt.value
                    ? "bg-[#063D2E] text-[#F8F5EC]"
                    : "border border-[#E5DFCF] bg-white text-[#5B6662] hover:border-[#063D2E]/35"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Report start date"
                className="h-9 w-36 text-xs"
              />
              <span className="text-[#5B6662]">to</span>
              <Input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Report end date"
                className="h-9 w-36 text-xs"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[#EFEADE] pt-3">
          <span className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
            CSV Downloads:
          </span>
          {CSV_EXPORTS.map((item) => (
            <Button
              key={item.dataset}
              type="button"
              variant="outline"
              size="xs"
              disabled={exporting !== null}
              onClick={() => void handleExportCsv(item.dataset)}
              className="rounded-lg"
            >
              {exporting === item.dataset ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Download className="size-3 text-[#063D2E]" />
              )}
              <span>{item.label}</span>
            </Button>
          ))}
        </div>
      </SurfaceCard>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-xs text-destructive"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            {error}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void handleRefresh()}
          >
            Retry
          </Button>
        </div>
      )}

      {isLoading || !report ? (
        <div className="flex min-h-[260px] items-center justify-center text-xs text-[#5B6662]">
          <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
          <span>Generating live PostgreSQL report…</span>
        </div>
      ) : (
        <>
          {/* Core KPI Grid */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#063D2E]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Total Customers
                </span>
                <Users className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {report.summary.totalCustomers}
              </p>
              <p className="mt-1 text-[11px] text-[#063D2E]">
                +{report.summary.newCustomerRegistrations} new ({report.periodLabel})
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#063D2E]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Visits &amp; Purchases
                </span>
                <ShoppingBag className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {report.summary.totalVisits}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                {report.summary.totalPurchasesCount} logged ·{" "}
                {formatCurrencyInr(report.summary.totalPurchaseRevenueInr)}
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#063D2E]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Stamps Issued
                </span>
                <Stamp className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#063D2E] tabular-nums">
                {report.summary.stampsIssued}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                Avg {report.retention.averageStampsPerCard} stamps / card
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#B58A33]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Rewards Redeemed
                </span>
                <Award className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {report.summary.rewardsRedeemed}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                {report.summary.eligibleVouchersActive} active vouchers
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#063D2E]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Repeat Rate
                </span>
                <Repeat className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#063D2E] tabular-nums">
                {report.summary.repeatCustomerPercentage}%
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                {report.summary.repeatCustomerCount} returning patrons
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md">
              <div className="flex items-center justify-between text-[#B58A33]">
                <span className="text-[11px] font-medium text-[#5B6662]">
                  Near Reward
                </span>
                <BarChart3 className="size-4" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {report.retention.nearCompletionCustomers}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6662]">
                Within 2 stamps of reward
              </p>
            </SurfaceCard>
          </section>

          {/* Retention Cohorts + Status Breakdown */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SurfaceCard padding="md" className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                  Customer Retention Insights
                </p>
                <h2 className="mt-0.5 font-serif text-lg font-semibold text-[#1C2321]">
                  Visit Frequency Cohorts
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
                  <p className="text-[11px] text-[#5B6662]">1st Visit</p>
                  <p className="mt-1 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                    {report.retention.cohorts.oneVisit}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
                  <p className="text-[11px] text-[#5B6662]">2–3 Visits</p>
                  <p className="mt-1 font-serif text-2xl font-semibold text-[#063D2E] tabular-nums">
                    {report.retention.cohorts.twoToThreeVisits}
                  </p>
                </div>
                <div className="rounded-xl border border-[#D9AD52]/40 bg-[#F3E8CE]/35 p-3.5">
                  <p className="text-[11px] text-[#5B6662]">4+ Loyal</p>
                  <p className="mt-1 font-serif text-2xl font-semibold text-[#022B20] tabular-nums">
                    {report.retention.cohorts.fourPlusVisits}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <StatusBadge tone="success">
                  Active: {report.retention.activeCustomers}
                </StatusBadge>
                <StatusBadge tone="gold">
                  VIP: {report.retention.vipCustomers}
                </StatusBadge>
                <StatusBadge tone="neutral">
                  Inactive: {report.retention.inactiveCustomers}
                </StatusBadge>
              </div>
            </SurfaceCard>

            {/* Top Patrons Table */}
            <SurfaceCard padding="md" className="space-y-3">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                  Loyalty Leaders
                </p>
                <h2 className="mt-0.5 font-serif text-lg font-semibold text-[#1C2321]">
                  Most Engaged Patrons
                </h2>
              </div>
              {report.topPatrons.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#5B6662]">
                  No patrons recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EFEADE] text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                      <tr>
                        <th className="py-2 pr-2">Patron</th>
                        <th className="px-2 py-2 text-right">Visits</th>
                        <th className="px-2 py-2 text-right">Card</th>
                        <th className="py-2 pl-2 text-right">Redeemed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEADE]">
                      {report.topPatrons.slice(0, 6).map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 pr-2">
                            <p className="font-semibold text-[#1C2321]">
                              {p.fullName}
                            </p>
                            <p className="font-mono text-[10px] text-[#063D2E]">
                              {p.memberCode} · {p.tier}
                            </p>
                          </td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums">
                            {p.totalVisits}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {p.currentStamps}/{p.stampsPerCard}
                          </td>
                          <td className="py-2 pl-2 text-right tabular-nums">
                            {p.rewardsRedeemed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SurfaceCard>
          </section>

          {/* Campaign Performance Table */}
          <SurfaceCard padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                  In-App Campaign Telemetry
                </p>
                <h2 className="mt-0.5 font-serif text-lg font-semibold text-[#1C2321]">
                  Campaign Performance
                </h2>
              </div>
              <Megaphone className="size-4 text-[#063D2E]" />
            </div>

            {report.campaigns.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#5B6662]">
                No campaigns created yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-[#E5DFCF] text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                    <tr>
                      <th className="py-2.5 pr-3">Campaign</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Targeted</th>
                      <th className="px-3 py-2.5 text-right">Created</th>
                      <th className="px-3 py-2.5 text-right">Read</th>
                      <th className="px-3 py-2.5 text-right">Read %</th>
                      <th className="px-3 py-2.5 text-right">Opt-Out Skipped</th>
                      <th className="py-2.5 pl-3 text-right">Last Run</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEADE]">
                    {report.campaigns.map((c) => (
                      <tr key={c.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-[#1C2321]">
                            {c.name}
                          </p>
                          <p className="text-[10px] text-[#5B6662]">
                            {c.category.replace(/_/g, " ")}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            tone={
                              c.status === "active"
                                ? "success"
                                : c.status === "scheduled"
                                  ? "gold"
                                  : "neutral"
                            }
                          >
                            {c.status}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {c.targetedCount}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {c.notificationsCreated}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {c.readCount}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-[#063D2E] tabular-nums">
                          {c.readPercentage}%
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {c.skippedByPreferences}
                        </td>
                        <td className="py-3 pl-3 text-right text-[11px] text-[#5B6662]">
                          {c.lastExecutedAt
                            ? formatIsoDate(c.lastExecutedAt.slice(0, 10))
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </>
      )}
    </div>
  )
}
