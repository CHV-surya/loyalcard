import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierCodeToLabel,
} from "@/lib/membership-rules"
import type {
  MembershipTierCode,
  MembershipTierConfig,
  MembershipTierLabel,
} from "@/types/membership"

/**
 * Membership share of the configured MANHAR base discount (%):
 * - Silver:   50% of MANHAR discount
 * - Gold:     80% of MANHAR discount
 * - Platinum: 100% of MANHAR discount
 */
export const MEMBERSHIP_DISCOUNT_SHARE_PERCENT: Record<
  MembershipTierCode,
  number
> = {
  silver: 50,
  gold: 80,
  platinum: 100,
}

/**
 * Annual birthday benefit cap (INR) for each membership category:
 * - Silver:   ₹0 (no birthday benefit)
 * - Gold:     ₹500
 * - Platinum: ₹700
 */
export const MEMBERSHIP_BIRTHDAY_BENEFIT_INR: Record<
  MembershipTierCode,
  number
> = {
  silver: 0,
  gold: 500,
  platinum: 700,
}

export type BirthdayBenefitMode = "capped_credit" | "discount"

export const DEFAULT_MANHAR_DISCOUNT_PERCENT = 10
export const DEFAULT_STORE_TIMEZONE = "Asia/Kolkata"

export function roundCurrencyInr(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export interface ManharDiscountBreakdown {
  originalAmountInr: number
  manharDiscountPercent: number
  membershipTier: MembershipTierCode
  membershipSharePercent: number
  baseDiscountInr: number
  customerDiscountInr: number
  finalPayableInr: number
}

/**
 * Exact MANHAR discount calculation:
 *   Base MANHAR Discount = Original Bill * Configured Discount %
 *   Customer Discount    = Base MANHAR Discount * Membership Benefit %
 *   Final Payable        = Original Bill - Customer Discount
 *
 * Example (Original = ₹9,999, MANHAR = 10%):
 *   Base     = ₹999.90
 *   Silver   = ₹499.95  (50% of base)
 *   Gold     = ₹799.92  (80% of base)
 *   Platinum = ₹999.90  (100% of base)
 */
export function calculateManharDiscount(params: {
  originalAmountInr: number
  manharDiscountPercent: number
  tier: MembershipTierCode | MembershipTierLabel | string | null | undefined
}): ManharDiscountBreakdown {
  const original = roundCurrencyInr(Math.max(0, params.originalAmountInr))
  const discountPct = roundCurrencyInr(
    Math.min(100, Math.max(0, params.manharDiscountPercent))
  )
  const tierCode = normalizeTierCode(params.tier)
  const sharePct = MEMBERSHIP_DISCOUNT_SHARE_PERCENT[tierCode]

  const baseDiscount = roundCurrencyInr((original * discountPct) / 100)
  const customerDiscount = roundCurrencyInr(
    Math.min(original, (baseDiscount * sharePct) / 100)
  )
  const finalPayable = roundCurrencyInr(Math.max(0, original - customerDiscount))

  return {
    originalAmountInr: original,
    manharDiscountPercent: discountPct,
    membershipTier: tierCode,
    membershipSharePercent: sharePct,
    baseDiscountInr: baseDiscount,
    customerDiscountInr: customerDiscount,
    finalPayableInr: finalPayable,
  }
}

export interface CalendarDateParts {
  year: number
  month: number // 1-12
  day: number // 1-31
}

/**
 * Resolves the current store calendar date (YYYY, MM, DD) in the given IANA timezone
 * (defaults to `Asia/Kolkata`). Never uses a rolling 72-hour UTC window.
 */
export function getStoreCalendarDate(
  now: Date = new Date(),
  timeZone: string = DEFAULT_STORE_TIMEZONE
): CalendarDateParts {
  let tz = timeZone || DEFAULT_STORE_TIMEZONE
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz })
  } catch {
    tz = DEFAULT_STORE_TIMEZONE
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)

  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026")
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1")
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1")
  return { year, month, day }
}

function toUtcDayNumber(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
}

