import type { MembershipTierConfig, MembershipTierLabel } from "@/types/membership"

export interface BadgeBillSummary {
  billId: string
  billCode: string
  purchaseDate: string // YYYY-MM-DD (Asia/Kolkata)
  purchaseTime: string
  regularItemsAmountInr: number
  manharOfferDiscountInr: number
  offerItemsAmountInr: number
  offerItemDiscountInr: number
  membershipDiscountInr: number
  totalBillInr: number
  totalSavedInr: number
  finalPayableAmountInr: number
  membershipTier?: string
  birthdayBenefitAmountInr?: number
}

export interface LoyaltyStamp {
  position: number
  earned: boolean
  source?: string
  stampTransactionId?: string
  date?: string
  earnedDateIso?: string // YYYY-MM-DD
  expiryDateIso?: string // YYYY-MM-DD
  isExpired?: boolean
  cycleNumber?: number
  note?: string
  invoiceNumber?: string
  billSummary?: BadgeBillSummary | null
}

export interface CustomerLoyaltyCard {
  membershipId: string
  qrPayload: string
  programName: string
  customerName: string
  tier: MembershipTierLabel
  membershipStatus: "active" | "inactive" | "suspended" | "archived"
  isMembershipActive: boolean
  lastQualifyingActivityIso?: string | null
  expiryCutoffDateIso?: string | null
  inactivatedAtIso?: string | null
  inactivityReason?: string | null
  membershipTier?: MembershipTierConfig
  stampsCollected: number
  stampsRequired: number
  remainingStamps: number
  progressPercent: number
  rewardGoalTitle: string
  rewardGoalSummary: string
  storeCompletionRewardTitle?: string
  stampsPerPurchase?: number
  rewardCreditAmountInr: number
  isCompleted: boolean
  isEligibleForNinthReward: boolean
  memberSince: string
  expiredStampsCount?: number
  expiredBadges?: LoyaltyStamp[]
  stamps: LoyaltyStamp[]
}

export type CustomerRewardStatus = "available" | "locked" | "redeemed"

export interface CustomerReward {
  id: string
  title: string
  subtitle: string
  description: string
  category: "Signature Apparel" | "Atelier Voucher" | "Bespoke Service" | "VIP Preview"
  stampsRequired: number
  status: CustomerRewardStatus
  expiryText: string
  unlockGuide: string
  voucherCode?: string
  redeemedDate?: string
  originalPurchaseAmountInr?: number
  discountOrRewardValueInr?: number
  finalPayableAmountInr?: number
  terms: string[]
}

export type CustomerNotificationCategory =
  | "new_collections"
  | "store_announcements"
  | "birthday_gifts"
  | "loyalty_updates"
  | "special_invitations"

export interface CustomerNotification {
  id: string
  title: string
  preview: string
  details: string
  timestamp: string
  category: CustomerNotificationCategory
  read: boolean
  actionLabel?: string
  actionHref?: string
  campaignId?: string
  instagramUpdateId?: string
  customerId?: string
  bannerDataUrl?: string
  campaignCategoryLabel?: string
}

export interface CustomerVisit {
  id: string
  date: string
  invoiceNumber?: string
  purchaseSummary: string
  category: string
  amountInr?: number
  stampsEarned: number
  storeLocation: string
}

export interface StoreAnnouncement {
  id: string
  badge: string
  title: string
  summary: string
  dateLabel: string
}

export interface CollectionHighlight {
  id: string
  title: string
  season: string
  tagline: string
  fabricNote: string
  accentTone: "forest" | "gold" | "ivory"
}

export interface NotificationPreferences {
  /** Single authoritative global customer notification preference */
  notifications_enabled: boolean
  /** Legacy fields kept synchronized with notifications_enabled for backwards compatibility */
  new_collections?: boolean
  store_announcements?: boolean
  birthday_gifts?: boolean
  loyalty_updates?: boolean
  special_invitations?: boolean
  proximity_offers?: boolean
}

/**
 * Preserved for Store Admin header notifications dropdown (Phase 1).
 */
export interface NotificationItem {
  id: string
  title: string
  message: string
  timestamp: string
  category: "stamp" | "reward" | "collection" | "store"
  read: boolean
}
