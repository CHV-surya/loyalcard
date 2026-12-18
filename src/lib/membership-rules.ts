import type {
  MembershipRewardType,
  MembershipTierCode,
  MembershipTierConfig,
  MembershipTierLabel,
  RewardRedemptionCalculation,
} from "@/types/membership"

export const MEMBERSHIP_TIER_ORDER: readonly MembershipTierCode[] = [
  "silver",
  "gold",
  "platinum",
] as const

export const MEMBERSHIP_TIER_LABELS: readonly MembershipTierLabel[] = [
  "Silver",
  "Gold",
  "Platinum",
] as const

export const DEFAULT_MEMBERSHIP_TIER_CONFIGS: Record<
  MembershipTierCode,
  MembershipTierConfig
> = {
  silver: {
    tierCode: "silver",
    displayName: "Silver",
    membershipFeeInr: 250,
    minQualifyingPurchaseInr: 1000,
    badgesRequired: 8,
    rewardType: "free_purchase_cap",
    rewardPercent: null,
    rewardMaxValueInr: 300,
    rewardTitle: "₹300 Free Purchase Credit",
    rewardValidityDays: 90,
  },
  gold: {
    tierCode: "gold",
    displayName: "Gold",
    membershipFeeInr: 500,
    minQualifyingPurchaseInr: 1500,
    badgesRequired: 8,
    rewardType: "free_purchase_cap",
    rewardPercent: null,
    rewardMaxValueInr: 800,
    rewardTitle: "₹800 Free Purchase Credit",
    rewardValidityDays: 90,
  },
  platinum: {
    tierCode: "platinum",
    displayName: "Platinum",
    membershipFeeInr: 700,
    minQualifyingPurchaseInr: 2000,
    badgesRequired: 8,
    rewardType: "free_purchase_cap",
    rewardPercent: null,
    rewardMaxValueInr: 1000,
    rewardTitle: "₹1,000 Free Purchase Credit",
    rewardValidityDays: 90,
  },
}

export function normalizeTierCode(
  raw: string | null | undefined
): MembershipTierCode {
  const lower = (raw ?? "").trim().toLowerCase()
  if (lower === "gold") return "gold"
  if (lower === "platinum" || lower === "royal") return "platinum"
  return "silver"
}

export function tierCodeToLabel(
  raw: string | null | undefined
): MembershipTierLabel {
  const code = normalizeTierCode(raw)
  if (code === "gold") return "Gold"
  if (code === "platinum") return "Platinum"
  return "Silver"
}

export function tierLabelToCode(
  raw: string | null | undefined
): MembershipTierCode {
  return normalizeTierCode(raw)
}

/**
 * Inclusive minimum qualifying purchase threshold (`>=`):
 * e.g. Silver threshold ₹1,000 -> ₹999 does NOT qualify; ₹1,000 DOES qualify.
 */
