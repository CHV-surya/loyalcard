"use client"

import * as React from "react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { BarChart2 } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { EmptyState } from "@/components/shared/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { useMounted } from "@/hooks/use-mounted"
import { useStoreAuth } from "@/hooks/use-auth"
import type { ChartGranularity, VisitTrendPoint } from "@/types/dashboard"
import { cn } from "@/lib/utils"

interface VisitAnalyticsChartProps {
  seriesByGranularity: Record<ChartGranularity, VisitTrendPoint[]>
  granularity: ChartGranularity
  onGranularityChange: (next: ChartGranularity) => void
  periodLabel: string
}

const GRANULARITY_OPTIONS: { value: ChartGranularity; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
]

interface CustomTooltipProps {
  active?: boolean
  payload?: Array<{
    payload: VisitTrendPoint
  }>
  label?: string
}

function VisitTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload
  if (!point) return null

  const repeatPct =
    point.totalVisits > 0
      ? Math.round((point.repeatVisits / point.totalVisits) * 100)
      : 0

  return (
    <div className="min-w-[190px] rounded-xl border border-[#E5DFCF] bg-white p-3.5 shadow-vastra">
      <p className="font-serif text-sm font-semibold text-[#1C2321]">{label}</p>
      <div className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#5B6662]">
            <span className="size-2 rounded-full bg-[#063D2E]" />
            Total Visits
          </span>
          <span className="font-semibold text-[#1C2321] tabular-nums">
            {point.totalVisits.toLocaleString("en-IN")}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#5B6662]">
            <span className="size-2 rounded-full bg-[#D9AD52]" />
            Repeat Visits
          </span>
          <span className="font-semibold text-[#1C2321] tabular-nums">
            {point.repeatVisits.toLocaleString("en-IN")} ({repeatPct}%)
          </span>
        </div>

        <div className="my-1.5 border-t border-[#EFEADE]" />

        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-[#5B6662]">New Enrollments</span>
          <span className="font-medium text-[#063D2E] tabular-nums">
            +{point.newMembers}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-[#5B6662]">Stamps Issued</span>
          <span className="font-medium text-[#063D2E] tabular-nums">
            {point.stampsIssued.toLocaleString("en-IN")}
          </span>
        </div>
      </div>
    </div>
  )
}

export function VisitAnalyticsChart({
  seriesByGranularity,
  granularity,
  onGranularityChange,
  periodLabel,
}: VisitAnalyticsChartProps) {
  const mounted = useMounted()
  const { business } = useStoreAuth()
  const isAttach = business.code === "ATTACH"
  const primaryColor = isAttach ? "#142B4A" : "#063D2E"
  const deepColor = isAttach ? "#0D1F36" : "#022B20"
  const goldColor = isAttach ? "#D6B15E" : "#D9AD52"
  const gridColor = isAttach ? "#E4E8ED" : "#E5DFCF"
  const tickColor = isAttach ? "#687386" : "#5B6662"
  const data = seriesByGranularity[granularity] ?? []

  const totalVisitsInSeries = data.reduce((sum, pt) => sum + pt.totalVisits, 0)
  const totalRepeatInSeries = data.reduce((sum, pt) => sum + pt.repeatVisits, 0)
  const avgRepeatRate =
    totalVisitsInSeries > 0
      ? Math.round((totalRepeatInSeries / totalVisitsInSeries) * 100)
      : 0

  return (
    <SurfaceCard tone="white" padding="md" className="flex h-full flex-col">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Patron Footfall & Retention
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Customer Visit Trends
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            {periodLabel} · Comparing total visits against returning circle members
          </p>
        </div>

        {/* Daily / Weekly / Monthly Switcher */}
        <div
          className="inline-flex w-fit rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-1"
          role="tablist"
          aria-label="Chart granularity"
        >
          {GRANULARITY_OPTIONS.map((option) => {
            const active = granularity === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onGranularityChange(option.value)}
                className={cn(
                  "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150",
                  active
                    ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                    : "text-[#5B6662] hover:text-[#063D2E]"
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Legend & Quick Metrics Strip */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-medium text-[#1C2321]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#063D2E]" />
            Total Visits
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-[#1C2321]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#D9AD52]" />
            Returning Patrons
          </span>
        </div>

        <div className="flex items-center gap-4 text-[#5B6662]">
          <span>
            In view:{" "}
            <strong className="font-semibold text-[#1C2321] tabular-nums">
              {totalVisitsInSeries.toLocaleString("en-IN")}
            </strong>
          </span>
          <span>
            Repeat share:{" "}
            <strong className="font-semibold text-[#063D2E] tabular-nums">
              {avgRepeatRate}%
            </strong>
          </span>
        </div>
      </div>

      {/* Chart Area */}
      <div className="mt-5 h-[290px] w-full">
        {data.length === 0 ? (
          <EmptyState
            compact
            icon={<BarChart2 className="size-5" />}
            title="No visit data for this period"
            description="Try choosing a wider date window or another chart granularity."
          />
        ) : !mounted ? (
          <div className="flex h-full flex-col justify-end gap-3 pt-4">
            <Skeleton className="h-full w-full rounded-xl bg-[#EFEADE]" />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={290} minWidth={0}>
            <AreaChart
              data={data}
              margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient id="vastraTotalFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={primaryColor} stopOpacity={0.18} />
                  <stop offset="95%" stopColor={primaryColor} stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="vastraRepeatFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={goldColor} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={goldColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 4"
                vertical={false}
                stroke={gridColor}
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: tickColor, fontSize: 11 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: tickColor, fontSize: 11 }}
                allowDecimals={false}
              />
              <Tooltip
                content={<VisitTooltip />}
                cursor={{ stroke: primaryColor, strokeOpacity: 0.25, strokeWidth: 1.5 }}
              />
              <Area
                type="monotone"
                dataKey="totalVisits"
                name="Total Visits"
                stroke={primaryColor}
                strokeWidth={2.4}
                fill="url(#vastraTotalFill)"
                activeDot={{
                  r: 5,
                  fill: primaryColor,
                  stroke: "#FFFFFF",
                  strokeWidth: 2,
                }}
              />
              <Area
                type="monotone"
                dataKey="repeatVisits"
                name="Repeat Visits"
                stroke={goldColor}
                strokeWidth={2.2}
                fill="url(#vastraRepeatFill)"
                activeDot={{
                  r: 5,
                  fill: goldColor,
                  stroke: deepColor,
                  strokeWidth: 2,
                }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </SurfaceCard>
  )
}
