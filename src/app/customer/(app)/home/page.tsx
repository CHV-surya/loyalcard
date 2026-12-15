"use client"

import * as React from "react"
import Link from "next/link"
import { Award, ChevronRight, CreditCard, Sparkles } from "lucide-react"
import { LoyaltyStampCard } from "@/components/customer/loyalty-stamp-card"
import { PushPermissionBanner } from "@/components/customer/push-permission-banner"
import { BirthdayBenefitCard } from "@/components/customer/birthday-benefit-card"
import { MemberPrivilegesSection } from "@/components/customer/member-privileges-section"
import { InstagramReelsSection } from "@/components/customer/instagram-reels-section"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { useMounted } from "@/hooks/use-mounted"
import { useCustomerWallet } from "@/hooks/use-customer-wallet"
import { ROUTES } from "@/constants/routes"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { cn } from "@/lib/utils"

function getTimeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good Morning"
  if (hour < 17) return "Good Afternoon"
  return "Good Evening"
}

export default function CustomerHomePage() {
  const mounted = useMounted()
  const { customer } = useCustomerAuth()
  const {
    loyaltyCard,
    rewards,
    manharDiscountPercent,
    birthdayBenefit,
    memberPrivileges,
  } = useCustomerWallet()

  const greeting = mounted ? getTimeGreeting() : "Welcome Back"
  const firstName = customer.name.split(" ")[0] ?? customer.name
  const availableRewards = rewards.filter((r) => r.status === "available")

  return (
    <div className="space-y-6">
      {/* 1. Personalized Customer Greeting */}
      <section className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            MANHAR Shopping Mall · {greeting}
          </p>
          <h1 className="mt-0.5 truncate font-serif text-2xl font-semibold text-[#1C2321]">
            {firstName}
          </h1>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
            getTierBadgeStyle(loyaltyCard.tier).badgeClass
          )}
        >
          <Sparkles className="size-3" />
          <span>{loyaltyCard.tier} Member</span>
        </span>
      </section>

      {/* 2. Digital Loyalty Card Preview + QR Code Access */}
      <section className="space-y-3">
        <LoyaltyStampCard card={loyaltyCard} compact />

        <Link
          href={ROUTES.customer.card}
          className={cn(
            buttonVariants({ variant: "gold", size: "lg" }),
            "h-12 w-full rounded-2xl text-sm shadow-vastra-sm"
          )}
        >
          <CreditCard className="size-4.5" />
          <span>Open My Loyalty Card &amp; QR</span>
          <ChevronRight className="ml-auto size-4" />
        </Link>
      </section>

      {/* Non-Intrusive Web Push Notification Permission Prompt */}
      <PushPermissionBanner />

      {/* Active Birthday Benefit Highlight (when eligible in 3-day calendar window) */}
      {birthdayBenefit?.isEligibleNow && (
        <BirthdayBenefitCard benefit={birthdayBenefit} compact />
      )}

      {/* 3. Available Rewards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Available Rewards
            </h2>
            <p className="text-[11px] text-[#5B6662]">
              {availableRewards.length} unlocked with your{" "}
              {loyaltyCard.stampsCollected} badges
            </p>
          </div>
          <Link
            href={ROUTES.customer.rewards}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#063D2E]"
          >
            All rewards
            <ChevronRight className="size-3.5" />
          </Link>
        </div>

        {availableRewards.length === 0 ? (
          <SurfaceCard tone="ivory" padding="sm">
            <p className="text-xs text-[#5B6662]">
              Collect {loyaltyCard.remainingStamps} more{" "}
              {loyaltyCard.remainingStamps === 1 ? "badge" : "badges"} to unlock{" "}
              <strong className="text-[#063D2E]">
                {loyaltyCard.rewardGoalTitle}
              </strong>
              .
            </p>
          </SurfaceCard>
        ) : (
          <div className="space-y-2.5">
            {availableRewards.slice(0, 2).map((reward) => (
              <Link
                key={reward.id}
                href={ROUTES.customer.rewards}
                className="flex items-center gap-3 rounded-2xl border border-[#D9AD52]/50 bg-white p-3.5 shadow-vastra-sm transition-all active:scale-[0.99]"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
                  <Award className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-sm font-semibold text-[#1C2321]">
                    {reward.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[#5B6662]">
                    {reward.expiryText}
                  </p>
                </div>
                <StatusBadge tone="gold" className="shrink-0">
                  Unlocked
                </StatusBadge>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 4. Member Privileges (Silver, Gold, Platinum Comparison + Upgrade Links) */}
      <MemberPrivilegesSection
        currentTier={loyaltyCard.tier}
        manharDiscountPercent={manharDiscountPercent}
        privileges={memberPrivileges}
      />

      {/* 5. Latest Instagram Reels (2–3s Muted Preview Videos) */}
      <InstagramReelsSection />
    </div>
  )
}
