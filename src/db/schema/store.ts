import { sql } from "drizzle-orm"
import {
  boolean,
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
import { businesses } from "./businesses"

/**
 * 16. Store Settings & Loyalty Configuration (single-store MANHAR flagship config)
 */
export const storeSettings = pgTable(
  "store_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    storeKey: varchar("store_key", { length: 32 })
      .notNull()
      .default("vastra_flagship"),
    storeName: varchar("store_name", { length: 120 })
      .notNull()
      .default("MANHAR"),
    tagline: varchar("tagline", { length: 160 })
      .notNull()
      .default("MANHAR Shopping Mall"),
    storeTitle: varchar("store_title", { length: 160 })
      .notNull()
      .default("MANHAR Shopping Mall"),
    location: varchar("location", { length: 255 })
      .notNull()
      .default("Flagship Boutique, Indiranagar, Bengaluru"),
    hours: varchar("hours", { length: 160 })
      .notNull()
      .default("10:30 AM – 8:30 PM · Open All Days"),
    supportPhone: varchar("support_phone", { length: 40 })
      .notNull()
      .default("+91 80 4128 9400"),
    supportEmail: varchar("support_email", { length: 160 })
      .notNull()
      .default("concierge@manharatelier.in"),
    stampsPerPurchase: integer("stamps_per_purchase").notNull().default(1),
    stampsPerCard: integer("stamps_per_card").notNull().default(8),
    completionRewardTitle: varchar("completion_reward_title", { length: 160 })
      .notNull()
      .default("1 Free Signature Linen Shirt"),
    duplicateStampCooldownSeconds: integer("duplicate_stamp_cooldown_seconds")
      .notNull()
      .default(45),
    birthdayCampaignEnabled: boolean("birthday_campaign_enabled")
      .notNull()
      .default(true),
    birthdayTitle: varchar("birthday_title", { length: 160 })
      .notNull()
      .default("Happy Birthday from MANHAR Atelier!"),
    birthdayMessage: text("birthday_message")
      .notNull()
      .default(
        "Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style."
      ),
    birthdayRewardHighlight: varchar("birthday_reward_highlight", {
      length: 200,
    })
      .notNull()
      .default("Complimentary Silk Care Gift + Optional 1 Bonus Stamp"),
    birthdayGrantBonusStamp: boolean("birthday_grant_bonus_stamp")
      .notNull()
      .default(true),
    birthdayLookaheadDays: integer("birthday_lookahead_days")
      .notNull()
      .default(35),
    manharDiscountPercent: numeric("manhar_discount_percent", {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default("10.00"),
    storeTimezone: varchar("store_timezone", { length: 64 })
      .notNull()
      .default("Asia/Kolkata"),
    birthdayBenefitMode: varchar("birthday_benefit_mode", { length: 32 })
      .notNull()
      .default("capped_credit"), // "capped_credit" | "discount"
    silverBirthdayBenefitInr: integer("silver_birthday_benefit_inr")
      .notNull()
      .default(500),
    goldBirthdayBenefitInr: integer("gold_birthday_benefit_inr")
      .notNull()
      .default(500),
    platinumBirthdayBenefitInr: integer("platinum_birthday_benefit_inr")
      .notNull()
      .default(700),
    phonepeQrImageUrl: text("phonepe_qr_image_url"),
    adminWhatsappNumber: varchar("admin_whatsapp_number", { length: 32 })
      .notNull()
      .default("+918041289400"),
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
    uniqueIndex("store_settings_business_id_uidx").on(table.businessId),
    uniqueIndex("store_settings_store_key_uidx").on(table.storeKey),
    check(
      "store_settings_stamps_per_purchase_positive",
      sql`${table.stampsPerPurchase} >= 1`
    ),
    check(
      "store_settings_stamps_per_card_positive",
      sql`${table.stampsPerCard} >= 1`
    ),
    check(
      "store_settings_cooldown_non_negative",
      sql`${table.duplicateStampCooldownSeconds} >= 0`
    ),
    check(
      "store_settings_manhar_discount_range",
      sql`${table.manharDiscountPercent} >= 0 AND ${table.manharDiscountPercent} <= 100`
    ),
    check(
      "store_settings_silver_bday_non_negative",
      sql`${table.silverBirthdayBenefitInr} >= 0`
    ),
    check(
      "store_settings_gold_bday_non_negative",
      sql`${table.goldBirthdayBenefitInr} >= 0`
    ),
    check(
      "store_settings_platinum_bday_non_negative",
      sql`${table.platinumBirthdayBenefitInr} >= 0`
    ),
  ]
)

/**
 * 17. Media Assets (metadata ledger for cloud object storage uploads —
 * reward artwork and campaign banners stored in Neon S3-compatible Object Storage)
 */
export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    bucket: varchar("bucket", { length: 120 }).notNull(),
    objectKey: varchar("object_key", { length: 255 }).notNull(),
    publicUrl: text("public_url").notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 80 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    entityType: varchar("entity_type", { length: 40 }).notNull(), // "reward" | "campaign" | "general"
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("media_assets_object_key_uidx").on(table.objectKey),
    index("media_assets_business_id_idx").on(table.businessId),
    index("media_assets_entity_type_idx").on(table.entityType),
    index("media_assets_created_at_idx").on(table.createdAt),
    check("media_assets_size_positive", sql`${table.sizeBytes} > 0`),
  ]
)

/**
 * 18. Customer Home Content Items (admin-managed collections, announcements & promo banners)
 */
export const homeContentItems = pgTable(
  "home_content_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    contentType: varchar("content_type", { length: 32 }).notNull(), // "collection" | "announcement" | "banner"
    badge: varchar("badge", { length: 64 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    subtitle: varchar("subtitle", { length: 160 }),
    summary: text("summary").notNull(),
    accentTone: varchar("accent_tone", { length: 24 })
      .notNull()
      .default("ivory"), // "forest" | "gold" | "ivory"
    imageUrl: text("image_url"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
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
    index("home_content_items_business_id_idx").on(table.businessId),
    index("home_content_items_type_active_idx").on(
      table.contentType,
      table.isActive,
      table.sortOrder
    ),
  ]
)
