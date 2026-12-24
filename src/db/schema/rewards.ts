import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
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
import {
  rewardAvailabilityEnum,
  rewardCategoryEnum,
  rewardStatusEnum,
  rewardVoucherStatusEnum,
  staffRoleCodeEnum,
} from "./enums"

/**
 * 8. Reward Definitions (mutable catalogue — edits never rewrite historical vouchers/redemptions)
 */
export const rewardDefinitions = pgTable(
  "reward_definitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    subtitle: varchar("subtitle", { length: 180 }).notNull(),
    description: text("description").notNull(),
    category: rewardCategoryEnum("category").notNull(),
    requiredStamps: integer("required_stamps").notNull(),
    validityDays: integer("validity_days").notNull().default(60),
    availability: rewardAvailabilityEnum("availability")
      .notNull()
      .default("always"),
    resetsLoyaltyCycle: boolean("resets_loyalty_cycle")
      .notNull()
      .default(false),
    membershipTierCode: varchar("membership_tier_code", { length: 24 }),
    status: rewardStatusEnum("status").notNull().default("active"),
    imagePreset: varchar("image_preset", { length: 40 })
      .notNull()
      .default("linen-shirt"),
    imageUrl: text("image_url"),
    terms: jsonb("terms").$type<string[]>().notNull().default([]),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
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
    uniqueIndex("reward_definitions_business_slug_uidx").on(
      table.businessId,
      table.slug
    ),
    index("reward_definitions_business_id_idx").on(table.businessId),
    index("reward_definitions_status_idx").on(table.status),
    index("reward_definitions_required_stamps_idx").on(table.requiredStamps),
    check("reward_definitions_stamps_positive", sql`${table.requiredStamps} > 0`),
    check(
      "reward_definitions_validity_positive",
      sql`${table.validityDays} >= 1`
    ),
  ]
)

/**
 * 9. Reward Vouchers (unique per customer + reward + loyalty cycle)
 * Stores immutable reward snapshots so future catalogue changes do not alter issued vouchers.
 */
export const rewardVouchers = pgTable(
  "reward_vouchers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    voucherCode: varchar("voucher_code", { length: 48 }).notNull(),
    rewardId: uuid("reward_id")
      .notNull()
      .references(() => rewardDefinitions.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "restrict" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => loyaltyMemberships.id, { onDelete: "restrict" }),
    cycleNumber: integer("cycle_number").notNull(),
    rewardNameSnapshot: varchar("reward_name_snapshot", {
      length: 120,
    }).notNull(),
    rewardCategorySnapshot: rewardCategoryEnum("reward_category_snapshot").notNull(),
    requiredStampsSnapshot: integer("required_stamps_snapshot").notNull(),
    resetsLoyaltyCycleSnapshot: boolean("resets_loyalty_cycle_snapshot")
      .notNull()
      .default(false),
    membershipTierSnapshot: varchar("membership_tier_snapshot", { length: 24 }),
    rewardTypeSnapshot: varchar("reward_type_snapshot", { length: 32 }),
    rewardPercentSnapshot: numeric("reward_percent_snapshot", {
      precision: 5,
      scale: 2,
    }),
    rewardMaxValueSnapshotInr: numeric("reward_max_value_snapshot_inr", {
      precision: 10,
      scale: 2,
    }),
    status: rewardVoucherStatusEnum("status").notNull().default("eligible"),
    issuedDate: date("issued_date").notNull(),
    expiryDate: date("expiry_date").notNull(),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("reward_vouchers_code_uidx").on(table.voucherCode),
    uniqueIndex("reward_vouchers_customer_reward_cycle_uidx").on(
      table.customerId,
      table.rewardId,
      table.cycleNumber
    ),
    index("reward_vouchers_customer_status_idx").on(
      table.customerId,
      table.status
    ),
    index("reward_vouchers_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("reward_vouchers_expiry_date_idx").on(table.expiryDate),
    check(
      "reward_vouchers_expiry_after_issue",
      sql`${table.expiryDate} >= ${table.issuedDate}`
    ),
  ]
)

/**
 * 10. Reward Redemptions (append-only historical redemption audit log)
 * UNIQUE constraint on voucher_id guarantees at the database level that a voucher
 * can NEVER be redeemed twice, even under concurrent counter requests.
 */
export const rewardRedemptions = pgTable(
  "reward_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    redemptionCode: varchar("redemption_code", { length: 32 }).notNull(), // e.g. RDM-2026-3003
    voucherId: uuid("voucher_id").references(() => rewardVouchers.id, {
      onDelete: "set null",
    }),
    voucherCodeSnapshot: varchar("voucher_code_snapshot", {
      length: 48,
    }).notNull(),
    rewardId: uuid("reward_id")
      .notNull()
      .references(() => rewardDefinitions.id, { onDelete: "restrict" }),
    rewardNameSnapshot: varchar("reward_name_snapshot", {
      length: 120,
    }).notNull(),
    customerId: uuid("customer_id").references(() => customerProfiles.id, {
      onDelete: "set null",
    }),
    membershipId: uuid("membership_id").references(() => loyaltyMemberships.id, {
      onDelete: "set null",
    }),
    membershipCodeSnapshot: varchar("membership_code_snapshot", {
      length: 32,
    }).notNull(),
    customerNameSnapshot: varchar("customer_name_snapshot", {
      length: 120,
    }).notNull(),
    stampsUsedSnapshot: integer("stamps_used_snapshot").notNull(),
    cycleNumber: integer("cycle_number").notNull(),
    cycleResetApplied: boolean("cycle_reset_applied").notNull().default(false),
    membershipTierSnapshot: varchar("membership_tier_snapshot", { length: 24 }),
    rewardTypeSnapshot: varchar("reward_type_snapshot", { length: 32 }),
    originalPurchaseAmountInr: numeric("original_purchase_amount_inr", {
      precision: 12,
      scale: 2,
    }),
    discountOrRewardValueInr: numeric("discount_or_reward_value_inr", {
      precision: 12,
      scale: 2,
    }),
    finalPayableAmountInr: numeric("final_payable_amount_inr", {
      precision: 12,
      scale: 2,
    }),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 120 }).notNull(),
    staffRoleSnapshot: staffRoleCodeEnum("staff_role_snapshot").notNull(),
    notes: text("notes"),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("reward_redemptions_code_uidx").on(table.redemptionCode),
    uniqueIndex("reward_redemptions_voucher_id_uidx").on(table.voucherId),
    index("reward_redemptions_customer_redeemed_idx").on(
      table.customerId,
      table.redeemedAt
    ),
    index("reward_redemptions_reward_id_idx").on(table.rewardId),
    index("reward_redemptions_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("reward_redemptions_redeemed_at_idx").on(table.redeemedAt),
  ]
)
