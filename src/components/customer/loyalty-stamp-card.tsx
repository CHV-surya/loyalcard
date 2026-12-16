"use client"

import * as React from "react"
import { QRCodeSVG } from "qrcode.react"
import {
  AlertCircle,
  Check,
  Crown,
  Gift,
  Maximize2,
  Sparkles,
  UserCheck,
} from "lucide-react"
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

/**
 * Spatial 3x3 ring mapping for the 9-position loyalty card:
 * - Positions 1..8 form a clockwise outer ring around the card.
 * - Position 9 sits in the exact centre as the 9th-purchase reward medallion.
 */
const NINE_POSITION_GRID_SLOTS: readonly (number | "center")[] = [
  1,
  2,
  3,
  8,
  "center",
  4,
  7,
  6,
  5,
] as const

export function LoyaltyStampCard({
  card,
  compact = false,
  onSelectStamp,
  onOpenFullScreenQr,
}: LoyaltyStampCardProps) {
  const tierCode = normalizeTierCode(card.tier)
  const tierConfig =
    card.membershipTier ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode]
  const tierStyle = getTierBadgeStyle(tierConfig.tierCode)
  const isMembershipActive = card.isMembershipActive !== false
  const creditAmount =
    card.rewardCreditAmountInr ??
    tierConfig.rewardMaxValueInr ??
    (tierCode === "platinum" ? 1000 : tierCode === "gold" ? 800 : 300)
  const isNinthRewardReady =
    isMembershipActive &&
    (card.isEligibleForNinthReward ||
      card.stampsCollected >= card.stampsRequired)

  // =========================================================================
  // STANDARD NON-MEMBERSHIP CUSTOMER CARD (when membership is inactive > 6m)
  // =========================================================================
  if (!isMembershipActive) {
    return (
      <div className="relative overflow-hidden rounded-[24px] border border-[#D8D0BE] bg-gradient-to-br from-[#2B3330] via-[#343E3A] to-[#1F2523] p-4 text-[#F8F5EC] shadow-vastra-lg sm:p-5">
        <div
          className="pointer-events-none absolute inset-2.5 rounded-[18px] border border-[#F8F5EC]/12"
          aria-hidden="true"
        />

        <div className="relative z-10 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <VastraLogo variant="light" size="sm" />
              <p className="mt-2 text-[10px] font-semibold tracking-[0.18em] text-[#C8D0CD] uppercase">
                Standard Customer Card
              </p>
            </div>

            {!compact && onOpenFullScreenQr ? (
              <button
                type="button"
                onClick={onOpenFullScreenQr}
                className="group flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[#F8F5EC]/25 bg-white p-1.5 shadow-xs transition-transform active:scale-95"
                aria-label="Open full-screen customer QR code"
              >
                <QRCodeSVG
                  value={card.qrPayload}
                  size={46}
                  bgColor="#FFFFFF"
                  fgColor="#1C2321"
                  level="M"
                />
                <span className="inline-flex items-center gap-0.5 text-[8px] font-bold tracking-wider text-[#1C2321] uppercase">
                  <Maximize2 className="size-2.5" />
                  QR
                </span>
              </button>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#F8F5EC]/25 bg-[#1C2321]/70 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[#D8DFDC] uppercase">
                <UserCheck className="size-3" />
                <span>Standard</span>
              </span>
            )}
          </div>

          <div className="rounded-xl border border-[#F8F5EC]/15 bg-[#1C2321]/70 px-3.5 py-3 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#D9AD52]" />
              <div className="space-y-1">
                <p className="font-semibold text-[#F8F5EC]">
                  Membership Inactive (6+ Months)
                </p>
                <p className="text-[11px] leading-relaxed text-[#D0D8D5]">
                  Your previous {tierConfig.displayName} membership became
                  inactive after more than 6 calendar months without a
                  qualifying store transaction. All past bills and history are
                  safely preserved — please contact MANHAR Shopping Mall staff
                  for assistance.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-end justify-between gap-3 border-t border-[#F8F5EC]/12 pt-3.5 text-xs">
            <div className="min-w-0">
              <p className="text-[9px] font-medium tracking-[0.18em] text-[#F8F5EC]/55 uppercase">
                Customer
              </p>
              <p className="mt-0.5 truncate font-serif text-sm font-semibold text-[#F8F5EC]">
                {card.customerName}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[9px] font-medium tracking-[0.18em] text-[#F8F5EC]/55 uppercase">
                Customer ID
              </p>
              <p className="mt-0.5 font-mono text-xs font-semibold tracking-wider text-[#D8DFDC]">
                {card.membershipId}
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // ACTIVE NINE-POSITION LOYALTY CARD (8 Outer Circular Badges + Centre 9th Reward)
  // =========================================================================
  const stampByPos = new Map<number, LoyaltyStamp>()
  for (const s of card.stamps) {
    stampByPos.set(s.position, s)
  }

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

        {/* 9th-Purchase Reward Headline Banner */}
        <div className="space-y-1.5 rounded-xl border border-[#D9AD52]/25 bg-[#022B20]/80 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Crown className="size-4 shrink-0 text-[#D9AD52]" />
              <span className="truncate text-xs font-medium text-[#F8F5EC]">
                9th Purchase: ₹{creditAmount.toLocaleString("en-IN")} Free
                Credit
              </span>
            </div>
            <span className="shrink-0 font-mono text-xs font-bold text-[#D9AD52] tabular-nums">
              {card.stampsCollected}/8 + 9th
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#F8F5EC]/75">
            <span>
              Fee: ₹{tierConfig.membershipFeeInr.toLocaleString("en-IN")}
            </span>
            <span>
              Qualifying min:{" "}
              <strong className="text-[#D9AD52]">
                ₹{tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}
              </strong>
            </span>
          </div>
        </div>

        {/* FULL NINE-POSITION CIRCULAR BADGE RING (8 Outer + 1 Centre Reward) */}
        {!compact ? (
          <div className="space-y-3 pt-0.5">
            <div
              className="mx-auto grid max-w-[300px] grid-cols-3 gap-3 sm:max-w-[320px] sm:gap-3.5"
              aria-label="Nine-position loyalty card"
            >
              {NINE_POSITION_GRID_SLOTS.map((slot, idx) => {
                if (slot === "center") {
                  return (
                    <div
                      key="center-9th"
                      aria-label={
                        isNinthRewardReady
                          ? `Position 9 centre reward ready: ₹${creditAmount} free purchase credit`
                          : `Position 9 centre reward locked: ₹${creditAmount} free purchase credit after 8 purchases`
                      }
                      className={cn(
                        "relative flex aspect-square flex-col items-center justify-center rounded-full border-2 p-1 text-center transition-all duration-300",
                        isNinthRewardReady
                          ? "border-[#F3E8CE] bg-gradient-to-br from-[#E4BD68] via-[#D9AD52] to-[#B6892C] text-[#022B20] shadow-[0_0_24px_rgba(217,173,82,0.55)] ring-4 ring-[#D9AD52]/30"
                          : "border-dashed border-[#D9AD52]/80 bg-[#022B20]/90 text-[#D9AD52] shadow-inner"
                      )}
                    >
                      <Gift
                        className={cn(
                          "size-5",
                          isNinthRewardReady
                            ? "text-[#022B20]"
                            : "text-[#D9AD52]"
                        )}
                      />
                      <span
                        className={cn(
                          "mt-0.5 font-serif text-sm leading-tight font-bold tabular-nums",
                          isNinthRewardReady
                            ? "text-[#022B20]"
                            : "text-[#F8F5EC]"
                        )}
                      >
                        ₹{creditAmount.toLocaleString("en-IN")}
                      </span>
                      <span
                        className={cn(
                          "text-[8px] font-bold tracking-wider uppercase",
                          isNinthRewardReady
                            ? "text-[#022B20]"
                            : "text-[#D9AD52]/85"
                        )}
                      >
                        {isNinthRewardReady ? "9th Ready!" : "9th Reward"}
                      </span>
                    </div>
                  )
                }

                const stamp = stampByPos.get(slot) ?? {
                  position: slot,
                  earned: false,
                }
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => onSelectStamp?.(stamp)}
                    style={{ animationDelay: `${idx * 35}ms` }}
                    className={cn(
                      "group relative flex aspect-square cursor-pointer flex-col items-center justify-center rounded-full border-2 transition-all duration-200 active:scale-95",
                      stamp.earned
                        ? "border-[#D9AD52] bg-[#022B20] text-[#D9AD52] shadow-sm animate-in fade-in zoom-in-95"
                        : "border-dashed border-[#F8F5EC]/30 bg-[#022B20]/35 text-[#F8F5EC]/55 hover:border-[#D9AD52]/55"
                    )}
                    aria-label={
                      stamp.earned
                        ? `Badge ${slot} of 8 earned on ${stamp.date}`
                        : `Badge ${slot} of 8 remaining`
                    }
                  >
                    {stamp.earned ? (
                      <>
                        <span className="flex size-8 items-center justify-center rounded-full border border-[#F3E8CE]/60 bg-[#D9AD52] text-[#022B20] shadow-xs transition-transform group-hover:scale-105">
                          <Check className="size-4" strokeWidth={2.8} />
                        </span>
                        <span className="mt-1 text-[9px] font-medium text-[#F8F5EC]/85">
                          {stamp.date}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-serif text-base font-semibold">
                          {slot}
                        </span>
                        <span className="text-[8px] tracking-wider uppercase">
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
                <span className="text-[#F8F5EC]/85">
                  {isNinthRewardReady
                    ? `All 8 outer badges complete! Redeem ₹${creditAmount.toLocaleString("en-IN")} on your 9th purchase.`
                    : `${card.remainingStamps} more qualifying ${
                        card.remainingStamps === 1 ? "purchase" : "purchases"
                      } to unlock your 9th-purchase ₹${creditAmount.toLocaleString("en-IN")} credit`}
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
          /* Compact Home Preview: 8 Circular Dots + 9th Centre Reward Pill */
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <div className="grid flex-1 grid-cols-8 gap-1.5">
                {Array.from({ length: 8 }, (_, idx) => idx + 1).map((pos) => {
                  const earned = stampByPos.get(pos)?.earned ?? false
                  return (
                    <div
                      key={pos}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-full border text-[9px] font-bold transition-all",
                        earned
                          ? "border-[#D9AD52] bg-[#D9AD52] text-[#022B20]"
                          : "border-[#F8F5EC]/25 bg-[#022B20]/50 text-[#F8F5EC]/45"
                      )}
                    >
                      {earned ? <Check className="size-2.5" strokeWidth={3} /> : pos}
                    </div>
                  )
                })}
              </div>

              <div
                className={cn(
                  "flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold",
                  isNinthRewardReady
                    ? "border-[#F3E8CE] bg-[#D9AD52] text-[#022B20]"
                    : "border-dashed border-[#D9AD52]/65 bg-[#022B20] text-[#D9AD52]"
                )}
              >
                <Gift className="size-3" />
                <span>₹{creditAmount.toLocaleString("en-IN")}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[#F8F5EC]/85">
                {isNinthRewardReady ? (
                  <strong className="font-semibold text-[#D9AD52]">
                    9th-purchase ₹{creditAmount.toLocaleString("en-IN")} credit
                    ready!
                  </strong>
                ) : (
                  <>
                    <strong className="font-semibold text-[#D9AD52]">
                      {card.remainingStamps} more{" "}
                      {card.remainingStamps === 1 ? "badge" : "badges"}
                    </strong>{" "}
                    for 9th-purchase ₹{creditAmount.toLocaleString("en-IN")}{" "}
                    credit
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
