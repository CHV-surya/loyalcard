import * as React from "react"
import { Award, CheckCircle2, Gift, RotateCcw } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import type {
  RewardDefinition,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"

interface RewardsSummaryCardsProps {
  definitions: RewardDefinition[]
  vouchers: RewardVoucher[]
  redemptions: RewardRedemption[]
}

export function RewardsSummaryCards({
  definitions,
  vouchers,
  redemptions,
}: RewardsSummaryCardsProps) {
  const activeRewardsCount = definitions.filter((d) => d.status === "active").length
  const eligibleVouchersCount = vouchers.filter((v) => v.status === "eligible").length
  const totalRedemptions = redemptions.length
  const completedCycles = redemptions.filter((r) => r.cycleResetApplied).length

  const cards = [
    {
      title: "Active Rewards",
      value: `${activeRewardsCount} / ${definitions.length}`,
      subtext: "Configured VASTRA loyalty privileges",
      icon: Gift,
      iconBg: "bg-[#F8F5EC] text-[#063D2E] border-[#E5DFCF]",
    },
    {
      title: "Eligible Vouchers",
      value: eligibleVouchersCount.toLocaleString("en-IN"),
      subtext: "Ready for in-store counter redemption",
      icon: Award,
      iconBg: "bg-[#F3E8CE]/75 text-[#022B20] border-[#D9AD52]/40",
    },
    {
      title: "Rewards Redeemed",
      value: totalRedemptions.toLocaleString("en-IN"),
      subtext: "Verified redemptions recorded",
      icon: CheckCircle2,
      iconBg: "bg-[#E7F3EE] text-[#063D2E] border-[#063D2E]/15",
    },
    {
      title: "Completed 8-Stamp Cycles",
      value: completedCycles.toLocaleString("en-IN"),
      subtext: "Cards reset to fresh cycles post-redemption",
      icon: RotateCcw,
      iconBg: "bg-[#EFEADE] text-[#063D2E] border-[#E5DFCF]",
    },
  ]

  return (
    <section
      aria-label="Rewards Summary Metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <SurfaceCard
            key={card.title}
            tone="white"
            padding="md"
            hoverable
            className="flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium tracking-wide text-[#5B6662]">
                  {card.title}
                </p>
                <p className="font-serif text-3xl font-semibold text-[#1C2321] tabular-nums">
                  {card.value}
                </p>
              </div>
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${card.iconBg}`}
              >
                <Icon className="size-5" strokeWidth={1.85} />
              </span>
            </div>
            <p className="border-t border-[#EFEADE] pt-2.5 text-xs text-[#5B6662]">
              {card.subtext}
            </p>
          </SurfaceCard>
        )
      })}
    </section>
  )
}
