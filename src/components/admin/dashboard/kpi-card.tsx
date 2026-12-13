import * as React from "react"
import {
  Award,
  Repeat,
  Stamp,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import type { KpiIconKey, KpiMetric } from "@/types/dashboard"
import { cn } from "@/lib/utils"

const KPI_ICONS: Record<KpiIconKey, typeof Users> = {
  customers: Users,
  stamps: Stamp,
  rewards: Award,
  repeat: Repeat,
}

interface KpiCardProps {
  metric: KpiMetric
}

export function KpiCard({ metric }: KpiCardProps) {
  const Icon = KPI_ICONS[metric.iconKey]
  const isPositive = metric.trendDirection === "up"

  return (
    <SurfaceCard
      tone="white"
      padding="md"
      hoverable
      className="flex flex-col justify-between gap-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-[#5B6662]">
            {metric.title}
          </p>
          <p className="font-serif text-3xl font-semibold tracking-tight text-[#1C2321] tabular-nums">
            {metric.value}
          </p>
        </div>

        <span className="flex size-10.5 shrink-0 items-center justify-center rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] text-[#063D2E]">
          <Icon className="size-5" strokeWidth={1.85} />
        </span>
      </div>

      <div className="space-y-2 border-t border-[#EFEADE] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              isPositive
                ? "bg-[#E7F3EE] text-[#063D2E]"
                : "bg-[#FDF3DC] text-[#8B6418]"
            )}
          >
            {isPositive ? (
              <TrendingUp className="size-3" />
            ) : (
              <TrendingDown className="size-3" />
            )}
            <span>{metric.trendPercent}</span>
          </span>
          <span className="text-xs text-[#5B6662]">
            {metric.previousComparison}
          </span>
        </div>

        <p className="text-[11px] text-[#7A847F]">{metric.footnote}</p>
      </div>
    </SurfaceCard>
  )
}
