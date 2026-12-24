import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import { businesses, businessLocations } from "./businesses"
import {
  appRoleEnum,
  staffRoleCodeEnum,
  userAccountTypeEnum,
} from "./enums"

/**
 * 1. Staff and Admin Roles (RBAC foundation for store-side operators)
 */
export const roles = pgTable(
  "roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: staffRoleCodeEnum("code").notNull(),
    name: varchar("name", { length: 64 }).notNull(),
    description: text("description").notNull(),
    permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("roles_code_uidx").on(table.code)]
)

/**
 * 2. Core Users (reused directly by Better Auth — zero duplicate users table)
 * Trusted server-side `role` column ("admin" | "staff" | "customer") is NEVER
 * writable from public signup or client profile payloads.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull().default(""),
    email: varchar("email", { length: 255 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    role: appRoleEnum("role").notNull().default("customer"),
    accountType: userAccountTypeEnum("account_type")
      .notNull()
      .default("customer"),
    phoneNormalized: varchar("phone_normalized", { length: 20 }),
    fullName: varchar("full_name", { length: 120 }).notNull().default(""),
    avatarInitials: varchar("avatar_initials", { length: 8 })
      .notNull()
      .default("VS"),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("users_email_uidx").on(table.email),
    uniqueIndex("users_business_phone_normalized_uidx").on(
      table.businessId,
      table.phoneNormalized
    ),
    index("users_business_id_idx").on(table.businessId),
    index("users_account_type_idx").on(table.accountType),
    index("users_role_idx").on(table.role),
  ]
)

/**
 * 3. Better Auth Database-Backed Sessions
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_uidx").on(table.token),
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ]
)

/**
 * 4. Better Auth Accounts (email/password credential hashes & future providers)
 */
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("accounts_provider_account_uidx").on(
      table.providerId,
      table.accountId
    ),
    index("accounts_user_id_idx").on(table.userId),
  ]
)

/**
 * 5. Better Auth Verification Tokens (email verification / password reset)
 */
export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)]
)

/**
 * 6. Better Auth Database-Backed Rate Limiting Table
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    key: text("key").notNull(),
    count: integer("count").notNull().default(0),
    lastRequest: bigint("last_request", { mode: "number" }).notNull(),
  },
  (table) => [uniqueIndex("rate_limits_key_uidx").on(table.key)]
)

/**
 * Legacy Phase 8A auth_identities table retained for forward compatibility
 */
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 40 }).notNull(),
    providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
    passwordHash: text("password_hash"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("auth_identities_provider_account_uidx").on(
      table.provider,
      table.providerAccountId
    ),
    index("auth_identities_user_id_idx").on(table.userId),
  ]
)

/**
 * 7. Staff & Manager Profiles (binds store users to their Super Admin, Location Manager, or Staff role)
 */
export const staffProfiles = pgTable(
  "staff_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    designation: varchar("designation", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 32 }),
    joinedAt: date("joined_at").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("staff_profiles_user_id_uidx").on(table.userId),
    index("staff_profiles_business_id_idx").on(table.businessId),
    index("staff_profiles_location_id_idx").on(table.locationId),
    index("staff_profiles_role_id_idx").on(table.roleId),
  ]
)
