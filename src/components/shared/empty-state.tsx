import * as React from "react"
import { cn } from "@/lib/utils"

interface EmptyStateProps {
  icon: React.ReactNode
  title: string
  description: string
  badge?: string
  action?: React.ReactNode
  className?: string
  compact?: boolean
}

export function EmptyState({
  icon,
  title,
  description,
  badge,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8D0BE] bg-[#FDFBF7] text-center",
        compact ? "px-5 py-8" : "px-6 py-12 sm:py-16",
        className
      )}
    >
      <div className="mb-4 flex size-13 items-center justify-center rounded-2xl border border-[#E5DFCF] bg-white text-[#063D2E] shadow-vastra-sm">
        {icon}
      </div>

      {badge && (
        <span className="mb-2.5 inline-flex items-center rounded-full border border-[#D9AD52]/40 bg-[#F3E8CE]/60 px-3 py-0.5 text-[11px] font-semibold tracking-wider text-[#022B20] uppercase">
          {badge}
        </span>
      )}

      <h3 className="font-serif text-xl font-semibold text-[#1C2321]">
        {title}
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#5B6662]">
        {description}
      </p>

      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
