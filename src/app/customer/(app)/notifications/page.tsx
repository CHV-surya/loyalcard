"use client"

import * as React from "react"
import Link from "next/link"
import {
  Bell,
  Cake,
  CheckCheck,
  ExternalLink,
  Camera,
  MailOpen,
  Megaphone,
  Sparkles,
  Stamp,
  Ticket,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { EmptyState } from "@/components/shared/empty-state"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import { PushPermissionBanner } from "@/components/customer/push-permission-banner"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { useCustomerNotifications } from "@/hooks/use-customer-wallet"
import { vastraToast } from "@/lib/toast"
import type {
  CustomerNotification,
  CustomerNotificationCategory,
} from "@/types/loyalty"
import { cn } from "@/lib/utils"

const CATEGORY_META: Record<
  CustomerNotificationCategory,
  { label: string; icon: typeof Bell }
> = {
  new_collections: { label: "New Collections", icon: Sparkles },
  store_announcements: { label: "Store Announcements", icon: Megaphone },
  birthday_gifts: { label: "Birthday Gifts", icon: Cake },
  loyalty_updates: { label: "Loyalty Updates", icon: Stamp },
  special_invitations: { label: "Special Invitations", icon: Ticket },
}

const CATEGORY_FILTERS: {
  value: "all" | CustomerNotificationCategory
  label: string
}[] = [
  { value: "all", label: "All" },
  { value: "loyalty_updates", label: "Loyalty Updates" },
  { value: "new_collections", label: "New Collections" },
  { value: "special_invitations", label: "Invitations" },
  { value: "birthday_gifts", label: "Birthday Gifts" },
  { value: "store_announcements", label: "Announcements" },
]

function isExternalHttpsUrl(href?: string): boolean {
  if (!href) return false
  try {
    const parsed = new URL(href)
    return parsed.protocol === "https:"
  } catch {
    return false
  }
}

function isInstagramNotification(item: CustomerNotification): boolean {
  if (item.instagramUpdateId) return true
  if (
    item.campaignCategoryLabel === "Instagram Reel" ||
    item.campaignCategoryLabel === "Instagram Post"
  ) {
    return true
  }
  return Boolean(
    item.actionHref && /instagram\.com|instagr\.am/i.test(item.actionHref)
  )
}

export default function CustomerNotificationsPage() {
  const { business } = useCustomerAuth()
  const {
    customerNotifications: notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
  } = useCustomerNotifications()

  const [categoryFilter, setCategoryFilter] = React.useState<
    "all" | CustomerNotificationCategory
  >("all")
  const [unreadOnly, setUnreadOnly] = React.useState(false)
  const [activeNotification, setActiveNotification] =
    React.useState<CustomerNotification | null>(null)
  const handledDeepLinkRef = React.useRef<string | null>(null)

  // Support clicking a Web Push notification -> `/customer/notifications?open=<id>`
  React.useEffect(() => {
    if (typeof window === "undefined" || notifications.length === 0) return
    const openId = new URLSearchParams(window.location.search).get("open")
    if (!openId || handledDeepLinkRef.current === openId) return
    const match = notifications.find((item) => item.id === openId)
    if (!match) return
    handledDeepLinkRef.current = openId
    if (!match.read) {
      markAsRead(match.id)
    }
    const timer = window.setTimeout(() => {
      setActiveNotification({ ...match, read: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [notifications, markAsRead])

  const visible = notifications.filter((item) => {
    if (unreadOnly && item.read) return false
    if (categoryFilter !== "all" && item.category !== categoryFilter) {
      return false
    }
    return true
  })

  const handleOpenNotification = (item: CustomerNotification) => {
    if (!item.read) {
      markAsRead(item.id)
    }
    setActiveNotification({ ...item, read: true })
  }

  const handleMarkAllRead = () => {
    markAllAsRead()
    vastraToast.info("All caught up", "All notifications marked as read.")
  }

  return (
    <div className="space-y-4">
      <PushPermissionBanner compact />

      {/* Top Unread Toggle + Mark All Read */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-[#EDE8DC] p-1">
          <button
            type="button"
            onClick={() => setUnreadOnly(false)}
            className={cn(
              "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              !unreadOnly
                ? "bg-white text-[#063D2E] shadow-xs"
                : "text-[#5B6662]"
            )}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setUnreadOnly(true)}
            className={cn(
              "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              unreadOnly
                ? "bg-white text-[#063D2E] shadow-xs"
                : "text-[#5B6662]"
            )}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#063D2E] hover:underline"
          >
            <CheckCheck className="size-3.5" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {/* Category Filter Chips (Wrapped cleanly — zero horizontal overflow) */}
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Filter notifications by category"
      >
        {CATEGORY_FILTERS.map((cat) => {
          const active = categoryFilter === cat.value
          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => setCategoryFilter(cat.value)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors",
                active
                  ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                  : "border-[#E5DFCF] bg-white text-[#5B6662] hover:border-[#063D2E]/35"
              )}
            >
              {cat.label}
            </button>
          )
        })}
      </div>

      {/* Notification List */}
      {visible.length === 0 ? (
        <EmptyState
          compact
          icon={<Bell className="size-5" />}
          title="No notifications here"
          description={
            unreadOnly
              ? `You've read all updates in this category. New ${business.name} alerts will appear here.`
              : "No announcements in this category right now."
          }
          action={
            unreadOnly || categoryFilter !== "all" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setUnreadOnly(false)
                  setCategoryFilter("all")
                }}
              >
                Show All Notifications
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {visible.map((item) => {
            const meta = CATEGORY_META[item.category]
            const isInstagram = isInstagramNotification(item)
            const isExternalAction = isExternalHttpsUrl(item.actionHref)
            const Icon = isInstagram ? Camera : meta.icon
            return (
              <div
                key={item.id}
                className={cn(
                  "rounded-2xl border p-4 shadow-vastra-sm transition-all",
                  item.read
                    ? "border-[#E5DFCF] bg-white"
                    : "border-[#D9AD52]/60 bg-[#FDFBF7]"
                )}
              >
                <button
                  type="button"
                  onClick={() => handleOpenNotification(item)}
                  className="flex w-full cursor-pointer items-start gap-3 text-left"
                >
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl",
                      item.read
                        ? "bg-[#EFEADE] text-[#5B6662]"
                        : "bg-[#063D2E] text-[#D9AD52]"
                    )}
                  >
                    <Icon className="size-4.5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
                        {item.campaignCategoryLabel ?? meta.label}
                      </span>
                      {!item.read && (
                        <span className="size-2 shrink-0 rounded-full bg-[#D9AD52]" />
                      )}
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#1C2321]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B6662]">
                      {item.preview}
                    </p>
                  </div>
                </button>

                {item.bannerDataUrl && (
                  <button
                    type="button"
                    onClick={() => handleOpenNotification(item)}
                    className="mt-3 block w-full cursor-pointer overflow-hidden rounded-xl border border-[#E5DFCF]"
                    aria-label={`View image for ${item.title}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.bannerDataUrl}
                      alt={item.title}
                      className="max-h-44 w-full object-cover"
                    />
                  </button>
                )}

                {isInstagram && isExternalAction && item.actionHref && (
                  <div className="mt-3">
                    <a
                      href={item.actionHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (!item.read) {
                          markAsRead(item.id)
                        }
                      }}
                      className={cn(
                        buttonVariants({ variant: "default", size: "sm" }),
                        "h-10 w-full rounded-xl"
                      )}
                    >
                      <Camera className="size-4 text-[#D9AD52]" />
                      <span>{item.actionLabel || "View on Instagram"}</span>
                      <ExternalLink className="size-3.5 text-[#D9AD52]" />
                    </a>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between border-t border-[#EFEADE] pt-2.5 text-[11px]">
                  <span className="text-[#7A847F]">{item.timestamp}</span>
                  <div className="flex items-center gap-3">
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => {
                          markAsRead(item.id)
                          vastraToast.info("Marked as read")
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#063D2E] hover:underline"
                      >
                        <MailOpen className="size-3" />
                        <span>Mark read</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenNotification(item)}
                      className="cursor-pointer font-semibold text-[#063D2E] hover:underline"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Notification Detail Modal */}
      <VastraModal
        open={Boolean(activeNotification)}
        onOpenChange={(open) => {
          if (!open) setActiveNotification(null)
        }}
        title={activeNotification?.title ?? ""}
        description={activeNotification?.timestamp}
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
            {activeNotification?.actionHref &&
              activeNotification?.actionLabel &&
              (isExternalHttpsUrl(activeNotification.actionHref) ? (
                <a
                  href={activeNotification.actionHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setActiveNotification(null)}
                  className={cn(
                    buttonVariants({ variant: "default", size: "default" }),
                    "w-full sm:w-auto"
                  )}
                >
                  <span>{activeNotification.actionLabel}</span>
                  <ExternalLink className="size-3.5 text-[#D9AD52]" />
                </a>
              ) : (
                <Link
                  href={activeNotification.actionHref}
                  onClick={() => setActiveNotification(null)}
                  className={cn(
                    buttonVariants({ variant: "default", size: "default" }),
                    "w-full sm:w-auto"
                  )}
                >
                  {activeNotification.actionLabel}
                </Link>
              ))}
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setActiveNotification(null)}
            >
              Close
            </Button>
          </div>
        }
      >
        {activeNotification && (
          <div className="space-y-3">
            {activeNotification.bannerDataUrl && (
              <div className="overflow-hidden rounded-xl border border-[#E5DFCF]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeNotification.bannerDataUrl}
                  alt={activeNotification.title}
                  className="max-h-40 w-full object-cover"
                />
              </div>
            )}
            <StatusBadge tone="gold">
              {activeNotification.campaignCategoryLabel ??
                CATEGORY_META[activeNotification.category].label}
            </StatusBadge>
            <p className="text-sm leading-relaxed text-[#1C2321]">
              {activeNotification.details}
            </p>
          </div>
        )}
      </VastraModal>
    </div>
  )
}
