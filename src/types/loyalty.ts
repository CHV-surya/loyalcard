import type { MembershipTierConfig, MembershipTierLabel } from "@/types/membership"

export interface LoyaltyStamp {
  position: number
  earned: boolean
  date?: string
  note?: string
  invoiceNumber?: string
}

export interface CustomerLoyaltyCard {
  membershipId: string
  qrPayload: string
  programName: string
  customerName: string
  tier: MembershipTierLabel
  membershipTier?: MembershipTierConfig
  stampsCollected: number
  stampsRequired: number
  remainingStamps: number
  progressPercent: number
  rewardGoalTitle: string
  rewardGoalSummary: string
  isCompleted: boolean
  memberSince: string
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
  new_collections: boolean
  store_announcements: boolean
  birthday_gifts: boolean
  loyalty_updates: boolean
  special_invitations: boolean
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
