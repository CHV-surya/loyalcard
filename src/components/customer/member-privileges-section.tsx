"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowUpRight,
  Award,
  Cake,
  CheckCircle2,
  Crown,
  Gift,
  Percent,
  Sparkles,
} from "lucide-react"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { ROUTES } from "@/constants/routes"
import {
  buildMemberPrivilegesList,
  isValidUpgradeTransition,
  type MemberPrivilegeCardData,
} from "@/lib/manhar-benefits"
import { normalizeTierCode } from "@/lib/membership-rules"
import type { MembershipTierLabel } from "@/types/membership"
import { cn } from "@/lib/utils"

interface MemberPrivilegesSectionProps {
  currentTier: MembershipTierLabel
  isMembershipActive?: boolean
  existingFeePaidInr?: number
  privileges?: MemberPrivilegeCardData[]
}

const TIER_CARD_THEMES = {
  silver: {
    container:
      "border-[#C2CCC8]/75 bg-gradient-to-br from-[#F7F9F8] via-white to-[#EEF2F0] text-[#1C2321]",
    badge: "bg-[#E7ECEA] text-[#2F3F3A] border-[#C2CCC8]",
    accent: "text-[#063D2E]",
    muted: "text-[#5B6662]",
    divider: "border-[#E3E9E6]",
    iconBg: "bg-[#223B34] text-[#D8E2DF]",
  },
  gold: {
    container:
      "border-[#D9AD52]/75 bg-gradient-to-br from-[#063D2E] via-[#094736] to-[#022B20] text-[#F8F5EC]",
    badge: "bg-[#D9AD52] text-[#022B20] border-[#D9AD52]",
    accent: "text-[#D9AD52]",
    muted: "text-[#F8F5EC]/80",
    divider: "border-[#F8F5EC]/15",
    iconBg: "bg-[#022B20] text-[#D9AD52] border border-[#D9AD52]/40",
  },
  platinum: {
    container:
      "border-[#9FB0AB]/70 bg-gradient-to-br from-[#142320] via-[#1C302B] to-[#0B1412] text-[#F5F8F7]",
    badge: "bg-[#E6ECEA] text-[#0E1917] border-[#CBD7D3]",
    accent: "text-[#E6ECEA]",
    muted: "text-[#D4DFDC]/80",
    divider: "border-[#E6ECEA]/15",
    iconBg: "bg-[#0B1412] text-[#D9AD52] border border-[#B8C7C2]/40",
  },
} as const

export function MemberPrivilegesSection({
  currentTier,
  isMembershipActive = true,
  existingFeePaidInr,
  privileges,
}: MemberPrivilegesSectionProps) {
  const currentCode = normalizeTierCode(currentTier)
  const list =
    privileges && privileges.length > 0
      ? privileges
      : buildMemberPrivilegesList(undefined)
  const currentPlanFee =
    existingFeePaidInr ??
    list.find((p) => p.tierCode === currentCode)?.membershipFeeInr ??
    250

  return (
    <section className="space-y-3" aria-label="Member Privileges">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            MANHAR Shopping Mall Tiers
          </p>
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Member Privileges
          </h2>
        </div>
        <StatusBadge tone="forest">
          <Percent className="size-3" />
          <span>50% · 80% · 100% Share</span>
        </StatusBadge>
      </div>

      {currentCode === "platinum" && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#063D2E]/25 bg-[#E7F3EE] px-3.5 py-2.5 text-xs font-medium text-[#022B20]">
          <Crown className="size-4 shrink-0 text-[#B58A33]" />
          <span>
            You already enjoy our highest membership —{" "}
            <strong>Platinum</strong> with 100% of the MANHAR discount and ₹700
            birthday benefit.
          </span>
        </div>
      )}

      <div className="space-y-3">
        {list.map((plan) => {
          const theme = TIER_CARD_THEMES[plan.tierCode]
          const isCurrent = isMembershipActive && plan.tierCode === currentCode
          const canUpgrade =
            isMembershipActive &&
            isValidUpgradeTransition(currentCode, plan.tierCode)
          const upgradeDiff = Math.max(0, plan.membershipFeeInr - currentPlanFee)

          return (
            <div
              key={plan.tierCode}
              className={cn(
                "rounded-2xl border p-4 shadow-vastra-sm transition-all",
                theme.container,
                isCurrent && "ring-2 ring-[#D9AD52] ring-offset-2 ring-offset-[#F8F5EC]"
              )}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      theme.iconBg
                    )}
                  >
                    {plan.tierCode === "platinum" ? (
                      <Crown className="size-4" />
                    ) : plan.tierCode === "gold" ? (
                      <Sparkles className="size-4" />
                    ) : (
                      <Award className="size-4" />
                    )}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-serif text-base font-semibold">
                        {plan.displayName} Membership
                      </h3>
                      {isCurrent && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
                            theme.badge
                          )}
                        >
                          <CheckCircle2 className="size-2.5" />
                          Current Plan
                        </span>
                      )}
                    </div>
                    <p className={cn("text-[11px]", theme.muted)}>
                      Min qualifying purchase: ₹
                      {plan.minQualifyingPurchaseInr.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <p className={cn("font-serif text-lg font-bold tabular-nums", theme.accent)}>
                    ₹{plan.membershipFeeInr.toLocaleString("en-IN")}
                  </p>
                  <p className={cn("text-[10px]", theme.muted)}>
                    Membership Fee
                  </p>
                </div>
              </div>

              {/* Benefit Grid */}
              <div
                className={cn(
                  "mt-3 grid grid-cols-1 gap-2 border-t pt-3 text-xs",
                  theme.divider
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("inline-flex items-center gap-1.5", theme.muted)}>
                    <Percent className="size-3.5 shrink-0" />
                    <span>Membership Discount</span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {plan.discountSharePercent}% of MANHAR Offer Discount
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className={cn("inline-flex items-center gap-1.5", theme.muted)}>
                    <Cake className="size-3.5 shrink-0" />
                    <span>Birthday Benefit</span>
                  </span>
                  <span className="text-right font-semibold">
                    {plan.tierCode === "platinum"
                      ? `₹${plan.birthdayBenefitInr.toLocaleString("en-IN")} (1-month window)`
                      : plan.tierCode === "gold"
                        ? `₹${plan.birthdayBenefitInr.toLocaleString("en-IN")} (7-day window)`
                        : `₹${plan.birthdayBenefitInr.toLocaleString("en-IN")} (3-day window)`}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className={cn("inline-flex items-center gap-1.5", theme.muted)}>
                    <Gift className="size-3.5 shrink-0" />
                    <span>9th-Purchase Reward</span>
                  </span>
                  <span className="text-right font-semibold">
                    {plan.eightBadgeRewardTitle}
                  </span>
                </div>
              </div>

              {/* Upgrade CTA (Only for strictly higher tiers — shows difference payable) */}
              {canUpgrade && (
                <div className={cn("mt-3 border-t pt-3", theme.divider)}>
                  <Link
                    href={`${ROUTES.customer.payment}?plan=${plan.tierCode}`}
                    className={cn(
                      buttonVariants({
                        variant: plan.tierCode === "gold" ? "gold" : "outline",
                        size: "sm",
                      }),
                      plan.tierCode === "platinum" &&
                        "border-[#CBD7D3]/50 bg-[#F5F8F7] text-[#0E1917] hover:bg-white",
                      "h-9 w-full rounded-xl text-xs font-semibold"
                    )}
                  >
                    <span>
                      Upgrade to {plan.displayName} (Pay ₹
                      {upgradeDiff.toLocaleString("en-IN")} diff)
                    </span>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
