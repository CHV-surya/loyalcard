import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { users } from "./auth"
import { customerNotifications } from "./campaigns"
import { customerProfiles } from "./customers"

/**
 * Web Push Subscriptions (supports multiple devices per customer).
 * Endpoint is unique per browser push registration and re-associated on re-subscribe.
 * Encryption keys (`p256dh`, `auth`) are server-only and NEVER returned to other customers.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: varchar("user_agent", { length: 400 }),
    deviceLabel: varchar("device_label", { length: 120 }),
    platform: varchar("platform", { length: 32 }).notNull().default("unknown"),
    status: varchar("status", { length: 24 }).notNull().default("active"), // "active" | "revoked"
    failureCount: integer("failure_count").notNull().default(0),
    lastError: text("last_error"),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_uidx").on(table.endpoint),
    index("push_subscriptions_customer_status_idx").on(
      table.customerId,
      table.status
    ),
    index("push_subscriptions_user_idx").on(table.userId),
  ]
)

/**
 * Web Push Delivery Logs & Idempotency Ledger.
 * UNIQUE (dedupe_key) = `push:<notificationId>:<subscriptionId>` guarantees no duplicate
 * push is ever sent to the same device for the same notification.
 * Records actual provider HTTP status codes and permanent expiration removals (`404`/`410`).
 */
export const pushDeliveryLogs = pgTable(
  "push_delivery_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    notificationId: uuid("notification_id").references(
      () => customerNotifications.id,
      { onDelete: "cascade" }
    ),
    subscriptionId: uuid("subscription_id").references(
      () => pushSubscriptions.id,
      { onDelete: "set null" }
    ),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "cascade" }),
    endpointSnapshot: text("endpoint_snapshot").notNull(),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(), // "sent" | "failed" | "expired_removed" | "skipped_unconfigured"
    httpStatus: integer("http_status"),
    errorMessage: text("error_message"),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("push_delivery_logs_dedupe_key_uidx").on(table.dedupeKey),
    index("push_delivery_logs_notification_idx").on(table.notificationId),
    index("push_delivery_logs_customer_attempted_idx").on(
      table.customerId,
      table.attemptedAt
    ),
    index("push_delivery_logs_status_idx").on(table.status),
  ]
)
