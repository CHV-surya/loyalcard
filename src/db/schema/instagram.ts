import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import { users } from "./auth"
import { businesses } from "./businesses"
import {
  instagramContentTypeEnum,
  instagramUpdateStatusEnum,
} from "./enums"

/**
 * 19. Instagram Updates (Admin-authored Reels & Posts that notify active customers)
 */
export const instagramUpdates = pgTable(
  "instagram_updates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 160 }).notNull(),
    caption: text("caption").notNull(),
    instagramUrl: varchar("instagram_url", { length: 500 }).notNull(),
    contentType: instagramContentTypeEnum("content_type")
      .notNull()
      .default("reel"),
    thumbnailUrl: text("thumbnail_url"),
    videoPreviewUrl: text("video_preview_url"),
    videoPreviewObjectKey: varchar("video_preview_object_key", { length: 255 }),
    videoPreviewDurationMs: integer("video_preview_duration_ms"),
    videoPreviewMimeType: varchar("video_preview_mime_type", { length: 80 }),
    videoPreviewSizeBytes: integer("video_preview_size_bytes"),
    status: instagramUpdateStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedByUserId: uuid("published_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    publishedByNameSnapshot: varchar("published_by_name_snapshot", {
      length: 120,
    }),
    notifiedCustomersCount: integer("notified_customers_count")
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
    index("instagram_updates_business_id_idx").on(table.businessId),
    index("instagram_updates_status_idx").on(table.status),
    index("instagram_updates_published_at_idx").on(table.publishedAt),
    index("instagram_updates_created_at_idx").on(table.createdAt),
    check(
      "instagram_updates_notified_non_negative",
      sql`${table.notifiedCustomersCount} >= 0`
    ),
  ]
)
