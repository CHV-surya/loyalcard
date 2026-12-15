import type {
  MembershipRewardType,
  MembershipTierLabel,
} from "@/types/membership"

export interface EligibleVoucherSummary {
  voucherCode: string
  rewardId: string
  rewardName: string
  rewardType: MembershipRewardType | "catalogue"
  rewardPercent?: number
  rewardMaxValueInr?: number
  requiredStamps: number
  resetsLoyaltyCycle: boolean
  expiryDate: string
}

export interface StoreBillRecord {
  id: string
  billCode: string
  customerId: string
  membershipId: string
  customerName: string
  membershipTier: MembershipTierLabel
  qualifyingThresholdInr: number
  originalAmountInr: number
  itemDescription?: string
  appliedVoucherCode?: string
  appliedRewardName?: string
  discountAmountInr: number
  finalPayableAmountInr: number
  badgeEarned: boolean
  staffName: string
  staffRole: "admin" | "staff"
  date: string
  time: string
  timestampIso: string
}

export interface ConfirmBillInput {
  customerId: string
  originalAmountInr: number
  itemDescription?: string
  applyVoucherCode?: string
  source?: "qr_scan" | "manual_lookup"
  idempotencyKey?: string
  bypassDuplicateCooldown?: boolean
}

export type ConfirmBillResult =
  | {
      ok: true
      bill: StoreBillRecord
      badgeEarned: boolean
      statusMessage: string
      rewardRedeemed: boolean
      cycleResetApplied: boolean
      rewardJustCompleted: boolean
      mintedVoucherCodes: string[]
      currentStamps: number
      stampsPerCard: number
      eligibleVouchers: EligibleVoucherSummary[]
      idempotentReplay: boolean
    }
  | {
      ok: false
      code:
        | "UNKNOWN_CUSTOMER"
        | "INVALID_AMOUNT"
        | "DUPLICATE_RECENT"
        | "VOUCHER_NOT_FOUND"
        | "VOUCHER_ALREADY_REDEEMED"
        | "VOUCHER_EXPIRED"
        | "VOUCHER_CUSTOMER_MISMATCH"
      error: string
    }
