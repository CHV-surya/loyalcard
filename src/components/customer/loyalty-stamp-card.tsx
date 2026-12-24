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
import { formatCurrencyInr } from "@/lib/customer-utils"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  getTierDefaultMinNinthPurchaseInr,
  getTierDefaultRewardCreditInr,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type { CustomerLoyaltyCard, LoyaltyStamp } from "@/types/loyalty"
import { DEFAULT_LEGACY_COMPLETION_REWARD_TITLE } from "@/types/store-settings"
import { cn } from "@/lib/utils"

interface LoyaltyStampCardProps {
  card: CustomerLoyaltyCard
  compact?: boolean
  brandName?: string
  brandSubtitle?: string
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
  brandName,
  brandSubtitle,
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
    getTierDefaultRewardCreditInr(tierCode)
  const minNinthPurchaseInr =
    tierConfig.minNinthPurchaseInr ??
    getTierDefaultMinNinthPurchaseInr(tierCode)
  const totalSlots = Math.max(2, card.stampsRequired || 8)
  const rewardStepLabel = totalSlots === 8 ? "9th" : `#${totalSlots + 1}`
  const customStoreRewardTitle =
    card.storeCompletionRewardTitle &&
    card.storeCompletionRewardTitle.trim().length > 0 &&
    card.storeCompletionRewardTitle.trim().toLowerCase() !==
      DEFAULT_LEGACY_COMPLETION_REWARD_TITLE.toLowerCase()
      ? card.storeCompletionRewardTitle.trim()
      : null
  const isNinthRewardReady =
    isMembershipActive &&
    (card.isEligibleForNinthReward || card.stampsCollected >= totalSlots)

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
                  safely preserved — please contact{" "}
                  {brandName?.trim() || "MANHAR Shopping Mall"} staff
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
  // Membership-based palettes:
  //   Silver:   Premium Metallic Silver / Brushed Steel + Dark Charcoal Typography
  //   Gold:     Premium Deep Forest Green
  //   Platinum: Elegant Premium Maroon
  // =========================================================================
  const stampByPos = new Map<number, LoyaltyStamp>()
  for (const s of card.stamps) {
    stampByPos.set(s.position, s)
  }

