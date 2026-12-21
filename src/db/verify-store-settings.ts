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
    `\n🔍 Verifying Store Configuration Synchronization against ${BASE_URL}...\n`
  )
  const db = getDb()
  const { auth } = await import("../lib/auth")
  const { normalizePhone } = await import("../lib/server-auth-helpers")

  // 1. Snapshot original store_settings so we can cleanly restore in finally
  const originalSettings = await storeSettingsService.getStoreSettings(db)
  console.log("  ✓ Captured original store_settings:", {
    storeTitle: originalSettings.storeTitle,
    stampsPerPurchase: originalSettings.stampsPerPurchase,
    stampsPerCard: originalSettings.stampsPerCard,
    duplicateStampCooldownSeconds:
      originalSettings.duplicateStampCooldownSeconds,
  })

  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `settings.admin.${suffix}@manharatelier.in`
  const adminPassword = `SettingsAdmin${suffix}!`
  const testPhone = `9849${suffix}`
  const testPassword = `Pass${suffix}!`
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  try {
    // 2. Provision ephemeral Admin account & sign in
    await db
      .insert(roles)
      .values({
        code: "admin",
        name: "Store Admin",
        description: "Full store administrator",
        permissions: [...ROLE_PERMISSIONS.admin],
      })
      .onConflictDoNothing({ target: roles.code })

    const adminSignup = await auth.api.signUpEmail({
      body: {
        name: `Settings Admin ${suffix}`,
        email: adminEmail,
        password: adminPassword,
      },
    })
    assert.ok(adminSignup?.user?.id, "Failed to create ephemeral admin user")
    createdUserIds.push(adminSignup.user.id)

    await db
      .update(users)
      .set({ role: "admin", isActive: true, emailVerified: true })
      .where(eq(users.id, adminSignup.user.id))

    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)

    await db.insert(staffProfiles).values({
      userId: adminSignup.user.id,
      roleId: adminRole.id,
      designation: "Store Director",
      phone: `+91 90000 ${suffix}`,
      joinedAt: new Date().toISOString().slice(0, 10),
      isActive: true,
    })

    const adminJar = new CookieJar()
    const adminLogin = await apiRequest(adminJar, "/api/auth/store/login", {
      method: "POST",
      body: JSON.stringify({
        email: adminEmail,
        password: adminPassword,
      }),
    })
    assert.equal(
      adminLogin.status,
      200,
      `Admin login failed: ${JSON.stringify(adminLogin.json)}`
    )
    console.log("  ✓ Ephemeral Admin authenticated")

    // 3. Register and approve an ephemeral customer so we can test customer wallet + billing
    const customerJar = new CookieJar()
    const reg = await apiRequest(customerJar, "/api/auth/customer/signup", {
      method: "POST",
      body: JSON.stringify({
        fullName: `Settings Sync Patron ${suffix}`,
        phone: testPhone,
        birthday: "1995-08-15",
        password: testPassword,
      }),
    })
    assert.equal(
      reg.status,
      201,
      `Customer registration failed: ${JSON.stringify(reg.json)}`
    )
    const [createdProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, normalizePhone(testPhone)))
      .limit(1)
    assert.ok(createdProfile?.id, "Expected created customer profile in DB")
    const createdCustomerId = createdProfile.id
    createdCustomerIds.push(createdCustomerId)
    if (createdProfile.userId) createdUserIds.push(createdProfile.userId)

    // Seed an existing unassigned first-purchase bill for Customer approval
    const firstBillNumber = `FIRST-SET-${suffix}`
    await db.insert(storeBills).values({
      billCode: `BILL-SET-${suffix}`,
      manualBillNumber: firstBillNumber,
      manualBillNumberNormalized: firstBillNumber.toUpperCase(),
      customerId: null,
      membershipId: null,
      membershipCodeSnapshot: "WALKIN",
      customerNameSnapshot: `Settings Sync Patron ${suffix}`,
      membershipTierSnapshot: "silver",
      qualifyingThresholdSnapshotInr: "1000.00",
      originalAmountInr: "1500.00",
      regularItemsAmountInr: "1500.00",
      offerItemsAmountInr: "0.00",
      manharOfferDiscountInr: "100.00",
      offerItemDiscountInr: "0.00",
      itemDescription: "First Purchase Kurta Set",
      manharDiscountPercentSnapshot: "0.00",
      membershipBenefitSharePercentSnapshot: "0.00",
      manharBaseDiscountInr: "100.00",
      manharMemberDiscountInr: "0.00",
      birthdayBenefitApplied: false,
      birthdayBenefitAmountInr: "0.00",
      voucherDiscountAmountInr: "0.00",
      discountAmountInr: "100.00",
      finalPayableAmountInr: "1400.00",
      isExchangePurchase: false,
      badgeEarned: false,
      staffNameSnapshot: `Settings Admin ${suffix}`,
      staffRoleSnapshot: "admin",
      billedAt: new Date(Date.now() - 120_000),
    })

    const approve = await apiRequest(
      adminJar,
      `/api/admin/registrations/${createdCustomerId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: firstBillNumber,
        }),
      }
    )
    assert.equal(
      approve.status,
      200,
      `Admin approval failed: ${JSON.stringify(approve.json)}`
    )
    const [approvedMembership] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, createdCustomerId))
      .limit(1)
    const membershipCode = approvedMembership?.membershipCode
    assert.ok(membershipCode, "Expected membershipCode after approval")
    console.log(
      `  ✓ Ephemeral customer registered & approved (${membershipCode})`
    )

    // Verify customer wallet works BEFORE settings update (same session remains logged in)
    const walletBefore = await apiRequest(customerJar, "/api/customer/wallet")
    assert.equal(walletBefore.status, 200, "Customer wallet before update failed")

    // 4. Admin updates ALL 9 Boutique & Loyalty Configuration fields
    const updatedPayload = {
      storeTitle: `MANHAR Royal Flagship ${suffix}`,
      hours: "11:00 AM – 9:30 PM · Daily",
      location: "MG Road Heritage Plaza, Bengaluru",
      supportPhone: "+91 80 9999 8888",
      supportEmail: "vip-concierge@manhar.in",
      completionRewardTitle: "Bespoke Festive Ensemble",
      stampsPerPurchase: 2,
      stampsPerCard: 6,
      duplicateStampCooldownSeconds: 30,
    }

    const patchRes = await apiRequest(adminJar, "/api/store/settings", {
      method: "PATCH",
      body: JSON.stringify(updatedPayload),
    })
    assert.equal(
      patchRes.status,
      200,
      `PATCH /api/store/settings failed: ${JSON.stringify(patchRes.json)}`
    )
    assert.ok(
      (patchRes.headers.get("cache-control") || "").includes("no-store"),
      "PATCH /api/store/settings should return Cache-Control: no-store"
    )
    console.log(
      "  ✓ Updated all 9 store configuration fields via PATCH /api/store/settings"
    )

    // 5. Verify unauthenticated GET /api/store/public-info reflects all 9 updated fields
    const pubRes = await apiRequest(null, "/api/store/public-info")
    assert.equal(pubRes.status, 200, "GET /api/store/public-info failed")
    const pubInfo = (pubRes.json as { storeInfo?: Record<string, unknown> })
      ?.storeInfo
    assert.ok(pubInfo, "Expected storeInfo in /api/store/public-info")
    assert.equal(pubInfo.storeTitle, updatedPayload.storeTitle)
    assert.equal(pubInfo.hours, updatedPayload.hours)
    assert.equal(pubInfo.location, updatedPayload.location)
    assert.equal(pubInfo.supportPhone, updatedPayload.supportPhone)
    assert.equal(pubInfo.supportEmail, updatedPayload.supportEmail)
    assert.equal(
      pubInfo.completionRewardTitle,
      updatedPayload.completionRewardTitle
    )
    assert.equal(pubInfo.stampsPerPurchase, 2)
    assert.equal(pubInfo.stampsPerCard, 6)
    assert.equal(pubInfo.duplicateStampCooldownSeconds, 30)
    console.log(
      "  ✓ GET /api/store/public-info returned all 9 updated values immediately"
    )

    // 6. Verify Customer Wallet (WITHOUT logout/re-login) reflects all 9 updated values
    const walletAfter = await apiRequest(customerJar, "/api/customer/wallet")
    assert.equal(walletAfter.status, 200, "GET /api/customer/wallet failed")
    const wData = walletAfter.json as {
      loyaltyCard: {
        stampsCollected: number
        stampsRequired: number
        stampsPerPurchase?: number
        rewardGoalTitle: string
        storeCompletionRewardTitle?: string
        stamps: unknown[]
      }
      storeInfo: Record<string, unknown>
    }
    assert.equal(wData.storeInfo.storeTitle, updatedPayload.storeTitle)
    assert.equal(wData.storeInfo.hours, updatedPayload.hours)
    assert.equal(wData.storeInfo.location, updatedPayload.location)
    assert.equal(wData.storeInfo.supportPhone, updatedPayload.supportPhone)
    assert.equal(wData.storeInfo.supportEmail, updatedPayload.supportEmail)
    assert.equal(
      wData.storeInfo.completionRewardTitle,
      updatedPayload.completionRewardTitle
    )
    assert.equal(wData.storeInfo.stampsPerPurchase, 2)
    assert.equal(wData.storeInfo.stampsPerCard, 6)
    assert.equal(wData.storeInfo.duplicateStampCooldownSeconds, 30)
    assert.equal(wData.loyaltyCard.stampsRequired, 6)
    assert.equal(wData.loyaltyCard.stampsPerPurchase, 2)
    assert.equal(wData.loyaltyCard.stamps.length, 6)
    assert.equal(
      wData.loyaltyCard.storeCompletionRewardTitle,
      "Bespoke Festive Ensemble"
    )
    assert.ok(
      wData.loyaltyCard.rewardGoalTitle.includes("Bespoke Festive Ensemble"),
      `Expected rewardGoalTitle to include custom title, got: ${wData.loyaltyCard.rewardGoalTitle}`
    )
    assert.ok(
      wData.loyaltyCard.rewardGoalTitle.includes("500"),
      `Expected rewardGoalTitle to preserve Silver ₹500 tier credit, got: ${wData.loyaltyCard.rewardGoalTitle}`
    )
    console.log(
      "  ✓ Customer /api/customer/wallet synchronized without logout/login (6 slots, custom title + ₹500 credit)"
    )

    // 7. Verify Admin QR Validation endpoint reflects live settings
    const validateRes = await apiRequest(
      adminJar,
      "/api/admin/stamps/validate",
      {
        method: "POST",
        body: JSON.stringify({ payload: membershipCode, mode: "manual" }),
      }
    )
    assert.equal(
      validateRes.status,
      200,
      "POST /api/admin/stamps/validate failed"
    )
    const valData = validateRes.json as {
      customer: { stampsPerCard: number; currentStamps: number }
      storeSettings: {
        stampsPerPurchase: number
        stampsPerCard: number
        duplicateStampCooldownSeconds: number
        completionRewardTitle: string
      }
    }
    assert.equal(valData.customer.stampsPerCard, 6)
    assert.equal(valData.storeSettings.stampsPerPurchase, 2)
    assert.equal(valData.storeSettings.stampsPerCard, 6)
    assert.equal(valData.storeSettings.duplicateStampCooldownSeconds, 30)
    console.log(
      "  ✓ Admin /api/admin/stamps/validate returned live stampsPerCard=6 & stampsPerPurchase=2"
    )

    // 8. Verify Scan & Stamp billing enforces stampsPerPurchase=2, stampsPerCard=6, and duplicateStampCooldownSeconds=30
    // Bill #1: 1 (approval) + 2 (stampsPerPurchase) = 3 / 6
    const bill1 = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: createdCustomerId,
        manualBillNumber: `ST-B1-${suffix}`,
        regularItemsAmountInr: 1200,
        offerItemsAmountInr: 0,
        originalAmountInr: 1200,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        source: "manual_lookup",
        idempotencyKey: `idem-b1-${suffix}`,
      }),
    })
    assert.equal(
      bill1.status,
      201,
      `Bill #1 failed: ${JSON.stringify(bill1.json)}`
    )
    const bill1Data = bill1.json as {
      badgeEarned: boolean
      currentStamps: number
      stampsPerCard: number
    }
    assert.equal(bill1Data.badgeEarned, true)
    assert.equal(bill1Data.currentStamps, 3)
    assert.equal(bill1Data.stampsPerCard, 6)
    console.log(
      "  ✓ Bill #1 awarded +2 badges (1 -> 3/6) per stampsPerPurchase=2"
    )

    // Immediate second bill within duplicateStampCooldownSeconds=30 must be blocked with 409
    const cooldownBill = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: createdCustomerId,
        manualBillNumber: `ST-COOL-${suffix}`,
        regularItemsAmountInr: 1200,
        offerItemsAmountInr: 0,
        originalAmountInr: 1200,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        source: "manual_lookup",
        idempotencyKey: `idem-cool-${suffix}`,
      }),
    })
    assert.equal(
      cooldownBill.status,
      409,
      `Expected 409 DUPLICATE_RECENT when cooldown=30s right after Bill #1, got ${cooldownBill.status}: ${JSON.stringify(cooldownBill.json)}`
    )
    console.log(
      "  ✓ Duplicate Stamp Cooldown (30s) enforced server-side on immediate repeat bill (HTTP 409)"
    )

    // Set cooldown to 0 to verify consecutive bills immediately succeed
    const zeroCooldownRes = await apiRequest(adminJar, "/api/store/settings", {
      method: "PATCH",
      body: JSON.stringify({ duplicateStampCooldownSeconds: 0 }),
    })
    assert.equal(zeroCooldownRes.status, 200)

    // Bill #2: 3 + 2 = 5 / 6
    const bill2 = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: createdCustomerId,
        manualBillNumber: `ST-B2-${suffix}`,
        regularItemsAmountInr: 1200,
        offerItemsAmountInr: 0,
        originalAmountInr: 1200,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        source: "manual_lookup",
        idempotencyKey: `idem-b2-${suffix}`,
      }),
    })
    assert.equal(bill2.status, 201)
    const bill2Data = bill2.json as {
      currentStamps: number
      stampsPerCard: number
    }
    assert.equal(bill2Data.currentStamps, 5)

    // Bill #3: 5 + min(2, 6-5) = 6 / 6 (card completed!)
    const bill3 = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: createdCustomerId,
        manualBillNumber: `ST-B3-${suffix}`,
        regularItemsAmountInr: 1200,
        offerItemsAmountInr: 0,
        originalAmountInr: 1200,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        source: "manual_lookup",
        idempotencyKey: `idem-b3-${suffix}`,
      }),
    })
    assert.equal(bill3.status, 201)
    const bill3Data = bill3.json as {
      currentStamps: number
      stampsPerCard: number
      rewardJustCompleted: boolean
      isEligibleForNinthReward: boolean
    }
    assert.equal(bill3Data.currentStamps, 6)
    assert.equal(bill3Data.stampsPerCard, 6)
    assert.equal(bill3Data.rewardJustCompleted, true)
    assert.equal(bill3Data.isEligibleForNinthReward, true)
    console.log(
      "  ✓ Bill #3 completed 6-badge card cleanly (5 -> 6/6, reward unlocked)"
    )

    // 9. Restore original settings and verify historical earned badges & bills remained intact
    const restoreRes = await apiRequest(adminJar, "/api/store/settings", {
      method: "PATCH",
      body: JSON.stringify({
        storeTitle: originalSettings.storeTitle,
        location: originalSettings.location,
        hours: originalSettings.hours,
        supportPhone: originalSettings.supportPhone,
        supportEmail: originalSettings.supportEmail,
        stampsPerPurchase: originalSettings.stampsPerPurchase,
        stampsPerCard: originalSettings.stampsPerCard,
        completionRewardTitle: originalSettings.completionRewardTitle,
        duplicateStampCooldownSeconds:
          originalSettings.duplicateStampCooldownSeconds,
      }),
    })
    assert.equal(restoreRes.status, 200)

    const walletRestored = await apiRequest(customerJar, "/api/customer/wallet")
    const wRestored = walletRestored.json as {
      loyaltyCard: { stampsRequired: number; stampsCollected: number }
    }
    assert.equal(
      wRestored.loyaltyCard.stampsRequired,
      originalSettings.stampsPerCard
    )
    assert.equal(
      wRestored.loyaltyCard.stampsCollected,
      6,
      "Historical 6 earned badges must remain intact after restoring stampsPerCard=8"
    )
    console.log(
      "  ✓ Historical earned badges & bills remained immutable after restoring original settings"
    )

    console.log("\n✅ All Store Configuration Synchronization checks passed!\n")
  } finally {
    // Always restore original store_settings directly in DB as a safety net
    await db
      .update(storeSettings)
      .set({
        storeTitle: originalSettings.storeTitle,
        location: originalSettings.location,
        hours: originalSettings.hours,
        supportPhone: originalSettings.supportPhone,
        supportEmail: originalSettings.supportEmail,
        stampsPerPurchase: originalSettings.stampsPerPurchase,
        stampsPerCard: originalSettings.stampsPerCard,
        completionRewardTitle: originalSettings.completionRewardTitle,
        duplicateStampCooldownSeconds:
          originalSettings.duplicateStampCooldownSeconds,
        updatedAt: new Date(),
      })
      .where(eq(storeSettings.storeKey, "vastra_flagship"))

    if (createdCustomerIds.length > 0) {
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
    console.log(
      "  🧹 Cleaned up ephemeral test records and restored original store_settings."
    )
  }
}

main().catch((err) => {
  console.error(
    "\n❌ Store Configuration Synchronization verification failed:\n",
    err
  )
  process.exit(1)
})
