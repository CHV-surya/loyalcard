"use client"

import * as React from "react"
import { Clock, Flame, Sparkles, UserPlus } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import type {
  CustomerInsightItem,
  CustomerInsightTab,
} from "@/types/dashboard"
import { cn } from "@/lib/utils"

interface CustomerInsightsCardProps {
  insights: Record<CustomerInsightTab, CustomerInsightItem[]>
}

const INSIGHT_TABS: {
  id: CustomerInsightTab
  label: string
  icon: typeof Flame
}[] = [
  { id: "active", label: "Most Active", icon: Flame },
  { id: "near_reward", label: "Near Reward", icon: Sparkles },
  { id: "recent", label: "New Members", icon: UserPlus },
  { id: "inactive", label: "Lapsed", icon: Clock },
]

export function CustomerInsightsCard({ insights }: CustomerInsightsCardProps) {
  const [activeTab, setActiveTab] = React.useState<CustomerInsightTab>("near_reward")
  const items = insights[activeTab] ?? []

  return (
    <SurfaceCard tone="white" padding="md" className="flex h-full flex-col">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
          Patron Segments
        </p>
        <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
          Customer Insights
        </h2>
        <p className="mt-0.5 text-xs text-[#5B6662]">
          Quick snapshot of high-value, near-milestone, and dormant patrons
        </p>
      </div>

      {/* Segment Switcher */}
      <div
        className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-1 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4"
        role="tablist"
        aria-label="Customer insight segments"
      >
        {INSIGHT_TABS.map((tab) => {
          const Icon = tab.icon
          const selected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all",
                selected
                  ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                  : "text-[#5B6662] hover:text-[#063D2E]"
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Member List */}
      <div className="mt-4 flex-1 space-y-2.5">
        {items.map((patron) => {
          const hasStampProgress =
            typeof patron.stampsEarned === "number" &&
            typeof patron.stampsRequired === "number"
          const pct = hasStampProgress
            ? Math.round((patron.stampsEarned! / patron.stampsRequired!) * 100)
            : 0

          return (
            <div
              key={patron.id}
              className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5 transition-colors hover:border-[#D9AD52]/50"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar size="sm" className="size-9 shrink-0">
                    <AvatarFallback className="bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
                      {patron.initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#1C2321]">
                        {patron.name}
                      </p>
                      <span className="hidden rounded bg-[#EFEADE] px-1.5 py-0.5 text-[10px] font-medium text-[#5B6662] sm:inline">
                        {patron.tier}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[#5B6662]">
                      {patron.secondaryNote}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-xs font-semibold text-[#063D2E] tabular-nums">
                    {patron.primaryMetric}
                  </p>
                  <StatusBadge
                    tone={
                      activeTab === "inactive"
                        ? "warning"
                        : activeTab === "near_reward"
                          ? "gold"
                          : activeTab === "recent"
                            ? "forest"
                            : "success"
                    }
                    className="mt-1"
                  >
                    {patron.badgeText}
                  </StatusBadge>
                </div>
              </div>

              {hasStampProgress && (
                <div className="mt-2.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5DFCF]">
                    <div
                      className="h-full rounded-full bg-[#D9AD52]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-[#8B6418] tabular-nums">
                    {pct}%
                  </span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </SurfaceCard>
  )
}
