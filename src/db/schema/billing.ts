import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { users } from "./auth"
import { customerProfiles, loyaltyMemberships } from "./customers"
import { staffRoleCodeEnum } from "./enums"
import { rewardRedemptions, rewardVouchers } from "./rewards"
import { stampTransactions } from "./stamps"

/**
 * 22. Store Bills (immutable permanent billing ledger for counter transactions)
 * Records both qualifying and non-qualifying bills, optional reward application,
 * final payable amount, badge issuance outcome, and staff attribution.
 */
export const storeBills = pgTable(
  "store_bills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    billCode: varchar("bill_code", { length: 32 }).notNull(), // e.g. BILL-2026-4812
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
    membershipTierSnapshot: varchar("membership_tier_snapshot", {
      length: 24,
    }).notNull(),
    qualifyingThresholdSnapshotInr: numeric(
      "qualifying_threshold_snapshot_inr",
      {
        precision: 10,
        scale: 2,
      }
    ).notNull(),
    originalAmountInr: numeric("original_amount_inr", {
      precision: 12,
      scale: 2,
    }).notNull(),
    itemDescription: varchar("item_description", { length: 255 }),
    appliedVoucherId: uuid("applied_voucher_id").references(
      () => rewardVouchers.id,
      { onDelete: "set null" }
    ),
    appliedVoucherCodeSnapshot: varchar("applied_voucher_code_snapshot", {
      length: 48,
    }),
    appliedRewardNameSnapshot: varchar("applied_reward_name_snapshot", {
      length: 160,
    }),
    discountAmountInr: numeric("discount_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    finalPayableAmountInr: numeric("final_payable_amount_inr", {
      precision: 12,
      scale: 2,
    }).notNull(),
    badgeEarned: boolean("badge_earned").notNull().default(false),
    stampTransactionId: uuid("stamp_transaction_id").references(
      () => stampTransactions.id,
      { onDelete: "set null" }
    ),
    rewardRedemptionId: uuid("reward_redemption_id").references(
      () => rewardRedemptions.id,
      { onDelete: "set null" }
    ),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 120 }).notNull(),
    staffRoleSnapshot: staffRoleCodeEnum("staff_role_snapshot").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    billedAt: timestamp("billed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("store_bills_code_uidx").on(table.billCode),
    uniqueIndex("store_bills_idempotency_uidx").on(table.idempotencyKey),
    index("store_bills_customer_billed_idx").on(
      table.customerId,
      table.billedAt
    ),
    index("store_bills_billed_at_idx").on(table.billedAt),
    check("store_bills_original_amount_positive", sql`${table.originalAmountInr} > 0`),
    check("store_bills_discount_non_negative", sql`${table.discountAmountInr} >= 0`),
    check("store_bills_payable_non_negative", sql`${table.finalPayableAmountInr} >= 0`),
  ]
)
