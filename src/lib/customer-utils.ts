import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
} from "@/constants/businesses"
import type { Customer, CustomerSegment } from "@/types/customer"

/**
 * Returns the customer's registered/home location display label for Admin tables:
 * - MANHAR customer         -> "MANHAR"
 * - ATTACH Vizag customer   -> "Visakhapatnam"
 * - ATTACH Bobbili customer -> "Bobbili"
 * Always derives from the customer's registered profile location, never from
 * their latest purchase transaction location.
 */
export function getCustomerHomeLocationLabel(customer: {
  businessId?: string
  locationId?: string | null
  locationCode?: string | null
  locationName?: string | null
  locationShortName?: string | null
}): string {
  const code = customer.locationCode?.trim().toUpperCase()
  const shortLower = customer.locationShortName?.trim().toLowerCase()
  if (
    code === "VIZAG" ||
    customer.locationId === ATTACH_VIZAG_LOCATION_ID ||
    shortLower === "vizag"
  ) {
    return "Visakhapatnam"
  }
  if (
    code === "BOBBILI" ||
    customer.locationId === ATTACH_BOBBILI_LOCATION_ID ||
    shortLower === "bobbili"
  ) {
    return "Bobbili"
  }
  if (customer.businessId === ATTACH_BUSINESS_ID) {
    return customer.locationName || customer.locationShortName || "ATTACH"
  }
  return "MANHAR"
}

export const REFERENCE_TODAY_ISO = "2026-12-13"

export type RegistrationDateFilter =
  | "all"
  | "this_month"
  | "last_30d"
  | "last_90d"
  | "older"

export function getCustomerInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

export function formatIsoDate(iso: string): string {
  if (!iso) return "—"
  const parsed = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

export function formatCalendarDateLong(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso?.trim() ?? "")
  if (!match) return iso || "—"
  const year = Number(match[1])
  const monthIdx = Number(match[2]) - 1
  const day = Number(match[3])
  const monthName = FULL_MONTH_NAMES[monthIdx]
  if (!monthName || day < 1 || day > 31) return iso
  return `${day} ${monthName} ${year}`
}

export function formatBirthday(iso: string): string {
  if (!iso) return "—"
  const parsed = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  })
}

export function formatWholeRupees(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  return safe.toLocaleString("en-IN", { maximumFractionDigits: 0 })
}

export function formatCurrencyInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  const sign = safe < 0 ? "-" : ""
  return `${sign}₹${Math.abs(safe).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`
}

export function daysBetweenIso(earlierIso: string, laterIso = REFERENCE_TODAY_ISO): number {
  const earlier = new Date(`${earlierIso}T00:00:00`).getTime()
  const later = new Date(`${laterIso}T00:00:00`).getTime()
  if (Number.isNaN(earlier) || Number.isNaN(later)) return 0
  return Math.max(0, Math.round((later - earlier) / 86_400_000))
}

export function isRegisteredThisMonth(registrationDate: string): boolean {
  return registrationDate.startsWith(REFERENCE_TODAY_ISO.slice(0, 7))
}

export function matchesRegistrationFilter(
  registrationDate: string,
  filter: RegistrationDateFilter
): boolean {
  if (filter === "all") return true
  if (filter === "this_month") return isRegisteredThisMonth(registrationDate)
  const ageDays = daysBetweenIso(registrationDate)
  if (filter === "last_30d") return ageDays <= 30
  if (filter === "last_90d") return ageDays <= 90
  return ageDays > 90
}

export function matchesCustomerSegment(
  customer: Customer,
  segment: CustomerSegment
): boolean {
  switch (segment) {
    case "all":
      return true
    case "new":
      return daysBetweenIso(customer.registrationDate) <= 30
    case "regular":
      return customer.totalVisits >= 4 && customer.totalVisits < 9 && customer.status !== "inactive"
    case "most_active":
      return customer.totalVisits >= 8
    case "nearing_reward":
      return (
        customer.stampsPerCard - customer.currentStamps <= 2 &&
        customer.currentStamps < customer.stampsPerCard
      )
    case "inactive":
      return (
        customer.status === "inactive" ||
        daysBetweenIso(customer.lastVisitDate) >= 35
      )
    default:
      return true
  }
}

export function getCustomerSummaryStats(customers: Customer[]) {
  const total = customers.length
  const active = customers.filter((c) => c.status !== "inactive").length
  const newThisMonth = customers.filter((c) =>
    isRegisteredThisMonth(c.registrationDate)
  ).length
  const inactive = customers.filter((c) => c.status === "inactive").length
  const vip = customers.filter((c) => c.status === "vip").length

  return { total, active, newThisMonth, inactive, vip }
}
