"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Award, Bell, CreditCard, Sparkles } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { buttonVariants } from "@/components/ui/button"
import { useStoreSettings } from "@/hooks/use-store-settings"
import { ROUTES } from "@/constants/routes"
import { cn } from "@/lib/utils"

const HIGHLIGHTS = [
  {
    icon: CreditCard,
    title: "Digital Stamp Card",
    description: "Earn a stamp every boutique visit—no paper cards to lose.",
  },
  {
    icon: Award,
    title: "Atelier Privileges",
    description: "Unlock bespoke alterations, private styling, and vouchers.",
  },
  {
    icon: Bell,
    title: "Private Previews",
    description: "First notice on seasonal handloom and festive arrivals.",
  },
]

export function WelcomeSplash() {
  const router = useRouter()
  const { storeInfo } = useStoreSettings()

  return (
    <div className="relative flex flex-1 flex-col justify-between bg-[#063D2E] px-6 py-8 text-[#F8F5EC]">
      {/* Subtle architectural frame */}
      <div
        className="pointer-events-none absolute inset-3.5 rounded-[22px] border border-[#D9AD52]/20"
        aria-hidden="true"
      />

      {/* Top Row */}
      <div className="relative z-10 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D9AD52]/30 bg-[#022B20] px-3 py-1 text-[10px] font-semibold tracking-[0.18em] text-[#D9AD52] uppercase">
          <Sparkles className="size-3" />
          MANHAR Shopping Mall
        </span>
        <button
          type="button"
          onClick={() => router.push(ROUTES.customer.home)}
          className="cursor-pointer text-xs font-medium text-[#F8F5EC]/75 underline-offset-4 transition-colors hover:text-[#D9AD52] hover:underline"
        >
          Preview App →
        </button>
      </div>

      {/* Hero Center */}
      <div className="relative z-10 my-8 space-y-6">
        <div className="space-y-4">
          <VastraLogo variant="light" size="lg" showTagline />
          <h1 className="pt-2 font-serif text-3xl leading-[1.15] font-semibold text-[#F8F5EC]">
            Your digital key to timeless Indian fashion rewards.
          </h1>
          <p className="text-sm leading-relaxed text-[#F8F5EC]/75">
            Collect stamps with every visit to {storeInfo.storeTitle} and enjoy
            curated privileges designed around your wardrobe.
          </p>
        </div>

        {/* Minimal Feature List */}
        <div className="space-y-3 pt-1">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-2xl border border-[#F8F5EC]/12 bg-[#022B20]/65 p-3.5"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#F8F5EC]">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-snug text-[#F8F5EC]/68">
                    {item.description}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Bottom Action Stack */}
      <div className="relative z-10 space-y-3 pb-2">
        <Link
          href={ROUTES.customer.login}
          className={cn(
            buttonVariants({ variant: "gold", size: "lg" }),
            "h-12 w-full rounded-xl text-sm"
          )}
        >
          Sign In to My Card
        </Link>

        <Link
          href={ROUTES.customer.signup}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "h-12 w-full rounded-xl border-[#F8F5EC]/25 bg-transparent text-sm text-[#F8F5EC] hover:border-[#D9AD52] hover:bg-[#022B20] hover:text-[#F8F5EC]"
          )}
        >
          Join MANHAR Shopping Mall
        </Link>

        <p className="pt-1 text-center text-[11px] text-[#F8F5EC]/55">
          {storeInfo.location} · {storeInfo.hours}
        </p>
      </div>
    </div>
  )
}
