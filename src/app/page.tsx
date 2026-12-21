"use client"

import Link from "next/link"
import {
  ArrowRight,
  KeyRound,
  LayoutDashboard,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { useStoreSettings } from "@/hooks/use-store-settings"
import { cn } from "@/lib/utils"

export default function VastraPortalPage() {
  const { storeInfo } = useStoreSettings()
  return (
    <div className="flex min-h-screen flex-col bg-[#F8F5EC]">
      {/* Minimal Top Bar */}
      <header className="border-b border-[#E5DFCF] bg-[#FDFBF7]/90 backdrop-blur-sm">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <VastraLogo variant="dark" size="md" showTagline />
          <div className="flex items-center gap-3">
            <StatusBadge tone="gold" className="hidden sm:inline-flex">
              Phase 1 · Foundation
            </StatusBadge>
            <Link
              href={ROUTES.auth.login}
              className={cn(buttonVariants({ variant: "default", size: "sm" }))}
            >
              Store Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        {/* Hero Statement */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#D9AD52]/40 bg-white px-3.5 py-1.5 text-xs font-medium text-[#063D2E] shadow-vastra-sm">
            <Sparkles className="size-3.5 text-[#D9AD52]" />
            <span>{storeInfo.storeTitle} · Digital Loyalty Platform</span>
          </div>

          <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight text-[#1C2321] sm:text-5xl">
            {BRAND.tagline}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-[#5B6662]">
            A digital loyalty and patron retention platform crafted exclusively
            for <span className="font-semibold text-[#063D2E]">{BRAND.name}</span>—built around
            digital stamp cards, bespoke rewards, and thoughtful retail hospitality.
          </p>
        </div>

        {/* Two Primary Interfaces */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Store Admin Interface */}
          <SurfaceCard
            padding="lg"
            hoverable
            className="flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-[#063D2E] text-[#D9AD52] shadow-vastra-sm">
                  <LayoutDashboard className="size-5.5" />
                </span>
                <StatusBadge tone="forest">Desktop-First</StatusBadge>
              </div>

              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#1C2321]">
                  Store Admin Dashboard
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5B6662]">
                  Responsive web workspace for the MANHAR store owner and
                  associates, with Admin & Staff role support, collapsible
                  sidebar navigation, and store notification center.
                </p>
              </div>

              <ul className="grid grid-cols-2 gap-2 pt-2 text-xs text-[#5B6662]">
                <li>• Dashboard & Reports</li>
                <li>• Customers Directory</li>
                <li>• Scan & Stamp Counter</li>
                <li>• Rewards & Campaigns</li>
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[#EFEADE] pt-5">
              <Link
                href={ROUTES.admin.dashboard}
                className={cn(
                  buttonVariants({ variant: "default", size: "default" }),
                  "flex-1"
                )}
              >
                <span>Open Admin Dashboard</span>
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href={ROUTES.auth.login}
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" })
                )}
              >
                Sign In
              </Link>
            </div>
          </SurfaceCard>

          {/* Customer Mobile Application */}
          <SurfaceCard
            tone="forest"
            padding="lg"
            hoverable
            className="relative flex flex-col justify-between overflow-hidden"
          >
            <div
              className="pointer-events-none absolute inset-3 rounded-2xl border border-[#D9AD52]/20"
              aria-hidden="true"
            />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex size-12 items-center justify-center rounded-2xl border border-[#D9AD52]/30 bg-[#022B20] text-[#D9AD52]">
                  <Smartphone className="size-5.5" />
                </span>
                <StatusBadge tone="gold">Mobile-First App</StatusBadge>
              </div>

              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#F8F5EC]">
                  Customer Application
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#F8F5EC]/78">
                  Native-feeling mobile experience for MANHAR patrons featuring
                  a welcome splash, digital stamp card with counter QR pass,
                  reward privileges, alerts, and member profile.
                </p>
              </div>

              <ul className="grid grid-cols-2 gap-2 pt-2 text-xs text-[#F8F5EC]/75">
                <li>• Welcome & Auth Screens</li>
                <li>• Interactive Stamp Card</li>
                <li>• Curated Rewards & Codes</li>
                <li>• Bottom Tab Navigation</li>
              </ul>
            </div>

            <div className="relative z-10 mt-8 flex flex-wrap items-center gap-3 border-t border-[#F8F5EC]/15 pt-5">
              <Link
                href={ROUTES.customer.welcome}
                className={cn(
                  buttonVariants({ variant: "gold", size: "default" }),
                  "flex-1"
                )}
              >
                <span>Launch Customer App</span>
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href={ROUTES.customer.home}
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "border-[#F8F5EC]/25 bg-transparent text-[#F8F5EC] hover:border-[#D9AD52] hover:bg-[#022B20] hover:text-[#F8F5EC]"
                )}
              >
                Direct Home
              </Link>
            </div>
          </SurfaceCard>
        </div>

        {/* Auth Flows Quick Strip */}
        <div className="mt-8 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] px-5 py-4 shadow-vastra-sm">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEADE] text-[#063D2E]">
                <KeyRound className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-[#1C2321]">
                  Store Authentication Flows (Mock Auth · Admin & Staff)
                </p>
                <p className="text-xs text-[#5B6662]">
                  Validated with React Hook Form & Zod
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={ROUTES.auth.login}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }))}
              >
                Login
              </Link>
              <Link
                href={ROUTES.auth.signup}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }))}
              >
                Signup
              </Link>
              <Link
                href={ROUTES.auth.forgotPassword}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }))}
              >
                Forgot Password
              </Link>
              <Link
                href={ROUTES.auth.resetPassword}
                className={cn(buttonVariants({ variant: "outline", size: "xs" }))}
              >
                Reset Password
              </Link>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5DFCF] bg-[#FDFBF7] py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[#5B6662] sm:flex-row sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-[#063D2E]" />
            <span>
              {storeInfo.location} · {storeInfo.hours}
            </span>
          </span>
          <span>Single-Store Architecture · {BRAND.name} © 2026</span>
        </div>
      </footer>
    </div>
  )
}
