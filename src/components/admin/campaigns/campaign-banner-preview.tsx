import * as React from "react"
import { Cake, Megaphone, Sparkles, Ticket } from "lucide-react"
import type { CampaignBannerPreset } from "@/types/campaign"
import { cn } from "@/lib/utils"

interface CampaignBannerPreviewProps {
  preset: CampaignBannerPreset
  customBannerDataUrl?: string
  alt: string
  className?: string
}

const BANNER_PRESETS: Record<
  Exclude<CampaignBannerPreset, "custom">,
  { bg: string; fg: string; label: string; icon: typeof Sparkles }
> = {
  "winter-handloom": {
    bg: "bg-[#063D2E]",
    fg: "text-[#D9AD52]",
    label: "Winter Handloom",
    icon: Sparkles,
  },
  "festive-gold": {
    bg: "bg-[#022B20]",
    fg: "text-[#D9AD52]",
    label: "Festive Atelier",
    icon: Sparkles,
  },
  "birthday-celebration": {
    bg: "bg-[#F3E8CE]",
    fg: "text-[#063D2E]",
    label: "Birthday Gift",
    icon: Cake,
  },
  "vip-preview": {
    bg: "bg-[#063D2E]",
    fg: "text-[#F8F5EC]",
    label: "VIP Invitation",
    icon: Ticket,
  },
  "atelier-announcement": {
    bg: "bg-[#EFEADE]",
    fg: "text-[#063D2E]",
    label: "Boutique Notice",
    icon: Megaphone,
  },
}

export function CampaignBannerPreview({
  preset,
  customBannerDataUrl,
  alt,
  className,
}: CampaignBannerPreviewProps) {
  if (preset === "custom" && customBannerDataUrl) {
    return (
      <div
        className={cn(
          "relative h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-[#E5DFCF] bg-[#FDFBF7]",
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={customBannerDataUrl}
          alt={alt}
          className="size-full object-cover"
        />
      </div>
    )
  }

  const resolved =
    BANNER_PRESETS[preset === "custom" ? "winter-handloom" : preset] ??
    BANNER_PRESETS["winter-handloom"]
  const Icon = resolved.icon

  return (
    <div
      className={cn(
        "flex h-20 w-28 shrink-0 flex-col items-center justify-center rounded-xl border border-[#D9AD52]/30 px-2 text-center",
        resolved.bg,
        resolved.fg,
        className
      )}
    >
      <Icon className="size-5" />
      <span className="mt-1 text-[9px] font-semibold tracking-wider uppercase opacity-90">
        {resolved.label}
      </span>
    </div>
  )
}
