import {
  DEFAULT_STORE_TIMEZONE,
  getStoreCalendarDate,
} from "@/lib/manhar-benefits"

export const MEMBERSHIP_INACTIVITY_MONTHS = 6

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function toUtcDayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

function formatIsoCalendar(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)
}

/**
 * Adds an exact number of calendar months to a calendar date (clamping end-of-month
 * cleanly for shorter months & leap years — e.g. Aug 31 + 6 months -> Feb 28 in non-leap
 * years and Feb 29 in leap years; Mar 31 + 6 months -> Sep 30).
 * Never approximates 6 months as 180 days.
 */
export function addCalendarMonths(
  date: { year: number; month: number; day: number },
  monthsToAdd: number
): { year: number; month: number; day: number } {
  const totalMonths = date.year * 12 + (date.month - 1) + monthsToAdd
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  const targetDay = Math.min(date.day, daysInMonth(targetYear, targetMonth))
  return { year: targetYear, month: targetMonth, day: targetDay }
}

export interface MembershipInactivityEvaluation {
  isInactiveByPolicy: boolean
  lastActivityDateIso: string | null
  expiryCutoffDateIso: string | null
  evaluatedDateIso: string
  timezone: string
  daysSinceLastActivity: number | null
  daysRemainingUntilExpiry: number | null
  reason: string
}

/**
 * Evaluates whether a membership has exceeded 6 calendar months of inactivity.
 * Rule:
 * - Active if `today <= lastActivityDate + 6 calendar months` (including 6m - 1d and exact 6m).
 * - Inactive ONLY if `today > lastActivityDate + 6 calendar months` (strictly more than 6 calendar months).
 */
export function evaluateMembershipInactivity(params: {
  lastQualifyingActivityAt: Date | string | null | undefined
  now?: Date
  timeZone?: string
  inactivityMonths?: number
}): MembershipInactivityEvaluation {
  const tz = params.timeZone || DEFAULT_STORE_TIMEZONE
  const months = params.inactivityMonths ?? MEMBERSHIP_INACTIVITY_MONTHS
  const nowDate = params.now ?? new Date()
  const today = getStoreCalendarDate(nowDate, tz)
  const todayDayNum = toUtcDayNumber(today.year, today.month, today.day)
  const evaluatedDateIso = formatIsoCalendar(today.year, today.month, today.day)

  if (!params.lastQualifyingActivityAt) {
    return {
      isInactiveByPolicy: false,
      lastActivityDateIso: null,
      expiryCutoffDateIso: null,
      evaluatedDateIso,
      timezone: tz,
      daysSinceLastActivity: null,
      daysRemainingUntilExpiry: null,
      reason: "No recorded baseline timestamp.",
    }
  }

  const parsedActivity =
    params.lastQualifyingActivityAt instanceof Date
      ? params.lastQualifyingActivityAt
      : new Date(params.lastQualifyingActivityAt)

  if (Number.isNaN(parsedActivity.getTime())) {
    return {
      isInactiveByPolicy: false,
      lastActivityDateIso: null,
      expiryCutoffDateIso: null,
      evaluatedDateIso,
      timezone: tz,
      daysSinceLastActivity: null,
      daysRemainingUntilExpiry: null,
      reason: "Invalid last activity date.",
    }
  }

  const lastDate = getStoreCalendarDate(parsedActivity, tz)
  const lastDayNum = toUtcDayNumber(lastDate.year, lastDate.month, lastDate.day)
  const cutoff = addCalendarMonths(lastDate, months)
  const cutoffDayNum = toUtcDayNumber(cutoff.year, cutoff.month, cutoff.day)

  const lastActivityDateIso = formatIsoCalendar(
    lastDate.year,
    lastDate.month,
    lastDate.day
  )
  const expiryCutoffDateIso = formatIsoCalendar(
    cutoff.year,
    cutoff.month,
    cutoff.day
  )

  const isInactiveByPolicy = todayDayNum > cutoffDayNum
  const daysSinceLastActivity = Math.max(0, todayDayNum - lastDayNum)
  const daysRemainingUntilExpiry = isInactiveByPolicy
    ? 0
    : Math.max(0, cutoffDayNum - todayDayNum)

  return {
    isInactiveByPolicy,
    lastActivityDateIso,
    expiryCutoffDateIso,
    evaluatedDateIso,
    timezone: tz,
    daysSinceLastActivity,
    daysRemainingUntilExpiry,
    reason: isInactiveByPolicy
      ? `No qualifying store transaction or membership activity since ${lastActivityDateIso} (expired after ${expiryCutoffDateIso}, exceeding ${months} calendar months).`
      : `Active through ${expiryCutoffDateIso} (${daysRemainingUntilExpiry} ${daysRemainingUntilExpiry === 1 ? "day" : "days"} remaining in the ${months}-month activity window).`,
  }
}
