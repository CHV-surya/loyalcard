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
  users,
} from "./schema"
import {
  addCalendarYearsIso,
  toStoreCalendarDateIso,
} from "../lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "../lib/manhar-benefits"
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
    `\n🔍 Verifying First Purchase Bill Number & Registration Approval (Scenario A + Scenario B) against ${BASE_URL}...\n`
  )
  const db = getDb()
  const { auth } = await import("../lib/auth")
  const { normalizePhone } = await import("../lib/server-auth-helpers")

  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `firstbill.admin.${suffix}@manharatelier.in`
  const adminPass = `FirstBillAdmin${suffix}!`
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdBillIds: string[] = []

  try {
    // 0. Provision ephemeral Admin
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
        name: `FirstBill Admin ${suffix}`,
        email: adminEmail,
        password: adminPass,
      },
    })
    assert.ok(adminSignup?.user?.id, "Failed to create ephemeral admin")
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
      phone: `+91 90011 ${suffix}`,
      joinedAt: new Date().toISOString().slice(0, 10),
      isActive: true,
    })

    const adminJar = new CookieJar()
    const adminLogin = await apiRequest(adminJar, "/api/auth/store/login", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, password: adminPass }),
    })
    assert.equal(adminLogin.status, 200, "Admin login failed")

    async function registerPendingCustomer(tag: string, phone: string) {
      const jar = new CookieJar()
      const res = await apiRequest(jar, "/api/auth/customer/signup", {
        method: "POST",
        body: JSON.stringify({
          fullName: `FirstBill Patron ${tag} ${suffix}`,
          phone,
          birthday: "1994-06-15",
          password: `Pass${suffix}!`,
        }),
      })
      assert.equal(
        res.status,
        201,
        `Signup ${tag} failed: ${JSON.stringify(res.json)}`
      )
      const [profile] = await db
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.phoneNormalized, normalizePhone(phone)))
        .limit(1)
      assert.ok(profile?.id, `Profile ${tag} not found`)
      createdCustomerIds.push(profile.id)
      if (profile.userId) createdUserIds.push(profile.userId)
      return { jar, profile }
    }

    const custExisting = await registerPendingCustomer("A", `9871${suffix}`)
    const custDeferred = await registerPendingCustomer("B", `9872${suffix}`)
    const custRace1 = await registerPendingCustomer("R1", `9873${suffix}`)
    const custRace2 = await registerPendingCustomer("R2", `9874${suffix}`)
    const custReject = await registerPendingCustomer("RJ", `9875${suffix}`)

    // 1. Approval with empty bill number is blocked (400 INVALID_BILL_NUMBER)
    const emptyBillRes = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custExisting.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ decision: "approve", manualBillNumber: "   " }),
      }
    )
    assert.equal(emptyBillRes.status, 400)
    assert.equal(
      (emptyBillRes.json as { code?: string }).code,
      "INVALID_BILL_NUMBER"
    )
    console.log("  ✓ 1. Approval with empty bill number blocked (400)")

    // 2. SCENARIO B: Approval with a valid NEW bill number succeeds even when NO billing transaction exists yet
    const deferredBillNum = `INV-DEFERRED-${suffix}`
    const approveDeferred = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custDeferred.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: deferredBillNum,
        }),
      }
    )
    assert.equal(
      approveDeferred.status,
      200,
      `Scenario B approval failed: ${JSON.stringify(approveDeferred.json)}`
    )

    // Verify NO fake store_bills row was created, 1st badge awarded with invoiceNumber, and wallet shows bill number
    const [deferredBillsBefore, deferredStampsBefore] = await Promise.all([
      db
        .select()
        .from(storeBills)
        .where(eq(storeBills.customerId, custDeferred.profile.id)),
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, custDeferred.profile.id)),
    ])
    assert.equal(
      deferredBillsBefore.length,
      0,
      "Scenario B must NOT create a fake store_bills row on approval"
    )
    assert.equal(deferredStampsBefore.length, 1)
    assert.equal(deferredStampsBefore[0].invoiceNumber, deferredBillNum)
    assert.equal(deferredStampsBefore[0].purchaseAmountInr, null)

    const walletDefBefore = await apiRequest(
      custDeferred.jar,
      "/api/customer/wallet"
    )
    assert.equal(walletDefBefore.status, 200)
    const defSlot1Before = (
      walletDefBefore.json as {
        loyaltyCard: {
          stampsCollected: number
          stamps: {
            earned: boolean
            invoiceNumber?: string
            billSummary?: unknown
          }[]
        }
      }
    ).loyaltyCard
    assert.equal(defSlot1Before.stampsCollected, 1)
    assert.equal(defSlot1Before.stamps[0].earned, true)
    assert.equal(defSlot1Before.stamps[0].invoiceNumber, deferredBillNum)
    assert.equal(
      defSlot1Before.stamps[0].billSummary,
      null,
      "Must not invent a fake billSummary before billing transaction exists"
    )
    const [deferredMembershipRow] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, custDeferred.profile.id))
      .limit(1)
    const validateAfterApprove = await apiRequest(
      adminJar,
      "/api/admin/stamps/validate",
      {
        method: "POST",
        body: JSON.stringify({
          payload: deferredMembershipRow.membershipCode,
          mode: "manual",
        }),
      }
    )
    assert.equal(validateAfterApprove.status, 200)
    const valAfterData = validateAfterApprove.json as {
      isFirstSilverPurchaseDiscountExcluded?: boolean
      customer: { currentStamps: number }
    }
    assert.equal(
      valAfterData.isFirstSilverPurchaseDiscountExcluded,
      undefined,
      "Validate API must not return first-purchase 0% discount flag"
    )
    assert.equal(valAfterData.customer.currentStamps, 1)

    console.log(
      "  ✓ 2. Scenario B: Approved with new bill number (1/8 badge, no first-purchase 0% discount logic)"
    )

    // 3. Duplicate bill number rejected for another customer (both during approval and during billing)
    const dupDeferredApprove = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custRace1.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: deferredBillNum.toLowerCase(),
        }),
      }
    )
    assert.equal(dupDeferredApprove.status, 409)
    assert.equal(
      (dupDeferredApprove.json as { code?: string }).code,
      "BILL_ALREADY_LINKED"
    )
    console.log(
      "  ✓ 3. Duplicate pending first-purchase bill number rejected for another customer (409)"
    )

    // 4. SCENARIO B LATER BILLING: When actual bill with deferredBillNum is later entered for custDeferred,
    //    it automatically links to Badge #1 ONCE without issuing a duplicate 2nd badge!
    const laterFirstBill = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custDeferred.profile.id,
        manualBillNumber: deferredBillNum,
        regularItemsAmountInr: 2400,
        offerItemsAmountInr: 600,
        originalAmountInr: 3000,
        manharOfferDiscountInr: 200,
        offerItemDiscountInr: 100,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-deferred-first-${suffix}`,
      }),
    })
    assert.equal(
      laterFirstBill.status,
      201,
      `Later first-purchase bill failed: ${JSON.stringify(laterFirstBill.json)}`
    )
    const laterBillData = laterFirstBill.json as {
      currentStamps: number
      badgeEarned: boolean
      bill: { id: string }
    }
    assert.equal(
      laterBillData.currentStamps,
      1,
      "Linking deferred first-purchase bill must NOT issue a duplicate 2nd badge!"
    )

    const [deferredStampsAfter, deferredBillsAfter, deferredProfileAfter] =
      await Promise.all([
        db
          .select()
          .from(stampTransactions)
          .where(eq(stampTransactions.customerId, custDeferred.profile.id)),
        db
          .select()
          .from(storeBills)
          .where(eq(storeBills.customerId, custDeferred.profile.id)),
        db
          .select()
          .from(customerProfiles)
          .where(eq(customerProfiles.id, custDeferred.profile.id)),
      ])
    assert.equal(deferredStampsAfter.length, 1, "Still exactly 1 first badge")
    assert.equal(deferredBillsAfter.length, 1, "Exactly 1 store_bills row")
    assert.equal(
      deferredBillsAfter[0].stampTransactionId,
      deferredStampsAfter[0].id
    )
    assert.equal(
      deferredProfileAfter[0].firstPurchaseBillId,
      deferredBillsAfter[0].id
    )

    // Wallet Badge #1 now automatically displays the full actual bill summary!
    const walletDefAfter = await apiRequest(
      custDeferred.jar,
      "/api/customer/wallet"
    )
    const defSlot1After = (
      walletDefAfter.json as {
        loyaltyCard: {
          stampsCollected: number
          stamps: {
            billSummary?: {
              billCode: string
              totalBillInr: number
              finalPayableAmountInr: number
            } | null
          }[]
        }
      }
    ).loyaltyCard
    assert.equal(defSlot1After.stampsCollected, 1)
    assert.equal(defSlot1After.stamps[0].billSummary?.billCode, deferredBillNum)
    assert.equal(defSlot1After.stamps[0].billSummary?.totalBillInr, 3000)
    assert.equal(
      defSlot1After.stamps[0].billSummary?.finalPayableAmountInr,
      2600
    )

    // Trying to submit the same bill number again is blocked as duplicate
    const dupBillRetry = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custDeferred.profile.id,
        manualBillNumber: deferredBillNum,
        regularItemsAmountInr: 2400,
        offerItemsAmountInr: 600,
        originalAmountInr: 3000,
        manharOfferDiscountInr: 200,
        offerItemDiscountInr: 100,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-deferred-dup-${suffix}`,
      }),
    })
    assert.equal(dupBillRetry.status, 409)
    console.log(
      "  ✓ 4. Scenario B later billing auto-linked to Badge #1 ONCE with real summary & zero duplicate badge"
    )

    // Next eligible QR scan with a NEW bill number (2nd purchase) awards Badge #2 (1 -> 2/8)
    // AND applies normal Silver 50% membership discount (50% of ₹450 MANHAR Discount = ₹225; Offer Discount ₹200 excluded!)
    const secondPurchaseDef = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custDeferred.profile.id,
        manualBillNumber: `INV-DEF-2ND-${suffix}`,
        regularItemsAmountInr: 2000,
        offerItemsAmountInr: 1000,
        originalAmountInr: 3000,
        manharOfferDiscountInr: 450,
        offerItemDiscountInr: 200,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-def-2nd-${suffix}`,
      }),
    })
    assert.equal(secondPurchaseDef.status, 201)
    const secondPurchaseData = secondPurchaseDef.json as {
      currentStamps: number
      bill: {
        manharMemberDiscountInr: number
        totalSavedInr: number
        finalPayableAmountInr: number
      }
    }
    assert.equal(secondPurchaseData.currentStamps, 2)
    assert.equal(
      secondPurchaseData.bill.manharMemberDiscountInr,
      225,
      "2nd purchase must apply 50% Silver discount on ₹450 MANHAR Discount (= ₹225), excluding Offer Discount"
    )
    assert.equal(secondPurchaseData.bill.totalSavedInr, 875) // 450 + 200 + 225
    assert.equal(secondPurchaseData.bill.finalPayableAmountInr, 2125)

    // Exchange purchase must NOT advance badge progress (stays 2/8)
    const exchangePurchase = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custDeferred.profile.id,
        manualBillNumber: `INV-DEF-EXCH-${suffix}`,
        regularItemsAmountInr: 1500,
        offerItemsAmountInr: 0,
        originalAmountInr: 1500,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        isExchangePurchase: true,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
        idempotencyKey: `idem-def-exch-${suffix}`,
      }),
    })
    assert.equal(exchangePurchase.status, 201)
    assert.equal(
      (exchangePurchase.json as { currentStamps: number; badgeEarned: boolean })
        .currentStamps,
      2
    )
    assert.equal(
      (exchangePurchase.json as { badgeEarned: boolean }).badgeEarned,
      false
    )

    // Purchases 3..8 award badges 3/8 -> 8/8 sequentially with 50% Silver discount
    for (let nextBadge = 3; nextBadge <= 8; nextBadge += 1) {
      const seqRes = await apiRequest(adminJar, "/api/admin/billing", {
        method: "POST",
        body: JSON.stringify({
          customerId: custDeferred.profile.id,
          manualBillNumber: `INV-DEF-${nextBadge}-${suffix}`,
          regularItemsAmountInr: 1500,
          offerItemsAmountInr: 0,
          originalAmountInr: 1500,
          manharOfferDiscountInr: 100,
          offerItemDiscountInr: 0,
          source: "qr_scan",
          bypassDuplicateCooldown: true,
          idempotencyKey: `idem-def-${nextBadge}-${suffix}`,
        }),
      })
      assert.equal(seqRes.status, 201)
      const seqData = seqRes.json as {
        currentStamps: number
        isEligibleForNinthReward: boolean
        bill: { manharMemberDiscountInr: number }
      }
      assert.equal(seqData.currentStamps, nextBadge)
      assert.equal(seqData.bill.manharMemberDiscountInr, 50)
      if (nextBadge === 8) {
        assert.equal(seqData.isEligibleForNinthReward, true)
      }
    }
    console.log(
      "  ✓ 5. 2nd purchase applied 50% Silver discount (₹225 on ₹450) & awarded Badge #2; exchange excluded; purchases 3..8 reached 8/8"
    )

    // 6. SCENARIO A: Approval with an EXISTING unassigned bill links that exact transaction
    const existingBillNum = `INV-EXIST-${suffix}`
    const actualPurchaseDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    const [seededExistingBill] = await db
      .insert(storeBills)
      .values({
        billCode: `BILL-EX-${suffix}`,
        manualBillNumber: existingBillNum,
        manualBillNumberNormalized: existingBillNum.toUpperCase(),
        customerId: null,
        membershipId: null,
        membershipCodeSnapshot: "WALKIN",
        customerNameSnapshot: "Walk-in Existing",
        membershipTierSnapshot: "silver",
        qualifyingThresholdSnapshotInr: "1000.00",
        originalAmountInr: "3500.00",
        regularItemsAmountInr: "2500.00",
        offerItemsAmountInr: "1000.00",
        manharOfferDiscountInr: "250.00",
        offerItemDiscountInr: "150.00",
        manharBaseDiscountInr: "250.00",
        manharMemberDiscountInr: "0.00",
        discountAmountInr: "400.00",
        finalPayableAmountInr: "3100.00",
        itemDescription: "Banarasi Silk Kurta",
        isExchangePurchase: false,
        badgeEarned: false,
        staffNameSnapshot: `FirstBill Admin ${suffix}`,
        staffRoleSnapshot: "admin",
        billedAt: actualPurchaseDate,
      })
      .returning()
    createdBillIds.push(seededExistingBill.id)

    const approveExisting = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custExisting.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: existingBillNum,
        }),
      }
    )
    assert.equal(approveExisting.status, 200)

    const walletEx = await apiRequest(custExisting.jar, "/api/customer/wallet")
    const exSlot1 = (
      walletEx.json as {
        loyaltyCard: {
          stampsCollected: number
          stamps: {
            earnedDateIso?: string
            expiryDateIso?: string
            billSummary?: { billCode: string; totalBillInr: number } | null
          }[]
        }
      }
    ).loyaltyCard
    const expectedDateIso = toStoreCalendarDateIso(
      actualPurchaseDate,
      DEFAULT_STORE_TIMEZONE
    )
    assert.equal(exSlot1.stampsCollected, 1)
    assert.equal(exSlot1.stamps[0].earnedDateIso, expectedDateIso)
    assert.equal(
      exSlot1.stamps[0].expiryDateIso,
      addCalendarYearsIso(expectedDateIso)
    )
    assert.equal(exSlot1.stamps[0].billSummary?.billCode, existingBillNum)
    assert.equal(exSlot1.stamps[0].billSummary?.totalBillInr, 3500)
    console.log(
      "  ✓ 6. Scenario A: Approved with existing unassigned bill -> linked exact bill & purchase date"
    )

    // 7. Concurrent race with same NEW bill number -> exactly one 200, one 409!
    const raceBillNum = `INV-NEW-RACE-${suffix}`
    const [r1, r2] = await Promise.all([
      apiRequest(adminJar, `/api/admin/registrations/${custRace1.profile.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: raceBillNum,
        }),
      }),
      apiRequest(adminJar, `/api/admin/registrations/${custRace2.profile.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: raceBillNum,
        }),
      }),
    ])
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409])
    console.log(
      "  ✓ 7. Concurrent approvals with same new bill number serialized safely (1x 200, 1x 409)"
    )

    // 8. Rejected registration receives 0 badges & stays blocked
    const rejectRes = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custReject.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "reject",
          rejectionReason: "Unverified registration",
        }),
      }
    )
    assert.equal(rejectRes.status, 200)
    const rejStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custReject.profile.id))
    assert.equal(rejStamps.length, 0)
    console.log("  ✓ 8. Rejected registration receives 0 badges & stays blocked")

    console.log(
      "\n✅ All First Purchase Bill Number & Registration Approval checks passed!\n"
    )
  } finally {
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
    if (createdBillIds.length > 0) {
      await db
        .delete(storeBills)
        .where(inArray(storeBills.id, createdBillIds))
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
    console.log("  🧹 Cleaned up ephemeral First Purchase Approval test records.")
  }
}

main().catch((err) => {
  console.error(
    "\n❌ First Purchase Bill Number & Approval verification failed:\n",
    err
  )
  process.exit(1)
})
