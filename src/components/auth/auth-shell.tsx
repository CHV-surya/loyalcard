"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeft, Building2, ShieldCheck, Sparkles } from "lucide-react"
import { ROUTES } from "@/constants/routes"

interface AuthShellProps {
  title: string
  subtitle: string
  children: React.ReactNode
  footer?: React.ReactNode
}

/**
 * Unified Store Admin Portal Auth Shell shared by MANHAR & ATTACH.
 * Admin authenticates once and switches between MANHAR and ATTACH inside the portal.
 */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F7F8FA] text-[#202833] lg:grid-cols-12">
      {/* Left Brand Panel — Desktop */}
      <aside className="relative hidden flex-col justify-between bg-[#142B4A] p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-6 rounded-2xl border border-[#D6B15E]/25"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href={ROUTES.home} className="inline-flex items-center gap-3 focus:outline-none">
            <div
              className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#D6B15E]/40 bg-[#0D1F36] text-[#D6B15E] shadow-vastra-sm"
              aria-hidden="true"
            >
              <Sparkles className="size-4.5" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-serif text-base font-semibold tracking-[0.2em] text-white uppercase">
                MANHAR &amp; ATTACH
              </span>
              <span className="mt-1 text-[10px] font-medium tracking-[0.18em] text-white/70 uppercase">
                Unified Admin Portal
              </span>
            </div>
          </Link>
          <span className="rounded-full border border-[#D6B15E]/40 bg-[#0D1F36] px-3 py-1 text-[11px] font-medium tracking-wider text-[#D6B15E] uppercase">
            Store Portal
          </span>
        </div>

        <div className="relative z-10 my-auto max-w-md space-y-6 py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0D1F36]/75 px-3.5 py-1.5 text-xs text-white/90">
            <Sparkles className="size-3.5 text-[#D6B15E]" />
            <span>One platform · Two independent businesses</span>
          </div>

          <h2 className="font-serif text-3xl leading-tight font-semibold text-white xl:text-4xl">
            Manage MANHAR and ATTACH from one unified portal.
          </h2>

          <p className="text-sm leading-relaxed text-white/75">
            Sign in once to switch seamlessly between MANHAR Shopping Mall and
            ATTACH Loyalty Club (Vizag &amp; Bobbili)—with complete
            business-level data isolation, counter billing, and live loyalty
            analytics.
          </p>

          <div className="grid grid-cols-2 gap-4 pt-4">
            <div className="rounded-xl border border-white/12 bg-[#0D1F36]/65 p-4">
              <Building2 className="mb-2.5 size-4 text-[#D6B15E]" />
              <p className="text-xs font-semibold text-white">
                Instant Business Switch
              </p>
              <p className="mt-1 text-xs text-white/65">
                Toggle MANHAR &amp; ATTACH directly from the Admin header.
              </p>
            </div>
            <div className="rounded-xl border border-white/12 bg-[#0D1F36]/65 p-4">
              <ShieldCheck className="mb-2.5 size-4 text-[#D6B15E]" />
              <p className="text-xs font-semibold text-white">
                Strict Isolation
              </p>
              <p className="mt-1 text-xs text-white/65">
                Dedicated business data, themes, and role-based access.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/12 pt-6 text-xs text-white/65">
          <span>MANHAR Shopping Mall · ATTACH (Vizag &amp; Bobbili)</span>
          <span>© 2026</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <main className="flex flex-col justify-between px-4 py-8 sm:px-8 lg:col-span-7 lg:px-12 xl:px-20">
        <div className="flex items-center justify-between">
          <Link
            href={ROUTES.home}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#687386] transition-colors hover:text-[#142B4A]"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Portal</span>
          </Link>

          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#142B4A] text-[#D6B15E]">
              <Sparkles className="size-3.5" />
            </span>
            <span className="font-serif text-sm font-semibold tracking-[0.16em] text-[#142B4A] uppercase">
              MANHAR &amp; ATTACH
            </span>
          </div>

          <Link
            href={ROUTES.home}
            className="text-xs font-medium text-[#142B4A] underline-offset-4 hover:underline"
          >
            Customer QRs →
          </Link>
        </div>

        <div className="mx-auto my-8 w-full max-w-[440px]">
          <div className="rounded-2xl border border-[#E4E8ED] bg-white p-6 shadow-vastra sm:p-8">
            <div className="mb-6 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#142B4A] uppercase">
                UNIFIED STORE ADMIN ACCESS
              </p>
              <h1 className="font-serif text-2xl font-semibold text-[#202833] sm:text-[26px]">
                {title}
              </h1>
              <p className="text-sm text-[#687386]">{subtitle}</p>
            </div>

            {children}
          </div>

          {footer && (
            <div className="mt-5 text-center text-sm text-[#687386]">
              {footer}
            </div>
          )}
        </div>

        <div className="text-center text-xs text-[#687386]">
          Protected by server-verified sessions and role-based access control.
        </div>
      </main>
    </div>
  )
}
