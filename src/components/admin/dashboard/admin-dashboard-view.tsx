"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  MapPin,
  RefreshCw,
  UserCog,
} from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { SurfaceCard } from "@/components/shared/surface-card"
import { Button } from "@/components/ui/button"
import { DashboardFilters } from "@/components/admin/dashboard/dashboard-filters"
import { KpiCard } from "@/components/admin/dashboard/kpi-card"
import { LoyaltyStatisticsCard } from "@/components/admin/dashboard/loyalty-statistics-card"
import { TopRewardsCard } from "@/components/admin/dashboard/top-rewards-card"
import { CustomerInsightsCard } from "@/components/admin/dashboard/customer-insights-card"
import { RecentActivityCard } from "@/components/admin/dashboard/recent-activity-card"
import { DashboardSkeleton } from "@/components/admin/dashboard/dashboard-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

const VisitAnalyticsChart = dynamic(
  () =>
    import("@/components/admin/dashboard/visit-analytics-chart").then(
      (mod) => mod.VisitAnalyticsChart
    ),
  {
    ssr: false,
    loading: () => (
      <SurfaceCard tone="white" padding="md" className="h-[420px] space-y-4">
        <Skeleton className="h-5 w-44 rounded-lg bg-[#EFEADE]" />
        <Skeleton className="h-[310px] w-full rounded-xl bg-[#EFEADE]" />
      </SurfaceCard>
    ),
  }
)
import { useStoreSettings } from "@/hooks/use-store-settings"
import { useStoreAuth } from "@/hooks/use-auth"
import { useAdminLocationFilter } from "@/hooks/use-admin-location-filter"
import { ROUTES } from "@/constants/routes"
import { formatCurrencyInr } from "@/lib/customer-utils"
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
  const {
    user,
    isOverallOverview,
    selectedLocation,
    switchScope,
  } = useStoreAuth()
  const { selectedLocation: filterLocation } = useAdminLocationFilter()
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
        if (filterLocation && filterLocation !== "all") {
          params.set("location", filterLocation)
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
    [filterLocation]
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

  const headerEyebrow = isOverallOverview
    ? "Super Admin · Combined Platform Pulse"
    : selectedLocation
      ? `ATTACH · ${selectedLocation.shortName} Branch`
      : `${storeInfo.storeTitle} · Live Loyalty Pulse`

  const headerTitle = isOverallOverview
    ? "Overall Overview"
    : selectedLocation
      ? `ATTACH ${selectedLocation.shortName} Overview`
      : "Store Overview"

  const headerDesc = isOverallOverview
    ? `${dataset?.periodLabel ?? "Loading period…"} · Combined metrics across MANHAR, ATTACH Vizag & ATTACH Bobbili`
    : `${dataset?.periodLabel ?? "Loading period…"} · ${
        selectedLocation ? selectedLocation.name : storeInfo.location
      }`

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={headerEyebrow}
        title={headerTitle}
        description={headerDesc}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {user.role === "admin" && (
              <Link
                href={`${ROUTES.admin.settings}#managers`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#D6B15E]/60 bg-[#FBF4E4] px-3 text-xs font-semibold text-[#0D1F36] transition-colors hover:bg-[#F3E8CE]"
              >
                <UserCog className="size-3.5" />
                <span>Managers</span>
              </Link>
            )}
            <DashboardFilters
              preset={preset}
              customRange={customRange}
              periodLabel={dataset?.periodLabel ?? "Last 30 Days"}
              isRefreshing={isLoading}
              onSelectPreset={handleSelectPreset}
              onApplyCustomRange={handleApplyCustomRange}
              onRefresh={() => void handleRefresh()}
            />
          </div>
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

          {/* Super Admin Overall Overview: Separate Business & Location Breakdown */}
          {dataset.overallBreakdown && dataset.overallBreakdown.length > 0 && (
            <section
              aria-label="Business and Location Performance Breakdown"
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-[#142B4A] uppercase">
                    Operational Areas
                  </p>
                  <h2 className="font-serif text-lg font-semibold text-[#202833]">
                    Business &amp; Location Breakdown
                  </h2>
                </div>
                <span className="text-xs text-[#687386]">
                  Select any card to focus on that operational area
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {dataset.overallBreakdown.map((area) => {
                  const isManharArea = area.businessCode === "MANHAR"
                  return (
                    <button
                      key={area.scope}
                      type="button"
                      onClick={() => void switchScope(area.scope)}
                      className="cursor-pointer text-left focus:outline-none"
                    >
                      <SurfaceCard
                        tone="white"
                        padding="md"
                        hoverable
                        className="h-full space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={
                                isManharArea
                                  ? "flex size-9 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]"
                                  : "flex size-9 items-center justify-center rounded-xl bg-[#142B4A] text-[#D6B15E]"
                              }
                            >
                              {isManharArea ? (
                                <Building2 className="size-4" />
                              ) : (
                                <MapPin className="size-4" />
                              )}
                            </span>
                            <div>
                              <p className="font-serif text-base font-semibold text-[#202833]">
                                {area.label}
                              </p>
                              <p className="text-[11px] text-[#687386]">
                                {isManharArea ? "Flagship Business" : "ATTACH Branch"}
                              </p>
                            </div>
                          </div>
                          <ArrowUpRight className="size-4 text-[#687386]" />
                        </div>

                        <div className="grid grid-cols-2 gap-2 border-t border-[#E4E8ED] pt-3 text-xs">
                          <div>
                            <p className="text-[10px] text-[#687386] uppercase">
                              Customers
                            </p>
                            <p className="font-serif text-base font-semibold text-[#202833] tabular-nums">
                              {area.customersCount.toLocaleString("en-IN")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#687386] uppercase">
                              Stamps Issued
                            </p>
                            <p className="font-serif text-base font-semibold text-[#202833] tabular-nums">
                              {area.stampsIssued.toLocaleString("en-IN")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#687386] uppercase">
                              Bills Recorded
                            </p>
                            <p className="font-semibold text-[#202833] tabular-nums">
                              {area.billsCount.toLocaleString("en-IN")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#687386] uppercase">
                              Net Sales
                            </p>
                            <p className="font-semibold text-[#142B4A] tabular-nums">
                              {formatCurrencyInr(area.salesInr)}
                            </p>
                          </div>
                        </div>
                      </SurfaceCard>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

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