export function isQualifyingPurchase(
  purchaseAmountInr: number,
  minQualifyingPurchaseInr: number
): boolean {
  if (!Number.isFinite(purchaseAmountInr) || purchaseAmountInr <= 0) {
    return false
  }
  return purchaseAmountInr >= minQualifyingPurchaseInr
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Deterministic reward redemption breakdown:
 * - percentage_discount: discount = purchase * (percent / 100); payable = purchase - discount
 * - free_purchase_cap: reward = min(purchase, maxValue); payable = max(0, purchase - reward)
 */
export function calculateRewardRedemption(params: {
  originalPurchaseAmountInr: number
  rewardType: MembershipRewardType | "catalogue" | null | undefined
  rewardPercent?: number | null
  rewardMaxValueInr?: number | null
}): RewardRedemptionCalculation {
  const original = roundCurrency(Math.max(0, params.originalPurchaseAmountInr))

  if (params.rewardType === "percentage_discount") {
    const pct = Math.min(100, Math.max(0, params.rewardPercent ?? 50))
    const discount = roundCurrency((original * pct) / 100)
    const payable = roundCurrency(Math.max(0, original - discount))
    return {
      originalPurchaseAmountInr: original,
      discountOrRewardValueInr: discount,
      finalPayableAmountInr: payable,
    }
  }

  if (params.rewardType === "free_purchase_cap") {
    const cap = Math.max(0, params.rewardMaxValueInr ?? 0)
    const rewardVal = roundCurrency(Math.min(original, cap))
    const payable = roundCurrency(Math.max(0, original - rewardVal))
    return {
      originalPurchaseAmountInr: original,
      discountOrRewardValueInr: rewardVal,
      finalPayableAmountInr: payable,
    }
  }

  return {
    originalPurchaseAmountInr: original,
    discountOrRewardValueInr: 0,
    finalPayableAmountInr: original,
  }
}

export function buildDefaultRewardTitle(params: {
  rewardType: MembershipRewardType
  rewardPercent?: number | null
  rewardMaxValueInr?: number | null
}): string {
  if (params.rewardType === "percentage_discount") {
    const pct = params.rewardPercent ?? 50
    return `${pct}% Discount Reward`
  }
  const cap = params.rewardMaxValueInr ?? 800
  return `Free Purchase up to ₹${cap.toLocaleString("en-IN")}`
}

export function formatTierRewardDescription(
  config: Pick<
    MembershipTierConfig,
    "rewardType" | "rewardPercent" | "rewardMaxValueInr" | "badgesRequired"
  >
): string {
  if (config.rewardType === "percentage_discount") {
    const pct = config.rewardPercent ?? 50
    return `Unlock a flat ${pct}% discount on your purchase after collecting ${config.badgesRequired} badges.`
  }
  const cap = config.rewardMaxValueInr ?? 300
  return `Complete ${config.badgesRequired} qualifying purchases to unlock a ₹${cap.toLocaleString("en-IN")} free purchase credit on your 9th purchase. If your 9th purchase exceeds ₹${cap.toLocaleString("en-IN")}, pay only the difference.`
}

export function getTierBadgeStyle(tier: MembershipTierLabel | MembershipTierCode) {
  const code = normalizeTierCode(tier)
  if (code === "platinum") {
    return {
      label: "Platinum" as const,
      badgeClass:
        "border-[#8F354C]/60 bg-[#4A1021] text-[#FCEEF1]",
      cardBg:
        "bg-gradient-to-br from-[#561428] via-[#3F0D1D] to-[#260711] border-[#E0B8BE]/45 text-[#FCF6F7]",
      accentHex: "#E8C39E",
      accentText: "text-[#E8C39E]",
      pillBg: "bg-[#260711]/90 border-[#E8C39E]/45 text-[#FCEEF1]",
    }
  }
  if (code === "gold") {
    return {
      label: "Gold" as const,
      badgeClass:
        "border-[#D9AD52]/65 bg-[#F8EED6] text-[#6E4F0E]",
      cardBg:
        "bg-gradient-to-br from-[#063D2E] via-[#0A4A38] to-[#022B20] border-[#D9AD52]/70 text-[#F8F5EC]",
      accentHex: "#D9AD52",
      accentText: "text-[#D9AD52]",
      pillBg: "bg-[#022B20] border-[#D9AD52]/55 text-[#D9AD52]",
    }
  }
  return {
    label: "Silver" as const,
    badgeClass:
      "border-[#C8C0AD]/80 bg-[#F8F5EC] text-[#1C2321]",
    cardBg:
      "bg-gradient-to-br from-[#FFFFFF] via-[#FBF8F0] to-[#F2ECE0] border-[#D6CEBA] text-[#1C2321]",
    accentHex: "#063D2E",
    accentText: "text-[#063D2E]",
    pillBg: "bg-[#063D2E] border-[#063D2E] text-[#F8F5EC]",
  }
}