  const cardTheme =
    tierCode === "silver"
      ? {
          logoVariant: "light" as const,
          frameBorder: "border-white/22",
          cornerBorder: "border-[#DCE3EA]/65",
          programText: "text-white/90",
          qrBorder: "border-white/45",
          qrFg: "#1E242B",
          qrLabel: "text-[#1E242B]",
          bannerBg:
            "border-white/25 bg-[#1E242B]/65",
          bannerTitle: "text-white",
          bannerAccent: "text-white",
          bannerMuted: "text-white/80",
          crownIcon: "text-[#E2E8F0]",
          centerReady:
            "border-white bg-gradient-to-br from-[#F1F5F9] via-[#CBD5E1] to-[#94A3B8] text-[#141A20] shadow-[0_0_22px_rgba(226,232,240,0.45)] ring-4 ring-white/30",
          centerLocked:
            "border-dashed border-white/60 bg-[#1E242B]/85 text-white shadow-inner",
          centerReadyIcon: "text-[#141A20]",
          centerLockedIcon: "text-white",
          centerReadyAmount: "text-[#141A20]",
          centerLockedAmount: "text-white",
          centerReadySub: "text-[#141A20]",
          centerLockedSub: "text-white/85",
          badgeEarned:
            "border-white/80 bg-[#1E242B] text-white shadow-sm animate-in fade-in zoom-in-95",
          badgeUnearned:
            "border-dashed border-white/35 bg-[#1E242B]/40 text-white/75 hover:border-white/70",
          badgeCheckCircle:
            "border-white/60 bg-gradient-to-br from-white to-[#CBD5E1] text-[#141A20]",
          badgeDate: "text-white/90",
          progressText: "text-white/85",
          progressPct: "text-white",
          progressTrack: "bg-[#1E242B]/80",
          progressFill: "bg-white",
          compactDotEarned: "border-white bg-white text-[#1E242B]",
          compactDotUnearned:
            "border-white/35 bg-[#1E242B]/55 text-white/70",
          compactGiftReady:
            "border-white bg-gradient-to-r from-white to-[#CBD5E1] text-[#141A20]",
          compactGiftLocked:
            "border-dashed border-white/60 bg-[#1E242B]/80 text-white",
          compactMetaText: "text-white/85",
          compactStrong: "text-white",
          footerBorder: "border-white/20",
          footerLabel: "text-white/65",
          footerName: "text-white",
          footerId: "text-white",
        }
      : tierCode === "platinum"
        ? {
            logoVariant: "light" as const,
            frameBorder: "border-[#E8C39E]/25",
            cornerBorder: "border-[#E8C39E]/60",
            programText: "text-[#E8C39E]",
            qrBorder: "border-[#E8C39E]/45",
            qrFg: "#3F0D1D",
            qrLabel: "text-[#3F0D1D]",
            bannerBg: "border-[#E8C39E]/28 bg-[#240710]/80",
            bannerTitle: "text-[#FCF6F7]",
            bannerAccent: "text-[#E8C39E]",
            bannerMuted: "text-[#FCF6F7]/75",
            crownIcon: "text-[#E8C39E]",
            centerReady:
              "border-[#FCF6F7] bg-gradient-to-br from-[#F0D1B0] via-[#E2B890] to-[#C2936A] text-[#240710] shadow-[0_0_24px_rgba(232,195,158,0.5)] ring-4 ring-[#E8C39E]/30",
            centerLocked:
              "border-dashed border-[#E8C39E]/80 bg-[#240710]/90 text-[#E8C39E] shadow-inner",
            centerReadyIcon: "text-[#240710]",
            centerLockedIcon: "text-[#E8C39E]",
            centerReadyAmount: "text-[#240710]",
            centerLockedAmount: "text-[#FCF6F7]",
            centerReadySub: "text-[#240710]",
            centerLockedSub: "text-[#E8C39E]/90",
            badgeEarned:
              "border-[#E8C39E] bg-[#240710] text-[#E8C39E] shadow-sm animate-in fade-in zoom-in-95",
            badgeUnearned:
              "border-dashed border-[#FCF6F7]/30 bg-[#240710]/45 text-[#FCF6F7]/65 hover:border-[#E8C39E]/60",
            badgeCheckCircle:
              "border-[#FCF6F7]/50 bg-[#E8C39E] text-[#240710]",
            badgeDate: "text-[#FCF6F7]/90",
            progressText: "text-[#FCF6F7]/85",
            progressPct: "text-[#E8C39E]",
            progressTrack: "bg-[#240710]",
            progressFill: "bg-[#E8C39E]",
            compactDotEarned: "border-[#E8C39E] bg-[#E8C39E] text-[#240710]",
            compactDotUnearned:
              "border-[#FCF6F7]/25 bg-[#240710]/55 text-[#FCF6F7]/55",
            compactGiftReady: "border-[#FCF6F7] bg-[#E8C39E] text-[#240710]",
            compactGiftLocked:
              "border-dashed border-[#E8C39E]/70 bg-[#240710] text-[#E8C39E]",
            compactMetaText: "text-[#FCF6F7]/85",
            compactStrong: "text-[#E8C39E]",
            footerBorder: "border-[#FCF6F7]/15",
            footerLabel: "text-[#FCF6F7]/60",
            footerName: "text-[#FCF6F7]",
            footerId: "text-[#E8C39E]",
          }
        : {
            // Gold: Deep Forest Green
            logoVariant: "light" as const,
            frameBorder: "border-[#D9AD52]/22",
            cornerBorder: "border-[#D9AD52]/55",
            programText: "text-[#D9AD52]",
            qrBorder: "border-[#D9AD52]/40",
            qrFg: "#063D2E",
            qrLabel: "text-[#063D2E]",
            bannerBg: "border-[#D9AD52]/25 bg-[#022B20]/80",
            bannerTitle: "text-[#F8F5EC]",
            bannerAccent: "text-[#D9AD52]",
            bannerMuted: "text-[#F8F5EC]/75",
            crownIcon: "text-[#D9AD52]",
            centerReady:
              "border-[#F3E8CE] bg-gradient-to-br from-[#E4BD68] via-[#D9AD52] to-[#B6892C] text-[#022B20] shadow-[0_0_24px_rgba(217,173,82,0.55)] ring-4 ring-[#D9AD52]/30",
            centerLocked:
              "border-dashed border-[#D9AD52]/80 bg-[#022B20]/90 text-[#D9AD52] shadow-inner",
            centerReadyIcon: "text-[#022B20]",
            centerLockedIcon: "text-[#D9AD52]",
            centerReadyAmount: "text-[#022B20]",
            centerLockedAmount: "text-[#F8F5EC]",
            centerReadySub: "text-[#022B20]",
            centerLockedSub: "text-[#D9AD52]/85",
            badgeEarned:
              "border-[#D9AD52] bg-[#022B20] text-[#D9AD52] shadow-sm animate-in fade-in zoom-in-95",
            badgeUnearned:
              "border-dashed border-[#F8F5EC]/30 bg-[#022B20]/35 text-[#F8F5EC]/55 hover:border-[#D9AD52]/55",
            badgeCheckCircle:
              "border-[#F3E8CE]/60 bg-[#D9AD52] text-[#022B20]",
            badgeDate: "text-[#F8F5EC]/85",
            progressText: "text-[#F8F5EC]/85",
            progressPct: "text-[#D9AD52]",
            progressTrack: "bg-[#022B20]",
            progressFill: "bg-[#D9AD52]",
            compactDotEarned: "border-[#D9AD52] bg-[#D9AD52] text-[#022B20]",
            compactDotUnearned:
              "border-[#F8F5EC]/25 bg-[#022B20]/50 text-[#F8F5EC]/45",
            compactGiftReady: "border-[#F3E8CE] bg-[#D9AD52] text-[#022B20]",
            compactGiftLocked:
              "border-dashed border-[#D9AD52]/65 bg-[#022B20] text-[#D9AD52]",
            compactMetaText: "text-[#F8F5EC]/85",
            compactStrong: "text-[#D9AD52]",
            footerBorder: "border-[#F8F5EC]/15",
            footerLabel: "text-[#F8F5EC]/55",
            footerName: "text-[#F8F5EC]",
            footerId: "text-[#D9AD52]",
          }

