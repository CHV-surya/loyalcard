import { config } from "dotenv"
import { eq } from "drizzle-orm"

config({ path: ".env.local" })
config({ path: ".env" })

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

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  if (digits.length === 10) return `91${digits}`
  return digits
}

async function main() {
  const name = process.env.VASTRA_BOOTSTRAP_ADMIN_NAME?.trim()
  const email = process.env.VASTRA_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.VASTRA_BOOTSTRAP_ADMIN_PASSWORD
  const phone = process.env.VASTRA_BOOTSTRAP_ADMIN_PHONE?.trim() || null
  const designation =
    process.env.VASTRA_BOOTSTRAP_ADMIN_DESIGNATION?.trim() ||
    "Store Owner / Administrator"

  if (!name || !email || !password) {
    console.error("Missing required bootstrap environment variables.")
    console.error("Set the following before running `npm run auth:bootstrap-admin`:")
    console.error("  VASTRA_BOOTSTRAP_ADMIN_NAME")
    console.error("  VASTRA_BOOTSTRAP_ADMIN_EMAIL")
    console.error("  VASTRA_BOOTSTRAP_ADMIN_PASSWORD")
    process.exit(1)
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Invalid VASTRA_BOOTSTRAP_ADMIN_EMAIL format.")
    process.exit(1)
  }

  if (
    password.length < 8 ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password)
  ) {
    console.error(
      "VASTRA_BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters and include at least one uppercase letter and one number."
    )
    process.exit(1)
  }

  const { getDb } = await import("./client")
  const { accounts, roles, staffProfiles, storeSettings, users } = await import(
    "./schema"
  )
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()

  // One-time bootstrap guard: refuse if an Admin already exists
  const existingAdmins = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.role, "admin"))
    .limit(1)

  if (existingAdmins.length > 0) {
    console.error(
      `Bootstrap aborted: a Store Admin account already exists (${existingAdmins[0].email}).`
    )
    console.error(
      "Provision additional Store Admin or Staff accounts from /admin/settings."
    )
    process.exit(1)
  }

  // Ensure default roles and flagship store settings exist
  await db
    .insert(roles)
    .values([
      {
        code: "admin",
        name: "Store Administrator",
        description:
          "Full access to MANHAR store administration, staff management, campaigns, reports, and settings.",
        permissions: [...ROLE_PERMISSIONS.admin],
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
    .values({ storeKey: "vastra_flagship" })
    .onConflictDoNothing({ target: storeSettings.storeKey })

  const [adminRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.code, "admin"))
    .limit(1)

  if (!adminRole) {
    throw new Error("Could not resolve admin role record.")
  }

  const [duplicateEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)

  if (duplicateEmail) {
    console.error(`Bootstrap aborted: email ${email} is already registered.`)
    process.exit(1)
  }

  const ctx = await auth.$context
  const passwordHash = await ctx.password.hash(password)
  const today = new Date().toISOString().slice(0, 10)

  const created = await db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        name,
        fullName: name,
        email,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        phoneNormalized: phone ? normalizePhone(phone) : null,
        avatarInitials: computeInitials(name),
        isActive: true,
      })
      .returning({ id: users.id, email: users.email, role: users.role })

    await tx.insert(accounts).values({
      userId: createdUser.id,
      accountId: createdUser.id,
      providerId: "credential",
      password: passwordHash,
    })

    await tx.insert(staffProfiles).values({
      userId: createdUser.id,
      roleId: adminRole.id,
      designation,
      phone,
      joinedAt: today,
      isActive: true,
    })

    return createdUser
  })

  console.log("MANHAR initial Store Admin bootstrapped successfully:")
  console.log(`  User ID: ${created.id}`)
  console.log(`  Email:   ${created.email}`)
  console.log(`  Role:    ${created.role}`)
  console.log("You may now sign in at /login and provision Staff accounts in /admin/settings.")
  process.exit(0)
}

main().catch((error) => {
  console.error("Bootstrap failed:", error)
  process.exit(1)
})
