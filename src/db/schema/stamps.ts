import { sql } from "drizzle-orm"
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import { users } from "./auth"
import { businesses, businessLocations } from "./businesses"
import { customerProfiles, loyaltyMemberships } from "./customers"
import {
  staffRoleCodeEnum,
  stampSourceEnum,
  stampTransactionStatusEnum,
} from "./enums"

/**
 * 7. Stamp Transactions (append-only, immutable historical stamp ledger)
 * Snapshot fields preserve membership code, staff attribution, and threshold
 * regardless of later profile edits or store rule changes.
 */
export const stampTransactions = pgTable(
  "stamp_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    transactionCode: varchar("transaction_code", { length: 32 }).notNull(), // e.g. TXN-2026-4902
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "restrict" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => loyaltyMemberships.id, { onDelete: "restrict" }),
    membershipCodeSnapshot: varchar("membership_code_snapshot", {
      length: 32,
    }).notNull(),
    customerNameSnapshot: varchar("customer_name_snapshot", {
      length: 120,
    }).notNull(),
    cycleNumber: integer("cycle_number").notNull(),
    stampsIssued: integer("stamps_issued").notNull().default(1),
    previousStamps: integer("previous_stamps").notNull(),
    newStamps: integer("new_stamps").notNull(),
    stampsThresholdSnapshot: integer("stamps_threshold_snapshot")
      .notNull()
      .default(8),
    membershipTierSnapshot: varchar("membership_tier_snapshot", { length: 24 }),
    qualifyingThresholdSnapshotInr: numeric(
      "qualifying_threshold_snapshot_inr",
      {
        precision: 10,
        scale: 2,
      }
    ),
    source: stampSourceEnum("source").notNull().default("qr_scan"),
    status: stampTransactionStatusEnum("status").notNull().default("completed"),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 120 }).notNull(),
    staffRoleSnapshot: staffRoleCodeEnum("staff_role_snapshot").notNull(),
    purchaseAmountInr: numeric("purchase_amount_inr", {
      precision: 12,
      scale: 2,
    }),
    purchaseNote: varchar("purchase_note", { length: 255 }),
    invoiceNumber: varchar("invoice_number", { length: 64 }),
    rewardUnlockedTitleSnapshot: varchar("reward_unlocked_title_snapshot", {
      length: 160,
    }),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiryDate: date("expiry_date", { mode: "string" }),
  },
  (table) => [
    uniqueIndex("stamp_transactions_code_uidx").on(table.transactionCode),
    uniqueIndex("stamp_transactions_idempotency_uidx").on(table.idempotencyKey),
    uniqueIndex("stamp_transactions_reg_approval_customer_uidx")
      .on(table.customerId)
      .where(sql`${table.source} = 'REGISTRATION_APPROVAL'`),
    index("stamp_transactions_customer_issued_idx").on(
      table.customerId,
      table.issuedAt
    ),
    index("stamp_transactions_membership_cycle_idx").on(
      table.membershipId,
      table.cycleNumber
    ),
    index("stamp_transactions_status_idx").on(table.status),
    index("stamp_transactions_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("stamp_transactions_issued_at_idx").on(table.issuedAt),
    check("stamp_transactions_issued_positive", sql`${table.stampsIssued} > 0`),
    check(
      "stamp_transactions_bounds_valid",
      sql`${table.previousStamps} >= 0 AND ${table.newStamps} <= ${table.stampsThresholdSnapshot}`
    ),
    check(
      "stamp_transactions_amount_non_negative",
      sql`${table.purchaseAmountInr} IS NULL OR ${table.purchaseAmountInr} >= 0`
    ),
  ]
)
