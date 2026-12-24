import type { BirthdayBenefitEligibility } from "@/lib/manhar-benefits"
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
  manualBillNumber?: string
  customerId: string
  membershipId: string
  customerName: string
  membershipTier: MembershipTierLabel
  qualifyingThresholdInr: number
  originalAmountInr: number
  regularItemsAmountInr: number
  offerItemsAmountInr: number
  manharOfferDiscountInr: number
  offerItemDiscountInr: number
  itemDescription?: string
  appliedVoucherCode?: string
  appliedRewardName?: string
  manharDiscountPercent: number
  membershipBenefitSharePercent: number
  manharBaseDiscountInr: number
  manharMemberDiscountInr: number
  birthdayBenefitApplied: boolean
  birthdayBenefitMode?: "capped_credit" | "discount"
  birthdayBenefitAmountInr: number
  voucherDiscountAmountInr: number
  discountAmountInr: number
  totalSavedInr: number
  finalPayableAmountInr: number
  isExchangePurchase: boolean
  badgeEarned: boolean
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  locationId?: string | null
  transactionLocationShortName?: string | null
  customerHomeLocationId?: string | null
  customerHomeLocationShortName?: string | null
  isCrossLocation?: boolean
  date: string
  time: string
  timestampIso: string
}

export interface ConfirmBillInput {
  customerId: string
  manualBillNumber: string
  regularItemsAmountInr?: number
  offerItemsAmountInr?: number
  originalAmountInr?: number
  manharOfferDiscountInr?: number
  offerItemDiscountInr?: number
  itemDescription?: string
  applyVoucherCode?: string
  applyNinthPurchaseReward?: boolean
  applyBirthdayBenefit?: boolean
  isExchangePurchase?: boolean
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
      birthdayBenefitRedeemed: boolean
      cycleResetApplied: boolean
      rewardJustCompleted: boolean
      mintedVoucherCodes: string[]
      currentStamps: number
      stampsPerCard: number
      isEligibleForNinthReward?: boolean
      isMembershipActive?: boolean
      eligibleVouchers: EligibleVoucherSummary[]
      birthdayBenefit?: BirthdayBenefitEligibility
      idempotentReplay: boolean
    }
  | {
      ok: false
      code:
        | "UNKNOWN_CUSTOMER"
        | "MISSING_BILL_NUMBER"
        | "DUPLICATE_BILL_NUMBER"
        | "INVALID_AMOUNT"
        | "AMOUNT_MISMATCH"
        | "INVALID_DISCOUNT"
        | "DISCOUNT_EXCEEDS_BILL"
        | "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER"
        | "DUPLICATE_RECENT"
        | "MEMBERSHIP_INACTIVE"
        | "NINTH_REWARD_NOT_ELIGIBLE"
        | "NINTH_REWARD_MIN_PURCHASE_NOT_MET"
        | "NINTH_REWARD_ALREADY_REDEEMED"
        | "VOUCHER_NOT_FOUND"
        | "VOUCHER_ALREADY_REDEEMED"
        | "VOUCHER_EXPIRED"
        | "VOUCHER_CUSTOMER_MISMATCH"
        | "BIRTHDAY_NOT_ELIGIBLE"
        | "BIRTHDAY_ALREADY_REDEEMED"
        | "CANNOT_COMBINE_BIRTHDAY_AND_VOUCHER"
      error: string
    }

export interface SearchBillBadgeInfo {
  badgeEarned: boolean
  stampTransactionId: string | null
  earnedDateIso: string | null
  expiryDateIso: string | null
  isExpired: boolean
  cycleNumber: number | null
}

export interface SearchBillResultDto {
  billId: string
  billCode: string
  manualBillNumber: string | null
  displayBillNumber: string
  isHistoricalWithoutManualNumber: boolean
  customerId: string
  membershipId: string
  customerName: string
  customerPhone: string
  purchaseDate: string
  purchaseTime: string
  timestampIso: string
  regularItemsAmountInr: number
  manharOfferDiscountInr: number
  offerItemsAmountInr: number
  offerItemDiscountInr: number
  membershipDiscountInr: number
  membershipBenefitSharePercent: number
  birthdayBenefitApplied: boolean
  birthdayBenefitAmountInr: number
  voucherDiscountAmountInr: number
  appliedVoucherCode: string | null
  appliedRewardName: string | null
  totalBillInr: number
  totalSavedInr: number
  finalPayableAmountInr: number
  membershipTier: MembershipTierLabel
  isExchangePurchase: boolean
  badgeInfo: SearchBillBadgeInfo
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  locationId?: string | null
  transactionLocationShortName?: string | null
  customerHomeLocationId?: string | null
  customerHomeLocationShortName?: string | null
  isCrossLocation?: boolean
}
