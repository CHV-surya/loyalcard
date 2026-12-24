export type StampTransactionStatus =
  | "completed"
  | "card_completed"
  | "rejected"

export interface StampTransactionRecord {
  transactionId: string
  customerId: string
  membershipId: string
  customerName: string
  date: string // YYYY-MM-DD
  time: string
  timestampIso: string
  stampsIssued: number
  previousStamps: number
  newStamps: number
  stampsThreshold: number
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  purchaseAmountInr?: number
  purchaseNote?: string
  invoiceNumber: string
  status: StampTransactionStatus
  rewardUnlockedTitle?: string
}

export interface IssueStampInput {
  customerId: string
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  purchaseAmountInr?: number
  purchaseNote?: string
  bypassDuplicateCooldown?: boolean
}

export type IssueStampResult =
  | {
      ok: true
      transaction: StampTransactionRecord
      rewardJustCompleted: boolean
    }
  | {
      ok: false
      code:
        | "UNKNOWN_CUSTOMER"
        | "CARD_ALREADY_FULL"
        | "DUPLICATE_RECENT"
        | "INVALID_AMOUNT"
        | "NON_QUALIFYING_PURCHASE"
      error: string
    }
