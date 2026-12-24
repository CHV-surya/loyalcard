"use client"

import * as React from "react"
import Link from "next/link"
import { ChevronRight, CreditCard, Sparkles } from "lucide-react"
import { LoyaltyStampCard } from "@/components/customer/loyalty-stamp-card"
import { PushPermissionBanner } from "@/components/customer/push-permission-banner"
import { BirthdayBenefitCard } from "@/components/customer/birthday-benefit-card"
import { MemberPrivilegesSection } from "@/components/customer/member-privileges-section"
import { InstagramReelsSection } from "@/components/customer/instagram-reels-section"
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
  const { customer, business } = useCustomerAuth()
  const { loyaltyCard, birthdayBenefit, memberPrivileges, storeInfo } =
    useCustomerWallet()

  const greeting = mounted ? getTimeGreeting() : "Welcome Back"
  const firstName = customer.name.split(" ")[0] ?? customer.name
  const storeTitle = storeInfo?.storeTitle ?? business.displayName

  return (
    <div className="space-y-6">
      {/* 1. Personalized Customer Greeting */}
      <section className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            {storeTitle} · {greeting}
          </p>
          <h1 className="mt-0.5 truncate font-serif text-2xl font-semibold text-[#1C2321]">
            {firstName}
          </h1>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
            loyaltyCard.isMembershipActive !== false
              ? getTierBadgeStyle(loyaltyCard.tier).badgeClass
              : "border-[#D8D0BE] bg-[#EFEADE] text-[#5B6662]"
          )}
        >
          <Sparkles className="size-3" />
          <span>
            {loyaltyCard.isMembershipActive !== false
              ? `${loyaltyCard.tier} Member`
              : "Standard Card"}
          </span>
        </span>
      </section>

      {/* 2. Digital Loyalty Card Preview + QR Code Access */}
      <section className="space-y-3">
        <LoyaltyStampCard
          card={loyaltyCard}
          compact
          brandName={business.name}
          brandSubtitle={business.subtitle}
        />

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

      {/* Active Birthday Benefit Highlight (when eligible in tier's calendar window) */}
      {birthdayBenefit?.isEligibleNow && (
        <BirthdayBenefitCard benefit={birthdayBenefit} compact />
      )}

      {/* 3. Member Privileges (Silver, Gold, Platinum Comparison + Upgrade Links) */}
      <MemberPrivilegesSection
        currentTier={loyaltyCard.tier}
        isMembershipActive={loyaltyCard.isMembershipActive !== false}
        privileges={memberPrivileges}
      />

      {/* 4. Latest Instagram Reels (2–3s Muted Preview Videos) */}
      <InstagramReelsSection />
    </div>
  )
}
