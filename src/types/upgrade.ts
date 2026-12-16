import type {
  MembershipTierCode,
  MembershipTierLabel,
} from "@/types/membership"

export type UpgradeRequestStatus = "pending" | "approved" | "rejected"

export interface MembershipUpgradeRequestDto {
  id: string
  requestCode: string
  customerId: string
  membershipId: string
  customerName: string
  membershipCode: string
  customerPhone: string
  currentTier: MembershipTierCode
  currentTierLabel: MembershipTierLabel
  requestedTier: MembershipTierCode
  requestedTierLabel: MembershipTierLabel
  newMembershipFeeInr: number
  existingFeePaidInr: number
  amountInr: number
  status: UpgradeRequestStatus
  paymentMethod: string
  customerNote?: string
  reviewedByName?: string
  reviewNote?: string
  reviewedAt?: string
  createdAt: string
  whatsappUrl: string
}
