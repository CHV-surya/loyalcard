"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowUpRight, Gift } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { ROUTES } from "@/constants/routes"
import type { RewardStatus, TopRewardMetric } from "@/types/dashboard"
import { cn } from "@/lib/utils"

interface TopRewardsCardProps {
  rewards: TopRewardMetric[]
}

const STATUS_FILTER_OPTIONS: { value: "all" | RewardStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "popular", label: "Popular" },
  { value: "active", label: "Active" },
  { value: "seasonal", label: "Seasonal" },
]

const STATUS_BADGE_MAP: Record<
  RewardStatus,
  { label: string; tone: "gold" | "success" | "forest" | "neutral" }
> = {
  popular: { label: "Most Popular", tone: "gold" },
  active: { label: "Active", tone: "success" },
  seasonal: { label: "Seasonal", tone: "forest" },
  paused: { label: "Paused", tone: "neutral" },
}

export function TopRewardsCard({ rewards }: TopRewardsCardProps) {
  const [statusFilter, setStatusFilter] = React.useState<"all" | RewardStatus>("all")

  const filtered =
    statusFilter === "all"
      ? rewards
      : rewards.filter((r) => r.status === statusFilter)

  const maxRedemptions = Math.max(1, ...rewards.map((r) => r.redemptions))

  return (
    <SurfaceCard tone="white" padding="md" className="flex h-full flex-col">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Privilege Performance
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Top Rewards
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            Most frequently redeemed MANHAR loyalty privileges
          </p>
        </div>

        <Link
          href={ROUTES.admin.scanStamp}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#063D2E] underline-offset-4 hover:underline"
        >
          <span>Counter Billing</span>
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      {/* Filter Pills */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {STATUS_FILTER_OPTIONS.map((option) => {
          const active = statusFilter === option.value
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatusFilter(option.value)}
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

      {/* Table */}
      <div className="mt-4 flex-1 overflow-x-auto">
        {filtered.length === 0 ? (
          <EmptyState
            compact
            icon={<Gift className="size-5" />}
            title="No rewards match this status"
            description="Select another status filter to view active MANHAR privileges."
          />
        ) : (
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <th className="pb-2.5 pr-3">Reward</th>
                <th className="pb-2.5 px-3 text-center">Stamps</th>
                <th className="pb-2.5 px-3">Redemptions</th>
                <th className="pb-2.5 pl-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE]">
              {filtered.map((reward) => {
                const badge = STATUS_BADGE_MAP[reward.status]
                const barWidth = Math.max(
                  12,
                  Math.round((reward.redemptions / maxRedemptions) * 100)
                )

                return (
                  <tr
                    key={reward.id}
                    className="transition-colors hover:bg-[#FDFBF7]"
                  >
                    <td className="py-3.5 pr-3">
                      <p className="font-medium text-[#1C2321]">{reward.name}</p>
                      <p className="text-[11px] text-[#7A847F]">
                        {reward.category} · Avg. {reward.avgDaysToRedeem}d to redeem
                      </p>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <span className="inline-flex items-center rounded-lg border border-[#E5DFCF] bg-[#F8F5EC] px-2.5 py-1 text-xs font-semibold text-[#063D2E] tabular-nums">
                        {reward.requiredStamps}
                      </span>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-9 text-xs font-semibold text-[#1C2321] tabular-nums">
                          {reward.redemptions}
                        </span>
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#EFEADE]">
                          <div
                            className="h-full rounded-full bg-[#063D2E]"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 pl-3 text-right">
                      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </SurfaceCard>
  )
}
