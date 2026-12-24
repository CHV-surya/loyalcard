"use client"

import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import {
  ArrowRight,
  KeyRound,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { ROUTES } from "@/constants/routes"
import { useMounted } from "@/hooks/use-mounted"
import { resolveLiveAppOrigin } from "@/lib/app-origin"
import { cn } from "@/lib/utils"

export default function VastraPortalPage() {
  const mounted = useMounted()
  const origin = resolveLiveAppOrigin(mounted)

  const manharEntryUrl = origin
    ? `${origin}${ROUTES.customer.welcome}`
    : ROUTES.customer.welcome
  const attachEntryUrl = origin ? `${origin}/login/attach` : "/login/attach"

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FA] text-[#202833]">
      {/* Minimal Shared Platform Top Bar */}
      <header className="border-b border-[#E4E8ED] bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-3 select-none">
            <div
              className="flex size-9.5 shrink-0 items-center justify-center rounded-xl border border-[#142B4A] bg-[#142B4A] text-[#D6B15E] shadow-vastra-sm"
              aria-hidden="true"
            >
              <Sparkles className="size-4.5" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-serif text-base font-semibold tracking-[0.18em] text-[#142B4A] uppercase sm:text-lg">
                MANHAR &amp; ATTACH
              </span>
              <span className="mt-1 text-[10px] font-medium tracking-[0.18em] text-[#687386] uppercase">
                Digital Loyalty Platform
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.auth.login}
              className={cn(
                buttonVariants({ variant: "default", size: "sm" }),
                "bg-[#142B4A] text-white hover:bg-[#0D1F36]"
              )}
            >
              Store Sign In
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        {/* Hero Statement */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#D6B15E]/50 bg-white px-3.5 py-1.5 text-xs font-medium text-[#142B4A] shadow-vastra-sm">
            <Sparkles className="size-3.5 text-[#D6B15E]" />
            <span>MANHAR &amp; ATTACH · Digital Loyalty Platform</span>
          </div>

          <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight text-[#202833] sm:text-5xl">
            Digital Loyalty Platform
          </h1>

          <p className="mt-3 text-base leading-relaxed text-[#687386]">
            One platform. Two independent businesses.
          </p>
        </div>

        {/* Two Primary Interfaces: Left = Store Admin Dashboard | Right = Customer QR Access */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Store Admin Interface (Preserved Layout & Functionality) */}
          <SurfaceCard
            padding="lg"
            hoverable
            className="flex flex-col justify-between border-[#E4E8ED] bg-white"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-[#142B4A] text-[#D6B15E] shadow-vastra-sm">
                  <LayoutDashboard className="size-5.5" />
                </span>
                <StatusBadge
                  tone="neutral"
                  className="border-[#142B4A]/20 bg-[#142B4A] text-white"
                >
                  Desktop-First
                </StatusBadge>
              </div>

              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#202833]">
                  Store Admin Dashboard
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#687386]">
                  Responsive web workspace for store owners and associates, with
                  Admin &amp; Staff role support, collapsible sidebar
                  navigation, and store notification center.
                </p>
              </div>

              <ul className="grid grid-cols-2 gap-2 pt-2 text-xs text-[#687386]">
                <li>• Dashboard &amp; Reports</li>
                <li>• Customers Directory</li>
                <li>• Scan &amp; Stamp Counter</li>
                <li>• Rewards &amp; Campaigns</li>
              </ul>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[#E4E8ED] pt-5">
              <Link
                href={ROUTES.admin.dashboard}
                className={cn(
                  buttonVariants({ variant: "default", size: "default" }),
                  "flex-1 bg-[#142B4A] text-white hover:bg-[#0D1F36]"
                )}
              >
                <span>Open Admin Dashboard</span>
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href={ROUTES.auth.login}
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "border-[#E4E8ED] text-[#202833] hover:border-[#142B4A]/35 hover:bg-[#F7F8FA]"
                )}
              >
                Sign In
              </Link>
            </div>
          </SurfaceCard>

          {/* Customer QR Access Card (Dual Independent Business QRs) */}
          <SurfaceCard
            padding="lg"
            hoverable
            className="flex flex-col justify-between border-[#E4E8ED] bg-[#FDFBF7]"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-[#D6B15E]/40 bg-[#142B4A] text-[#D6B15E] shadow-vastra-sm">
                    <QrCode className="size-5.5" />
                  </span>
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-[#202833]">
                      Customer QR Access
                    </h2>
                    <p className="text-xs text-[#687386]">
                      Scan your business QR code to open the customer app
                    </p>
                  </div>
                </div>
                <StatusBadge
                  tone="gold"
                  className="hidden shrink-0 border-[#D6B15E]/60 bg-[#FBF4E4] text-[#0D1F36] sm:inline-flex"
                >
                  Scan to Login
                </StatusBadge>
              </div>

              {/* Two Independent Side-by-Side QR Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* QR Card 1: MANHAR */}
                <div
                  data-testid="landing-qr-manhar"
                  data-qr-destination={manharEntryUrl}
                  className="flex flex-col items-center rounded-2xl border border-[#D6B15E]/45 bg-white p-4 text-center shadow-vastra-sm"
                >
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#D6B15E]/50 bg-[#FBF4E4] px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#0D1F36] uppercase">
                    Scan to Login
                  </span>

                  <div className="mt-3 flex size-[170px] items-center justify-center rounded-2xl border border-[#E4E8ED] bg-white p-3 shadow-xs">
                    {origin ? (
                      <QRCodeSVG
                        value={manharEntryUrl}
                        size={144}
                        bgColor="#FFFFFF"
                        fgColor="#000000"
                        level="M"
                        includeMargin
                        title="MANHAR Shopping Mall Customer App QR Code"
                      />
                    ) : (
                      <div
                        className="size-[144px] animate-pulse rounded-lg bg-[#F7F8FA]"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <h3 className="mt-3.5 font-serif text-base font-semibold text-[#202833]">
                    MANHAR Shopping Mall
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#687386]">
                    Scan to access MANHAR Customer App.
                  </p>
                </div>

                {/* QR Card 2: ATTACH */}
                <div
                  data-testid="landing-qr-attach"
                  data-qr-destination={attachEntryUrl}
                  className="flex flex-col items-center rounded-2xl border border-[#D6B15E]/45 bg-white p-4 text-center shadow-vastra-sm"
                >
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#D6B15E]/50 bg-[#FBF4E4] px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#0D1F36] uppercase">
                    Scan to Login
                  </span>

                  <div className="mt-3 flex size-[170px] items-center justify-center rounded-2xl border border-[#E4E8ED] bg-white p-3 shadow-xs">
                    {origin ? (
                      <QRCodeSVG
                        value={attachEntryUrl}
                        size={144}
                        bgColor="#FFFFFF"
                        fgColor="#000000"
                        level="M"
                        includeMargin
                        title="ATTACH Loyalty Club Customer App QR Code"
                      />
                    ) : (
                      <div
                        className="size-[144px] animate-pulse rounded-lg bg-[#F7F8FA]"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <h3 className="mt-3.5 font-serif text-base font-semibold text-[#202833]">
                    ATTACH Loyalty Club
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#687386]">
                    Scan to access ATTACH Customer App.
                  </p>
                </div>
              </div>
            </div>
          </SurfaceCard>
        </div>

        {/* Auth Flows Quick Strip */}
        <div className="mt-8 rounded-2xl border border-[#E4E8ED] bg-white px-5 py-4 shadow-vastra-sm">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF1F6] text-[#142B4A]">
                <KeyRound className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-[#202833]">
                  Store Authentication Flows · Admin &amp; Staff
                </p>
                <p className="text-xs text-[#687386]">
                  Role-verified access for MANHAR and ATTACH store teams
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={ROUTES.auth.login}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "border-[#E4E8ED] text-[#202833] hover:border-[#142B4A]/35 hover:bg-[#F7F8FA]"
                )}
              >
                Login
              </Link>
              <Link
                href={ROUTES.auth.signup}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "border-[#E4E8ED] text-[#202833] hover:border-[#142B4A]/35 hover:bg-[#F7F8FA]"
                )}
              >
                Signup
              </Link>
              <Link
                href={ROUTES.auth.forgotPassword}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "border-[#E4E8ED] text-[#202833] hover:border-[#142B4A]/35 hover:bg-[#F7F8FA]"
                )}
              >
                Forgot Password
              </Link>
              <Link
                href={ROUTES.auth.resetPassword}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "border-[#E4E8ED] text-[#202833] hover:border-[#142B4A]/35 hover:bg-[#F7F8FA]"
                )}
              >
                Reset Password
              </Link>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E4E8ED] bg-white py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[#687386] sm:flex-row sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-[#142B4A]" />
            <span>MANHAR Shopping Mall &amp; ATTACH Loyalty Club</span>
          </span>
          <span>Multi-Business Digital Loyalty Platform © 2026</span>
        </div>
      </footer>
    </div>
  )
}
