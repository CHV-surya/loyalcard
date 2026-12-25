import type {
  MembershipTierAssignmentRecord,
  MembershipTierConfig,
  MembershipTierLabel,
} from "@/types/membership"
import type { StoreBillRecord } from "@/types/billing"
import type { BadgeBillSummary } from "@/types/loyalty"

export type CustomerStatus = "active" | "vip" | "inactive"

export type CustomerGender =
  | "Female"
  | "Male"
  | "Non-binary"
  | "Prefer not to say"

export type CustomerTier = MembershipTierLabel

export type CustomerSegment =
  | "all"
  | "new"
  | "regular"
  | "most_active"
  | "nearing_reward"
  | "inactive"

export interface PurchaseRecord {
  id: string
  invoiceNumber: string
  date: string
  itemsSummary: string
  category: string
  amountInr: number
  stampsEarned: number
  locationId?: string | null
  transactionLocationShortName?: string | null
  customerHomeLocationShortName?: string | null
  isCrossLocation?: boolean
}

export interface StampTransaction {
  id: string
  date: string
  source?: string
  earnedDateIso?: string
  expiryDateIso?: string
  isExpired?: boolean
  isCurrentCycle?: boolean
  cycleNumber?: number
  billCode?: string
  billSummary?: BadgeBillSummary | null
  stampsDelta: number
  balanceAfter: number
  reason: string
  staffName: string
  locationId?: string | null
  transactionLocationShortName?: string | null
  customerHomeLocationShortName?: string | null
  isCrossLocation?: boolean
}

export interface RewardRedemption {
  id: string
  date: string
  rewardName: string
  voucherCode: string
  stampsUsed: number
  staffName?: string
  status: "redeemed" | "expired"
  membershipTier?: MembershipTierLabel
  originalPurchaseAmountInr?: number
  discountOrRewardValueInr?: number
  finalPayableAmountInr?: number
}

export type CustomerActivityType =
  | "visit"
  | "purchase"
  | "stamp"
  | "reward"
  | "registration"

export interface CustomerActivity {
  id: string
  date: string
  time: string
  type: CustomerActivityType
  title: string
  description: string
}

export interface Customer {
  id: string
  customerId: string
  businessId?: string
  locationId?: string | null
  locationCode?: string | null
  locationName?: string | null
  locationShortName?: string | null
  isCrossLocationVisitor?: boolean
  fullName: string
  phone: string
  email: string
  birthday: string // YYYY-MM-DD
  gender?: CustomerGender
  address?: string
  registrationDate: string // YYYY-MM-DD
  status: CustomerStatus
  tier: CustomerTier
  membershipStatus?: "active" | "inactive" | "suspended" | "archived"
  isMembershipActive?: boolean
  lastQualifyingActivityDate?: string | null
  membershipExpiryCutoffDate?: string | null
  inactivatedAt?: string | null
  membershipFeePaidInr?: number
  isEligibleForNinthReward?: boolean
  membershipTier?: MembershipTierConfig
  tierAssignments?: MembershipTierAssignmentRecord[]
  totalVisits: number
  currentStamps: number
  expiredStampsCount?: number
  stampsPerCard: number
  totalStampsEarned: number
  availableRewards: number
  totalRewardsRedeemed: number
  lastVisitDate: string // YYYY-MM-DD
  purchases: PurchaseRecord[]
  bills?: StoreBillRecord[]
  stampHistory: StampTransaction[]
  rewardHistory: RewardRedemption[]
  activities: CustomerActivity[]
}

export interface CreateCustomerInput {
  fullName: string
  phone: string
  birthday: string
  billNumber: string
  password?: string
  registrationDate?: string
  email?: string
  gender?: CustomerGender | ""
  address?: string
  tier?: CustomerTier
  businessCode?: "MANHAR" | "ATTACH"
  locationCode?: string
}

export interface UpdateCustomerInput {
  fullName: string
  phone: string
  email: string
  birthday: string
  gender?: CustomerGender | ""
  address?: string
  status: CustomerStatus
  tier?: CustomerTier
}
