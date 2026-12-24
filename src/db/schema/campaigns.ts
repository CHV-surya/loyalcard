import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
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
  campaignAudienceTypeEnum,
  campaignCategoryEnum,
  campaignChannelEnum,
  campaignStatusEnum,
  notificationCategoryEnum,
} from "./enums"
import { stampTransactions } from "./stamps"
import { instagramUpdates } from "./instagram"

/**
 * 11. Campaigns (store retention announcements, festive drives, VIP previews)
 */
export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    message: text("message").notNull(),
    category: campaignCategoryEnum("category").notNull(),
    audienceType: campaignAudienceTypeEnum("audience_type").notNull(),
    deliveryChannel: campaignChannelEnum("delivery_channel")
      .notNull()
      .default("in_app"),
    status: campaignStatusEnum("status").notNull().default("draft"),
    bannerPreset: varchar("banner_preset", { length: 40 })
      .notNull()
      .default("winter-handloom"),
    bannerUrl: text("banner_url"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    launchedAt: timestamp("launched_at", { withTimezone: true }),
    lastExecutedAt: timestamp("last_executed_at", { withTimezone: true }),
    lastExecutionStatus: varchar("last_execution_status", { length: 32 }),
    lastExecutionError: text("last_execution_error"),
    skippedByPreferencesCount: integer("skipped_by_preferences_count")
      .notNull()
      .default(0),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByNameSnapshot: varchar("created_by_name_snapshot", {
      length: 120,
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("campaigns_business_id_idx").on(table.businessId),
    index("campaigns_status_idx").on(table.status),
    index("campaigns_category_idx").on(table.category),
    index("campaigns_starts_at_idx").on(table.startsAt),
    check("campaigns_end_after_start", sql`${table.endsAt} > ${table.startsAt}`),
  ]
)

/**
 * 12. Campaign Audiences (normalized per-customer targeting & dispatch tracking)
 * UNIQUE (campaign_id, customer_id) prevents duplicate targeting or duplicate sends.
 */
export const campaignAudiences = pgTable(
  "campaign_audiences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "restrict" }),
    notified: boolean("notified").notNull().default(false),
    skippedByPreference: boolean("skipped_by_preference")
      .notNull()
      .default(false),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("campaign_audiences_campaign_customer_uidx").on(
      table.campaignId,
      table.customerId
    ),
    index("campaign_audiences_customer_id_idx").on(table.customerId),
  ]
)

/**
 * 13. Customer Notifications (unified in-app notification centre across campaigns,
 * stamps, vouchers, redemptions, and birthdays)
 */
export const customerNotifications = pgTable(
  "customer_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    customerId: uuid("customer_id").references(() => customerProfiles.id, {
      onDelete: "restrict",
    }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, {
      onDelete: "set null",
    }),
    instagramUpdateId: uuid("instagram_update_id").references(
      () => instagramUpdates.id,
      {
        onDelete: "set null",
      }
    ),
    category: notificationCategoryEnum("category").notNull(),
    categoryLabel: varchar("category_label", { length: 64 }),
    title: varchar("title", { length: 160 }).notNull(),
    preview: varchar("preview", { length: 280 }).notNull(),
    details: text("details").notNull(),
    bannerUrl: text("banner_url"),
    actionLabel: varchar("action_label", { length: 80 }),
    actionHref: varchar("action_href", { length: 500 }),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    dedupeKey: varchar("dedupe_key", { length: 160 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("customer_notifications_dedupe_key_uidx").on(table.dedupeKey),
    index("customer_notifications_customer_read_idx").on(
      table.customerId,
      table.isRead,
      table.createdAt
    ),
    index("customer_notifications_campaign_id_idx").on(table.campaignId),
    index("customer_notifications_instagram_update_id_idx").on(
      table.instagramUpdateId
    ),
    index("customer_notifications_business_id_idx").on(table.businessId),
    index("customer_notifications_category_idx").on(table.category),
  ]
)

/**
 * 14. Notification Preferences (1:1 per customer; includes opt-in proximity readiness)
 */
export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "restrict" }),
    /** Single authoritative global customer notification toggle (ON = all optional categories allowed, OFF = opt-out) */
    notificationsEnabled: boolean("notifications_enabled").notNull().default(true),
    newCollections: boolean("new_collections").notNull().default(true),
    storeAnnouncements: boolean("store_announcements").notNull().default(true),
    birthdayGifts: boolean("birthday_gifts").notNull().default(true),
    loyaltyUpdates: boolean("loyalty_updates").notNull().default(true),
    specialInvitations: boolean("special_invitations").notNull().default(true),
    proximityOffers: boolean("proximity_offers").notNull().default(false),
    pushEnabled: boolean("push_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("notification_preferences_customer_id_uidx").on(
      table.customerId
    ),
  ]
)

/**
 * 15. Birthday Reward Grants
 * UNIQUE (customer_id, birthday_year) guarantees at the PostgreSQL level that
 * a patron can NEVER receive duplicate birthday rewards in the same calendar year.
 */
export const birthdayRewardGrants = pgTable(
  "birthday_reward_grants",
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
    birthdayYear: integer("birthday_year").notNull(),
    bonusStampAwarded: boolean("bonus_stamp_awarded").notNull().default(false),
    stampTransactionId: uuid("stamp_transaction_id").references(
      () => stampTransactions.id,
      { onDelete: "set null" }
    ),
    notificationId: uuid("notification_id").references(
      () => customerNotifications.id,
      { onDelete: "set null" }
    ),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 120 }).notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("birthday_reward_grants_customer_year_uidx").on(
      table.customerId,
      table.birthdayYear
    ),
    index("birthday_reward_grants_year_idx").on(table.birthdayYear),
    check(
      "birthday_reward_grants_year_sane",
      sql`${table.birthdayYear} >= 2024 AND ${table.birthdayYear} <= 2100`
    ),
  ]
)

/**
 * 16b. Campaign Execution Logs (audit trail for scheduled & manual campaign dispatches)
 */
export const campaignExecutionLogs = pgTable(
  "campaign_execution_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    triggerType: varchar("trigger_type", { length: 32 }).notNull(), // "cron" | "manual" | "status_change"
    status: varchar("status", { length: 32 }).notNull(), // "succeeded" | "failed" | "completed"
    targetedCount: integer("targeted_count").notNull().default(0),
    notificationsCreated: integer("notifications_created").notNull().default(0),
    skippedByPreferences: integer("skipped_by_preferences").notNull().default(0),
    errorMessage: text("error_message"),
    executedAt: timestamp("executed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("campaign_execution_logs_campaign_idx").on(
      table.campaignId,
      table.executedAt
    ),
    index("campaign_execution_logs_status_idx").on(table.status),
  ]
)
