"use client"

import * as React from "react"
import { QRCodeSVG } from "qrcode.react"
import { Check, Gift, Maximize2, Shirt, Sparkles } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type { CustomerLoyaltyCard, LoyaltyStamp } from "@/types/loyalty"
import { cn } from "@/lib/utils"

interface LoyaltyStampCardProps {
  card: CustomerLoyaltyCard
  compact?: boolean
  onSelectStamp?: (stamp: LoyaltyStamp) => void
  onOpenFullScreenQr?: () => void
}

export function LoyaltyStampCard({
  card,
  compact = false,
  onSelectStamp,
  onOpenFullScreenQr,
}: LoyaltyStampCardProps) {
  const tierConfig =
    card.membershipTier ??
    DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(card.tier)]
  const tierStyle = getTierBadgeStyle(tierConfig.tierCode)

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] border p-4 shadow-vastra-lg sm:p-5",
        tierStyle.cardBg
      )}
    >
      {/* Architectural gold hairline inner frame */}
      <div
        className="pointer-events-none absolute inset-2.5 rounded-[18px] border border-[#D9AD52]/22"
        aria-hidden="true"
      />
      {/* Subtle corner gold accents */}
      <div
        className="pointer-events-none absolute top-2.5 right-2.5 size-6 rounded-tr-[18px] border-t-2 border-r-2 border-[#D9AD52]/55"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-2.5 left-2.5 size-6 rounded-bl-[18px] border-b-2 border-l-2 border-[#D9AD52]/55"
        aria-hidden="true"
      />

      <div className="relative z-10 space-y-4">
        {/* Card Header: MANHAR Logo + Tier / Mini QR */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <VastraLogo variant="light" size="sm" />
            <p className="mt-2 text-[10px] font-semibold tracking-[0.2em] text-[#D9AD52] uppercase">
              {card.programName}
            </p>
          </div>

          {!compact && onOpenFullScreenQr ? (
            <button
              type="button"
              onClick={onOpenFullScreenQr}
              className="group flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[#D9AD52]/40 bg-white p-1.5 shadow-xs transition-transform active:scale-95"
              aria-label="Open full-screen membership QR code"
            >
              <QRCodeSVG
                value={card.qrPayload}
                size={46}
                bgColor="#FFFFFF"
                fgColor="#063D2E"
                level="M"
              />
              <span className="inline-flex items-center gap-0.5 text-[8px] font-bold tracking-wider text-[#063D2E] uppercase">
                <Maximize2 className="size-2.5" />
                QR
              </span>
            </button>
          ) : (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide uppercase",
                tierStyle.pillBg
              )}
            >
              <Sparkles className="size-3" />
              <span>{tierConfig.displayName}</span>
            </span>
          )}
        </div>

        {/* Reward Headline Banner */}
        <div className="space-y-1.5 rounded-xl border border-[#D9AD52]/25 bg-[#022B20]/80 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Shirt className="size-4 shrink-0 text-[#D9AD52]" />
              <span className="truncate text-xs font-medium text-[#F8F5EC]">
                {card.rewardGoalTitle}
              </span>
            </div>
            <span className="shrink-0 font-mono text-xs font-bold text-[#D9AD52] tabular-nums">
              {card.stampsCollected}/{card.stampsRequired}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#F8F5EC]/75">
            <span>
              Fee: ₹{tierConfig.membershipFeeInr.toLocaleString("en-IN")}
            </span>
            <span>
              Qualifying purchase:{" "}
              <strong className="text-[#D9AD52]">
                Above ₹
                {tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}
              </strong>
            </span>
          </div>
        </div>

        {/* Full 8-Stamp Grid vs Compact Preview Bar */}
        {!compact ? (
          <div className="space-y-3 pt-0.5">
            <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
              {card.stamps.map((stamp, idx) => {
                const isFinalReward = stamp.position === card.stampsRequired
                return (
                  <button
                    key={stamp.position}
                    type="button"
                    onClick={() => onSelectStamp?.(stamp)}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className={cn(
                      "group relative flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border transition-all duration-200 active:scale-95",
                      stamp.earned
                        ? "border-[#D9AD52] bg-[#022B20] text-[#D9AD52] shadow-xs animate-in fade-in zoom-in-95"
                        : isFinalReward
                          ? "border-dashed border-[#D9AD52]/70 bg-[#022B20]/50 text-[#D9AD52]"
                          : "border-dashed border-[#F8F5EC]/25 bg-[#022B20]/30 text-[#F8F5EC]/45 hover:border-[#D9AD52]/40"
                    )}
                    aria-label={
                      stamp.earned
                        ? `Stamp ${stamp.position} collected on ${stamp.date}`
                        : isFinalReward
                          ? `Stamp ${stamp.position} unlocks ${card.rewardGoalTitle}`
                          : `Stamp ${stamp.position} remaining`
                    }
                  >
                    {stamp.earned ? (
                      <>
                        {/* MANHAR Gold Crest Stamp Seal */}
                        <span className="relative flex size-8 items-center justify-center rounded-full border border-[#F3E8CE]/60 bg-[#D9AD52] text-[#022B20] shadow-xs transition-transform group-hover:scale-105">
                          <Check className="size-4" strokeWidth={2.75} />
                        </span>
                        <span className="mt-1 text-[9px] font-medium text-[#F8F5EC]/80">
                          {stamp.date}
                        </span>
                      </>
                    ) : isFinalReward ? (
                      <>
                        <Gift className="size-5 text-[#D9AD52]" />
                        <span className="mt-1 text-[8px] font-semibold tracking-wider text-[#D9AD52] uppercase">
                          Reward
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-serif text-base font-semibold">
                          {stamp.position}
                        </span>
                        <span className="mt-0.5 text-[8px] tracking-wider uppercase">
                          Badge
                        </span>
                      </>
                    )}
                  </button>
                )
              })}
            </div>

            {/* Smooth Progress Meter */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#F8F5EC]/80">
                  {card.isCompleted
                    ? `Reward unlocked: ${card.rewardGoalTitle}`
                    : `${card.remainingStamps} more ${
                        card.remainingStamps === 1 ? "purchase" : "purchases"
                      } to unlock ${card.rewardGoalTitle}`}
                </span>
                <span className="font-semibold text-[#D9AD52] tabular-nums">
                  {card.progressPercent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#022B20]">
                <div
                  className="h-full rounded-full bg-[#D9AD52] transition-all duration-500 ease-out"
                  style={{ width: `${card.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-8 gap-1.5">
              {card.stamps.map((stamp) => (
                <div
                  key={stamp.position}
                  className={cn(
                    "h-2.5 rounded-full transition-all duration-300",
                    stamp.earned ? "bg-[#D9AD52]" : "bg-[#F8F5EC]/18"
                  )}
                />
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#F8F5EC]/80">
                {card.isCompleted ? (
                  <strong className="font-semibold text-[#D9AD52]">
                    Card complete! Reward unlocked
                  </strong>
                ) : (
                  <>
                    <strong className="font-semibold text-[#D9AD52]">
                      {card.remainingStamps} more{" "}
                      {card.remainingStamps === 1 ? "badge" : "badges"}
                    </strong>{" "}
                    for {card.rewardGoalTitle}
                  </>
                )}
              </span>
              <span className="font-semibold text-[#D9AD52] tabular-nums">
                {card.progressPercent}%
              </span>
            </div>
          </div>
        )}

        {/* Card Holder Footer */}
        <div className="flex items-end justify-between gap-3 border-t border-[#F8F5EC]/15 pt-3.5 text-xs">
          <div className="min-w-0">
            <p className="text-[9px] font-medium tracking-[0.18em] text-[#F8F5EC]/55 uppercase">
              Cardholder
            </p>
            <p className="mt-0.5 truncate font-serif text-sm font-semibold text-[#F8F5EC]">
              {card.customerName}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[9px] font-medium tracking-[0.18em] text-[#F8F5EC]/55 uppercase">
              Membership ID
            </p>
            <p className="mt-0.5 font-mono text-xs font-semibold tracking-wider text-[#D9AD52]">
              {card.membershipId}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
