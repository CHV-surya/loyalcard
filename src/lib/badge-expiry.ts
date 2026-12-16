import {
  DEFAULT_STORE_TIMEZONE,
  getStoreCalendarDate,
} from "@/lib/manhar-benefits"

export const BADGE_VALIDITY_YEARS = 1

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function formatCalendarIso(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, "0")
  const m = String(month).padStart(2, "0")
  const d = String(day).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function parseIsoCalendarDate(
  iso: string
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

/**
 * Adds exact calendar years to an ISO calendar date (`YYYY-MM-DD`), clamping
 * Feb 29 on leap years to Feb 28 on non-leap years and preserving all month-end
 * and year-end dates accurately.
 *
 * Examples:
 * - 2026-12-15 + 1 year = 2027-12-15
 * - 2024-02-29 + 1 year = 2025-02-28
 * - 2026-01-31 + 1 year = 2027-01-31
 * - 2026-12-31 + 1 year = 2027-12-31
 */
export function addCalendarYearsIso(
  earnedDateIso: string,
  years: number = BADGE_VALIDITY_YEARS
): string {
  const parts = parseIsoCalendarDate(earnedDateIso)
  if (!parts) return earnedDateIso
  const targetYear = parts.year + years
  const clampedDay = Math.min(
    parts.day,
    daysInCalendarMonth(targetYear, parts.month)
  )
  return formatCalendarIso(targetYear, parts.month, clampedDay)
}

/**
 * Resolves the store calendar date (`YYYY-MM-DD`) in `Asia/Kolkata` (or configured store timezone)
 * from a JS Date or ISO timestamp string.
 */
export function toStoreCalendarDateIso(
  value: Date | string,
  timeZone: string = DEFAULT_STORE_TIMEZONE
): string {
  const dt = typeof value === "string" ? new Date(value) : value
  const validDt = Number.isNaN(dt.getTime()) ? new Date() : dt
  const parts = getStoreCalendarDate(validDt, timeZone)
  return formatCalendarIso(parts.year, parts.month, parts.day)
}

/**
 * Computes the individual 1-calendar-year expiry date (`YYYY-MM-DD`) for a badge
 * earned at `issuedAt` in the store timezone (`Asia/Kolkata`).
 */
export function computeBadgeExpiryDateIso(
  issuedAt: Date | string,
  timeZone: string = DEFAULT_STORE_TIMEZONE
): string {
  const earnedDateIso = toStoreCalendarDateIso(issuedAt, timeZone)
  return addCalendarYearsIso(earnedDateIso, BADGE_VALIDITY_YEARS)
}

export interface BadgeExpiryEvaluation {
  earnedDateIso: string
  expiryDateIso: string
  todayDateIso: string
  isExpired: boolean
  isActive: boolean
  timezone: string
}

/**
 * Evaluates whether an individual earned badge is active or expired using exact
 * calendar-date comparison in `Asia/Kolkata` timezone.
 *
 * A badge earned on 2026-12-15 has expiryDateIso = 2027-12-15:
 * - Active through 2027-12-15 (`todayDateIso <= expiryDateIso`)
 * - Expired starting 2027-12-16 (`todayDateIso > expiryDateIso`)
 */
export function evaluateBadgeExpiry(params: {
  issuedAt: Date | string
  storedExpiryDateIso?: string | null
  now?: Date
  timeZone?: string
}): BadgeExpiryEvaluation {
  const tz = params.timeZone || DEFAULT_STORE_TIMEZONE
  const earnedDateIso = toStoreCalendarDateIso(params.issuedAt, tz)
  const expiryDateIso =
    params.storedExpiryDateIso && parseIsoCalendarDate(params.storedExpiryDateIso)
      ? params.storedExpiryDateIso
      : addCalendarYearsIso(earnedDateIso, BADGE_VALIDITY_YEARS)
  const todayDateIso = toStoreCalendarDateIso(params.now ?? new Date(), tz)
  const isExpired = todayDateIso > expiryDateIso

  return {
    earnedDateIso,
    expiryDateIso,
    todayDateIso,
    isExpired,
    isActive: !isExpired,
    timezone: tz,
  }
}

export interface EvaluatedCycleBadges<T> {
  activeBadges: Array<{
    item: T
    earnedDateIso: string
    expiryDateIso: string
    isExpired: false
  }>
  expiredBadges: Array<{
    item: T
    earnedDateIso: string
    expiryDateIso: string
    isExpired: true
  }>
  activeCount: number
  expiredCount: number
  totalCycleCount: number
}

/**
 * Evaluates individual expiry for every stamp transaction in a customer's current cycle.
 * Never expires badges together — each badge is judged strictly by its own earned/expiry date.
 */
export function partitionCurrentCycleBadges<
  T extends {
    cycleNumber: number
    status: string
    stampsIssued: number
    issuedAt: Date | string
    expiryDate?: string | null
  },
>(params: {
  stamps: T[]
  currentCycleNumber: number
  stampsPerCard: number
  now?: Date
  timeZone?: string
}): EvaluatedCycleBadges<T> {
  const tz = params.timeZone || DEFAULT_STORE_TIMEZONE
  const now = params.now ?? new Date()

  // Chronological order (oldest first) for deterministic slot positioning
  const cycleRows = [...params.stamps]
    .filter(
      (s) =>
        s.cycleNumber === params.currentCycleNumber && s.status !== "rejected"
    )
    .sort(
      (a, b) => new Date(a.issuedAt).getTime() - new Date(b.issuedAt).getTime()
    )

  const activeBadges: EvaluatedCycleBadges<T>["activeBadges"] = []
  const expiredBadges: EvaluatedCycleBadges<T>["expiredBadges"] = []
  let activeUnits = 0
  let expiredUnits = 0

  for (const row of cycleRows) {
    const ev = evaluateBadgeExpiry({
      issuedAt: row.issuedAt,
      storedExpiryDateIso: row.expiryDate,
      now,
      timeZone: tz,
    })
    const units = Math.max(1, row.stampsIssued)
    for (let i = 0; i < units; i += 1) {
      if (ev.isExpired) {
        expiredUnits += 1
        expiredBadges.push({
          item: row,
          earnedDateIso: ev.earnedDateIso,
          expiryDateIso: ev.expiryDateIso,
          isExpired: true,
        })
      } else {
        activeUnits += 1
        activeBadges.push({
          item: row,
          earnedDateIso: ev.earnedDateIso,
          expiryDateIso: ev.expiryDateIso,
          isExpired: false,
        })
      }
    }
  }

  return {
    activeBadges,
    expiredBadges,
    activeCount: Math.min(params.stampsPerCard, activeUnits),
    expiredCount: expiredUnits,
    totalCycleCount: activeUnits + expiredUnits,
  }
}
