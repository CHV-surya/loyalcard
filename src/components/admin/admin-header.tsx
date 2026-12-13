"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import { Menu } from "lucide-react"
import { Button } from "@/components/ui/button"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { AdminNotificationsMenu } from "@/components/admin/admin-notifications-menu"
import { UserProfileMenu } from "@/components/admin/user-profile-menu"
import { getAdminPageMeta } from "@/constants/navigation"
import { BRAND } from "@/constants/brand"

interface AdminHeaderProps {
  onOpenMobileMenu: () => void
}

export function AdminHeader({ onOpenMobileMenu }: AdminHeaderProps) {
  const pathname = usePathname()
  const { title } = getAdminPageMeta(pathname)

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#E5DFCF] bg-[#FDFBF7]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onOpenMobileMenu}
          className="rounded-xl lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="size-4 text-[#063D2E]" />
        </Button>

        {/* Compact MANHAR mark on mobile/tablet where sidebar is hidden */}
        <div className="lg:hidden">
          <VastraLogo variant="dark" size="sm" iconOnly />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate font-serif text-lg font-semibold text-[#1C2321] sm:text-xl">
              {title}
            </h1>
            <span className="hidden rounded-full border border-[#D9AD52]/40 bg-[#F3E8CE]/70 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#022B20] uppercase md:inline-flex">
              {BRAND.name} Flagship
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <AdminNotificationsMenu />
        <UserProfileMenu />
      </div>
    </header>
  )
}
