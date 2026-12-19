"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowRight, Bell, CheckCheck, Menu } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { UserProfileMenu } from "@/components/admin/user-profile-menu"
import { getAdminPageMeta } from "@/constants/navigation"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { useStoreAuth } from "@/hooks/use-auth"
import { useAdminUpgradeNotifications } from "@/hooks/use-admin-upgrade-notifications"
import { useAdminRegistrationNotifications } from "@/hooks/use-admin-registration-notifications"
import { formatCalendarDateLong, formatCurrencyInr } from "@/lib/customer-utils"
import { cn } from "@/lib/utils"

interface AdminHeaderProps {
  onOpenMobileMenu: () => void
}

export function AdminHeader({ onOpenMobileMenu }: AdminHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useStoreAuth()
  const {
    pendingRequests,
    pendingCount: upgradePendingCount,
    unreadCount: upgradeUnreadCount,
    unreadIds,
    markAsRead,
    markAllAsRead,
  } = useAdminUpgradeNotifications()
  const {
    pendingRegistrations,
    pendingCount: regPendingCount,
    unreadCount: regUnreadCount,
    unreadIds: regUnreadIds,
    markAsRead: markRegistrationAsRead,
    markAllAsRead: markAllRegistrationsAsRead,
  } = useAdminRegistrationNotifications()
  const pendingCount = upgradePendingCount + regPendingCount
  const unreadCount = upgradeUnreadCount + regUnreadCount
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
        {user.role === "admin" && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="relative flex size-9 cursor-pointer items-center justify-center rounded-xl border border-[#E5DFCF] bg-white text-[#063D2E] shadow-vastra-sm transition-colors hover:border-[#063D2E]/40"
              aria-label={
                pendingCount > 0
                  ? `${pendingCount} pending admin approvals`
                  : "Admin pending approvals"
              }
            >
              <Bell className="size-4" />
              {pendingCount > 0 && (
                <span className="absolute -top-1 -right-1 flex min-w-[18px] items-center justify-center rounded-full bg-[#D9AD52] px-1 text-[10px] font-bold text-[#022B20] tabular-nums shadow-xs">
                  {pendingCount}
                </span>
              )}
              {unreadCount > 0 && (
                <span className="absolute right-0.5 bottom-0.5 size-2 rounded-full bg-[#063D2E] ring-1 ring-white" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-80 rounded-2xl border-[#E5DFCF] bg-white p-0 shadow-vastra-lg sm:w-96"
            >
              <div className="flex items-center justify-between border-b border-[#EFEADE] bg-[#F8F5EC] px-4 py-2.5">
                <div>
                  <p className="text-xs font-semibold text-[#1C2321]">
                    Pending Admin Approvals ({pendingCount})
                  </p>
                  {unreadCount > 0 && (
                    <p className="text-[10px] font-medium text-[#063D2E]">
                      {unreadCount} unread
                    </p>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      markAllAsRead()
                      markAllRegistrationsAsRead()
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#063D2E] hover:underline"
                  >
                    <CheckCheck className="size-3" />
                    <span>Mark read</span>
                  </button>
                )}
              </div>

              {pendingRegistrations.length === 0 && pendingRequests.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#5B6662]">
                  No pending customer registrations or upgrade requests right now.
                </div>
              ) : (
                <div className="max-h-80 divide-y divide-[#EFEADE] overflow-y-auto">
                  {pendingRegistrations.map((reg) => {
                    const isUnread = regUnreadIds.has(reg.id)
                    return (
                      <div
                        key={`reg-${reg.id}`}
                        className={cn(
                          "space-y-1.5 px-4 py-3 text-xs transition-colors hover:bg-[#FDFBF7]",
                          isUnread && "bg-[#F3E8CE]/30"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {isUnread && (
                                <span
                                  className="size-2 shrink-0 rounded-full bg-[#D9AD52]"
                                  aria-label="Unread"
                                />
                              )}
                              <p className="truncate font-semibold text-[#1C2321]">
                                {reg.fullName}
                              </p>
                            </div>
                            <p className="text-[11px] text-[#5B6662]">
                              {reg.phone} · DOB {formatCalendarDateLong(reg.birthday)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-[#D9AD52]/20 px-2 py-0.5 text-[10px] font-semibold text-[#6F4E0E]">
                            New Customer
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#7A847F]">
                          <span>
                            {new Date(reg.registrationRequestedAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "numeric",
                              minute: "2-digit",
                              timeZone: "Asia/Kolkata",
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              markRegistrationAsRead(reg.id)
                              router.push(
                                `${ROUTES.admin.customers}?tab=pending-registrations&registration=${encodeURIComponent(reg.id)}#pending-registrations`
                              )
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#063D2E] hover:underline"
                          >
                            <span>View Request</span>
                            <ArrowRight className="size-3" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                  {pendingRequests.map((req) => {
                    const isUnread = unreadIds.has(req.id)
                    return (
                      <div
                        key={req.id}
                        className={cn(
                          "space-y-1.5 px-4 py-3 text-xs transition-colors hover:bg-[#FDFBF7]",
                          isUnread && "bg-[#F3E8CE]/30"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {isUnread && (
                                <span
                                  className="size-2 shrink-0 rounded-full bg-[#D9AD52]"
                                  aria-label="Unread"
                                />
                              )}
                              <p className="truncate font-semibold text-[#1C2321]">
                                {req.customerName}
                              </p>
                            </div>
                            <p className="text-[11px] text-[#5B6662]">
                              {req.customerPhone} · {req.currentTierLabel} →{" "}
                              <strong className="text-[#063D2E]">
                                {req.requestedTierLabel}
                              </strong>
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold text-[#063D2E] tabular-nums">
                            {formatCurrencyInr(req.amountInr)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#7A847F]">
                          <span>
                            {new Date(req.createdAt).toLocaleString("en-IN", {
                              day: "2-digit",
                              month: "short",
                              hour: "numeric",
                              minute: "2-digit",
                              timeZone: "Asia/Kolkata",
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              markAsRead(req.id)
                              router.push(
                                `${ROUTES.admin.customers}?upgrade=${encodeURIComponent(req.id)}#upgrade-requests`
                              )
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#063D2E] hover:underline"
                          >
                            <span>View Request</span>
                            <ArrowRight className="size-3" />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <UserProfileMenu />
      </div>
    </header>
  )
}
