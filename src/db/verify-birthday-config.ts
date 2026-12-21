import dotenv from "dotenv"
dotenv.config({ path: ".env.local" })
dotenv.config()

import assert from "node:assert/strict"
import { eq, inArray } from "drizzle-orm"
import { closeDbPool, getDb } from "./client"
import {
  accounts,
  birthdayBenefitRedemptions,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  notificationPreferences,
  rewardRedemptions,
  rewardVouchers,
  roles,
  sessions,
  staffProfiles,
  stampTransactions,
  storeBills,
  storeSettings,
  users,
} from "./schema"
import { toStoreCalendarDateIso } from "../lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "../lib/manhar-benefits"
import { ROLE_PERMISSIONS } from "../lib/rbac"
import { storeSettingsService } from "../server/services/store-settings.service"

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
    `\n🔍 Verifying Configurable Birthday Benefits (Silver ₹500 / Gold ₹500 / Platinum ₹700) against ${BASE_URL}...\n`
  )
  const db = getDb()
  const { auth } = await import("../lib/auth")
  const { normalizePhone } = await import("../lib/server-auth-helpers")

  const originalSettings = await storeSettingsService.getStoreSettings(db)
  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `bdaycfg.admin.${suffix}@manharatelier.in`
  const strongPass = `BdayCfg${suffix}!`
  const custPhone = `9851${suffix}`
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  try {
    // 0. Verify defaults are Silver ₹500, Gold ₹500, Platinum ₹700
    assert.equal(originalSettings.silverBirthdayBenefitInr, 500)
    assert.equal(originalSettings.goldBirthdayBenefitInr, 500)
    assert.equal(originalSettings.platinumBirthdayBenefitInr, 700)
    console.log("  ✓ 1. Default birthday benefits verified: Silver ₹500, Gold ₹500, Platinum ₹700")

    // Provision ephemeral Admin
    await db
      .insert(roles)
      .values({
        code: "admin",
        name: "Store Admin",
        description: "Admin",
        permissions: [...ROLE_PERMISSIONS.admin],
      })
      .onConflictDoNothing({ target: roles.code })
    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)

    const adminSignup = await auth.api.signUpEmail({
      body: { name: `Bday Admin ${suffix}`, email: adminEmail, password: strongPass },
    })
    assert.ok(adminSignup?.user?.id)
    createdUserIds.push(adminSignup.user.id)
    await db
      .update(users)
      .set({ role: "admin", isActive: true, emailVerified: true })
      .where(eq(users.id, adminSignup.user.id))
    await db.insert(staffProfiles).values({
      userId: adminSignup.user.id,
      roleId: adminRole.id,
      designation: "Store Director",
      phone: `+91 90041 ${suffix}`,
      joinedAt: new Date().toISOString().slice(0, 10),
      isActive: true,
    })

    const adminJar = new CookieJar()
    assert.equal(
      (
        await apiRequest(adminJar, "/api/auth/store/login", {
          method: "POST",
          body: JSON.stringify({ email: adminEmail, password: strongPass }),
        })
      ).status,
      200
    )

    // Register & approve Silver customer whose birthday is TODAY (IST)
    const todayIst = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)
    const birthdayToday = `1995-${todayIst.slice(5)}`
    const custJar = new CookieJar()
    assert.equal(
      (
        await apiRequest(custJar, "/api/auth/customer/signup", {
          method: "POST",
          body: JSON.stringify({
            fullName: `Birthday Patron ${suffix}`,
            phone: custPhone,
            birthday: birthdayToday,
            password: strongPass,
          }),
        })
      ).status,
      201
    )
    const [custProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, normalizePhone(custPhone)))
      .limit(1)
    assert.ok(custProfile?.id && custProfile.userId)
    createdCustomerIds.push(custProfile.id)
    createdUserIds.push(custProfile.userId)

    assert.equal(
      (
        await apiRequest(
          adminJar,
          `/api/admin/registrations/${custProfile.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              decision: "approve",
              manualBillNumber: `BDAY-FIRST-${suffix}`,
            }),
          }
        )
      ).status,
      200
    )

    // 2. Verify customer wallet shows default Silver ₹500 birthday benefit & privileges
    const walletDefault = await apiRequest(custJar, "/api/customer/wallet")
    assert.equal(walletDefault.status, 200)
    const wDef = walletDefault.json as {
      birthdayBenefit: { benefitCapInr: number; isEligibleNow: boolean }
      memberPrivileges: { tierCode: string; birthdayBenefitInr: number }[]
    }
    assert.equal(wDef.birthdayBenefit.benefitCapInr, 500)
    assert.equal(wDef.birthdayBenefit.isEligibleNow, true)
    assert.equal(
      wDef.memberPrivileges.find((p) => p.tierCode === "silver")
        ?.birthdayBenefitInr,
      500
    )
    assert.equal(
      wDef.memberPrivileges.find((p) => p.tierCode === "gold")
        ?.birthdayBenefitInr,
      500
    )
    assert.equal(
      wDef.memberPrivileges.find((p) => p.tierCode === "platinum")
        ?.birthdayBenefitInr,
      700
    )
    console.log("  ✓ 2. Customer wallet & privileges display default ₹500 / ₹500 / ₹700")

    // 3. Admin updates birthday benefits via PATCH /api/store/settings (Silver ₹600, Gold ₹800, Platinum ₹1,000)
    // Also reject negative values
    const negRes = await apiRequest(adminJar, "/api/store/settings", {
      method: "PATCH",
      body: JSON.stringify({ silverBirthdayBenefitInr: -50 }),
    })
    assert.equal(negRes.status, 400, "Negative birthday benefit must be rejected")

    const patchRes = await apiRequest(adminJar, "/api/store/settings", {
      method: "PATCH",
      body: JSON.stringify({
        silverBirthdayBenefitInr: 600,
        goldBirthdayBenefitInr: 800,
        platinumBirthdayBenefitInr: 1000,
      }),
    })
    assert.equal(patchRes.status, 200)

    // Verify customer wallet (WITHOUT logout/re-login) & public-info immediately reflect ₹600 / ₹800 / ₹1,000
    const [walletUpdated, pubUpdated] = await Promise.all([
      apiRequest(custJar, "/api/customer/wallet"),
      apiRequest(null, "/api/store/public-info"),
    ])
    assert.equal(walletUpdated.status, 200)
    assert.equal(pubUpdated.status, 200)
    const wUpd = walletUpdated.json as {
      birthdayBenefit: { benefitCapInr: number }
      memberPrivileges: { tierCode: string; birthdayBenefitInr: number }[]
    }
    assert.equal(wUpd.birthdayBenefit.benefitCapInr, 600)
    assert.equal(
      wUpd.memberPrivileges.find((p) => p.tierCode === "silver")
        ?.birthdayBenefitInr,
      600
    )
    assert.equal(
      wUpd.memberPrivileges.find((p) => p.tierCode === "gold")
        ?.birthdayBenefitInr,
      800
    )
    assert.equal(
      wUpd.memberPrivileges.find((p) => p.tierCode === "platinum")
        ?.birthdayBenefitInr,
      1000
    )
    console.log("  ✓ 3. Admin update (₹600/₹800/₹1,000) persisted & propagated to customer wallet without re-login")

    // 4. Billing redemption uses live ₹600 Silver birthday benefit + blocks duplicate redemption
    const bdayBill = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custProfile.id,
        manualBillNumber: `BDAY-REDEEM-${suffix}`,
        regularItemsAmountInr: 2000,
        offerItemsAmountInr: 0,
        originalAmountInr: 2000,
        manharOfferDiscountInr: 200,
        offerItemDiscountInr: 0,
        applyBirthdayBenefit: true,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-bday-redeem-${suffix}`,
      }),
    })
    assert.equal(
      bdayBill.status,
      201,
      `Birthday redemption bill failed: ${JSON.stringify(bdayBill.json)}`
    )
    const bdayData = bdayBill.json as {
      birthdayBenefitRedeemed: boolean
      bill: {
        birthdayBenefitAmountInr: number
        manharMemberDiscountInr: number
        finalPayableAmountInr: number
      }
    }
    assert.equal(bdayData.birthdayBenefitRedeemed, true)
    assert.equal(bdayData.bill.birthdayBenefitAmountInr, 600)
    assert.equal(bdayData.bill.manharMemberDiscountInr, 100) // 50% of 200
    assert.equal(bdayData.bill.finalPayableAmountInr, 1100) // 2000 - (200 + 100 + 600)

    // Duplicate birthday redemption in same year must be blocked (409)
    const dupBdayBill = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custProfile.id,
        manualBillNumber: `BDAY-DUP-${suffix}`,
        regularItemsAmountInr: 2000,
        offerItemsAmountInr: 0,
        originalAmountInr: 2000,
        manharOfferDiscountInr: 0,
        offerItemDiscountInr: 0,
        applyBirthdayBenefit: true,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-bday-dup-${suffix}`,
      }),
    })
    assert.equal(dupBdayBill.status, 409)
    console.log("  ✓ 4. Billing redeemed live ₹600 Silver birthday benefit & blocked duplicate redemption (409)")

    // 5. Restore defaults (₹500/₹500/₹700) & verify previously completed ₹600 redemption snapshot is unchanged
    assert.equal(
      (
        await apiRequest(adminJar, "/api/store/settings", {
          method: "PATCH",
          body: JSON.stringify({
            silverBirthdayBenefitInr: 500,
            goldBirthdayBenefitInr: 500,
            platinumBirthdayBenefitInr: 700,
          }),
        })
      ).status,
      200
    )
    const [historicalRedemption] = await db
      .select()
      .from(birthdayBenefitRedemptions)
      .where(eq(birthdayBenefitRedemptions.customerId, custProfile.id))
      .limit(1)
    assert.equal(Number(historicalRedemption.benefitCapInr), 600)
    assert.equal(Number(historicalRedemption.benefitAppliedInr), 600)
    console.log("  ✓ 5. Restoring defaults preserved immutable historical ₹600 redemption snapshot")

    console.log("\n✅ All Birthday Benefit Configuration checks passed!\n")
  } finally {
    await db
      .update(storeSettings)
      .set({
        silverBirthdayBenefitInr: originalSettings.silverBirthdayBenefitInr,
        goldBirthdayBenefitInr: originalSettings.goldBirthdayBenefitInr,
        platinumBirthdayBenefitInr: originalSettings.platinumBirthdayBenefitInr,
        updatedAt: new Date(),
      })
      .where(eq(storeSettings.storeKey, "vastra_flagship"))

    if (createdCustomerIds.length > 0) {
      await db
        .delete(birthdayBenefitRedemptions)
        .where(inArray(birthdayBenefitRedemptions.customerId, createdCustomerIds))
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
    if (createdUserIds.length > 0) {
      await db.delete(sessions).where(inArray(sessions.userId, createdUserIds))
      await db.delete(accounts).where(inArray(accounts.userId, createdUserIds))
      await db
        .delete(staffProfiles)
        .where(inArray(staffProfiles.userId, createdUserIds))
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDbPool()
    console.log("  🧹 Cleaned up ephemeral Birthday Benefit Configuration test records.")
  }
}

main().catch((err) => {
  console.error("\n❌ Birthday Benefit Configuration verification failed:\n", err)
  process.exit(1)
})
