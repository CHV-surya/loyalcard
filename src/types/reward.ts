import type {
  MembershipRewardType,
  MembershipTierLabel,
} from "@/types/membership"

export type RewardStatus = "active" | "inactive"

export type RewardAvailability = "always" | "limited" | "seasonal"

export type RewardCategory =
  | "Signature Apparel"
  | "Atelier Voucher"
  | "Bespoke Service"
  | "VIP Preview"

export type RewardImagePreset =
  | "linen-shirt"
  | "gift-credit"
  | "bespoke-tailoring"
  | "handloom-preview"
  | "styling-session"
  | "custom"

export interface RewardDefinition {
  id: string
  name: string
  subtitle: string
  description: string
  category: RewardCategory
  requiredStamps: number
  validityDays: number
  availability: RewardAvailability
  resetsLoyaltyCycle: boolean
  membershipTierCode?: "silver" | "gold" | "platinum"
  status: RewardStatus
  imagePreset: RewardImagePreset
  customImageDataUrl?: string
  terms: string[]
  createdAt: string // YYYY-MM-DD
}

export type RewardVoucherStatus = "eligible" | "redeemed" | "expired"

export interface RewardVoucher {
  voucherCode: string
  rewardId: string
  rewardName: string
  rewardCategory: RewardCategory
  requiredStamps: number
  resetsLoyaltyCycle: boolean
  membershipTierSnapshot?: MembershipTierLabel
  rewardTypeSnapshot?: MembershipRewardType | "catalogue"
  rewardPercentSnapshot?: number
  rewardMaxValueSnapshotInr?: number
  customerId: string
  membershipId: string
  customerName: string
  cycleNumber: number
  issuedDate: string // YYYY-MM-DD
  expiryDate: string // YYYY-MM-DD
  status: RewardVoucherStatus
  redeemedDate?: string
  redeemedTime?: string
  redeemedAtIso?: string
  redeemedByStaff?: string
  redeemedByRole?: "admin" | "manager" | "staff"
}

export interface RewardRedemption {
  redemptionId: string
  voucherCode: string
  rewardId: string
  rewardName: string
  customerId: string
  membershipId: string
  customerName: string
  stampsUsed: number
  cycleResetApplied: boolean
  membershipTierSnapshot?: MembershipTierLabel
  rewardTypeSnapshot?: MembershipRewardType | "catalogue"
  originalPurchaseAmountInr?: number
  discountOrRewardValueInr?: number
  finalPayableAmountInr?: number
  redeemedDate: string // YYYY-MM-DD
  redeemedTime: string
  timestampIso: string
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  notes?: string
}

export interface CreateRewardInput {
  name: string
  subtitle: string
  description: string
  category: RewardCategory
  requiredStamps: number
  validityDays: number
  availability: RewardAvailability
  resetsLoyaltyCycle: boolean
  membershipTierCode?: "silver" | "gold" | "platinum"
  status: RewardStatus
  imagePreset: RewardImagePreset
  customImageDataUrl?: string
  terms: string[]
}

export type RedeemVoucherResult =
  | {
      ok: true
      redemption: RewardRedemption
      voucher: RewardVoucher
      cycleResetApplied: boolean
    }
  | {
      ok: false
      code:
        | "NOT_FOUND"
        | "ALREADY_REDEEMED"
        | "EXPIRED"
        | "CUSTOMER_NOT_FOUND"
        | "INVALID_PURCHASE_AMOUNT"
      error: string
      voucher?: RewardVoucher
    }
