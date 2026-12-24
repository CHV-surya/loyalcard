import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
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
import {
  customerGenderEnum,
  customerStatusEnum,
  customerTierEnum,
  membershipStatusEnum,
  registrationApprovalStatusEnum,
} from "./enums"

/**
 * 5. Customer Profiles (canonical patron directory — never hard-deleted automatically)
 */
export const customerProfiles = pgTable(
  "customer_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    fullName: varchar("full_name", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    phoneNormalized: varchar("phone_normalized", { length: 20 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    birthday: date("birthday").notNull(),
    gender: customerGenderEnum("gender"),
    address: text("address"),
    preferredStyle: varchar("preferred_style", { length: 160 }),
    status: customerStatusEnum("status").notNull().default("active"),
    approvalStatus: registrationApprovalStatusEnum("approval_status")
      .notNull()
      .default("APPROVED"),
    registrationRequestedAt: timestamp("registration_requested_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByNameSnapshot: varchar("approved_by_name_snapshot", {
      length: 120,
    }),
    firstPurchaseBillId: uuid("first_purchase_bill_id"),
    firstPurchaseBillNumber: varchar("first_purchase_bill_number", {
      length: 64,
    }),
    firstPurchaseBillNumberNormalized: varchar(
      "first_purchase_bill_number_normalized",
      {
        length: 64,
      }
    ),
    firstPurchaseExemptionConsumed: boolean("first_purchase_exemption_consumed")
      .notNull()
      .default(false),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    rejectedByUserId: uuid("rejected_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    rejectedByNameSnapshot: varchar("rejected_by_name_snapshot", {
      length: 120,
    }),
    rejectionReason: text("rejection_reason"),
    registrationDate: date("registration_date").notNull(),
    lastVisitDate: date("last_visit_date"),
    totalVisits: integer("total_visits").notNull().default(0),
    isArchived: boolean("is_archived").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("customer_profiles_business_phone_normalized_uidx").on(
      table.businessId,
      table.phoneNormalized
    ),
    uniqueIndex("customer_profiles_user_id_uidx").on(table.userId),
    uniqueIndex("customer_profiles_first_purchase_bill_uidx").on(
      table.firstPurchaseBillId
    ),
    uniqueIndex("customer_profiles_business_first_purchase_bill_num_norm_uidx").on(
      table.businessId,
      table.firstPurchaseBillNumberNormalized
    ),
    index("customer_profiles_business_id_idx").on(table.businessId),
    index("customer_profiles_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("customer_profiles_email_idx").on(table.email),
    index("customer_profiles_status_idx").on(table.status),
    index("customer_profiles_approval_status_idx").on(table.approvalStatus),
    index("customer_profiles_registration_date_idx").on(table.registrationDate),
    index("customer_profiles_last_visit_date_idx").on(table.lastVisitDate),
    index("customer_profiles_birthday_idx").on(table.birthday),
    check("customer_profiles_total_visits_non_negative", sql`${table.totalVisits} >= 0`),
  ]
)

/**
 * 6. Loyalty Memberships (1:1 per customer; unique membership ID & QR identity payload)
 */
export const loyaltyMemberships = pgTable(
  "loyalty_memberships",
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
    membershipCode: varchar("membership_code", { length: 32 }).notNull(), // e.g. VST-1042
    qrPayload: varchar("qr_payload", { length: 64 }).notNull(), // e.g. vastra:member:VST-1042
    tier: customerTierEnum("tier").notNull().default("silver"),
    status: membershipStatusEnum("status").notNull().default("active"),
    currentCycleNumber: integer("current_cycle_number").notNull().default(1),
    currentStamps: integer("current_stamps").notNull().default(0),
    stampsPerCard: integer("stamps_per_card").notNull().default(8),
    lifetimeStampsEarned: integer("lifetime_stamps_earned").notNull().default(0),
    lifetimeRewardsRedeemed: integer("lifetime_rewards_redeemed")
      .notNull()
      .default(0),
    membershipFeeInr: numeric("membership_fee_inr", {
      precision: 10,
      scale: 2,
    }),
    tierAssignedAt: timestamp("tier_assigned_at", { withTimezone: true }),
    tierAssignedByUserId: uuid("tier_assigned_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    lastQualifyingActivityAt: timestamp("last_qualifying_activity_at", {
      withTimezone: true,
    }),
    inactivatedAt: timestamp("inactivated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("loyalty_memberships_customer_id_uidx").on(table.customerId),
    uniqueIndex("loyalty_memberships_code_uidx").on(table.membershipCode),
    uniqueIndex("loyalty_memberships_qr_payload_uidx").on(table.qrPayload),
    index("loyalty_memberships_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("loyalty_memberships_tier_idx").on(table.tier),
    index("loyalty_memberships_current_stamps_idx").on(table.currentStamps),
    check("loyalty_memberships_stamps_non_negative", sql`${table.currentStamps} >= 0`),
    check(
      "loyalty_memberships_stamps_within_card_limit",
      sql`${table.currentStamps} <= ${table.stampsPerCard}`
    ),
    check("loyalty_memberships_card_limit_positive", sql`${table.stampsPerCard} > 0`),
    check(
      "loyalty_memberships_cycle_positive",
      sql`${table.currentCycleNumber} >= 1`
    ),
  ]
)
