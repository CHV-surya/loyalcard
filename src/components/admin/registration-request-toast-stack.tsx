"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Cake, Clock, Phone, UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useAdminRegistrationNotifications } from "@/hooks/use-admin-registration-notifications"
import { ROUTES } from "@/constants/routes"
import { formatCalendarDateLong } from "@/lib/customer-utils"

function formatRegistrationDateTime(iso: string): string {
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
 * Prominent top-right live notification stack for newly submitted customer
 * registrations awaiting Admin approval. Isolated from upgrade request popups
 * so both notification types appear independently without overwriting each other.
 */
export function RegistrationRequestToastStack() {
  const router = useRouter()
  const { activePopups, dismissPopup, markAsRead } =
    useAdminRegistrationNotifications()

  if (activePopups.length === 0) return null

  const visiblePopups = activePopups.slice(0, 3)
  const overflowCount = Math.max(0, activePopups.length - visiblePopups.length)

  return (
    <div
      role="region"
      aria-label="New customer registration requests"
      aria-live="polite"
      className="flex flex-col gap-2.5"
    >
      {visiblePopups.map((req) => (
        <div
          key={req.id}
          role="status"
          data-testid={`registration-popup-${req.id}`}
          className="pointer-events-auto overflow-hidden rounded-2xl border-2 border-[#D9AD52] bg-white shadow-vastra-lg animate-in fade-in slide-in-from-top-2 duration-200"
        >
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-2 bg-[#063D2E] px-3.5 py-2 text-[#F8F5EC]">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#D9AD52] opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-[#D9AD52]" />
              </span>
              <UserPlus className="size-3.5 text-[#D9AD52]" />
              <span>New Customer Registration</span>
            </div>
            <button
              type="button"
              onClick={() => dismissPopup(req.id)}
              aria-label="Dismiss registration notification"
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
                  {req.fullName}
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#5B6662]">
                  <Phone className="size-3 text-[#063D2E]" />
                  <span>{req.phone}</span>
                </p>
              </div>
              <Badge className="shrink-0 border-[#D9AD52]/50 bg-[#D9AD52]/20 text-[10px] text-[#6F4E0E] hover:bg-[#D9AD52]/20">
                Pending Approval
              </Badge>
            </div>

            <div className="space-y-1 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] px-3 py-2 text-[11px] text-[#5B6662]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1">
                  <Cake className="size-3 text-[#063D2E]" />
                  Birthday:
                </span>
                <span className="font-semibold text-[#1C2321]">
                  {formatCalendarDateLong(req.birthday)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3 text-[#063D2E]" />
                  Submitted:
                </span>
                <span className="font-medium text-[#1C2321]">
                  {formatRegistrationDateTime(req.registrationRequestedAt)}
                </span>
              </div>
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
                    `${ROUTES.admin.customers}?tab=pending-registrations&registration=${encodeURIComponent(req.id)}#pending-registrations`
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
          +{overflowCount} more pending customer{" "}
          {overflowCount === 1 ? "registration" : "registrations"}
        </div>
      )}
    </div>
  )
}
