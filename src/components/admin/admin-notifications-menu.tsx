"use client"

import * as React from "react"
import Link from "next/link"
import { Bell, CheckCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { CustomerNotification } from "@/types/loyalty"

export function AdminNotificationsMenu() {
  const { user, isAuthenticated } = useStoreAuth()
  const [items, setItems] = React.useState<CustomerNotification[]>([])
  const [dismissedIds, setDismissedIds] = React.useState<Set<string>>(
    () => new Set()
  )

  React.useEffect(() => {
    if (!isAuthenticated || user.role !== "admin") return
    let cancelled = false
    fetch("/api/admin/notifications", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return []
        const data = (await res.json().catch(() => null)) as {
          notifications?: CustomerNotification[]
        } | null
        return data?.notifications ?? []
      })
      .then((list) => {
        if (!cancelled) setItems(list.slice(0, 8))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user.role])

  const unreadCount = items.filter(
    (n) => !n.read && !dismissedIds.has(n.id)
  ).length

  const markAllRead = () => {
    setDismissedIds(new Set(items.map((n) => n.id)))
    vastraToast.info("Notifications cleared", "Header badge dismissed.")
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative rounded-xl border border-[#E5DFCF] bg-white hover:bg-[#F8F5EC]"
            aria-label="Open notifications"
          />
        }
      >
        <Bell className="size-[18px] text-[#063D2E]" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#D9AD52] opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-[#D9AD52]" />
          </span>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-80 rounded-2xl border border-[#E5DFCF] bg-white p-0 shadow-vastra-lg"
      >
        <DropdownMenuGroup>
          <div className="flex items-center justify-between px-4 py-3">
            <DropdownMenuLabel className="p-0 font-serif text-sm font-semibold text-[#1C2321]">
              Store Notifications
            </DropdownMenuLabel>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#063D2E] hover:underline"
              >
                <CheckCheck className="size-3.5" />
                Dismiss
              </button>
            )}
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="m-0 bg-[#E5DFCF]" />

        <div className="max-h-72 divide-y divide-[#EFEADE] overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#5B6662]">
              No recent store notifications.
            </div>
          ) : (
            items.map((item) => {
              const isRead = item.read || dismissedIds.has(item.id)
              return (
                <div
                  key={item.id}
                  className="flex gap-3 px-4 py-3 transition-colors hover:bg-[#FDFBF7]"
                >
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      isRead ? "bg-[#DDD6C5]" : "bg-[#D9AD52]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#1C2321]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5B6662]">
                      {item.preview}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-[#8A928E]">
                      {item.timestamp}
                    </p>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {user.role === "admin" && (
          <>
            <DropdownMenuSeparator className="m-0 bg-[#E5DFCF]" />
            <div className="p-2">
              <Link
                href={ROUTES.admin.notifications}
                className="block rounded-xl py-2 text-center text-xs font-semibold text-[#063D2E] transition-colors hover:bg-[#F8F5EC]"
              >
                View Notifications Center
              </Link>
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