  return (
    <div
      data-membership-tier={tierCode}
      className={cn(
        "relative overflow-hidden rounded-[24px] border p-4 shadow-vastra-lg sm:p-5",
        tierStyle.cardBg
      )}
    >
      {/* Subtle metallic highlight sheen for Silver cards */}
      {tierCode === "silver" && (
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-white/0 via-white/14 to-white/5"
          aria-hidden="true"
        />
      )}
      {/* Architectural hairline inner frame */}
      <div
        className={cn(
          "pointer-events-none absolute inset-2.5 rounded-[18px] border",
          cardTheme.frameBorder
        )}
        aria-hidden="true"
      />
      <div
        className={cn(
          "pointer-events-none absolute top-2.5 right-2.5 size-6 rounded-tr-[18px] border-t-2 border-r-2",
          cardTheme.cornerBorder
        )}
        aria-hidden="true"
      />
      <div
        className={cn(
          "pointer-events-none absolute bottom-2.5 left-2.5 size-6 rounded-bl-[18px] border-b-2 border-l-2",
          cardTheme.cornerBorder
        )}
        aria-hidden="true"
      />

      <div className="relative z-10 space-y-4">
        {/* Card Header: MANHAR Logo + Tier / Mini QR */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <VastraLogo
              variant={cardTheme.logoVariant}
              size="sm"
              brandName={brandName}
              brandSubtitle={brandSubtitle}
            />
            <p
              className={cn(
                "mt-2 text-[10px] font-semibold tracking-[0.2em] uppercase",
                cardTheme.programText
              )}
            >
              {card.programName}
            </p>
          </div>

          {!compact && onOpenFullScreenQr ? (
            <button
              type="button"
              onClick={onOpenFullScreenQr}
              className={cn(
                "group flex cursor-pointer flex-col items-center gap-1 rounded-xl border bg-white p-1.5 shadow-xs transition-transform active:scale-95",
                cardTheme.qrBorder
              )}
              aria-label="Open full-screen membership QR code"
            >
              <QRCodeSVG
                value={card.qrPayload}
                size={46}
                bgColor="#FFFFFF"
                fgColor={cardTheme.qrFg}
                level="M"
              />
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-[8px] font-bold tracking-wider uppercase",
                  cardTheme.qrLabel
                )}
              >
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
        <div
          className={cn(
            "space-y-1.5 rounded-xl border px-3 py-2.5",
            cardTheme.bannerBg
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Crown className={cn("size-4 shrink-0", cardTheme.crownIcon)} />
              <span
                className={cn("truncate text-xs font-medium", cardTheme.bannerTitle)}
              >
                {customStoreRewardTitle
                  ? `${customStoreRewardTitle} · ${formatCurrencyInr(creditAmount)}`
                  : `${rewardStepLabel} Purchase: ${formatCurrencyInr(creditAmount)} Free Credit`}
              </span>
            </div>
            <span
              className={cn(
                "shrink-0 font-mono text-xs font-bold tabular-nums",
                cardTheme.bannerAccent
              )}
            >
              {card.stampsCollected}/{totalSlots} + {rewardStepLabel}
            </span>
          </div>
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 text-[10px]",
              cardTheme.bannerMuted
            )}
          >
            <span>
              Fee: {formatCurrencyInr(tierConfig.membershipFeeInr)} ·
              Qualifying:{" "}
              <strong className={cardTheme.bannerAccent}>
                {formatCurrencyInr(tierConfig.minQualifyingPurchaseInr)}
              </strong>
              {(card.stampsPerPurchase ?? 1) > 1 && (
                <>
                  {" "}
                  ·{" "}
                  <strong className={cardTheme.bannerAccent}>
                    +{card.stampsPerPurchase}/bill
                  </strong>
                </>
              )}
            </span>
            <span>
              Min {rewardStepLabel} bill:{" "}
              <strong className={cardTheme.bannerAccent}>
                {formatCurrencyInr(minNinthPurchaseInr)}
              </strong>
            </span>
          </div>
        </div>

        {/* FULL CIRCULAR BADGE RING (8 Outer + 1 Centre Reward when 8; dynamic grid otherwise) */}
        {!compact ? (
          <div className="space-y-3 pt-0.5">
            {totalSlots === 8 ? (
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
                            ? cardTheme.centerReady
                            : cardTheme.centerLocked
                        )}
                      >
                        <Gift
                          className={cn(
                            "size-5",
                            isNinthRewardReady
                              ? cardTheme.centerReadyIcon
                              : cardTheme.centerLockedIcon
                          )}
                        />
                        <span
                          className={cn(
                            "mt-0.5 font-serif text-sm leading-tight font-bold tabular-nums",
                            isNinthRewardReady
                              ? cardTheme.centerReadyAmount
                              : cardTheme.centerLockedAmount
                          )}
                        >
                          {formatCurrencyInr(creditAmount)}
                        </span>
                        <span
                          className={cn(
                            "text-[8px] font-bold tracking-wider uppercase",
                            isNinthRewardReady
                              ? cardTheme.centerReadySub
                              : cardTheme.centerLockedSub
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
                          ? cardTheme.badgeEarned
                          : cardTheme.badgeUnearned
                      )}
                      aria-label={
                        stamp.earned
                          ? `Badge ${slot} of ${totalSlots} earned on ${stamp.date}`
                          : `Badge ${slot} of ${totalSlots} remaining`
                      }
                    >
                      {stamp.earned ? (
                        <>
                          <span
                            className={cn(
                              "flex size-8 items-center justify-center rounded-full border shadow-xs transition-transform group-hover:scale-105",
                              cardTheme.badgeCheckCircle
                            )}
                          >
                            <Check className="size-4" strokeWidth={2.8} />
                          </span>
                          <span
                            className={cn("mt-1 text-[9px] font-medium", cardTheme.badgeDate)}
                          >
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
            ) : (
              <div
                className="mx-auto grid max-w-[320px] grid-cols-4 gap-2.5 sm:gap-3"
                aria-label={`${totalSlots}-badge loyalty card`}
              >
                {Array.from({ length: totalSlots }, (_, idx) => idx + 1).map(
                  (slot, idx) => {
                    const stamp = stampByPos.get(slot) ?? {
                      position: slot,
                      earned: false,
                    }
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => onSelectStamp?.(stamp)}
                        style={{ animationDelay: `${idx * 25}ms` }}
                        className={cn(
                          "group relative flex aspect-square cursor-pointer flex-col items-center justify-center rounded-full border-2 transition-all duration-200 active:scale-95",
                          stamp.earned
                            ? cardTheme.badgeEarned
                            : cardTheme.badgeUnearned
                        )}
                        aria-label={
                          stamp.earned
                            ? `Badge ${slot} of ${totalSlots} earned on ${stamp.date}`
                            : `Badge ${slot} of ${totalSlots} remaining`
                        }
                      >
                        {stamp.earned ? (
                          <>
                            <span
                              className={cn(
                                "flex size-7 items-center justify-center rounded-full border shadow-xs transition-transform group-hover:scale-105",
                                cardTheme.badgeCheckCircle
                              )}
                            >
                              <Check className="size-3.5" strokeWidth={2.8} />
                            </span>
                            <span
                              className={cn("mt-0.5 text-[8px] font-medium", cardTheme.badgeDate)}
                            >
                              {stamp.date}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="font-serif text-sm font-semibold">
                              {slot}
                            </span>
                            <span className="text-[7px] tracking-wider uppercase">
                              Badge
                            </span>
                          </>
                        )}
                      </button>
                    )
                  }
                )}
                <div
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center rounded-full border-2 p-1 text-center transition-all duration-300",
                    isNinthRewardReady
                      ? cardTheme.centerReady
                      : cardTheme.centerLocked
                  )}
                >
                  <Gift
                    className={cn(
                      "size-4",
                      isNinthRewardReady
                        ? cardTheme.centerReadyIcon
                        : cardTheme.centerLockedIcon
                    )}
                  />
                  <span
                    className={cn(
                      "mt-0.5 font-serif text-xs leading-tight font-bold tabular-nums",
                      isNinthRewardReady
                        ? cardTheme.centerReadyAmount
                        : cardTheme.centerLockedAmount
                    )}
                  >
                    {formatCurrencyInr(creditAmount)}
                  </span>
                  <span
                    className={cn(
                      "text-[7px] font-bold tracking-wider uppercase",
                      isNinthRewardReady
                        ? cardTheme.centerReadySub
                        : cardTheme.centerLockedSub
                    )}
                  >
                    {isNinthRewardReady ? "Ready!" : "Reward"}
                  </span>
                </div>
              </div>
            )}

