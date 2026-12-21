"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeft, ShieldCheck, Sparkles, Store } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { useStoreSettings } from "@/hooks/use-store-settings"

interface AuthShellProps {
  title: string
  subtitle: string
  children: React.ReactNode
  footer?: React.ReactNode
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  const { storeInfo } = useStoreSettings()
  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F8F5EC] lg:grid-cols-12">
      {/* Left Brand Panel — Desktop */}
      <aside className="relative hidden flex-col justify-between bg-[#063D2E] p-10 text-[#F8F5EC] lg:col-span-5 lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-6 rounded-2xl border border-[#D9AD52]/20"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href={ROUTES.home} className="inline-flex focus:outline-none">
            <VastraLogo variant="light" size="md" showTagline />
          </Link>
          <span className="rounded-full border border-[#D9AD52]/30 bg-[#022B20] px-3 py-1 text-[11px] font-medium tracking-wider text-[#D9AD52] uppercase">
            Store Portal
          </span>
        </div>

        <div className="relative z-10 my-auto max-w-md space-y-6 py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F8F5EC]/15 bg-[#022B20]/70 px-3.5 py-1.5 text-xs text-[#F8F5EC]/90">
            <Sparkles className="size-3.5 text-[#D9AD52]" />
            <span>Crafted exclusively for {storeInfo.storeTitle}</span>
          </div>

          <h2 className="font-serif text-3xl leading-tight font-semibold text-[#F8F5EC] xl:text-4xl">
            Elevate every patron visit into lasting loyalty.
          </h2>

          <p className="text-sm leading-relaxed text-[#F8F5EC]/75">
            Manage digital loyalty cards, issue in-store stamps, and curate
            thoughtful member rewards from one calm, refined workspace built for
            the MANHAR team.
          </p>

          <div className="grid grid-cols-2 gap-4 pt-4">
            <div className="rounded-xl border border-[#F8F5EC]/12 bg-[#022B20]/60 p-4">
              <Store className="mb-2.5 size-4 text-[#D9AD52]" />
              <p className="text-xs font-semibold text-[#F8F5EC]">Single-Store Focus</p>
              <p className="mt-1 text-xs text-[#F8F5EC]/65">
                Tailored to our flagship boutique workflow.
              </p>
            </div>
            <div className="rounded-xl border border-[#F8F5EC]/12 bg-[#022B20]/60 p-4">
              <ShieldCheck className="mb-2.5 size-4 text-[#D9AD52]" />
              <p className="text-xs font-semibold text-[#F8F5EC]">Role-Aware Access</p>
              <p className="mt-1 text-xs text-[#F8F5EC]/65">
                Dedicated permissions for Admin & Staff.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-[#F8F5EC]/12 pt-6 text-xs text-[#F8F5EC]/65">
          <span>{storeInfo.location}</span>
          <span>© 2026 {BRAND.name}</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <main className="flex flex-col justify-between px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12 xl:px-20">
        <div className="flex items-center justify-between">
          <Link
            href={ROUTES.home}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6662] transition-colors hover:text-[#063D2E]"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Portal</span>
          </Link>

          <div className="lg:hidden">
            <VastraLogo variant="dark" size="sm" />
          </div>

          <Link
            href={ROUTES.customer.welcome}
            className="text-xs font-medium text-[#063D2E] underline-offset-4 hover:underline"
          >
            Customer App →
          </Link>
        </div>

        <div className="mx-auto my-8 w-full max-w-[440px]">
          <div className="rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra sm:p-8">
            <div className="mb-6 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
                {BRAND.name} Store Access
              </p>
              <h1 className="font-serif text-2xl font-semibold text-[#1C2321] sm:text-[26px]">
                {title}
              </h1>
              <p className="text-sm text-[#5B6662]">{subtitle}</p>
            </div>

            {children}
          </div>

          {footer && <div className="mt-5 text-center text-sm text-[#5B6662]">{footer}</div>}
        </div>

        <div className="text-center text-xs text-[#5B6662]">
          Protected by MANHAR server-verified sessions and role-based access control.
        </div>
      </main>
    </div>
  )
}