function formatIsoCalendar(y: number, m: number, d: number): string {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.toISOString().slice(0, 10)
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

function resolveBirthdayInYear(
  birthMonth: number,
  birthDay: number,
  targetYear: number
): { year: number; month: number; day: number } {
  // Handle Feb 29 on non-leap years as Feb 28
  if (birthMonth === 2 && birthDay === 29 && !isLeapYear(targetYear)) {
    return { year: targetYear, month: 2, day: 28 }
  }
  return { year: targetYear, month: birthMonth, day: birthDay }
}

export interface BirthdayBenefitEligibility {
  tier: MembershipTierCode
  tierLabel: MembershipTierLabel
  hasTierBenefit: boolean
  benefitCapInr: number
  benefitMode: BirthdayBenefitMode
  isWithinWindow: boolean
  alreadyRedeemedForYear: boolean
  isEligibleNow: boolean
  birthdayYear: number
  windowStartIso: string | null
  birthdayDateIso: string | null
  windowEndIso: string | null
  timezone: string
  statusMessage: string
}

/**
 * Evaluates whether a customer is eligible for their annual birthday benefit
 * across the exact 3-calendar-day window:
 *   [birthday - 1 calendar day, birthday, birthday + 1 calendar day]
 * in the store timezone (`Asia/Kolkata` default).
 *
 * Handles year boundaries cleanly (e.g. Jan 1 birthday window spans Dec 31 – Jan 2;
 * Dec 31 birthday window spans Dec 30 – Jan 1).
 */
export function evaluateBirthdayBenefitWindow(params: {
  birthdayIso: string | null | undefined
  tier: MembershipTierCode | MembershipTierLabel | string | null | undefined
  timeZone?: string
  benefitMode?: BirthdayBenefitMode
  now?: Date
  redeemedYears?: number[]
}): BirthdayBenefitEligibility {
  const tierCode = normalizeTierCode(params.tier)
  const tierLabel = tierCodeToLabel(tierCode)
  const cap = MEMBERSHIP_BIRTHDAY_BENEFIT_INR[tierCode]
  const mode: BirthdayBenefitMode =
    params.benefitMode === "discount" ? "discount" : "capped_credit"
  const tz = params.timeZone || DEFAULT_STORE_TIMEZONE
  const today = getStoreCalendarDate(params.now ?? new Date(), tz)
  const todayDayNum = toUtcDayNumber(today.year, today.month, today.day)

  if (cap <= 0) {
    return {
      tier: tierCode,
      tierLabel,
      hasTierBenefit: false,
      benefitCapInr: 0,
      benefitMode: mode,
      isWithinWindow: false,
      alreadyRedeemedForYear: false,
      isEligibleNow: false,
      birthdayYear: today.year,
      windowStartIso: null,
      birthdayDateIso: null,
      windowEndIso: null,
      timezone: tz,
      statusMessage:
        "Silver membership does not include a birthday benefit. Upgrade to Gold (₹500) or Platinum (₹700) to unlock annual birthday privileges.",
    }
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((params.birthdayIso ?? "").trim())
  if (!match) {
    return {
      tier: tierCode,
      tierLabel,
      hasTierBenefit: true,
      benefitCapInr: cap,
      benefitMode: mode,
      isWithinWindow: false,
      alreadyRedeemedForYear: false,
      isEligibleNow: false,
      birthdayYear: today.year,
      windowStartIso: null,
      birthdayDateIso: null,
      windowEndIso: null,
      timezone: tz,
      statusMessage: `Add your birthday in Profile to unlock your ₹${cap} ${tierLabel} birthday benefit.`,
    }
  }

  const birthMonth = Number(match[2])
  const birthDay = Number(match[3])

  // Check previous year, current year, and next year to handle Dec 31 / Jan 1 rollovers
  const candidateYears = [today.year - 1, today.year, today.year + 1]
  let matchedBirthday: { year: number; month: number; day: number } | null = null
  for (const yr of candidateYears) {
    const b = resolveBirthdayInYear(birthMonth, birthDay, yr)
    const bDayNum = toUtcDayNumber(b.year, b.month, b.day)
    if (todayDayNum >= bDayNum - 1 && todayDayNum <= bDayNum + 1) {
      matchedBirthday = b
      break
    }
  }

  const targetBirthday =
    matchedBirthday ?? resolveBirthdayInYear(birthMonth, birthDay, today.year)
  const targetDayNum = toUtcDayNumber(
    targetBirthday.year,
    targetBirthday.month,
    targetBirthday.day
  )
  const windowStartIso = new Date((targetDayNum - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const birthdayDateIso = formatIsoCalendar(
    targetBirthday.year,
    targetBirthday.month,
    targetBirthday.day
  )
  const windowEndIso = new Date((targetDayNum + 1) * 86_400_000)
    .toISOString()
    .slice(0, 10)

  const redeemedSet = new Set(params.redeemedYears ?? [])
  const alreadyRedeemed = redeemedSet.has(targetBirthday.year)
  const isWithinWindow = matchedBirthday !== null
  const isEligibleNow = isWithinWindow && !alreadyRedeemed

  let statusMessage: string
  if (alreadyRedeemed) {
    statusMessage = `Your ₹${cap} ${tierLabel} birthday benefit for ${targetBirthday.year} has already been redeemed.`
  } else if (isEligibleNow) {
    statusMessage = `Happy Birthday! Your ₹${cap} ${tierLabel} birthday benefit is active from ${windowStartIso} to ${windowEndIso}.`
  } else {
    statusMessage = `Your ₹${cap} ${tierLabel} birthday benefit will be active across ${windowStartIso} – ${windowEndIso} (3 calendar days around your birthday).`
  }

  return {
    tier: tierCode,
    tierLabel,
    hasTierBenefit: true,
    benefitCapInr: cap,
    benefitMode: mode,
    isWithinWindow,
    alreadyRedeemedForYear: alreadyRedeemed,
    isEligibleNow,
    birthdayYear: targetBirthday.year,
    windowStartIso,
    birthdayDateIso,
    windowEndIso,
    timezone: tz,
    statusMessage,
  }
}

export function getTierRank(
  tier: MembershipTierCode | MembershipTierLabel | string | null | undefined
): number {
  const code = normalizeTierCode(tier)
  if (code === "platinum") return 3
  if (code === "gold") return 2
  return 1
}

/**
 * Returns strictly higher upgrade tiers for the customer's current membership:
 * - Silver -> ["gold", "platinum"]
 * - Gold -> ["platinum"]
 * - Platinum -> []
 */
export function getAvailableUpgradeTiers(
  currentTier: MembershipTierCode | MembershipTierLabel | string | null | undefined
): MembershipTierCode[] {
  const rank = getTierRank(currentTier)
  if (rank === 1) return ["gold", "platinum"]
  if (rank === 2) return ["platinum"]
  return []
}

export function isValidUpgradeTransition(
  currentTier: MembershipTierCode | MembershipTierLabel | string | null | undefined,
  requestedTier: MembershipTierCode | MembershipTierLabel | string | null | undefined
): boolean {
  return getTierRank(requestedTier) > getTierRank(currentTier)
}

export interface MemberPrivilegeCardData {
  tierCode: MembershipTierCode
  displayName: MembershipTierLabel
  membershipFeeInr: number
  minQualifyingPurchaseInr: number
  badgesRequired: number
  discountSharePercent: number
  effectiveDiscountAtCurrentBase: number
  birthdayBenefitInr: number
  eightBadgeRewardTitle: string
}

export function buildMemberPrivilegesList(
  tierConfigs: MembershipTierConfig[] | undefined,
  manharDiscountPercent: number = DEFAULT_MANHAR_DISCOUNT_PERCENT
): MemberPrivilegeCardData[] {
  const byCode = new Map<MembershipTierCode, MembershipTierConfig>()
  for (const code of ["silver", "gold", "platinum"] as const) {
    byCode.set(code, DEFAULT_MEMBERSHIP_TIER_CONFIGS[code])
  }
  for (const cfg of tierConfigs ?? []) {
    byCode.set(cfg.tierCode, cfg)
  }

  return (["silver", "gold", "platinum"] as const).map((code) => {
    const cfg = byCode.get(code)!
    const sharePct = MEMBERSHIP_DISCOUNT_SHARE_PERCENT[code]
    const effectivePct = roundCurrencyInr(
      (manharDiscountPercent * sharePct) / 100
    )
    return {
      tierCode: code,
      displayName: cfg.displayName,
      membershipFeeInr: cfg.membershipFeeInr,
      minQualifyingPurchaseInr: cfg.minQualifyingPurchaseInr,
      badgesRequired: cfg.badgesRequired,
      discountSharePercent: sharePct,
      effectiveDiscountAtCurrentBase: effectivePct,
      birthdayBenefitInr: MEMBERSHIP_BIRTHDAY_BENEFIT_INR[code],
      eightBadgeRewardTitle: cfg.rewardTitle,
    }
  })
}

export function sanitizeWhatsappDigits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "")
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function buildUpgradeWhatsAppMessage(params: {
  customerName: string
  membershipId: string
  currentTier: MembershipTierLabel | MembershipTierCode
  requestedTier: MembershipTierLabel | MembershipTierCode
  amountInr: number
  paymentDateFormatted: string
  requestCode: string
}): string {
  const currentLabel = tierCodeToLabel(params.currentTier)
  const requestedLabel = tierCodeToLabel(params.requestedTier)
  return [
    "Hello MANHAR Admin,",
    "",
    "I have completed payment for my membership upgrade.",
    "",
    `Customer Name: ${params.customerName}`,
    `Membership ID: ${params.membershipId}`,
    `Current Plan: ${currentLabel}`,
    `Requested Plan: ${requestedLabel}`,
    `Amount: ₹${params.amountInr.toLocaleString("en-IN")}`,
    `Payment Date: ${params.paymentDateFormatted}`,
    `Request ID: ${params.requestCode}`,
    "",
    "Please verify my payment and upgrade my membership.",
  ].join("\n")
}

export function buildUpgradeWhatsAppUrl(params: {
  adminWhatsappNumber: string
  customerName: string
  membershipId: string
  currentTier: MembershipTierLabel | MembershipTierCode
  requestedTier: MembershipTierLabel | MembershipTierCode
  amountInr: number
  paymentDateFormatted: string
  requestCode: string
}): string {
  const digits = sanitizeWhatsappDigits(params.adminWhatsappNumber)
  const text = buildUpgradeWhatsAppMessage(params)
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
