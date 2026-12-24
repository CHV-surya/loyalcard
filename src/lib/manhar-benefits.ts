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
 * Default annual birthday benefit cap (INR) for each membership category
 * (overridden at runtime by persisted `store_settings` in Neon PostgreSQL):
 * - Silver:   ₹500 (birthday + previous 2 calendar days)
 * - Gold:     ₹500 (birthday + previous 6 calendar days)
 * - Platinum: ₹700 (1 calendar month before birthday through birthday)
 */
export const MEMBERSHIP_BIRTHDAY_BENEFIT_INR: Record<
  MembershipTierCode,
  number
> = {
  silver: 500,
  gold: 500,
  platinum: 700,
}

export type BirthdayBenefitAmountsByTier = Partial<
  Record<MembershipTierCode, number>
>

export type BirthdayBenefitMode = "capped_credit" | "discount"

export const DEFAULT_MANHAR_DISCOUNT_PERCENT = 10
export const DEFAULT_STORE_TIMEZONE = "Asia/Kolkata"

export function roundCurrencyInr(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export interface CategoryBillCalculation {
  regularItemsAmountInr: number
  offerItemsAmountInr: number
  totalBillInr: number
  manharOfferDiscountInr: number
  offerItemDiscountInr: number
  membershipTier: MembershipTierCode
  membershipSharePercent: number
  membershipDiscountInr: number
  totalSavedInr: number
  finalPayableInr: number
}

/**
 * Category-based MANHAR counter billing calculation (separate manual discounts):
 *   Total Bill          = Regular Items + Offer Items
 *   Membership Discount = MANHAR Offer Discount * Membership Share %
 *                         (Silver 50%, Gold 80%, Platinum 100%, or 0% when excluded)
 *                         Computed strictly from MANHAR Offer Discount ONLY —
 *                         never from Offer Discount (prevents double calculation).
 *   Total Saved         = MANHAR Offer Discount + Membership Discount + Offer Discount
 *   Final Payable       = Total Bill - Total Saved
 */
export function calculateCategoryBill(params: {
  regularItemsAmountInr: number
  offerItemsAmountInr: number
  manharOfferDiscountInr: number
  offerItemDiscountInr?: number
  tier: MembershipTierCode | MembershipTierLabel | string | null | undefined
  excludeMembershipDiscount?: boolean
}): CategoryBillCalculation {
  const regular = roundCurrencyInr(Math.max(0, params.regularItemsAmountInr))
  const offer = roundCurrencyInr(Math.max(0, params.offerItemsAmountInr))
  const totalBill = roundCurrencyInr(regular + offer)
  const manharOfferDiscount = roundCurrencyInr(
    Math.max(0, params.manharOfferDiscountInr)
  )
  const offerItemDiscount = roundCurrencyInr(
    Math.max(0, params.offerItemDiscountInr ?? 0)
  )
  const tierCode = normalizeTierCode(params.tier)
  const sharePct = params.excludeMembershipDiscount
    ? 0
    : MEMBERSHIP_DISCOUNT_SHARE_PERCENT[tierCode]
  const membershipDiscount = roundCurrencyInr(
    (manharOfferDiscount * sharePct) / 100
  )
  const totalSaved = roundCurrencyInr(
    manharOfferDiscount + membershipDiscount + offerItemDiscount
  )
  const finalPayable = roundCurrencyInr(Math.max(0, totalBill - totalSaved))

  return {
    regularItemsAmountInr: regular,
    offerItemsAmountInr: offer,
    totalBillInr: totalBill,
    manharOfferDiscountInr: manharOfferDiscount,
    offerItemDiscountInr: offerItemDiscount,
    membershipTier: tierCode,
    membershipSharePercent: sharePct,
    membershipDiscountInr: membershipDiscount,
    totalSavedInr: totalSaved,
    finalPayableInr: finalPayable,
  }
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
 * Legacy helper retained for read-only historical comparisons.
 * Live counter billing uses `calculateCategoryBill` with manual MANHAR Offer Discount.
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

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function subtractOneCalendarMonth(
  year: number,
  month: number,
  day: number
): { year: number; month: number; day: number } {
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const prevDay = Math.min(day, daysInMonth(prevYear, prevMonth))
  return { year: prevYear, month: prevMonth, day: prevDay }
}

function dayNumToIso(dayNum: number): string {
  return new Date(dayNum * 86_400_000).toISOString().slice(0, 10)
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

function computeTierBirthdayWindow(
  birthday: { year: number; month: number; day: number },
  tierCode: MembershipTierCode
): {
  startDayNum: number
  endDayNum: number
  windowStartIso: string
  birthdayDateIso: string
  windowEndIso: string
  windowLabel: string
} {
  const endDayNum = toUtcDayNumber(birthday.year, birthday.month, birthday.day)
  let startDayNum: number
  let windowLabel: string

  if (tierCode === "platinum") {
    const startParts = subtractOneCalendarMonth(
      birthday.year,
      birthday.month,
      birthday.day
    )
    startDayNum = toUtcDayNumber(
      startParts.year,
      startParts.month,
      startParts.day
    )
    windowLabel = "1 month before birthday through birthday"
  } else if (tierCode === "gold") {
    startDayNum = endDayNum - 6
    windowLabel = "Birthday & previous 6 days"
  } else {
    startDayNum = endDayNum - 2
    windowLabel = "Birthday & previous 2 days"
  }

  const birthdayDateIso = formatIsoCalendar(
    birthday.year,
    birthday.month,
    birthday.day
  )
  return {
    startDayNum,
    endDayNum,
    windowStartIso: dayNumToIso(startDayNum),
    birthdayDateIso,
    windowEndIso: birthdayDateIso,
    windowLabel,
  }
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
  windowLabel: string
  timezone: string
  statusMessage: string
}

/**
 * Evaluates tier-specific, backward-looking calendar-date birthday eligibility
 * in the store timezone (`Asia/Kolkata` default):
 * - Silver:   [birthday - 2 calendar days, birthday]  (₹300 benefit)
 * - Gold:     [birthday - 6 calendar days, birthday]  (₹500 benefit)
 * - Platinum: [birthday - 1 calendar month, birthday] (₹700 benefit)
 *
 * Uses exact calendar-date arithmetic (handles month-ends, year-ends, & leap years).
 */
export function evaluateBirthdayBenefitWindow(params: {
  birthdayIso: string | null | undefined
  tier: MembershipTierCode | MembershipTierLabel | string | null | undefined
  timeZone?: string
  benefitMode?: BirthdayBenefitMode
  birthdayBenefitAmounts?: BirthdayBenefitAmountsByTier
  now?: Date
  redeemedYears?: number[]
}): BirthdayBenefitEligibility {
  const tierCode = normalizeTierCode(params.tier)
  const tierLabel = tierCodeToLabel(tierCode)
  const configuredCap = params.birthdayBenefitAmounts?.[tierCode]
  const cap =
    configuredCap !== undefined && Number.isFinite(configuredCap)
      ? Math.max(0, Math.round(configuredCap))
      : MEMBERSHIP_BIRTHDAY_BENEFIT_INR[tierCode]
  const hasTierBenefit = cap > 0
  const mode: BirthdayBenefitMode =
    params.benefitMode === "discount" ? "discount" : "capped_credit"
  const tz = params.timeZone || DEFAULT_STORE_TIMEZONE
  const today = getStoreCalendarDate(params.now ?? new Date(), tz)
  const todayDayNum = toUtcDayNumber(today.year, today.month, today.day)

  const defaultWindowLabel =
    tierCode === "platinum"
      ? "1 month before birthday through birthday"
      : tierCode === "gold"
        ? "Birthday & previous 6 days"
        : "Birthday & previous 2 days"

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((params.birthdayIso ?? "").trim())
  if (!match) {
    return {
      tier: tierCode,
      tierLabel,
      hasTierBenefit,
      benefitCapInr: cap,
      benefitMode: mode,
      isWithinWindow: false,
      alreadyRedeemedForYear: false,
      isEligibleNow: false,
      birthdayYear: today.year,
      windowStartIso: null,
      birthdayDateIso: null,
      windowEndIso: null,
      windowLabel: defaultWindowLabel,
      timezone: tz,
      statusMessage: hasTierBenefit
        ? `Add your birthday in Profile to unlock your ₹${cap} ${tierLabel} birthday benefit.`
        : "No birthday benefit is configured for this membership tier.",
    }
  }

  const birthMonth = Number(match[2])
  const birthDay = Number(match[3])

  // Backward-looking windows end ON the birthday itself, so `today` can fall inside
  // either this calendar year's birthday window or next calendar year's (e.g., Dec -> Jan).
  const candidateYears = [today.year, today.year + 1]
  let matchedBirthday: { year: number; month: number; day: number } | null = null
  let matchedWindow: ReturnType<typeof computeTierBirthdayWindow> | null = null

  for (const yr of candidateYears) {
    const b = resolveBirthdayInYear(birthMonth, birthDay, yr)
    const win = computeTierBirthdayWindow(b, tierCode)
    if (todayDayNum >= win.startDayNum && todayDayNum <= win.endDayNum) {
      matchedBirthday = b
      matchedWindow = win
      break
    }
  }

  // If not currently in a window, pick this year's birthday if upcoming, else next year's.
  let targetBirthday = matchedBirthday
  let targetWindow = matchedWindow
  if (!targetBirthday || !targetWindow) {
    const thisYearBirthday = resolveBirthdayInYear(
      birthMonth,
      birthDay,
      today.year
    )
    const thisYearWindow = computeTierBirthdayWindow(thisYearBirthday, tierCode)
    if (todayDayNum <= thisYearWindow.endDayNum) {
      targetBirthday = thisYearBirthday
      targetWindow = thisYearWindow
    } else {
      targetBirthday = resolveBirthdayInYear(
        birthMonth,
        birthDay,
        today.year + 1
      )
      targetWindow = computeTierBirthdayWindow(targetBirthday, tierCode)
    }
  }

  const redeemedSet = new Set(params.redeemedYears ?? [])
  const alreadyRedeemed = hasTierBenefit && redeemedSet.has(targetBirthday.year)
  const isWithinWindow = matchedBirthday !== null
  const isEligibleNow = hasTierBenefit && isWithinWindow && !alreadyRedeemed

  let statusMessage: string
  if (!hasTierBenefit) {
    statusMessage = "No birthday benefit is configured for this membership tier."
  } else if (alreadyRedeemed) {
    statusMessage = `Your ₹${cap} ${tierLabel} birthday benefit for ${targetBirthday.year} has already been redeemed.`
  } else if (isEligibleNow) {
    statusMessage = `Happy Birthday! Your ₹${cap} ${tierLabel} birthday benefit is active from ${targetWindow.windowStartIso} through ${targetWindow.windowEndIso}.`
  } else {
    statusMessage = `Your ₹${cap} ${tierLabel} birthday benefit will be active from ${targetWindow.windowStartIso} through ${targetWindow.windowEndIso} (${targetWindow.windowLabel}).`
  }

  return {
    tier: tierCode,
    tierLabel,
    hasTierBenefit,
    benefitCapInr: cap,
    benefitMode: mode,
    isWithinWindow,
    alreadyRedeemedForYear: alreadyRedeemed,
    isEligibleNow,
    birthdayYear: targetBirthday.year,
    windowStartIso: targetWindow.windowStartIso,
    birthdayDateIso: targetWindow.birthdayDateIso,
    windowEndIso: targetWindow.windowEndIso,
    windowLabel: targetWindow.windowLabel,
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
 * Active, non-expired qualifying regular badge requirements for Silver upgrades:
 * - Silver -> Gold:     requires >= 5 active badges
 * - Silver -> Platinum: requires >= 7 active badges
 * - Gold -> Platinum:   preserves existing rule (0 badge threshold)
 */
export const SILVER_UPGRADE_GOLD_MIN_BADGES = 5
export const SILVER_UPGRADE_PLATINUM_MIN_BADGES = 7
export const SILVER_UPGRADE_MIN_ACTIVE_BADGES = SILVER_UPGRADE_GOLD_MIN_BADGES

export interface UpgradeTierEligibility {
  targetTier: MembershipTierCode
  requiredBadges: number
  activeQualifyingBadges: number
  remainingBadges: number
  isEligible: boolean
  ineligibilityMessage: string | null
}

export interface UpgradeUnlockEvaluation {
  currentTier: MembershipTierCode
  isSilverRuleApplicable: boolean
  activeQualifyingBadges: number
  requiredBadges: number
  remainingBadgesToUnlock: number
  isUpgradeUnlocked: boolean
  goldEligibility: UpgradeTierEligibility
  platinumEligibility: UpgradeTierEligibility
}

/**
 * Returns strictly higher upgrade tiers for the customer's current membership
 * based on tier hierarchy alone (kept visible in customer UI):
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

/**
 * Returns the minimum active regular badges required for a given transition:
 * - Silver -> Gold:     5
 * - Silver -> Platinum: 7
 * - Gold -> Platinum:   0 (existing Gold rule preserved)
 */
export function getRequiredBadgesForUpgrade(params: {
  currentTier:
    | MembershipTierCode
    | MembershipTierLabel
    | string
    | null
    | undefined
  requestedTier:
    | MembershipTierCode
    | MembershipTierLabel
    | string
    | null
    | undefined
}): number {
  const current = normalizeTierCode(params.currentTier)
  const target = normalizeTierCode(params.requestedTier)
  if (current === "silver") {
    if (target === "gold") return SILVER_UPGRADE_GOLD_MIN_BADGES
    if (target === "platinum") return SILVER_UPGRADE_PLATINUM_MIN_BADGES
  }
  return 0
}

/**
 * Evaluates upgrade eligibility for a specific target tier using authoritative
 * active (non-expired) qualifying regular badge progress (0..8).
 */
export function evaluateTargetUpgradeEligibility(params: {
  currentTier:
    | MembershipTierCode
    | MembershipTierLabel
    | string
    | null
    | undefined
  requestedTier:
    | MembershipTierCode
    | MembershipTierLabel
    | string
    | null
    | undefined
  activeQualifyingBadges: number
  isMembershipActive?: boolean
}): UpgradeTierEligibility {
  const current = normalizeTierCode(params.currentTier)
  const target = normalizeTierCode(params.requestedTier)
  const safeActive = Number.isFinite(params.activeQualifyingBadges)
    ? Math.max(0, Math.min(8, Math.floor(params.activeQualifyingBadges)))
    : 0
  const isMembershipActive = params.isMembershipActive !== false

  if (!isValidUpgradeTransition(current, target)) {
    return {
      targetTier: target,
      requiredBadges: 0,
      activeQualifyingBadges: safeActive,
      remainingBadges: 0,
      isEligible: false,
      ineligibilityMessage: `Cannot upgrade from ${tierCodeToLabel(current)} to ${tierCodeToLabel(target)}. Only upgrades to a higher membership tier are permitted.`,
    }
  }

  if (!isMembershipActive) {
    return {
      targetTier: target,
      requiredBadges: 0,
      activeQualifyingBadges: safeActive,
      remainingBadges: 0,
      isEligible: false,
      ineligibilityMessage:
        "Your membership is currently inactive due to more than 6 months without qualifying activity. Please contact MANHAR Store Admin for reactivation assistance.",
    }
  }

  const requiredBadges = getRequiredBadgesForUpgrade({
    currentTier: current,
    requestedTier: target,
  })
  const remainingBadges = Math.max(0, requiredBadges - safeActive)
  const isEligible = safeActive >= requiredBadges

  let ineligibilityMessage: string | null = null
  if (!isEligible) {
    if (target === "gold") {
      ineligibilityMessage =
        "You need to complete 5 badges to upgrade to Gold."
    } else if (target === "platinum") {
      ineligibilityMessage =
        "You need to complete 7 badges to upgrade to Platinum."
    }
  }

  return {
    targetTier: target,
    requiredBadges,
    activeQualifyingBadges: safeActive,
    remainingBadges,
    isEligible,
    ineligibilityMessage,
  }
}

/**
 * Summarizes upgrade eligibility across higher tiers for a customer:
 * - Silver -> Gold requires >= 5 active qualifying regular badges
 * - Silver -> Platinum requires >= 7 active qualifying regular badges
 * - Gold -> Platinum preserves existing rules (always eligible when active)
 * - Platinum -> no upgrades
 */
export function evaluateUpgradeUnlockEligibility(params: {
  currentTier: MembershipTierCode | MembershipTierLabel | string | null | undefined
  activeQualifyingBadges: number
  isMembershipActive?: boolean
}): UpgradeUnlockEvaluation {
  const currentTier = normalizeTierCode(params.currentTier)
  const safeActive = Number.isFinite(params.activeQualifyingBadges)
    ? Math.max(0, Math.min(8, Math.floor(params.activeQualifyingBadges)))
    : 0
  const isMembershipActive = params.isMembershipActive !== false

  const goldEligibility = evaluateTargetUpgradeEligibility({
    currentTier,
    requestedTier: "gold",
    activeQualifyingBadges: safeActive,
    isMembershipActive,
  })
  const platinumEligibility = evaluateTargetUpgradeEligibility({
    currentTier,
    requestedTier: "platinum",
    activeQualifyingBadges: safeActive,
    isMembershipActive,
  })

  if (currentTier === "silver") {
    return {
      currentTier,
      isSilverRuleApplicable: true,
      activeQualifyingBadges: safeActive,
      requiredBadges: SILVER_UPGRADE_GOLD_MIN_BADGES,
      remainingBadgesToUnlock: goldEligibility.remainingBadges,
      isUpgradeUnlocked:
        isMembershipActive &&
        (goldEligibility.isEligible || platinumEligibility.isEligible),
      goldEligibility,
      platinumEligibility,
    }
  }

  return {
    currentTier,
    isSilverRuleApplicable: false,
    activeQualifyingBadges: safeActive,
    requiredBadges: 0,
    remainingBadgesToUnlock: 0,
    isUpgradeUnlocked:
      isMembershipActive && getAvailableUpgradeTiers(currentTier).length > 0,
    goldEligibility,
    platinumEligibility,
  }
}

/**
 * Returns the upgrade tiers currently eligible for payment submission:
 * - Silver with 0..4 active badges -> []
 * - Silver with 5..6 active badges -> ["gold"]
 * - Silver with 7..8 active badges -> ["gold", "platinum"]
 * - Gold (active, any badge count) -> ["platinum"]
 * - Platinum or inactive           -> []
 */
export function getEligibleUpgradeTiers(params: {
  currentTier: MembershipTierCode | MembershipTierLabel | string | null | undefined
  activeQualifyingBadges: number
  isMembershipActive?: boolean
}): MembershipTierCode[] {
  const higher = getAvailableUpgradeTiers(params.currentTier)
  return higher.filter(
    (target) =>
      evaluateTargetUpgradeEligibility({
        currentTier: params.currentTier,
        requestedTier: target,
        activeQualifyingBadges: params.activeQualifyingBadges,
        isMembershipActive: params.isMembershipActive,
      }).isEligible
  )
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
  minNinthPurchaseInr: number
  badgesRequired: number
  discountSharePercent: number
  effectiveDiscountAtCurrentBase: number
  birthdayBenefitInr: number
  eightBadgeRewardTitle: string
}

export function buildMemberPrivilegesList(
  tierConfigs: MembershipTierConfig[] | undefined,
  manharDiscountPercent: number = DEFAULT_MANHAR_DISCOUNT_PERCENT,
  birthdayBenefitAmounts?: BirthdayBenefitAmountsByTier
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
    const configuredBday = birthdayBenefitAmounts?.[code]
    const birthdayBenefitInr =
      configuredBday !== undefined && Number.isFinite(configuredBday)
        ? Math.max(0, Math.round(configuredBday))
        : MEMBERSHIP_BIRTHDAY_BENEFIT_INR[code]
    return {
      tierCode: code,
      displayName: cfg.displayName,
      membershipFeeInr: cfg.membershipFeeInr,
      minQualifyingPurchaseInr: cfg.minQualifyingPurchaseInr,
      minNinthPurchaseInr:
        cfg.minNinthPurchaseInr ??
        DEFAULT_MEMBERSHIP_TIER_CONFIGS[code].minNinthPurchaseInr,
      badgesRequired: cfg.badgesRequired,
      discountSharePercent: sharePct,
      effectiveDiscountAtCurrentBase: effectivePct,
      birthdayBenefitInr,
      eightBadgeRewardTitle: cfg.rewardTitle,
    }
  })
}

export function sanitizeWhatsappDigits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "")
  if (digits.length === 10) return `91${digits}`
  return digits
}

export interface UpgradePricingBreakdown {
  currentTier: MembershipTierCode
  requestedTier: MembershipTierCode
  existingFeePaidInr: number
  newMembershipFeeInr: number
  existingPaymentAdjustmentInr: number
  finalUpgradeAmountPayableInr: number
}

/**
 * Computes the server-authoritative membership upgrade difference:
 *   Upgrade Amount = New Membership Fee - Existing Membership Fee Already Paid
 * Examples:
 * - Silver (₹250) -> Gold (₹500)     = ₹250
 * - Silver (₹250) -> Platinum (₹700) = ₹450
 * - Gold   (₹500) -> Platinum (₹700) = ₹200
 */
export function calculateUpgradePricing(params: {
  currentTier: MembershipTierCode | MembershipTierLabel | string
  requestedTier: MembershipTierCode | MembershipTierLabel | string
  existingFeePaidInr: number
  newMembershipFeeInr: number
}): UpgradePricingBreakdown {
  const currentTier = normalizeTierCode(params.currentTier)
  const requestedTier = normalizeTierCode(params.requestedTier)
  const existingPaid = roundCurrencyInr(Math.max(0, params.existingFeePaidInr))
  const newFee = roundCurrencyInr(Math.max(0, params.newMembershipFeeInr))
  const adjustment = roundCurrencyInr(Math.min(existingPaid, newFee))
  const finalPayable = roundCurrencyInr(Math.max(0, newFee - existingPaid))

  return {
    currentTier,
    requestedTier,
    existingFeePaidInr: existingPaid,
    newMembershipFeeInr: newFee,
    existingPaymentAdjustmentInr: adjustment,
    finalUpgradeAmountPayableInr: finalPayable,
  }
}

export function buildUpgradeWhatsAppMessage(params: {
  customerName: string
  membershipId: string
  currentTier: MembershipTierLabel | MembershipTierCode
  requestedTier: MembershipTierLabel | MembershipTierCode
  amountInr: number
  newMembershipFeeInr?: number
  existingFeePaidInr?: number
  paymentDateFormatted: string
  requestCode: string
  businessName?: string
}): string {
  const brand = params.businessName?.trim() || "MANHAR"
  const currentLabel = tierCodeToLabel(params.currentTier)
  const requestedLabel = tierCodeToLabel(params.requestedTier)
  const feeBreakdownLines =
    params.newMembershipFeeInr &&
    params.existingFeePaidInr !== undefined &&
    params.existingFeePaidInr > 0
      ? [
          `New Plan Fee: ₹${params.newMembershipFeeInr.toLocaleString("en-IN")}`,
          `Previously Paid (${currentLabel}): -₹${params.existingFeePaidInr.toLocaleString("en-IN")}`,
          `Upgrade Difference Paid: ₹${params.amountInr.toLocaleString("en-IN")}`,
        ]
      : [`Amount: ₹${params.amountInr.toLocaleString("en-IN")}`]

  return [
    `Hello ${brand} Admin,`,
    "",
    "I have completed payment for my membership upgrade.",
    "",
    `Customer Name: ${params.customerName}`,
    `Membership ID: ${params.membershipId}`,
    `Current Plan: ${currentLabel}`,
    `Requested Plan: ${requestedLabel}`,
    ...feeBreakdownLines,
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
  newMembershipFeeInr?: number
  existingFeePaidInr?: number
  paymentDateFormatted: string
  requestCode: string
  businessName?: string
}): string {
  const digits = sanitizeWhatsappDigits(params.adminWhatsappNumber)
  const text = buildUpgradeWhatsAppMessage(params)
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}
