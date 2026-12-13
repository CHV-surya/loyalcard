import * as React from "react"
import {
  CalendarClock,
  CheckCircle2,
  Megaphone,
  Radio,
  Users,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import type { Campaign } from "@/types/campaign"

interface CampaignsSummaryCardsProps {
  campaigns: Campaign[]
}

export function CampaignsSummaryCards({
  campaigns,
}: CampaignsSummaryCardsProps) {
  const total = campaigns.length
  const active = campaigns.filter((c) => c.status === "active").length
  const scheduled = campaigns.filter((c) => c.status === "scheduled").length
  const completed = campaigns.filter((c) => c.status === "completed").length
  const totalTargeted = campaigns.reduce(
    (sum, c) => sum + c.targetedCustomerIds.length,
    0
  )

  const cards = [
    {
      title: "Total Campaigns",
      value: total,
      subtext: "All MANHAR retention initiatives",
      icon: Megaphone,
      iconBg: "bg-[#F8F5EC] text-[#063D2E] border-[#E5DFCF]",
    },
    {
      title: "Active Campaigns",
      value: active,
      subtext: "Live in customer notification centre",
      icon: Radio,
      iconBg: "bg-[#E7F3EE] text-[#063D2E] border-[#063D2E]/15",
    },
    {
      title: "Scheduled",
      value: scheduled,
      subtext: "Queued for upcoming window",
      icon: CalendarClock,
      iconBg: "bg-[#F3E8CE]/75 text-[#022B20] border-[#D9AD52]/40",
    },
    {
      title: "Completed",
      value: completed,
      subtext: "Finished seasonal campaigns",
      icon: CheckCircle2,
      iconBg: "bg-[#EFEADE] text-[#063D2E] border-[#E5DFCF]",
    },
    {
      title: "Targeted Customers",
      value: totalTargeted,
      subtext: "Cumulative segmented reach",
      icon: Users,
      iconBg: "bg-[#063D2E] text-[#D9AD52] border-[#063D2E]",
    },
  ]

  return (
    <section
      aria-label="Campaign Summary Metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <SurfaceCard
            key={card.title}
            tone="white"
            padding="sm"
            hoverable
            className="flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-[#5B6662]">
                  {card.title}
                </p>
                <p className="mt-1 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                  {card.value.toLocaleString("en-IN")}
                </p>
              </div>
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-xl border ${card.iconBg}`}
              >
                <Icon className="size-4.5" strokeWidth={1.85} />
              </span>
            </div>
            <p className="border-t border-[#EFEADE] pt-2 text-[11px] text-[#7A847F]">
              {card.subtext}
            </p>
          </SurfaceCard>
        )
      })}
    </section>
  )
}
