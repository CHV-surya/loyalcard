import dotenv from "dotenv"
dotenv.config({ path: ".env.local" })
dotenv.config()

import assert from "node:assert/strict"
import { eq, inArray } from "drizzle-orm"
import { closeDbPool, getDb } from "./client"
import {
  accounts,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  membershipUpgradeRequests,
  notificationPreferences,
  rewardRedemptions,
  rewardVouchers,
  roles,
  sessions,
  staffProfiles,
  stampTransactions,
  storeBills,
  users,
} from "./schema"
import { ROLE_PERMISSIONS } from "../lib/rbac"

const BASE_URL = process.env.VERIFY_BASE_URL || "http://localhost:3000"

class CookieJar {
  private cookies = new Map<string, string>()

  capture(res: Response) {
    const raw =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : []
    for (const entry of raw) {
      const pair = entry.split(";")[0]?.trim()
      if (!pair) continue
      const eqIdx = pair.indexOf("=")
      if (eqIdx <= 0) continue
      const name = pair.slice(0, eqIdx).trim()
      const value = pair.slice(eqIdx + 1).trim()
      if (value === "") this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
  }

  header(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ")
  }
}

async function apiRequest(
  jar: CookieJar | null,
  path: string,
  init: RequestInit = {}
) {
  const headers = new Headers(init.headers || {})
  if (jar) {
    const cookieHeader = jar.header()
    if (cookieHeader) headers.set("cookie", cookieHeader)
  }
  headers.set("origin", BASE_URL)
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json")
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
    redirect: "manual",
  })
  if (jar) jar.capture(res)
  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = text
  }
  return { status: res.status, headers: res.headers, json }
}

