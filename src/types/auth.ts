export type StoreRole = "admin" | "staff"

export interface StoreUser {
  id: string
  name: string
  email: string
  role: StoreRole
  designation: string
  phone?: string
  avatarInitials: string
  joinedAt: string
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
}
