import * as React from "react"
import { Award, CheckCircle2, Gift, Sparkles, Stamp } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import type { LoyaltyStatisticsData } from "@/types/dashboard"

interface LoyaltyStatisticsCardProps {
  stats: LoyaltyStatisticsData
  periodLabel: string
}

interface StatRowProps {
  icon: React.ReactNode
  label: string
  value: string
  helper: string
  progress: number
  barColor?: string
}

function LoyaltyStatProgressRow({
  icon,
  label,
  value,
  helper,
  progress,
  barColor = "bg-[#063D2E]",
}: StatRowProps) {
  const clamped = Math.max(4, Math.min(100, progress))
  return (
    <div className="space-y-2 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#E5DFCF] bg-white text-[#063D2E]">
            {icon}
          </span>
          <div>
            <p className="text-xs font-medium text-[#5B6662]">{label}</p>
            <p className="text-[11px] text-[#7A847F]">{helper}</p>
          </div>
        </div>
        <span className="font-serif text-lg font-semibold text-[#1C2321] tabular-nums">
          {value}
        </span>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5DFCF]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  )
}

export function LoyaltyStatisticsCard({
  stats,
  periodLabel,
}: LoyaltyStatisticsCardProps) {
  const stampsProgress =
    stats.stampsGoal > 0
      ? Math.round((stats.stampsIssued / stats.stampsGoal) * 100)
      : 0

  return (
    <SurfaceCard tone="white" padding="md" className="flex h-full flex-col justify-between gap-4">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
          Program Health
        </p>
        <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
          Loyalty Statistics
        </h2>
        <p className="mt-0.5 text-xs text-[#5B6662]">{periodLabel}</p>
      </div>

      <div className="space-y-3">
        <LoyaltyStatProgressRow
          icon={<Stamp className="size-4" />}
          label="Total Stamps Issued"
          value={stats.stampsIssued.toLocaleString("en-IN")}
          helper={`${stampsProgress}% of ${stats.stampsGoal.toLocaleString("en-IN")} period milestone`}
          progress={stampsProgress}
          barColor="bg-[#063D2E]"
        />

        <LoyaltyStatProgressRow
          icon={<Gift className="size-4" />}
          label="Rewards Available"
          value={`${stats.rewardsAvailable} Active`}
          helper={`Across ${stats.activeRewardTiers} boutique privilege tiers`}
          progress={Math.round((stats.activeRewardTiers / 6) * 100)}
          barColor="bg-[#063D2E]/80"
        />

        <LoyaltyStatProgressRow
          icon={<CheckCircle2 className="size-4" />}
          label="Rewards Redeemed"
          value={stats.rewardsRedeemed.toLocaleString("en-IN")}
          helper={`${stats.redemptionRate}% redemption conversion rate`}
          progress={stats.redemptionRate}
          barColor="bg-[#D9AD52]"
        />

        <LoyaltyStatProgressRow
          icon={<Sparkles className="size-4 text-[#B58A33]" />}
          label="Close to Completing Card"
          value={`${stats.nearCompletionCount} Patrons`}
          helper="Currently at 6–7 of 8 stamps (1–2 visits away)"
          progress={stats.nearCompletionShare}
          barColor="bg-[#D9AD52]"
        />
      </div>

      {/* Subtle Brand Summary Strip */}
      <div className="flex items-center justify-between rounded-xl bg-[#063D2E] px-4 py-3 text-[#F8F5EC]">
        <div className="flex items-center gap-2.5">
          <Award className="size-4 text-[#D9AD52]" />
          <span className="text-xs font-medium text-[#F8F5EC]/85">
            Avg. Card Progress
          </span>
        </div>
        <span className="font-serif text-base font-semibold text-[#D9AD52] tabular-nums">
          {stats.averageStampsPerCard.toFixed(1)} / 8 stamps
        </span>
      </div>
    </SurfaceCard>
  )
}
