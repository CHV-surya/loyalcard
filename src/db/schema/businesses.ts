import {
  boolean,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"

/**
 * Core Multi-Business Registry (MANHAR & ATTACH)
 */
export const businesses = pgTable(
  "businesses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: varchar("code", { length: 32 }).notNull(), // "MANHAR" | "ATTACH"
    name: varchar("name", { length: 120 }).notNull(),
    displayName: varchar("display_name", { length: 160 }).notNull(),
    subtitle: varchar("subtitle", { length: 120 }).notNull().default(""),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("businesses_code_uidx").on(table.code)]
)

/**
 * Business Locations (e.g. ATTACH -> Vizag, Bobbili)
 */
export const businessLocations = pgTable(
  "business_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "restrict" }),
    code: varchar("code", { length: 32 }).notNull(), // "VIZAG" | "BOBBILI"
    name: varchar("name", { length: 120 }).notNull(), // "Vizag (Visakhapatnam)"
    shortName: varchar("short_name", { length: 64 }).notNull(), // "Vizag"
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("business_locations_business_code_uidx").on(
      table.businessId,
      table.code
    ),
    index("business_locations_business_id_idx").on(table.businessId),
  ]
)
