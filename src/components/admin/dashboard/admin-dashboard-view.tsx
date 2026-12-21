"use client"

import * as React from "react"
import { AlertCircle, RefreshCw } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { DashboardFilters } from "@/components/admin/dashboard/dashboard-filters"
import { KpiCard } from "@/components/admin/dashboard/kpi-card"
import { VisitAnalyticsChart } from "@/components/admin/dashboard/visit-analytics-chart"
import { LoyaltyStatisticsCard } from "@/components/admin/dashboard/loyalty-statistics-card"
import { TopRewardsCard } from "@/components/admin/dashboard/top-rewards-card"
import { CustomerInsightsCard } from "@/components/admin/dashboard/customer-insights-card"
import { RecentActivityCard } from "@/components/admin/dashboard/recent-activity-card"
import { DashboardSkeleton } from "@/components/admin/dashboard/dashboard-skeleton"
import { useStoreSettings } from "@/hooks/use-store-settings"
import { vastraToast } from "@/lib/toast"
import type {
  ChartGranularity,
  CustomDateRange,
  DashboardDataset,
  DateRangePreset,
} from "@/types/dashboard"

const DEFAULT_CUSTOM_RANGE: CustomDateRange = {
  from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  to: new Date().toISOString().slice(0, 10),
}

export function AdminDashboardView() {
  const { storeInfo } = useStoreSettings()
  const [preset, setPreset] = React.useState<DateRangePreset>("30d")
  const [customRange, setCustomRange] =
    React.useState<CustomDateRange>(DEFAULT_CUSTOM_RANGE)
  const [granularity, setGranularity] =
    React.useState<ChartGranularity>("daily")
  const [dataset, setDataset] = React.useState<DashboardDataset | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchDashboard = React.useCallback(
    async (
      targetPreset: DateRangePreset,
      targetRange: CustomDateRange
    ): Promise<{ data: DashboardDataset | null; err: string | null }> => {
      try {
        const params = new URLSearchParams({ preset: targetPreset })
        if (targetPreset === "custom") {
          params.set("from", targetRange.from)
          params.set("to", targetRange.to)
        }
        const res = await fetch(`/api/admin/dashboard?${params.toString()}`, {
          credentials: "include",
          cache: "no-store",
        })
        const json = (await res.json().catch(() => null)) as {
          dataset?: DashboardDataset
          error?: string
        } | null
        if (!res.ok || !json?.dataset) {
          return {
            data: null,
            err: json?.error || "Unable to load store analytics from database.",
          }
        }
        return { data: json.dataset, err: null }
      } catch {
        return {
          data: null,
          err: "Network error while loading analytics from Neon PostgreSQL.",
        }
      }
    },
    []
  )

  React.useEffect(() => {
    let cancelled = false
    fetchDashboard(preset, customRange).then(({ data, err }) => {
      if (cancelled) return
      if (err) {
        setError(err)
      } else if (data) {
        setError(null)
        setDataset(data)
      }
      setIsLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [preset, customRange, fetchDashboard])

  const handleSelectPreset = (next: DateRangePreset) => {
    setIsLoading(true)
    setPreset(next)
    if (next === "90d") {
      setGranularity("weekly")
    } else {
      setGranularity("daily")
    }
  }

  const handleApplyCustomRange = (range: CustomDateRange) => {
    setIsLoading(true)
    setCustomRange(range)
    setPreset("custom")
    setGranularity("daily")
  }

  const handleRefresh = async () => {
    setIsLoading(true)
    const { data, err } = await fetchDashboard(preset, customRange)
    if (err) {
      setError(err)
      vastraToast.error("Refresh failed", err)
    } else if (data) {
      setError(null)
      setDataset(data)
      vastraToast.success(
        "Dashboard refreshed",
        "Displaying live Neon PostgreSQL loyalty metrics."
      )
    }
    setIsLoading(false)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${storeInfo.storeTitle} · Live Loyalty Pulse`}
        title="Store Overview"
        description={`${dataset?.periodLabel ?? "Loading period…"} · ${storeInfo.location}`}
        actions={
          <DashboardFilters
            preset={preset}
            customRange={customRange}
            periodLabel={dataset?.periodLabel ?? "Last 30 Days"}
            isRefreshing={isLoading}
            onSelectPreset={handleSelectPreset}
            onApplyCustomRange={handleApplyCustomRange}
            onRefresh={() => void handleRefresh()}
          />
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3.5 text-xs text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void handleRefresh()}
          >
            <RefreshCw className="size-3.5" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {isLoading || !dataset ? (
        <DashboardSkeleton />
      ) : (
        <>
          <section
            aria-label="Key Performance Indicators"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {dataset.kpis.map((metric) => (
              <KpiCard key={metric.id} metric={metric} />
            ))}
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <VisitAnalyticsChart
                seriesByGranularity={dataset.visitSeries}
                granularity={granularity}
                onGranularityChange={setGranularity}
                periodLabel={dataset.periodLabel}
              />
            </div>

            <div className="xl:col-span-4">
              <LoyaltyStatisticsCard
                stats={dataset.loyaltyStats}
                periodLabel={dataset.periodLabel}
              />
            </div>
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <TopRewardsCard rewards={dataset.topRewards} />
            </div>

            <div className="xl:col-span-5">
              <CustomerInsightsCard insights={dataset.insights} />
            </div>
          </section>

          <section aria-label="Recent Store Activity">
            <RecentActivityCard activities={dataset.recentActivities} />
          </section>
        </>
      )}
    </div>
  )
}
