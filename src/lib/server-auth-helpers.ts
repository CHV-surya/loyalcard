import "server-only"

import { eq, desc, sql } from "drizzle-orm"
import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import {
  accounts,
  loyaltyMemberships,
  roles,
  staffProfiles,
  storeSettings,
  users,
} from "@/db/schema"
import { ROLE_PERMISSIONS } from "@/lib/rbac"

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function computeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

export function copySetCookieHeaders(
  source: Response,
  target: NextResponse
): void {
  const cookies =
    typeof source.headers.getSetCookie === "function"
      ? source.headers.getSetCookie()
      : []

  if (cookies.length > 0) {
    for (const cookie of cookies) {
      target.headers.append("set-cookie", cookie)
    }
    return
  }

  const single = source.headers.get("set-cookie")
  if (single) {
    target.headers.append("set-cookie", single)
  }
}

export async function ensureStoreRolesAndSettings(): Promise<{
  adminRoleId: string
  managerRoleId: string
  staffRoleId: string
}> {
  const db = getDb()

  await db
    .insert(roles)
    .values([
      {
        code: "admin",
        name: "Super Administrator",
        description:
          "Global Super Admin access across MANHAR, ATTACH Vizag, ATTACH Bobbili, manager provisioning, campaigns, and settings.",
        permissions: [...ROLE_PERMISSIONS.admin],
      },
      {
        code: "manager",
        name: "Location Manager",
        description:
          "Location-scoped operational access for an assigned ATTACH branch (customer lookup, Scan & Stamp, billing, and local transaction visibility).",
        permissions: [...ROLE_PERMISSIONS.manager],
      },
      {
        code: "staff",
        name: "Store Staff",
        description:
          "Operational access to QR scanning, stamp issuance, voucher redemption, and permitted customer lookup.",
        permissions: [...ROLE_PERMISSIONS.staff],
      },
    ])
    .onConflictDoNothing({ target: roles.code })

  await db
    .insert(storeSettings)
    .values({
      storeKey: "vastra_flagship",
    })
    .onConflictDoNothing({ target: storeSettings.storeKey })

  const allRoles = await db.select().from(roles)
  const adminRole = allRoles.find((r) => r.code === "admin")
  const managerRole = allRoles.find((r) => r.code === "manager")
  const staffRole = allRoles.find((r) => r.code === "staff")

  if (!adminRole || !managerRole || !staffRole) {
    throw new Error("Failed to initialize store roles in PostgreSQL.")
  }

  return {
    adminRoleId: adminRole.id,
    managerRoleId: managerRole.id,
    staffRoleId: staffRole.id,
  }
}

/**
 * Generates the next unique sequential `VST-XXXX` membership code.
 */
export async function generateNextMembershipCode(): Promise<string> {
  const db = getDb()
  const existing = await db
    .select({ code: loyaltyMemberships.membershipCode })
    .from(loyaltyMemberships)
    .orderBy(desc(loyaltyMemberships.createdAt))
    .limit(50)

  let maxNum = 1099
  for (const row of existing) {
    const match = /^VST-(\d+)$/i.exec(row.code.trim())
    if (match) {
      const parsed = Number.parseInt(match[1], 10)
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed
      }
    }
  }

  // Fallback uniqueness guard against races
  for (let offset = 1; offset <= 20; offset += 1) {
    const candidate = `VST-${maxNum + offset}`
    const [collision] = await db
      .select({ id: loyaltyMemberships.id })
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.membershipCode, candidate))
      .limit(1)
    if (!collision) return candidate
  }

  const randomSuffix = Math.floor(10000 + Math.random() * 89999)
  return `VST-${randomSuffix}`
}

export interface ProvisionStoreUserParams {
  businessId?: string
  locationId?: string | null
  createdByUserId?: string | null
  fullName: string
  username?: string
  email: string
  password: string
  role: "admin" | "manager" | "staff"
  designation: string
  phone?: string | null
}

/**
 * Atomically provisions a Super Admin, Location Manager, or Staff user using Better Auth's
 * official password hasher without creating a session or overwriting the caller's cookie.
 */
export async function provisionStoreAccount(params: ProvisionStoreUserParams) {
  const db = getDb()
  const normalizedEmail = params.email.trim().toLowerCase()
  const cleanName = params.fullName.trim()
  const loginName = (params.username?.trim() || cleanName).trim()
  const normalizedPhone = params.phone?.trim()
    ? normalizePhone(params.phone)
    : null

  const { adminRoleId, managerRoleId, staffRoleId } =
    await ensureStoreRolesAndSettings()
  const roleId =
    params.role === "admin"
      ? adminRoleId
      : params.role === "manager"
        ? managerRoleId
        : staffRoleId

  const ctx = await auth.$context
  const passwordHash = await ctx.password.hash(params.password)
  const today = new Date().toISOString().slice(0, 10)

  return db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        ...(params.businessId ? { businessId: params.businessId } : {}),
        name: loginName,
        fullName: cleanName,
        email: normalizedEmail,
        emailVerified: true,
        role: params.role,
        accountType: "store_staff",
        phoneNormalized: normalizedPhone,
        avatarInitials: computeInitials(cleanName),
        isActive: true,
      })
      .returning({
        id: users.id,
        businessId: users.businessId,
        email: users.email,
        name: users.name,
        fullName: users.fullName,
        role: users.role,
        avatarInitials: users.avatarInitials,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })

    await tx.insert(accounts).values({
      userId: createdUser.id,
      accountId: createdUser.id,
      providerId: "credential",
      password: passwordHash,
    })

    const [createdStaff] = await tx
      .insert(staffProfiles)
      .values({
        ...(params.businessId ? { businessId: params.businessId } : {}),
        locationId: params.locationId ?? null,
        createdByUserId: params.createdByUserId ?? null,
        userId: createdUser.id,
        roleId,
        designation: params.designation.trim(),
        phone: params.phone?.trim() || null,
        joinedAt: today,
        isActive: true,
      })
      .returning({
        id: staffProfiles.id,
        businessId: staffProfiles.businessId,
        locationId: staffProfiles.locationId,
        createdByUserId: staffProfiles.createdByUserId,
        designation: staffProfiles.designation,
        phone: staffProfiles.phone,
        joinedAt: staffProfiles.joinedAt,
        isActive: staffProfiles.isActive,
        createdAt: staffProfiles.createdAt,
      })

    return {
      user: createdUser,
      staffProfile: createdStaff,
    }
  })
}

export async function resetUserCredentialPassword(
  userId: string,
  newPlainPassword: string
): Promise<void> {
  const db = getDb()
  const ctx = await auth.$context
  const passwordHash = await ctx.password.hash(newPlainPassword)
  await db
    .update(accounts)
    .set({ password: passwordHash, updatedAt: new Date() })
    .where(
      sql`${accounts.userId} = ${userId} AND ${accounts.providerId} = 'credential'`
    )
}

export async function verifyUserCredentialPassword(
  userId: string,
  plainPassword: string
): Promise<boolean> {
  const db = getDb()
  const [account] = await db
    .select({ password: accounts.password })
    .from(accounts)
    .where(
      sql`${accounts.userId} = ${userId} AND ${accounts.providerId} = 'credential'`
    )
    .limit(1)

  if (!account?.password) return false
  const ctx = await auth.$context
  return ctx.password.verify({
    hash: account.password,
    password: plainPassword,
  })
}
