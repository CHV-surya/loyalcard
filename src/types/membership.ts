export type MembershipTierCode = "silver" | "gold" | "platinum"

export type MembershipTierLabel = "Silver" | "Gold" | "Platinum"

export type MembershipRewardType = "percentage_discount" | "free_purchase_cap"

export interface MembershipTierConfig {
  id?: string
  tierCode: MembershipTierCode
  displayName: MembershipTierLabel
  membershipFeeInr: number
  minQualifyingPurchaseInr: number
  minNinthPurchaseInr: number
  badgesRequired: number
  rewardType: MembershipRewardType
  rewardPercent: number | null
  rewardMaxValueInr: number | null
  rewardTitle: string
  rewardValidityDays: number
}

export interface MembershipTierAssignmentRecord {
  id: string
  previousTier: MembershipTierLabel | null
  newTier: MembershipTierLabel
  membershipFeeSnapshotInr: number
  minQualifyingPurchaseSnapshotInr: number
  assignedByName: string
  notes?: string
  assignedAt: string
}

export interface RewardRedemptionCalculation {
  originalPurchaseAmountInr: number
  discountOrRewardValueInr: number
  finalPayableAmountInr: number
}
