"use client"

import * as React from "react"
import { MapPin, ShieldAlert } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { useStoreSettings } from "@/hooks/use-store-settings"

export function ProximityReadinessCard() {
  const { storeInfo } = useStoreSettings()
  return (
    <SurfaceCard tone="ivory" padding="md" className="border-dashed border-[#D8D0BE]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-[#E5DFCF] bg-white text-[#063D2E]">
            <MapPin className="size-5" />
          </span>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-lg font-semibold text-[#1C2321]">
                Proximity &amp; Geofencing Readiness
              </h3>
              <StatusBadge tone="neutral">Future Architecture</StatusBadge>
            </div>
            <p className="max-w-2xl text-xs leading-relaxed text-[#5B6662]">
              Prepared for future opt-in location-based reminders near{" "}
              <strong>{storeInfo.location}</strong> (e.g., welcoming patrons with
              unused vouchers when visiting nearby). Customers already have an
              opt-in preference toggle in <code>/customer/profile</code>.
            </p>
            <div className="flex items-center gap-1.5 pt-1 text-[11px] font-medium text-[#8B6418]">
              <ShieldAlert className="size-3.5 shrink-0" />
              <span>
                Background GPS tracking and live geofence triggers are intentionally
                not enabled in this prototype.
              </span>
            </div>
          </div>
        </div>
      </div>
    </SurfaceCard>
  )
}
