"use client"

import * as React from "react"
import { useStoreAuth } from "@/hooks/use-auth"
import type { BusinessLocationSummary } from "@/constants/businesses"

export const ADMIN_LOCATION_CHANGE_EVENT = "manhar:admin-location-change"

let currentLocationCode = "all"

export function getActiveAdminLocationCode(): string {
  return currentLocationCode
}

export function resetActiveAdminLocationFilter(): void {
  currentLocationCode = "all"
}

export function appendAdminLocationQuery(baseUrl: string): string {
  if (!currentLocationCode || currentLocationCode === "all") return baseUrl
  const sep = baseUrl.includes("?") ? "&" : "?"
  return `${baseUrl}${sep}location=${encodeURIComponent(currentLocationCode)}`
}

interface AdminLocationFilterContextValue {
  selectedLocation: string // "all" | "VIZAG" | "BOBBILI"
  selectedLocationObj: BusinessLocationSummary | null
  locations: BusinessLocationSummary[]
  isMultiLocation: boolean
  setSelectedLocation: (code: string) => void
  appendLocationQuery: (baseUrl: string) => string
}

const AdminLocationFilterContext =
  React.createContext<AdminLocationFilterContextValue | null>(null)

export function AdminLocationFilterProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { business, locations } = useStoreAuth()
  const [selectionState, setSelectionState] = React.useState<{
    businessId: string
    code: string
  }>({ businessId: business.id, code: "all" })

  const selectedLocation =
    selectionState.businessId === business.id ? selectionState.code : "all"

  React.useEffect(() => {
    currentLocationCode = selectedLocation
  }, [selectedLocation])

  const setSelectedLocation = React.useCallback(
    (code: string) => {
      const normalized = code && code !== "all" ? code.toUpperCase() : "all"
      currentLocationCode = normalized
      setSelectionState({ businessId: business.id, code: normalized })
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(ADMIN_LOCATION_CHANGE_EVENT))
        window.dispatchEvent(new Event("vastra:api-customers-refresh"))
        window.dispatchEvent(new Event("vastra:api-bills-refresh"))
        window.dispatchEvent(new Event("vastra:api-rewards-refresh"))
        window.dispatchEvent(new Event("vastra:api-stamps-refresh"))
        window.dispatchEvent(new Event("manhar:admin-registrations-refresh"))
        window.dispatchEvent(new Event("manhar:admin-upgrades-refresh"))
      }
    },
    [business.id]
  )

  const selectedLocationObj = React.useMemo(
    () =>
      selectedLocation === "all"
        ? null
        : (locations.find(
            (l) => l.code.toUpperCase() === selectedLocation.toUpperCase()
          ) ?? null),
    [locations, selectedLocation]
  )

  const appendLocationQuery = React.useCallback(
    (baseUrl: string) => {
      if (!selectedLocation || selectedLocation === "all") return baseUrl
      const sep = baseUrl.includes("?") ? "&" : "?"
      return `${baseUrl}${sep}location=${encodeURIComponent(selectedLocation)}`
    },
    [selectedLocation]
  )

  return (
    <AdminLocationFilterContext.Provider
      value={{
        selectedLocation,
        selectedLocationObj,
        locations,
        isMultiLocation: locations.length > 0,
        setSelectedLocation,
        appendLocationQuery,
      }}
    >
      {children}
    </AdminLocationFilterContext.Provider>
  )
}

export function useAdminLocationFilter(): AdminLocationFilterContextValue {
  const ctx = React.useContext(AdminLocationFilterContext)
  if (!ctx) {
    return {
      selectedLocation: "all",
      selectedLocationObj: null,
      locations: [],
      isMultiLocation: false,
      setSelectedLocation: () => {},
      appendLocationQuery: (url: string) => url,
    }
  }
  return ctx
}
