export type RegistrationApprovalStatus =
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"

export interface FirstPurchaseBillPreviewDto {
  billId: string
  billCode: string
  manualBillNumber: string | null
  displayBillNumber: string
  purchaseDate: string
  purchaseTime: string
  billedAtIso: string
  regularItemsAmountInr: number
  offerItemsAmountInr: number
  manharOfferDiscountInr: number
  offerItemDiscountInr: number
  membershipDiscountInr: number
  totalBillInr: number
  totalSavedInr: number
  finalPayableAmountInr: number
  itemDescription: string | null
  staffName: string
}

export interface CustomerRegistrationRequestDto {
  id: string
  userId: string | null
  fullName: string
  phone: string
  phoneNormalized: string
  birthday: string
  approvalStatus: RegistrationApprovalStatus
  customerStatus: string
  registrationDate: string
  registrationRequestedAt: string
  approvedAt: string | null
  approvedByName: string | null
  rejectedAt: string | null
  rejectedByName: string | null
  rejectionReason: string | null
  firstPurchaseBillId: string | null
  firstPurchaseBillNumber: string | null
  membershipCode: string | null
  membershipTier: "silver" | "gold" | "platinum" | "royal" | null
  currentStamps: number
}

export interface AdminRegistrationsPayload {
  pendingCount: number
  approvedCount: number
  rejectedCount: number
  requests: CustomerRegistrationRequestDto[]
}

export interface CustomerRegistrationStatusDto {
  authenticated: true
  customerId: string
  fullName: string
  phone: string
  birthday: string
  approvalStatus: RegistrationApprovalStatus
  registrationRequestedAt: string
  approvedAt: string | null
  rejectedAt: string | null
  rejectionReason: string | null
}
