"use client"

import * as React from "react"
import {
  Activity,
  Gift,
  Search,
  Stamp,
  Store,
  UserPlus,
  X,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import type {
  ActivityStatus,
  ActivityType,
  DashboardActivityItem,
} from "@/types/dashboard"
import { cn } from "@/lib/utils"

interface RecentActivityCardProps {
  activities: DashboardActivityItem[]
}

const ACTIVITY_FILTER_OPTIONS: { value: "all" | ActivityType; label: string }[] = [
  { value: "all", label: "All Activity" },
  { value: "registration", label: "Registrations" },
  { value: "stamp", label: "Stamps Added" },
  { value: "reward", label: "Rewards Redeemed" },
  { value: "visit", label: "Store Visits" },
]

const TYPE_META: Record<
  ActivityType,
  { label: string; icon: typeof Stamp; iconBg: string }
> = {
  registration: {
    label: "Registration",
    icon: UserPlus,
    iconBg: "bg-[#E7F3EE] text-[#063D2E]",
  },
  stamp: {
    label: "Stamp Added",
    icon: Stamp,
    iconBg: "bg-[#063D2E] text-[#D9AD52]",
  },
  reward: {
    label: "Reward Redeemed",
    icon: Gift,
    iconBg: "bg-[#F3E8CE] text-[#022B20]",
  },
  visit: {
    label: "Store Visit",
    icon: Store,
    iconBg: "bg-[#EFEADE] text-[#063D2E]",
  },
}

const STATUS_META: Record<
  ActivityStatus,
  { label: string; tone: "success" | "gold" | "forest" | "neutral" }
> = {
  verified: { label: "Verified", tone: "success" },
  redeemed: { label: "Redeemed", tone: "gold" },
  new: { label: "New Member", tone: "forest" },
  completed: { label: "Checked In", tone: "neutral" },
}

export function RecentActivityCard({ activities }: RecentActivityCardProps) {
  const [typeFilter, setTypeFilter] = React.useState<"all" | ActivityType>("all")
  const [query, setQuery] = React.useState("")

  const normalizedQuery = query.trim().toLowerCase()

  const filtered = activities.filter((item) => {
    const matchesType = typeFilter === "all" || item.type === typeFilter
    const matchesQuery =
      !normalizedQuery ||
      item.customerName.toLowerCase().includes(normalizedQuery) ||
      item.memberCode.toLowerCase().includes(normalizedQuery) ||
      item.summary.toLowerCase().includes(normalizedQuery)
    return matchesType && matchesQuery
  })

  const hasActiveFilters = typeFilter !== "all" || query.length > 0

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-4">
      {/* Header & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Boutique Timeline
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Recent Activity
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            Live feed of enrollments, stamp issuances, visits, and redemptions
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5B6662]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patron or ID..."
            aria-label="Search recent activity"
            className="h-9.5 pl-9 pr-8 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#5B6662] hover:text-[#1C2321]"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Activity Type Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by activity type"
        >
          {ACTIVITY_FILTER_OPTIONS.map((option) => {
            const active = typeFilter === option.value
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setTypeFilter(option.value)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                    : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/35 hover:text-[#063D2E]"
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        <span className="text-xs text-[#5B6662] tabular-nums">
          Showing <strong className="text-[#1C2321]">{filtered.length}</strong> of{" "}
          {activities.length} events
        </span>
      </div>

      {/* Responsive Table */}
      {filtered.length === 0 ? (
        <EmptyState
          compact
          icon={<Activity className="size-5" />}
          title="No matching activity"
          description="No boutique events matched your selected activity filter or search keyword."
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setTypeFilter("all")
                  setQuery("")
                }}
              >
                Reset Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <th className="pb-2.5 pr-4">Customer</th>
                <th className="pb-2.5 px-3">Activity</th>
                <th className="pb-2.5 px-3">Date & Time</th>
                <th className="pb-2.5 pl-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE]">
              {filtered.map((item) => {
                const typeMeta = TYPE_META[item.type]
                const statusMeta = STATUS_META[item.status]
                const Icon = typeMeta.icon

                return (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-[#FDFBF7]"
                  >
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-3">
                        <Avatar size="sm" className="size-8.5 shrink-0">
                          <AvatarFallback className="bg-[#EFEADE] text-xs font-semibold text-[#063D2E]">
                            {item.customerInitials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#1C2321]">
                            {item.customerName}
                          </p>
                          <p className="font-mono text-[11px] text-[#7A847F]">
                            {item.memberCode}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={cn(
                            "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                            typeMeta.iconBg
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#1C2321]">
                            {typeMeta.label}
                          </p>
                          <p className="text-xs text-[#5B6662]">{item.summary}</p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap text-xs text-[#5B6662]">
                      {item.timestamp}
                    </td>

                    <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                      <StatusBadge tone={statusMeta.tone}>
                        {statusMeta.label}
                      </StatusBadge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </SurfaceCard>
  )
}
