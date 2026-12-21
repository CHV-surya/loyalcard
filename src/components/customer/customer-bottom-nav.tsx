"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { CUSTOMER_BOTTOM_NAV_ITEMS } from "@/constants/navigation"
import { cn } from "@/lib/utils"

export function CustomerBottomNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Customer Navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#E5DFCF] bg-white/95 px-2 pt-2 backdrop-blur-md md:sticky md:inset-x-auto md:mt-auto"
    >
      <ul className="grid grid-cols-4 gap-0.5">
        {CUSTOMER_BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`)

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-all duration-150 active:scale-95",
                  isActive
                    ? "text-[#063D2E]"
                    : "text-[#7A847F] hover:text-[#063D2E]"
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-12 items-center justify-center rounded-full transition-colors",
                    isActive ? "bg-[#063D2E] text-[#D9AD52]" : "bg-transparent"
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={isActive ? 2.2 : 1.8} />
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-none",
                    isActive ? "font-semibold text-[#063D2E]" : "font-medium"
                  )}
                >
                  {item.title}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
