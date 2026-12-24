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
  const { user, business, activeScope, selectedLocation } = useStoreAuth()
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
  const isAttach = activeScope !== "MANHAR"
  const isOverall = activeScope === "OVERALL"
  const customerEntryHref =
    business.code === "ATTACH" ? "/login/attach" : ROUTES.customer.welcome
  const sidebarBrandName = isOverall ? "SUPER ADMIN" : business.name
  const sidebarBrandSubtitle = isOverall
    ? "MANHAR & ATTACH"
    : selectedLocation
      ? `${selectedLocation.shortName} Branch`
      : business.subtitle

  return (
    <div
      className={cn(
        "flex h-full flex-col transition-all duration-200",
        isAttach
          ? "bg-[#0D1F36] text-[#F7F8FA]"
          : "bg-[#063D2E] text-[#F8F5EC]",
        isCompact ? "w-[76px]" : "w-[264px]"
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b px-4",
          isAttach ? "border-white/12" : "border-[#F8F5EC]/12",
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
            brandName={sidebarBrandName}
            brandSubtitle={sidebarBrandSubtitle}
          />
        </Link>

        {!isMobile && onToggleCollapse && !isCompact && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "flex size-7 cursor-pointer items-center justify-center rounded-lg transition-colors",
              isAttach
                ? "text-white/65 hover:bg-[#142B4A] hover:text-white"
                : "text-[#F8F5EC]/65 hover:bg-[#0B4F3C] hover:text-[#F8F5EC]"
            )}
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
      </div>

      {/* Expand Button when collapsed */}
      {!isMobile && onToggleCollapse && isCompact && (
        <div
          className={cn(
            "flex justify-center border-b py-2",
            isAttach ? "border-white/10" : "border-[#F8F5EC]/10"
          )}
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors",
              isAttach
                ? "text-white/70 hover:bg-[#142B4A] hover:text-white"
                : "text-[#F8F5EC]/70 hover:bg-[#0B4F3C] hover:text-[#F8F5EC]"
            )}
            aria-label="Expand sidebar"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Store Admin Navigation">
        {!isCompact && (
          <p
            className={cn(
              "mb-2 px-3 text-[10px] font-semibold tracking-[0.18em] uppercase",
              isAttach ? "text-white/45" : "text-[#F8F5EC]/45"
            )}
          >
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
                  ? isAttach
                    ? "bg-[#D6B15E] text-[#0D1F36] shadow-vastra-sm font-semibold"
                    : "bg-[#D9AD52] text-[#022B20] shadow-vastra-sm font-semibold"
                  : isAttach
                    ? "text-white/80 hover:bg-[#142B4A] hover:text-white"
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
                    ? isAttach
                      ? "text-[#0D1F36]"
                      : "text-[#022B20]"
                    : isAttach
                      ? "text-[#D6B15E]/85 group-hover:text-[#D6B15E]"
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
                      ? isAttach
                        ? "bg-[#0D1F36] text-[#D6B15E]"
                        : "bg-[#022B20] text-[#D9AD52]"
                      : isAttach
                        ? "bg-[#D6B15E] text-[#0D1F36]"
                        : "bg-[#D9AD52] text-[#022B20]",
                    unreadCount > 0 && "ring-2 ring-white/40"
                  )}
                >
                  {pendingCount}
                </span>
              )}
              {showPendingBadge && isCompact && (
                <span
                  className={cn(
                    "absolute top-1 right-1 flex min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold tabular-nums",
                    isAttach
                      ? "bg-[#D6B15E] text-[#0D1F36]"
                      : "bg-[#D9AD52] text-[#022B20]"
                  )}
                  aria-hidden="true"
                >
                  {pendingCount}
                </span>
              )}
              {!isCompact && item.adminOnly && user.role === "staff" && (
                <Shield
                  className={cn(
                    "size-3.5 shrink-0",
                    isActive
                      ? isAttach
                        ? "text-[#0D1F36]/70"
                        : "text-[#022B20]/70"
                      : "text-white/35"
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
      <div
        className={cn(
          "shrink-0 space-y-2 border-t p-3",
          isAttach ? "border-white/12" : "border-[#F8F5EC]/12"
        )}
      >
        {!isCompact ? (
          <>
            <Link
              href={customerEntryHref}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors",
                isAttach
                  ? "border-[#D6B15E]/30 bg-[#142B4A]/85 text-white hover:border-[#D6B15E]/65 hover:bg-[#142B4A]"
                  : "border-[#D9AD52]/25 bg-[#022B20]/75 text-[#F8F5EC] hover:border-[#D9AD52]/55 hover:bg-[#022B20]"
              )}
            >
              <Smartphone
                className={cn(
                  "size-4 shrink-0",
                  isAttach ? "text-[#D6B15E]" : "text-[#D9AD52]"
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">Customer App</p>
                <p className="truncate text-[10px] text-white/60">
                  Preview mobile experience
                </p>
              </div>
            </Link>
            <div className="px-2 pt-1 text-[11px] text-white/50">
              <p className="truncate font-medium text-white/75">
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
                  href={customerEntryHref}
                  className={cn(
                    "mx-auto flex size-10 items-center justify-center rounded-xl border transition-colors",
                    isAttach
                      ? "border-[#D6B15E]/30 bg-[#142B4A] text-[#D6B15E] hover:border-[#D6B15E]/65"
                      : "border-[#D9AD52]/25 bg-[#022B20] text-[#D9AD52] hover:border-[#D9AD52]/60"
                  )}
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
