"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Shield,
} from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { ADMIN_NAV_ITEMS } from "@/constants/navigation"
import { ROUTES } from "@/constants/routes"
import { useStoreAuth } from "@/hooks/use-auth"
import { useStoreSettings } from "@/hooks/use-store-settings"
import { useAdminUpgradeNotifications } from "@/hooks/use-admin-upgrade-notifications"
import { useAdminRegistrationNotifications } from "@/hooks/use-admin-registration-notifications"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface AdminSidebarProps {
  collapsed?: boolean
  onToggleCollapse?: () => void
  onNavigate?: () => void
  isMobile?: boolean
}

export function AdminSidebar({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  isMobile = false,
}: AdminSidebarProps) {
  const pathname = usePathname()
  const { user } = useStoreAuth()
  const { storeInfo } = useStoreSettings()
  const { pendingCount: pendingUpgradeCount, unreadCount: upgradeUnreadCount } =
    useAdminUpgradeNotifications()
  const {
    pendingCount: pendingRegistrationCount,
    unreadCount: registrationUnreadCount,
  } = useAdminRegistrationNotifications()
  const pendingCount = pendingUpgradeCount + pendingRegistrationCount
  const unreadCount = upgradeUnreadCount + registrationUnreadCount

  const isCompact = collapsed && !isMobile

  return (
    <div
      className={cn(
        "flex h-full flex-col bg-[#063D2E] text-[#F8F5EC] transition-all duration-200",
        isCompact ? "w-[76px]" : "w-[264px]"
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-[#F8F5EC]/12 px-4",
          isCompact ? "justify-center" : "justify-between"
        )}
      >
        <Link
          href={ROUTES.admin.dashboard}
          onClick={onNavigate}
          className="focus:outline-none"
        >
          <VastraLogo
            variant="light"
            size="sm"
            iconOnly={isCompact}
            showTagline={!isCompact}
          />
        </Link>

        {!isMobile && onToggleCollapse && !isCompact && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-[#F8F5EC]/65 transition-colors hover:bg-[#0B4F3C] hover:text-[#F8F5EC]"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
      </div>

      {/* Expand Button when collapsed */}
      {!isMobile && onToggleCollapse && isCompact && (
        <div className="flex justify-center border-b border-[#F8F5EC]/10 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-[#F8F5EC]/70 transition-colors hover:bg-[#0B4F3C] hover:text-[#F8F5EC]"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Store Admin Navigation">
        {!isCompact && (
          <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.18em] text-[#F8F5EC]/45 uppercase">
            Store Management
          </p>
        )}

        {ADMIN_NAV_ITEMS.filter(
          (item) => !item.adminOnly || user.role === "admin"
        ).map((item) => {
          const Icon = item.icon
          const isActive =
            item.href === ROUTES.admin.dashboard
              ? pathname === ROUTES.admin.dashboard
              : pathname.startsWith(item.href)

          const isCustomersItem = item.href === ROUTES.admin.customers
          const showPendingBadge =
            isCustomersItem && user.role === "admin" && pendingCount > 0

          const linkContent = (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150",
                isCompact && "justify-center px-0",
                isActive
                  ? "bg-[#D9AD52] text-[#022B20] shadow-vastra-sm font-semibold"
                  : "text-[#F8F5EC]/80 hover:bg-[#0B4F3C] hover:text-[#F8F5EC]"
              )}
              aria-current={isActive ? "page" : undefined}
              aria-label={
                showPendingBadge
                  ? `${item.title} (${pendingCount} pending requests)`
                  : undefined
              }
            >
              <Icon
                className={cn(
                  "size-[18px] shrink-0 transition-colors",
                  isActive
                    ? "text-[#022B20]"
                    : "text-[#D9AD52]/80 group-hover:text-[#D9AD52]"
                )}
              />
              {!isCompact && (
                <span className="flex-1 truncate">{item.title}</span>
              )}
              {showPendingBadge && !isCompact && (
                <span
                  data-testid="sidebar-customers-pending-badge"
                  className={cn(
                    "inline-flex min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
                    isActive
                      ? "bg-[#022B20] text-[#D9AD52]"
                      : "bg-[#D9AD52] text-[#022B20]",
                    unreadCount > 0 && "ring-2 ring-[#F8F5EC]/40"
                  )}
                >
                  {pendingCount}
                </span>
              )}
              {showPendingBadge && isCompact && (
                <span
                  className="absolute top-1 right-1 flex min-w-[16px] items-center justify-center rounded-full bg-[#D9AD52] px-1 text-[9px] font-bold text-[#022B20] tabular-nums"
                  aria-hidden="true"
                >
                  {pendingCount}
                </span>
              )}
              {!isCompact && item.adminOnly && user.role === "staff" && (
                <Shield
                  className={cn(
                    "size-3.5 shrink-0",
                    isActive ? "text-[#022B20]/70" : "text-[#F8F5EC]/35"
                  )}
                />
              )}
            </Link>
          )

          if (isCompact) {
            return (
              <Tooltip key={item.href}>
                <TooltipTrigger render={linkContent} />
                <TooltipContent side="right" sideOffset={10}>
                  {showPendingBadge
                    ? `${item.title} (${pendingCount})`
                    : item.title}
                </TooltipContent>
              </Tooltip>
            )
          }

          return linkContent
        })}
      </nav>

      {/* Bottom Store Context & Customer App Preview */}
      <div className="shrink-0 space-y-2 border-t border-[#F8F5EC]/12 p-3">
        {!isCompact ? (
          <>
            <Link
              href={ROUTES.customer.welcome}
              onClick={onNavigate}
              className="flex items-center gap-2.5 rounded-xl border border-[#D9AD52]/25 bg-[#022B20]/75 px-3 py-2.5 text-xs font-medium text-[#F8F5EC] transition-colors hover:border-[#D9AD52]/55 hover:bg-[#022B20]"
            >
              <Smartphone className="size-4 shrink-0 text-[#D9AD52]" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[#F8F5EC]">Customer App</p>
                <p className="truncate text-[10px] text-[#F8F5EC]/60">
                  Preview mobile experience
                </p>
              </div>
            </Link>
            <div className="px-2 pt-1 text-[11px] text-[#F8F5EC]/50">
              <p className="truncate font-medium text-[#F8F5EC]/75">
                {storeInfo.storeTitle}
              </p>
              <p className="truncate text-[10px]">{storeInfo.location}</p>
            </div>
          </>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  href={ROUTES.customer.welcome}
                  className="mx-auto flex size-10 items-center justify-center rounded-xl border border-[#D9AD52]/25 bg-[#022B20] text-[#D9AD52] transition-colors hover:border-[#D9AD52]/60"
                  aria-label="Preview Customer App"
                >
                  <Smartphone className="size-4" />
                </Link>
              }
            />
            <TooltipContent side="right" sideOffset={10}>
              Preview Customer App
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </div>
  )
}
