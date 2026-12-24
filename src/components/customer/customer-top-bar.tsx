"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowLeft, Bell, MapPin } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { ROUTES } from "@/constants/routes"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { useCustomerNotifications } from "@/hooks/use-customer-wallet"

const PAGE_TITLES: Record<string, string> = {
  [ROUTES.customer.home]: "",
  [ROUTES.customer.card]: "My Loyalty Card",
  [ROUTES.customer.payment]: "Payment & Upgrades",
  [ROUTES.customer.rewards]: "Rewards",
  [ROUTES.customer.notifications]: "Notifications",
  [ROUTES.customer.profile]: "My Profile",
}

export function CustomerTopBar() {
  const pathname = usePathname()
  const router = useRouter()
  const { customer, business } = useCustomerAuth()
  const { unreadCount } = useCustomerNotifications()
  const title = PAGE_TITLES[pathname] ?? ""
  const isNotifications = pathname === ROUTES.customer.notifications

  return (
    <header className="sticky top-0 z-30 flex h-15 shrink-0 items-center justify-between border-b border-[#E5DFCF]/85 bg-[#F8F5EC]/95 px-4 backdrop-blur-md">
      {isNotifications ? (
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-[#E5DFCF] bg-white text-[#063D2E] transition-colors active:scale-95"
            aria-label="Go back"
          >
            <ArrowLeft className="size-4" />
          </button>
          <span className="font-serif text-lg font-semibold text-[#1C2321]">
            Notifications
          </span>
        </div>
      ) : title ? (
        <div className="flex items-center gap-2.5">
          <VastraLogo
            variant="dark"
            size="sm"
            iconOnly
            brandName={business.name}
            brandSubtitle={business.subtitle}
          />
          <div className="flex items-center gap-2">
            <span className="font-serif text-lg font-semibold text-[#1C2321]">
              {title}
            </span>
            {customer.locationShortName && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#D9AD52]/45 bg-[#F3E8CE]/80 px-2 py-0.5 text-[10px] font-semibold text-[#022B20]">
                <MapPin className="size-2.5 text-[#063D2E]" />
                {customer.locationShortName}
              </span>
            )}
          </div>
        </div>
      ) : (
        <Link
          href={ROUTES.customer.home}
          className="flex items-center gap-2 focus:outline-none"
        >
          <VastraLogo
            variant="dark"
            size="sm"
            brandName={business.name}
            brandSubtitle={business.subtitle}
          />
          {customer.locationShortName && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#D9AD52]/45 bg-[#F3E8CE]/80 px-2 py-0.5 text-[10px] font-semibold text-[#022B20]">
              <MapPin className="size-2.5 text-[#063D2E]" />
              {customer.locationShortName}
            </span>
          )}
        </Link>
      )}

      {!isNotifications && (
        <Link
          href={ROUTES.customer.notifications}
          className="relative flex size-10 items-center justify-center rounded-full border border-[#E5DFCF] bg-white text-[#063D2E] shadow-vastra-sm transition-all hover:border-[#063D2E]/30 active:scale-95"
          aria-label={
            unreadCount > 0
              ? `View ${unreadCount} unread notifications`
              : "View notifications"
          }
        >
          <Bell className="size-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-[#D9AD52] px-1 text-[10px] font-bold text-[#022B20] tabular-nums">
              {unreadCount}
            </span>
          )}
        </Link>
      )}
    </header>
  )
}
