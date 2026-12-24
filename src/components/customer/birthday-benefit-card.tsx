"use client"

import * as React from "react"
import Link from "next/link"
import { Cake, CheckCircle2, ChevronRight, Sparkles } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { ROUTES } from "@/constants/routes"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { formatCurrencyInr } from "@/lib/customer-utils"
import type { BirthdayBenefitEligibility } from "@/lib/manhar-benefits"

interface BirthdayBenefitCardProps {
  benefit: BirthdayBenefitEligibility
  compact?: boolean
}

export function BirthdayBenefitCard({
  benefit,
  compact = false,
}: BirthdayBenefitCardProps) {
  const { business } = useCustomerAuth()
  if (!benefit.hasTierBenefit) {
    if (compact) return null
    return (
      <SurfaceCard tone="ivory" padding="sm" className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-[#EFEADE] text-[#5B6662]">
              <Cake className="size-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-[#1C2321]">
                Birthday Benefit
              </p>
              <p className="text-[11px] text-[#5B6662]">
                Not included in Silver membership
              </p>
            </div>
          </div>
          <Link
            href={ROUTES.customer.payment}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#063D2E] hover:underline"
          >
            <span>Upgrade</span>
            <ChevronRight className="size-3" />
          </Link>
        </div>
        <p className="text-[11px] leading-relaxed text-[#5B6662]">
          Upgrade to <strong>Gold (₹500 · 7-day window)</strong> or{" "}
          <strong>Platinum (₹700 · 1-month window)</strong> to unlock an annual
          birthday bill benefit.
        </p>
      </SurfaceCard>
    )
  }

  return (
    <SurfaceCard
      tone={benefit.isEligibleNow ? "forest" : "white"}
      padding="sm"
      className={
        benefit.isEligibleNow
          ? "border-[#D9AD52]/65"
          : "border-[#D9AD52]/40 bg-[#FDFBF7]"
      }
    >
      <div className="flex items-start gap-3">
        <span
          className={
            benefit.isEligibleNow
              ? "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#022B20] text-[#D9AD52]"
              : "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E8CE] text-[#6E4F0E]"
          }
        >
          {benefit.alreadyRedeemedForYear ? (
            <CheckCircle2 className="size-4.5" />
          ) : (
            <Cake className="size-4.5" />
          )}
        </span>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={
                benefit.isEligibleNow
                  ? "font-serif text-sm font-semibold text-[#F8F5EC]"
                  : "font-serif text-sm font-semibold text-[#1C2321]"
              }
            >
              {benefit.tierLabel} Birthday Benefit ·{" "}
              {formatCurrencyInr(benefit.benefitCapInr)}
            </p>
            <StatusBadge
              tone={
                benefit.isEligibleNow
                  ? "gold"
                  : benefit.alreadyRedeemedForYear
                    ? "success"
                    : "neutral"
              }
            >
              {benefit.isEligibleNow ? (
                <>
                  <Sparkles className="size-3" />
                  <span>Active Now</span>
                </>
              ) : benefit.alreadyRedeemedForYear ? (
                <span>Redeemed {benefit.birthdayYear}</span>
              ) : (
                <span>
                  {benefit.tier === "platinum"
                    ? "1-Month Window"
                    : benefit.tier === "gold"
                      ? "7-Day Window"
                      : "3-Day Window"}
                </span>
              )}
            </StatusBadge>
          </div>

          <p
            className={
              benefit.isEligibleNow
                ? "text-xs leading-relaxed text-[#F8F5EC]/85"
                : "text-xs leading-relaxed text-[#5B6662]"
            }
          >
            {benefit.statusMessage}
          </p>

          {benefit.isEligibleNow && (
            <p className="pt-0.5 text-[11px] font-medium text-[#D9AD52]">
              Show your {business.name} QR pass at billing before {benefit.windowEndIso}{" "}
              to apply your {formatCurrencyInr(benefit.benefitCapInr)}{" "}
              {benefit.benefitMode === "discount" ? "discount" : "bill credit"}.
            </p>
          )}
        </div>
      </div>
    </SurfaceCard>
  )
}
