import * as React from "react"
import { UserCheck, UserMinus, UserPlus, Users } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { getCustomerSummaryStats } from "@/lib/customer-utils"
import type { Customer } from "@/types/customer"

interface CustomerSummaryCardsProps {
  customers: Customer[]
}

export function CustomerSummaryCards({ customers }: CustomerSummaryCardsProps) {
  const stats = getCustomerSummaryStats(customers)
  const activePct =
    stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0
  const inactivePct =
    stats.total > 0 ? Math.round((stats.inactive / stats.total) * 100) : 0

  const cards = [
    {
      title: "Total Customers",
      value: stats.total.toLocaleString("en-IN"),
      subtext: `${stats.vip} Platinum / VIP patrons enrolled`,
      icon: Users,
      iconClasses: "bg-[#F8F5EC] text-[#063D2E] border-[#E5DFCF]",
    },
    {
      title: "Active Customers",
      value: stats.active.toLocaleString("en-IN"),
      subtext: `${activePct}% of registered MANHAR members`,
      icon: UserCheck,
      iconClasses: "bg-[#E7F3EE] text-[#063D2E] border-[#063D2E]/15",
    },
    {
      title: "New This Month",
      value: stats.newThisMonth.toLocaleString("en-IN"),
      subtext: "Registered during December 2026",
      icon: UserPlus,
      iconClasses: "bg-[#F3E8CE]/70 text-[#022B20] border-[#D9AD52]/40",
    },
    {
      title: "Inactive Customers",
      value: stats.inactive.toLocaleString("en-IN"),
      subtext: `${inactivePct}% · Candidates for re-engagement`,
      icon: UserMinus,
      iconClasses: "bg-[#EFEADE] text-[#5B6662] border-[#E5DFCF]",
    },
  ]

  return (
    <section
      aria-label="Customer Summary Metrics"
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
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${card.iconClasses}`}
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
