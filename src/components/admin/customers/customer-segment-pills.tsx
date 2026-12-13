"use client"

import * as React from "react"
import {
  Clock,
  Flame,
  Repeat,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react"
import { matchesCustomerSegment } from "@/lib/customer-utils"
import type { Customer, CustomerSegment } from "@/types/customer"
import { cn } from "@/lib/utils"

interface CustomerSegmentPillsProps {
  customers: Customer[]
  activeSegment: CustomerSegment
  onSelectSegment: (segment: CustomerSegment) => void
}

const SEGMENTS: {
  id: CustomerSegment
  label: string
  icon: typeof Users
}[] = [
  { id: "all", label: "All Customers", icon: Users },
  { id: "new", label: "New Customers", icon: UserPlus },
  { id: "regular", label: "Regular Customers", icon: Repeat },
  { id: "most_active", label: "Most Active", icon: Flame },
  { id: "nearing_reward", label: "Nearing Rewards", icon: Sparkles },
  { id: "inactive", label: "Inactive Customers", icon: Clock },
]

export function CustomerSegmentPills({
  customers,
  activeSegment,
  onSelectSegment,
}: CustomerSegmentPillsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="tablist"
      aria-label="Customer segments"
    >
      {SEGMENTS.map((seg) => {
        const Icon = seg.icon
        const count = customers.filter((c) =>
          matchesCustomerSegment(c, seg.id)
        ).length
        const selected = activeSegment === seg.id

        return (
          <button
            key={seg.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelectSegment(seg.id)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all duration-150",
              selected
                ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm"
                : "border-[#E5DFCF] bg-white text-[#5B6662] hover:border-[#063D2E]/35 hover:text-[#063D2E]"
            )}
          >
            <Icon
              className={cn(
                "size-3.5 shrink-0",
                selected ? "text-[#D9AD52]" : "text-[#063D2E]/75"
              )}
            />
            <span>{seg.label}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                selected
                  ? "bg-[#022B20] text-[#D9AD52]"
                  : "bg-[#EFEADE] text-[#5B6662]"
              )}
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )
}
