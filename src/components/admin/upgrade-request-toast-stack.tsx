"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, BellRing, Clock, Phone, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAdminUpgradeNotifications } from "@/hooks/use-admin-upgrade-notifications"
import { ROUTES } from "@/constants/routes"
import { formatCurrencyInr } from "@/lib/customer-utils"

function formatRequestDateTime(iso: string): string {
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  })
}

/**
 * Prominent top-right live notification stack for incoming customer membership
 * upgrade payment requests. Shown across all Admin pages without repeating
 * already-dismissed or already-seen requests.
 */
export function UpgradeRequestToastStack() {
  const router = useRouter()
  const { activePopups, dismissPopup, markAsRead } =
    useAdminUpgradeNotifications()

  if (activePopups.length === 0) return null

  const visiblePopups = activePopups.slice(0, 3)
  const overflowCount = Math.max(0, activePopups.length - visiblePopups.length)

  return (
    <aside
      aria-label="New membership upgrade requests"
      aria-live="polite"
      className="pointer-events-none fixed top-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:right-6"
    >
      {visiblePopups.map((req) => (
        <div
          key={req.id}
          role="status"
          className="pointer-events-auto overflow-hidden rounded-2xl border-2 border-[#D9AD52] bg-white shadow-vastra-lg animate-in fade-in slide-in-from-top-2 duration-200"
        >
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-2 bg-[#063D2E] px-3.5 py-2 text-[#F8F5EC]">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D9AD52] opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-[#D9AD52]" />
              </span>
              <BellRing className="size-3.5 text-[#D9AD52]" />
              <span>New Upgrade Request</span>
            </div>
            <button
              type="button"
              onClick={() => dismissPopup(req.id)}
              aria-label="Dismiss upgrade notification"
              className="flex size-6 cursor-pointer items-center justify-center rounded-md text-[#F8F5EC]/75 transition-colors hover:bg-[#0B4F3C] hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {/* Body */}
          <div className="space-y-2.5 p-3.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-serif text-sm font-semibold text-[#1C2321]">
                  {req.customerName}
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#5B6662]">
                  <Phone className="size-3 text-[#063D2E]" />
                  <span>{req.customerPhone}</span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-serif text-base font-bold text-[#063D2E] tabular-nums">
                  {formatCurrencyInr(req.amountInr)}
                </p>
                <p className="text-[10px] text-[#7A847F]">Upgrade Amount</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] px-3 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C2321]">
                <span>{req.currentTierLabel}</span>
                <ArrowRight className="size-3 text-[#B58A33]" />
                <span className="text-[#063D2E]">{req.requestedTierLabel}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#5B6662]">
                <Clock className="size-3" />
                <span>{formatRequestDateTime(req.createdAt)}</span>
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-lg text-[11px]"
                onClick={() => dismissPopup(req.id)}
              >
                Dismiss
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-8 rounded-lg text-[11px]"
                onClick={() => {
                  markAsRead(req.id)
                  router.push(
                    `${ROUTES.admin.customers}?upgrade=${encodeURIComponent(req.id)}#upgrade-requests`
                  )
                }}
              >
                <span>View Request</span>
                <ArrowRight className="size-3 text-[#D9AD52]" />
              </Button>
            </div>
          </div>
        </div>
      ))}

      {overflowCount > 0 && (
        <div className="pointer-events-auto rounded-xl border border-[#D9AD52]/60 bg-[#063D2E] px-3.5 py-2 text-center text-[11px] font-medium text-[#F8F5EC] shadow-vastra-sm">
          +{overflowCount} more pending upgrade{" "}
          {overflowCount === 1 ? "request" : "requests"} in Customers
        </div>
      )}
    </aside>
  )
}
