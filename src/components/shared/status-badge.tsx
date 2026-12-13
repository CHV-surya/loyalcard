import * as React from "react"
import { cn } from "@/lib/utils"

type StatusTone = "forest" | "gold" | "neutral" | "success" | "warning"

const TONE_CLASSES: Record<StatusTone, string> = {
  forest: "bg-[#063D2E] text-[#F8F5EC] border-[#063D2E]",
  gold: "bg-[#F3E8CE] text-[#022B20] border-[#D9AD52]/50",
  neutral: "bg-[#EFEADE] text-[#5B6662] border-[#E5DFCF]",
  success: "bg-[#E7F3EE] text-[#063D2E] border-[#063D2E]/20",
  warning: "bg-[#FDF3DC] text-[#8B6418] border-[#D9AD52]/40",
}

export function StatusBadge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: StatusTone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}
