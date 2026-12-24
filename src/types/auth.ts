import type {
  AdminWorkspaceScope,
  BusinessCode,
  BusinessIdentity,
  BusinessLocationSummary,
} from "@/constants/businesses"

export type StoreRole = "admin" | "manager" | "staff"

export interface StoreUser {
  id: string
  name: string
  email: string
  role: StoreRole
  designation: string
  phone?: string
  avatarInitials: string
  joinedAt: string
  activeScope?: AdminWorkspaceScope
  isOverallOverview?: boolean
  business?: BusinessIdentity
  locations?: BusinessLocationSummary[]
  assignedLocation?: BusinessLocationSummary | null
  selectedLocation?: BusinessLocationSummary | null
  canSwitchBusiness?: boolean
  allowedBusinesses?: BusinessCode[]
  allowedScopes?: AdminWorkspaceScope[]
}

export interface CustomerUser {
  id: string
  memberCode: string
  name: string
  email: string
  phone: string
  tier: "Silver" | "Gold" | "Platinum"
  avatarInitials: string
  memberSince: string
  birthday?: string
  preferredStyle?: string
  approvalStatus?: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"
  rejectionReason?: string | null
  membershipActivated?: boolean
  businessCode?: BusinessCode
  businessName?: string
  businessDisplayName?: string
  businessSubtitle?: string
  locationId?: string | null
  locationCode?: string | null
  locationName?: string | null
  locationShortName?: string | null
}
