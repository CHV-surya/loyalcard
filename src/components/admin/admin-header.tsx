"use client"

import * as React from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  Globe2,
  Loader2,
  MapPin,
  Menu,
  Shield,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { UserProfileMenu } from "@/components/admin/user-profile-menu"
import { getAdminPageMeta } from "@/constants/navigation"
import { ROUTES } from "@/constants/routes"
import type { AdminWorkspaceScope } from "@/constants/businesses"
import { useStoreAuth } from "@/hooks/use-auth"
import { useAdminLocationFilter } from "@/hooks/use-admin-location-filter"
import { useAdminUpgradeNotifications } from "@/hooks/use-admin-upgrade-notifications"
import { useAdminRegistrationNotifications } from "@/hooks/use-admin-registration-notifications"
import { formatCalendarDateLong, formatCurrencyInr } from "@/lib/customer-utils"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"

interface AdminHeaderProps {
  onOpenMobileMenu: () => void
}

export function AdminHeader({ onOpenMobileMenu }: AdminHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const {
    user,
    business,
    activeScope,
    assignedLocation,
    selectedLocation: activeSelectedLocation,
    canSwitchBusiness,
    allowedScopes,
    isSwitchingBusiness,
    switchScope,
  } = useStoreAuth()
  const {
    selectedLocation,
    locations,
    isMultiLocation,
    setSelectedLocation,
  } = useAdminLocationFilter()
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
  const isAttach = activeScope !== "MANHAR"

  const SCOPE_OPTIONS: {
    scope: AdminWorkspaceScope
    label: string
    shortLabel: string
    tone: "navy" | "green"
  }[] = [
    { scope: "OVERALL", label: "Overall Overview", shortLabel: "Overview", tone: "navy" },
    { scope: "MANHAR", label: "MANHAR", shortLabel: "MANHAR", tone: "green" },
    { scope: "ATTACH_VIZAG", label: "ATTACH Vizag", shortLabel: "Vizag", tone: "navy" },
    { scope: "ATTACH_BOBBILI", label: "ATTACH Bobbili", shortLabel: "Bobbili", tone: "navy" },
  ]

  const handleSwitchScope = async (targetScope: AdminWorkspaceScope) => {
    if (isSwitchingBusiness || targetScope === activeScope) return
    try {
      const next = await switchScope(targetScope)
      if (
        pathname.startsWith(`${ROUTES.admin.customers}/`) &&
        pathname !== ROUTES.admin.customers
      ) {
        router.push(ROUTES.admin.customers)
      }
      router.refresh()
      const label =
        SCOPE_OPTIONS.find((o) => o.scope === next.activeScope)?.label ??
        next.business.displayName
      vastraToast.success(`Switched to ${label}`, `Viewing ${label} workspace.`)
    } catch (error) {
      vastraToast.error(
        "Unable to switch workspace",
        error instanceof Error ? error.message : "Please try again."
      )
    }
  }

  return (
    <header
      className={cn(
        "sticky top-0 z-30 shrink-0 border-b backdrop-blur-sm",
        isAttach
          ? "border-[#E4E8ED] bg-white/95"
          : "border-[#E5DFCF] bg-[#FDFBF7]/95"
      )}
    >
      <div className="flex h-16 items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onOpenMobileMenu}
          className="rounded-xl lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu
            className={cn(
              "size-4",
              isAttach ? "text-[#142B4A]" : "text-[#063D2E]"
            )}
          />
        </Button>

        {/* Compact brand mark on mobile/tablet where sidebar is hidden */}
        <div className="lg:hidden">
          <VastraLogo
            variant="dark"
            size="sm"
            iconOnly
            brandName={business.name}
            brandSubtitle={business.subtitle}
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1
              className={cn(
                "truncate font-serif text-lg font-semibold sm:text-xl",
                isAttach ? "text-[#202833]" : "text-[#1C2321]"
              )}
            >
              {title}
            </h1>
            <span
              className={cn(
                "hidden rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase 2xl:inline-flex",
                isAttach
                  ? "border-[#D6B15E]/55 bg-[#FBF4E4] text-[#0D1F36]"
                  : "border-[#D9AD52]/40 bg-[#F3E8CE]/70 text-[#022B20]"
              )}
            >
              {user.role === "manager" && assignedLocation
                ? `${business.name} · ${assignedLocation.shortName} Manager`
                : user.role === "manager"
                  ? `${business.name} Manager`
                  : activeScope === "OVERALL"
                    ? "Super Admin · Overall"
                    : activeSelectedLocation
                      ? `ATTACH · ${activeSelectedLocation.shortName}`
                      : `${business.name} Flagship`}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {/* Super Admin 4-Scope Selector: Overall Overview | MANHAR | ATTACH Vizag | ATTACH Bobbili */}
        {canSwitchBusiness && allowedScopes.length > 1 && (
          <div
            role="tablist"
            aria-label="Switch operational area"
            data-testid="admin-business-switcher"
            className={cn(
              "hidden items-center rounded-xl border bg-white p-0.5 shadow-vastra-sm md:inline-flex",
              isAttach ? "border-[#E4E8ED]" : "border-[#E5DFCF]"
            )}
          >
            {SCOPE_OPTIONS.map((opt) => {
              const isSelected = activeScope === opt.scope
              const Icon =
                opt.scope === "OVERALL"
                  ? Globe2
                  : opt.scope === "MANHAR"
                    ? Building2
                    : MapPin
              return (
                <button
                  key={opt.scope}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`admin-switch-${opt.scope.toLowerCase()}`}
                  disabled={isSwitchingBusiness}
                  onClick={() => void handleSwitchScope(opt.scope)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold tracking-wide whitespace-nowrap transition-all duration-150 disabled:cursor-wait",
                    isSelected
                      ? opt.tone === "green"
                        ? "bg-[#063D2E] text-[#F8F5EC] shadow-xs"
                        : "bg-[#142B4A] text-white shadow-xs"
                      : isAttach
                        ? "text-[#687386] hover:bg-[#F7F8FA] hover:text-[#202833]"
                        : "text-[#5B6662] hover:bg-[#F8F5EC] hover:text-[#1C2321]"
                  )}
                >
                  {isSwitchingBusiness && !isSelected ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Icon
                      className={cn(
                        "size-3 shrink-0",
                        isSelected
                          ? opt.tone === "green"
                            ? "text-[#D9AD52]"
                            : "text-[#D6B15E]"
                          : isAttach
                            ? "text-[#687386]"
                            : "text-[#5B6662]"
                      )}
                    />
                  )}
                  <span className="hidden xl:inline">{opt.label}</span>
                  <span className="xl:hidden">{opt.shortLabel}</span>
                </button>
              )
            })}
          </div>
        )}

        {/* Locked Location Badge for Location Managers */}
        {user.role === "manager" && assignedLocation && (
          <div
            data-testid="manager-locked-location-badge"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6B15E]/55 bg-[#FBF4E4] px-3 py-1.5 text-[11px] font-semibold text-[#0D1F36]"
          >
            <Shield className="size-3.5 text-[#142B4A]" />
            <span>ATTACH {assignedLocation.shortName}</span>
          </div>
        )}

        {isMultiLocation && !canSwitchBusiness && user.role !== "manager" && (
          <div
            role="group"
            aria-label="Filter by ATTACH location"
            className={cn(
              "hidden items-center rounded-xl border bg-white p-0.5 shadow-vastra-sm md:flex",
              isAttach ? "border-[#E4E8ED]" : "border-[#E5DFCF]"
            )}
          >
            <span
              className={cn(
                "hidden items-center gap-1 px-2 text-[10px] font-semibold tracking-wider uppercase sm:inline-flex",
                isAttach ? "text-[#687386]" : "text-[#5B6662]"
              )}
            >
              <MapPin
                className={cn(
                  "size-3",
                  isAttach ? "text-[#D6B15E]" : "text-[#063D2E]"
                )}
              />
            </span>
            <button
              type="button"
              onClick={() => setSelectedLocation("all")}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
                selectedLocation === "all"
                  ? isAttach
                    ? "bg-[#142B4A] text-white"
                    : "bg-[#063D2E] text-[#F8F5EC]"
                  : isAttach
                    ? "text-[#687386] hover:text-[#202833]"
                    : "text-[#5B6662] hover:text-[#1C2321]"
              )}
            >
              All Locations
            </button>
            {locations.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => setSelectedLocation(loc.code)}
                className={cn(
                  "cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  selectedLocation === loc.code
                    ? isAttach
                      ? "bg-[#142B4A] text-white"
                      : "bg-[#063D2E] text-[#F8F5EC]"
                    : isAttach
                      ? "text-[#687386] hover:text-[#202833]"
                      : "text-[#5B6662] hover:text-[#1C2321]"
                )}
              >
                {loc.shortName}
              </button>
            ))}
          </div>
        )}
        {user.role === "admin" && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "relative flex size-9 cursor-pointer items-center justify-center rounded-xl border bg-white shadow-vastra-sm transition-colors",
                isAttach
                  ? "border-[#E4E8ED] text-[#142B4A] hover:border-[#142B4A]/40"
                  : "border-[#E5DFCF] text-[#063D2E] hover:border-[#063D2E]/40"
              )}
              aria-label={
                pendingCount > 0
                  ? `${pendingCount} pending admin approvals`
                  : "Admin pending approvals"
              }
            >
              <Bell className="size-4" />
              {pendingCount > 0 && (
                <span
                  className={cn(
                    "absolute -top-1 -right-1 flex min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums shadow-xs",
                    isAttach
                      ? "bg-[#D6B15E] text-[#0D1F36]"
                      : "bg-[#D9AD52] text-[#022B20]"
                  )}
                >
                  {pendingCount}
                </span>
              )}
              {unreadCount > 0 && (
                <span
                  className={cn(
                    "absolute right-0.5 bottom-0.5 size-2 rounded-full ring-1 ring-white",
                    isAttach ? "bg-[#142B4A]" : "bg-[#063D2E]"
                  )}
                />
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
      </div>

      {/* Mobile Super Admin 4-Scope Switcher Bar */}
      {canSwitchBusiness && allowedScopes.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[#E4E8ED] bg-[#F7F8FA]/80 px-4 py-2 md:hidden">
          {SCOPE_OPTIONS.map((opt) => {
            const isSelected = activeScope === opt.scope
            return (
              <button
                key={`mobile-scope-${opt.scope}`}
                type="button"
                disabled={isSwitchingBusiness}
                onClick={() => void handleSwitchScope(opt.scope)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors",
                  isSelected
                    ? opt.tone === "green"
                      ? "bg-[#063D2E] text-[#F8F5EC]"
                      : "bg-[#142B4A] text-white"
                    : "border border-[#E4E8ED] bg-white text-[#687386]"
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      )}
    </header>
  )
}
