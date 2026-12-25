import { config } from "dotenv"
import { neon } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-http"
import { and, eq, isNull } from "drizzle-orm"
import { hashPassword } from "better-auth/crypto"
import crypto from "node:crypto"
import {
  accounts,
  customerProfiles,
  sessions,
  users,
} from "./schema"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
} from "../constants/businesses"

config({ path: ".env.local", override: true })

const TARGET_PASSWORD = "1111"

function computeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

/**
 * Repeatable, idempotent migration to reset all existing customer accounts
 * (MANHAR, ATTACH Vizag, ATTACH Bobbili) to password `1111` using Better Auth's
 * official scrypt password hasher (`hashPassword`).
 *
 * Strictly skips all non-customer accounts (`admin`, `manager`, `staff`).
 * Preserves all customer IDs, profiles, memberships, badges, bills, rewards,
 * birthdays, and business/location assignments without recreating records.
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set.")
  }

  const db = drizzle(neon(databaseUrl))
  const now = new Date()

  // Record non-customer credential hashes BEFORE to prove zero non-customer accounts were touched
  const nonCustomerUsers = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(isNull(users.deletedAt))
  const nonCustomerOnly = nonCustomerUsers.filter((u) => u.role !== "customer")
  const nonCustomerHashBefore = new Map<string, string | null>()
  for (const u of nonCustomerOnly) {
    const [acc] = await db
      .select({ password: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, u.id), eq(accounts.providerId, "credential")))
      .limit(1)
    nonCustomerHashBefore.set(u.id, acc?.password ?? null)
  }

  // 1. Update every existing customer user (`role = 'customer'`, not deleted)
  const customerUsers = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      businessId: users.businessId,
      fullName: users.fullName,
    })
    .from(users)
    .where(and(eq(users.role, "customer"), isNull(users.deletedAt)))

  let existingUsersResetCount = 0
  let unlinkedProfilesProvisionedCount = 0
  let revokedSessionsCount = 0

  for (const custUser of customerUsers) {
    if (custUser.role !== "customer") continue // Extra defensive guard
    const passwordHash = await hashPassword(TARGET_PASSWORD)

    const existingCreds = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, custUser.id),
          eq(accounts.providerId, "credential")
        )
      )
      .limit(1)

    if (existingCreds.length > 0) {
      await db
        .update(accounts)
        .set({ password: passwordHash, updatedAt: now })
        .where(eq(accounts.id, existingCreds[0].id))
    } else {
      await db.insert(accounts).values({
        id: crypto.randomUUID(),
        userId: custUser.id,
        accountId: custUser.id,
        providerId: "credential",
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      })
    }

    const deletedSessions = await db
      .delete(sessions)
      .where(eq(sessions.userId, custUser.id))
      .returning({ id: sessions.id })
    revokedSessionsCount += deletedSessions.length
    existingUsersResetCount += 1
  }

  // 2. Link any non-archived customer_profiles that have userId = null (without recreating the profile)
  const unlinkedProfiles = await db
    .select()
    .from(customerProfiles)
    .where(
      and(
        isNull(customerProfiles.userId),
        eq(customerProfiles.isArchived, false)
      )
    )

  for (const profile of unlinkedProfiles) {
    const cleanEmail =
      profile.email?.trim().toLowerCase() ||
      (profile.businessId === ATTACH_BUSINESS_ID
        ? `member.${profile.phoneNormalized}@mobile.attach.local`
        : `member.${profile.phoneNormalized}@mobile.manhar.local`)

    // Check if a customer user already exists for this business & phone/email
    const [existingByPhone] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(
        and(
          eq(users.businessId, profile.businessId),
          eq(users.phoneNormalized, profile.phoneNormalized),
          eq(users.role, "customer"),
          isNull(users.deletedAt)
        )
      )
      .limit(1)

    let targetUserId: string
    const passwordHash = await hashPassword(TARGET_PASSWORD)

    if (existingByPhone) {
      targetUserId = existingByPhone.id
      const [cred] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, targetUserId),
            eq(accounts.providerId, "credential")
          )
        )
        .limit(1)
      if (cred) {
        await db
          .update(accounts)
          .set({ password: passwordHash, updatedAt: now })
          .where(eq(accounts.id, cred.id))
      } else {
        await db.insert(accounts).values({
          id: crypto.randomUUID(),
          userId: targetUserId,
          accountId: targetUserId,
          providerId: "credential",
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        })
      }
    } else {
      targetUserId = crypto.randomUUID()
      await db.insert(users).values({
        id: targetUserId,
        businessId: profile.businessId,
        name: profile.fullName,
        fullName: profile.fullName,
        email: cleanEmail,
        emailVerified: true,
        role: "customer",
        accountType: "customer",
        phoneNormalized: profile.phoneNormalized,
        avatarInitials: computeInitials(profile.fullName),
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })

      await db.insert(accounts).values({
        id: crypto.randomUUID(),
        userId: targetUserId,
        accountId: targetUserId,
        providerId: "credential",
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      })
    }

    await db
      .update(customerProfiles)
      .set({ userId: targetUserId, updatedAt: now })
      .where(eq(customerProfiles.id, profile.id))

    unlinkedProfilesProvisionedCount += 1
  }

  // 3. Verify zero non-customer accounts were modified
  let nonCustomerModified = 0
  for (const u of nonCustomerOnly) {
    const [acc] = await db
      .select({ password: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, u.id), eq(accounts.providerId, "credential")))
      .limit(1)
    if ((acc?.password ?? null) !== nonCustomerHashBefore.get(u.id)) {
      nonCustomerModified += 1
    }
  }
  if (nonCustomerModified > 0) {
    throw new Error(`SAFETY VIOLATION: ${nonCustomerModified} non-customer account(s) changed!`)
  }

  // 4. Breakdown summary by business & location
  const activeProfiles = await db
    .select({
      businessId: customerProfiles.businessId,
      locationId: customerProfiles.locationId,
      userId: customerProfiles.userId,
    })
    .from(customerProfiles)
    .where(eq(customerProfiles.isArchived, false))

  let manharCount = 0
  let attachVizagCount = 0
  let attachBobbiliCount = 0
  for (const p of activeProfiles) {
    if (p.businessId === ATTACH_BUSINESS_ID) {
      if (p.locationId === ATTACH_BOBBILI_LOCATION_ID) attachBobbiliCount += 1
      else if (p.locationId === ATTACH_VIZAG_LOCATION_ID) attachVizagCount += 1
    } else {
      manharCount += 1
    }
  }

  console.log("=== CUSTOMER PASSWORD RESET COMPLETE ===")
  console.log(`Existing customer user credentials reset : ${existingUsersResetCount}`)
  console.log(`Unlinked customer profiles linked        : ${unlinkedProfilesProvisionedCount}`)
  console.log(`Total customer accounts updated          : ${existingUsersResetCount + unlinkedProfilesProvisionedCount}`)
  console.log(`Stale customer sessions cleared          : ${revokedSessionsCount}`)
  console.log(`Active customer breakdown                : MANHAR=${manharCount}, ATTACH Vizag=${attachVizagCount}, ATTACH Bobbili=${attachBobbiliCount}`)
  console.log(`Non-customer accounts verified untouched : ${nonCustomerOnly.length} (${nonCustomerOnly.map((u) => `${u.role}:${u.email}`).join(", ")})`)
}

main().catch((err) => {
  console.error("Customer password reset failed:", err)
  process.exit(1)
})