            {/* Smooth Progress Meter */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className={cardTheme.progressText}>
                  {isNinthRewardReady
                    ? `All ${totalSlots} active badges complete! Redeem ${formatCurrencyInr(creditAmount)} free shopping on a purchase of ${formatCurrencyInr(minNinthPurchaseInr)}+.`
                    : `Complete ${card.remainingStamps} more ${
                        card.remainingStamps === 1 ? "badge" : "badges"
                      } for ${formatCurrencyInr(creditAmount)} free shopping (min bill ${formatCurrencyInr(minNinthPurchaseInr)})`}
                </span>
                <span
                  className={cn("font-semibold tabular-nums", cardTheme.progressPct)}
                >
                  {card.progressPercent}%
                </span>
              </div>
              <div
                className={cn(
                  "h-2 w-full overflow-hidden rounded-full",
                  cardTheme.progressTrack
                )}
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500 ease-out",
                    cardTheme.progressFill
                  )}
                  style={{ width: `${card.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        ) : (
          /* Compact Home Preview: Dynamic Circular Dots + Reward Pill */
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <div
                className="grid flex-1 gap-1.5"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(totalSlots, 10)}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: totalSlots }, (_, idx) => idx + 1).map(
                  (pos) => {
                    const earned = stampByPos.get(pos)?.earned ?? false
                    return (
                      <div
                        key={pos}
                        className={cn(
                          "flex aspect-square items-center justify-center rounded-full border text-[9px] font-bold transition-all",
                          earned
                            ? cardTheme.compactDotEarned
                            : cardTheme.compactDotUnearned
                        )}
                      >
                        {earned ? (
                          <Check className="size-2.5" strokeWidth={3} />
                        ) : (
                          pos
                        )}
                      </div>
                    )
                  }
                )}
              </div>

              <div
                className={cn(
                  "flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold",
                  isNinthRewardReady
                    ? cardTheme.compactGiftReady
                    : cardTheme.compactGiftLocked
                )}
              >
                <Gift className="size-3" />
                <span>{formatCurrencyInr(creditAmount)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={cardTheme.compactMetaText}>
                {isNinthRewardReady ? (
                  <strong className={cn("font-semibold", cardTheme.compactStrong)}>
                    {rewardStepLabel}-purchase {formatCurrencyInr(creditAmount)}{" "}
                    free shopping ready!
                  </strong>
                ) : (
                  <>
                    Complete{" "}
                    <strong className={cn("font-semibold", cardTheme.compactStrong)}>
                      {card.remainingStamps} more{" "}
                      {card.remainingStamps === 1 ? "badge" : "badges"}
                    </strong>{" "}
                    for {formatCurrencyInr(creditAmount)} free shopping
                  </>
                )}
              </span>
              <span
                className={cn("font-semibold tabular-nums", cardTheme.compactStrong)}
              >
                {card.progressPercent}%
              </span>
            </div>
          </div>
        )}

        {/* Card Holder Footer */}
        <div
          className={cn(
            "flex items-end justify-between gap-3 border-t pt-3.5 text-xs",
            cardTheme.footerBorder
          )}
        >
          <div className="min-w-0">
            <p
              className={cn(
                "text-[9px] font-medium tracking-[0.18em] uppercase",
                cardTheme.footerLabel
              )}
            >
              Cardholder
            </p>
            <p
              className={cn(
                "mt-0.5 truncate font-serif text-sm font-semibold",
                cardTheme.footerName
              )}
            >
              {card.customerName}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p
              className={cn(
                "text-[9px] font-medium tracking-[0.18em] uppercase",
                cardTheme.footerLabel
              )}
            >
              Membership ID
            </p>
            <p
              className={cn(
                "mt-0.5 font-mono text-xs font-semibold tracking-wider",
                cardTheme.footerId
              )}
            >
              {card.membershipId}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