async function main() {
  console.log(
    `\n🔍 Verifying Permanent Customer Account Deletion against ${BASE_URL}...\n`
  )
  const db = getDb()
  const { auth } = await import("../lib/auth")
  const { normalizePhone } = await import("../lib/server-auth-helpers")

  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `del.admin.${suffix}@manharatelier.in`
  const staffEmail = `del.staff.${suffix}@manharatelier.in`
  const strongPass = `DelTest${suffix}!`
  const targetPhone = `9861${suffix}`
  const controlPhone = `9862${suffix}`

  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdBillIds: string[] = []

  try {
    // 0. Provision ephemeral Admin and Staff
    for (const r of [
      {
        code: "admin" as const,
        name: "Store Admin",
        description: "Admin",
        permissions: [...ROLE_PERMISSIONS.admin],
      },
      {
        code: "staff" as const,
        name: "Store Staff",
        description: "Staff",
        permissions: [...ROLE_PERMISSIONS.staff],
      },
    ]) {
      await db.insert(roles).values(r).onConflictDoNothing({ target: roles.code })
    }

    const [adminRoleRow] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)
    const [staffRoleRow] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "staff"))
      .limit(1)

    const adminSignup = await auth.api.signUpEmail({
      body: { name: `Del Admin ${suffix}`, email: adminEmail, password: strongPass },
    })
    assert.ok(adminSignup?.user?.id)
    createdUserIds.push(adminSignup.user.id)
    await db
      .update(users)
      .set({ role: "admin", isActive: true, emailVerified: true })
      .where(eq(users.id, adminSignup.user.id))
    await db.insert(staffProfiles).values({
      userId: adminSignup.user.id,
      roleId: adminRoleRow.id,
      designation: "Store Director",
      phone: `+91 90031 ${suffix}`,
      joinedAt: new Date().toISOString().slice(0, 10),
      isActive: true,
    })

    const staffSignup = await auth.api.signUpEmail({
      body: { name: `Del Staff ${suffix}`, email: staffEmail, password: strongPass },
    })
    assert.ok(staffSignup?.user?.id)
    createdUserIds.push(staffSignup.user.id)
    await db
      .update(users)
      .set({ role: "staff", isActive: true, emailVerified: true })
      .where(eq(users.id, staffSignup.user.id))
    await db.insert(staffProfiles).values({
      userId: staffSignup.user.id,
      roleId: staffRoleRow.id,
      designation: "Billing Associate",
      phone: `+91 90032 ${suffix}`,
      joinedAt: new Date().toISOString().slice(0, 10),
      isActive: true,
    })

    const adminJar = new CookieJar()
    const staffJar = new CookieJar()
    assert.equal(
      (
        await apiRequest(adminJar, "/api/auth/store/login", {
          method: "POST",
          body: JSON.stringify({ email: adminEmail, password: strongPass }),
        })
      ).status,
      200
    )
    assert.equal(
      (
        await apiRequest(staffJar, "/api/auth/store/login", {
          method: "POST",
          body: JSON.stringify({ email: staffEmail, password: strongPass }),
        })
      ).status,
      200
    )

    // 1. Register & approve Target Customer + Control Customer
    const targetJar = new CookieJar()
    assert.equal(
      (
        await apiRequest(targetJar, "/api/auth/customer/signup", {
          method: "POST",
          body: JSON.stringify({
            fullName: `Delete Target ${suffix}`,
            phone: targetPhone,
            birthday: "1993-04-12",
            password: strongPass,
          }),
        })
      ).status,
      201
    )
    const [targetProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, normalizePhone(targetPhone)))
      .limit(1)
    assert.ok(targetProfile?.id && targetProfile.userId)
    const targetCustomerId = targetProfile.id
    const targetUserId = targetProfile.userId
    createdCustomerIds.push(targetCustomerId)
    createdUserIds.push(targetUserId)

    const controlJar = new CookieJar()
    assert.equal(
      (
        await apiRequest(controlJar, "/api/auth/customer/signup", {
          method: "POST",
          body: JSON.stringify({
            fullName: `Control Patron ${suffix}`,
            phone: controlPhone,
            birthday: "1992-07-19",
            password: strongPass,
          }),
        })
      ).status,
      201
    )
    const [controlProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, normalizePhone(controlPhone)))
      .limit(1)
    assert.ok(controlProfile?.id && controlProfile.userId)
    createdCustomerIds.push(controlProfile.id)
    createdUserIds.push(controlProfile.userId)

    assert.equal(
      (
        await apiRequest(adminJar, `/api/admin/registrations/${targetCustomerId}`, {
          method: "PATCH",
          body: JSON.stringify({
            decision: "approve",
            manualBillNumber: `DEL-FIRST-${suffix}`,
          }),
        })
      ).status,
      200
    )
    assert.equal(
      (
        await apiRequest(adminJar, `/api/admin/registrations/${controlProfile.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            decision: "approve",
            manualBillNumber: `CTRL-FIRST-${suffix}`,
          }),
        })
      ).status,
      200
    )

    // Record a real financial bill + pending upgrade request for Target Customer
    const targetBillNum = `DEL-BILL-${suffix}`
    const billRes = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: targetCustomerId,
        manualBillNumber: targetBillNum,
        regularItemsAmountInr: 2200,
        offerItemsAmountInr: 0,
        originalAmountInr: 2200,
        manharOfferDiscountInr: 200,
        offerItemDiscountInr: 0,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-del-bill-${suffix}`,
      }),
    })
    assert.equal(billRes.status, 201)
    const createdBillId = (billRes.json as { bill: { id: string } }).bill.id
    createdBillIds.push(createdBillId)

    const [targetMembership] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, targetCustomerId))
      .limit(1)
    assert.ok(targetMembership?.id)

    await db.insert(membershipUpgradeRequests).values({
      requestCode: `UPG-DEL-${suffix}`,
      customerId: targetCustomerId,
      membershipId: targetMembership.id,
      customerNameSnapshot: targetProfile.fullName,
      membershipCodeSnapshot: targetMembership.membershipCode,
      customerPhoneSnapshot: targetProfile.phone,
      currentTier: "silver",
      requestedTier: "gold",
      newMembershipFeeInr: "500.00",
      existingFeePaidInr: "250.00",
      amountInr: "250.00",
      status: "pending",
    })

    // Verify target's active session works BEFORE deletion
    assert.equal(
      (await apiRequest(targetJar, "/api/customer/wallet")).status,
      200
    )

    // 2. Staff must NOT be able to permanently delete (403)
    const staffDel = await apiRequest(
      staffJar,
      `/api/admin/customers/${targetCustomerId}`,
      { method: "DELETE" }
    )
    assert.equal(staffDel.status, 403, "Staff must be forbidden from deleting customers")
    console.log("  ✓ 1. RBAC enforced: Staff blocked (403), Admin-only permanent deletion")

    // 3. Admin permanently deletes Target Customer
    const delRes = await apiRequest(
      adminJar,
      `/api/admin/customers/${targetCustomerId}`,
      { method: "DELETE" }
    )
    assert.equal(
      delRes.status,
      200,
      `Admin permanent delete failed: ${JSON.stringify(delRes.json)}`
    )
    const delData = delRes.json as {
      ok: boolean
      permanentlyDeleted: boolean
      anonymizedBillsCount: number
    }
    assert.equal(delData.ok, true)
    assert.equal(delData.permanentlyDeleted, true)
    assert.equal(delData.anonymizedBillsCount, 1)

    // Already-deleted handled gracefully (404 alreadyDeleted: true)
    const delAgain = await apiRequest(
      adminJar,
      `/api/admin/customers/${targetCustomerId}`,
      { method: "DELETE" }
    )
    assert.equal(delAgain.status, 404)
    assert.equal((delAgain.json as { alreadyDeleted?: boolean }).alreadyDeleted, true)
    console.log("  ✓ 2. Admin permanently deleted customer & repeat delete handled gracefully (404)")

    // 4. Existing sessions stop working immediately
    const walletAfterDel = await apiRequest(targetJar, "/api/customer/wallet")
    assert.equal(
      walletAfterDel.status,
      401,
      `Deleted customer's existing session must fail 401, got ${walletAfterDel.status}`
    )
    console.log("  ✓ 3. Existing customer session invalidated immediately (401)")

    // 5. Deleted customer cannot log in
    const loginAfterDel = await apiRequest(
      new CookieJar(),
      "/api/auth/customer/login",
      {
        method: "POST",
        body: JSON.stringify({ identifier: targetPhone, password: strongPass }),
      }
    )
    assert.equal(
      loginAfterDel.status,
      401,
      `Deleted customer login must fail 401, got ${loginAfterDel.status}`
    )
    console.log("  ✓ 4. Deleted customer cannot log in (401)")

    // 6. Disappeared from active customer lists while Control Customer remains intact
    const listRes = await apiRequest(adminJar, "/api/admin/customers")
    assert.equal(listRes.status, 200)
    const listedIds = (listRes.json as { customers: { id: string }[] }).customers.map(
      (c) => c.id
    )
    assert.ok(!listedIds.includes(targetCustomerId), "Deleted customer must not be in active list")
    assert.ok(listedIds.includes(controlProfile.id), "Control customer must remain unaffected")
    console.log("  ✓ 5. Removed from active customer lists; existing customers unaffected")

    // 7. Verify ZERO orphaned customer/auth records in Neon DB
    const [
      profRows,
      memRows,
      userRows,
      sessRows,
      acctRows,
      stampRows,
      upgRows,
      notifRows,
      prefRows,
      assignRows,
    ] = await Promise.all([
      db.select().from(customerProfiles).where(eq(customerProfiles.id, targetCustomerId)),
      db.select().from(loyaltyMemberships).where(eq(loyaltyMemberships.customerId, targetCustomerId)),
      db.select().from(users).where(eq(users.id, targetUserId)),
      db.select().from(sessions).where(eq(sessions.userId, targetUserId)),
      db.select().from(accounts).where(eq(accounts.userId, targetUserId)),
      db.select().from(stampTransactions).where(eq(stampTransactions.customerId, targetCustomerId)),
      db.select().from(membershipUpgradeRequests).where(eq(membershipUpgradeRequests.customerId, targetCustomerId)),
      db.select().from(customerNotifications).where(eq(customerNotifications.customerId, targetCustomerId)),
      db.select().from(notificationPreferences).where(eq(notificationPreferences.customerId, targetCustomerId)),
      db.select().from(membershipTierAssignments).where(eq(membershipTierAssignments.customerId, targetCustomerId)),
    ])
    assert.equal(profRows.length, 0)
    assert.equal(memRows.length, 0)
    assert.equal(userRows.length, 0)
    assert.equal(sessRows.length, 0)
    assert.equal(acctRows.length, 0)
    assert.equal(stampRows.length, 0)
    assert.equal(upgRows.length, 0)
    assert.equal(notifRows.length, 0)
    assert.equal(prefRows.length, 0)
    assert.equal(assignRows.length, 0)
    console.log("  ✓ 6. Zero orphaned profile, membership, auth, session, or pending upgrade records remain")

    // 8. Historical financial billing record preserved & anonymized
    const [preservedBill] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, createdBillId))
      .limit(1)
    assert.ok(preservedBill, "Historical financial store_bills row must be preserved")
    assert.equal(preservedBill.customerId, null)
    assert.equal(preservedBill.membershipId, null)
    assert.equal(preservedBill.customerNameSnapshot, "Deleted Customer")
    assert.equal(Number(preservedBill.originalAmountInr), 2200)
    assert.equal(preservedBill.manualBillNumber, targetBillNum)
    console.log("  ✓ 7. Historical financial billing snapshot preserved & anonymized ('Deleted Customer')")

    // 9. Fresh registration using the SAME mobile number succeeds!
    const freshJar = new CookieJar()
    const freshSignup = await apiRequest(freshJar, "/api/auth/customer/signup", {
      method: "POST",
      body: JSON.stringify({
        fullName: `Fresh Patron ${suffix}`,
        phone: targetPhone,
        birthday: "1993-04-12",
        password: `FreshPass${suffix}!`,
      }),
    })
    assert.equal(
      freshSignup.status,
      201,
      `Fresh registration with freed mobile number must succeed 201, got ${freshSignup.status}: ${JSON.stringify(freshSignup.json)}`
    )
    const [freshProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, normalizePhone(targetPhone)))
      .limit(1)
    assert.ok(freshProfile?.id && freshProfile.id !== targetCustomerId)
    assert.equal(freshProfile.approvalStatus, "PENDING_APPROVAL")
    createdCustomerIds.push(freshProfile.id)
    if (freshProfile.userId) createdUserIds.push(freshProfile.userId)
    console.log("  ✓ 8. Fresh registration with same mobile number succeeded cleanly (PENDING_APPROVAL)")

    console.log("\n✅ All Permanent Customer Account Deletion checks passed!\n")
  } finally {
    if (createdCustomerIds.length > 0) {
      await db
        .delete(membershipUpgradeRequests)
        .where(inArray(membershipUpgradeRequests.customerId, createdCustomerIds))
      await db
        .delete(storeBills)
        .where(inArray(storeBills.customerId, createdCustomerIds))
      await db
        .delete(rewardRedemptions)
        .where(inArray(rewardRedemptions.customerId, createdCustomerIds))
      await db
        .delete(rewardVouchers)
        .where(inArray(rewardVouchers.customerId, createdCustomerIds))
      await db
        .delete(stampTransactions)
        .where(inArray(stampTransactions.customerId, createdCustomerIds))
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
      await db
        .delete(membershipTierAssignments)
        .where(inArray(membershipTierAssignments.customerId, createdCustomerIds))
      await db
        .delete(notificationPreferences)
        .where(inArray(notificationPreferences.customerId, createdCustomerIds))
      await db
        .delete(loyaltyMemberships)
        .where(inArray(loyaltyMemberships.customerId, createdCustomerIds))
      await db
        .delete(customerProfiles)
        .where(inArray(customerProfiles.id, createdCustomerIds))
    }
    if (createdBillIds.length > 0) {
      await db.delete(storeBills).where(inArray(storeBills.id, createdBillIds))
    }
    if (createdUserIds.length > 0) {
      await db.delete(sessions).where(inArray(sessions.userId, createdUserIds))
      await db.delete(accounts).where(inArray(accounts.userId, createdUserIds))
      await db
        .delete(staffProfiles)
        .where(inArray(staffProfiles.userId, createdUserIds))
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDbPool()
    console.log("  🧹 Cleaned up ephemeral Permanent Deletion test records.")
  }
}

main().catch((err) => {
  console.error("\n❌ Permanent Customer Deletion verification failed:\n", err)
  process.exit(1)
})
