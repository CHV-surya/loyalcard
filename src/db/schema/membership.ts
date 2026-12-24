import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import { users } from "./auth"
import { businesses, businessLocations } from "./businesses"
import { customerProfiles, loyaltyMemberships } from "./customers"
import { membershipRewardTypeEnum, membershipTierCodeEnum } from "./enums"

/**
 * 20. Membership Tier Configurations (Admin-managed Silver, Gold, Platinum rules)
 * Changes apply to future badge qualifications and newly issued rewards only;
 * historical transactions and existing vouchers retain immutable snapshots.
 */
export const membershipTierConfigs = pgTable(
  "membership_tier_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    tierCode: membershipTierCodeEnum("tier_code").notNull(),
    displayName: varchar("display_name", { length: 60 }).notNull(),
    membershipFeeInr: numeric("membership_fee_inr", {
      precision: 10,
      scale: 2,
    }).notNull(),
    minQualifyingPurchaseInr: numeric("min_qualifying_purchase_inr", {
      precision: 10,
      scale: 2,
    }).notNull(),
    minNinthPurchaseInr: numeric("min_ninth_purchase_inr", {
      precision: 10,
      scale: 2,
    })
      .notNull()
      .default("1500.00"),
    badgesRequired: integer("badges_required").notNull().default(8),
    rewardType: membershipRewardTypeEnum("reward_type").notNull(),
    rewardPercent: numeric("reward_percent", { precision: 5, scale: 2 }),
    rewardMaxValueInr: numeric("reward_max_value_inr", {
      precision: 10,
      scale: 2,
    }),
    rewardTitle: varchar("reward_title", { length: 160 }).notNull(),
    rewardValidityDays: integer("reward_validity_days").notNull().default(90),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("membership_tier_configs_business_tier_code_uidx").on(
      table.businessId,
      table.tierCode
    ),
    index("membership_tier_configs_business_id_idx").on(table.businessId),
    check(
      "membership_tier_configs_fee_non_negative",
      sql`${table.membershipFeeInr} >= 0`
    ),
    check(
      "membership_tier_configs_threshold_non_negative",
      sql`${table.minQualifyingPurchaseInr} >= 0`
    ),
    check(
      "membership_tier_configs_ninth_min_non_negative",
      sql`${table.minNinthPurchaseInr} >= 0`
    ),
    check(
      "membership_tier_configs_badges_positive",
      sql`${table.badgesRequired} >= 1`
    ),
    check(
      "membership_tier_configs_validity_positive",
      sql`${table.rewardValidityDays} >= 1`
    ),
  ]
)

/**
 * 21. Membership Tier Assignment Audit Log (append-only record of Admin tier assignments & changes)
 */
export const membershipTierAssignments = pgTable(
  "membership_tier_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "restrict" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => loyaltyMemberships.id, { onDelete: "restrict" }),
    previousTier: membershipTierCodeEnum("previous_tier"),
    newTier: membershipTierCodeEnum("new_tier").notNull(),
    membershipFeeSnapshotInr: numeric("membership_fee_snapshot_inr", {
      precision: 10,
      scale: 2,
    }).notNull(),
    minQualifyingPurchaseSnapshotInr: numeric(
      "min_qualifying_purchase_snapshot_inr",
      {
        precision: 10,
        scale: 2,
      }
    ).notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedByNameSnapshot: varchar("assigned_by_name_snapshot", {
      length: 120,
    }).notNull(),
    notes: text("notes"),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("membership_tier_assignments_customer_idx").on(
      table.customerId,
      table.assignedAt
    ),
    index("membership_tier_assignments_membership_idx").on(table.membershipId),
  ]
)

/**
 * 25. Membership Upgrade Payment Requests (manual UPI/PhonePe QR + WhatsApp verification)
 * Only Admin approval transitions status -> "approved" and upgrades customer tier.
 */
export const membershipUpgradeRequests = pgTable(
  "membership_upgrade_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    requestCode: varchar("request_code", { length: 32 }).notNull(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
    customerNameSnapshot: varchar("customer_name_snapshot", {
      length: 120,
    }).notNull(),
    membershipCodeSnapshot: varchar("membership_code_snapshot", {
      length: 32,
    }).notNull(),
    customerPhoneSnapshot: varchar("customer_phone_snapshot", {
      length: 40,
    }).notNull(),
    currentTier: membershipTierCodeEnum("current_tier").notNull(),
    requestedTier: membershipTierCodeEnum("requested_tier").notNull(),
    newMembershipFeeInr: numeric("new_membership_fee_inr", {
      precision: 10,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    existingFeePaidInr: numeric("existing_fee_paid_inr", {
      precision: 10,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    amountInr: numeric("amount_inr", { precision: 10, scale: 2 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("pending"), // "pending" | "approved" | "rejected"
    paymentMethod: varchar("payment_method", { length: 32 })
      .notNull()
      .default("phonepe_upi_qr"),
    customerNote: text("customer_note"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedByNameSnapshot: varchar("reviewed_by_name_snapshot", {
      length: 120,
    }),
    reviewNote: text("review_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("membership_upgrade_requests_code_uidx").on(table.requestCode),
    uniqueIndex("membership_upgrade_requests_pending_uidx")
      .on(table.customerId, table.requestedTier)
      .where(sql`${table.status} = 'pending'`),
    index("membership_upgrade_requests_customer_idx").on(
      table.customerId,
      table.createdAt
    ),
    index("membership_upgrade_requests_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("membership_upgrade_requests_status_idx").on(
      table.status,
      table.createdAt
    ),
    check(
      "membership_upgrade_requests_amount_positive",
      sql`${table.amountInr} > 0`
    ),
  ]
)
