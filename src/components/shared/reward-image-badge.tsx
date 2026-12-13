import * as React from "react"
import { Award, Gift, Scissors, Shirt, Sparkles } from "lucide-react"
import type { RewardImagePreset } from "@/types/reward"
import { cn } from "@/lib/utils"

interface RewardImageBadgeProps {
  preset: RewardImagePreset
  customImageDataUrl?: string
  alt: string
  size?: "sm" | "md" | "lg"
  className?: string
}

const PRESET_STYLE: Record<
  Exclude<RewardImagePreset, "custom">,
  { icon: typeof Shirt; bg: string; fg: string; label: string }
> = {
  "linen-shirt": {
    icon: Shirt,
    bg: "bg-[#063D2E]",
    fg: "text-[#D9AD52]",
    label: "Signature Linen",
  },
  "gift-credit": {
    icon: Gift,
    bg: "bg-[#022B20]",
    fg: "text-[#D9AD52]",
    label: "Gift Credit",
  },
  "bespoke-tailoring": {
    icon: Scissors,
    bg: "bg-[#F3E8CE]",
    fg: "text-[#063D2E]",
    label: "Master Tailor",
  },
  "handloom-preview": {
    icon: Sparkles,
    bg: "bg-[#063D2E]",
    fg: "text-[#F8F5EC]",
    label: "VIP Preview",
  },
  "styling-session": {
    icon: Award,
    bg: "bg-[#EFEADE]",
    fg: "text-[#063D2E]",
    label: "Curated Style",
  },
}

export function RewardImageBadge({
  preset,
  customImageDataUrl,
  alt,
  size = "md",
  className,
}: RewardImageBadgeProps) {
  const sizeClass = {
    sm: "size-11 rounded-xl",
    md: "size-14 rounded-2xl",
    lg: "h-28 w-full rounded-2xl",
  }[size]

  if (preset === "custom" && customImageDataUrl) {
    return (
      <div
        className={cn(
          "relative shrink-0 overflow-hidden border border-[#E5DFCF] bg-[#FDFBF7]",
          sizeClass,
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={customImageDataUrl}
          alt={alt}
          className="size-full object-cover"
        />
      </div>
    )
  }

  const resolved =
    PRESET_STYLE[preset === "custom" ? "linen-shirt" : preset] ??
    PRESET_STYLE["linen-shirt"]
  const Icon = resolved.icon

  return (
    <div
      className={cn(
        "relative flex shrink-0 flex-col items-center justify-center overflow-hidden border border-[#D9AD52]/35",
        resolved.bg,
        resolved.fg,
        sizeClass,
        className
      )}
    >
      <Icon className={cn(size === "lg" ? "size-7" : size === "md" ? "size-6" : "size-5")} />
      {size === "lg" && (
        <span className="mt-1.5 text-[10px] font-semibold tracking-[0.18em] uppercase opacity-85">
          {resolved.label}
        </span>
      )}
    </div>
  )
}
