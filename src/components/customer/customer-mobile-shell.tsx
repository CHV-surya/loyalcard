"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeft, Monitor } from "lucide-react"
import { ROUTES } from "@/constants/routes"
import { BRAND } from "@/constants/brand"

export function CustomerMobileShell({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#F8F5EC] md:flex md:flex-col md:items-center md:bg-[#EAE4D4] md:px-4 md:py-6">
      {/* Subtle desktop preview bar — hidden on mobile viewports */}
      <div className="mb-4 hidden w-full max-w-[430px] items-center justify-between text-xs text-[#5B6662] md:flex">
        <Link
          href={ROUTES.home}
          className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[#063D2E]"
        >
          <ArrowLeft className="size-3.5" />
          <span>{BRAND.name} Portal</span>
        </Link>
        <span className="rounded-full border border-[#D8D0BE] bg-[#F8F5EC] px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
          Mobile App View
        </span>
        <Link
          href={ROUTES.admin.dashboard}
          className="inline-flex items-center gap-1 font-medium text-[#063D2E] hover:underline"
        >
          <Monitor className="size-3.5" />
          <span>Admin</span>
        </Link>
      </div>

      {/* Native-proportion mobile viewport */}
      <div className="relative flex min-h-dvh w-full max-w-full flex-col overflow-x-hidden bg-[#F8F5EC] md:min-h-[820px] md:max-w-[430px] md:overflow-hidden md:rounded-[32px] md:border md:border-[#D8D0BE] md:shadow-vastra-lg">
        {children}
      </div>
    </div>
  )
}
