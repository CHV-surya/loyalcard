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
    `\n🔍 Verifying First Purchase Bill Integration with Customer Approval against ${BASE_URL}...\n`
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

    // Helper to register a pending customer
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

    // 1. Register pending customers A, B (for race/reuse test), and C (for rejection)
    const custA = await registerPendingCustomer("A", `9871${suffix}`)
    const custB = await registerPendingCustomer("B", `9872${suffix}`)
    const custC = await registerPendingCustomer("C", `9873${suffix}`)

    const listPending = await apiRequest(adminJar, "/api/admin/registrations")
    assert.equal(listPending.status, 200)
    const pendingIds = (
      listPending.json as { requests: { id: string; approvalStatus: string }[] }
    ).requests
      .filter((r) => r.approvalStatus === "PENDING_APPROVAL")
      .map((r) => r.id)
    assert.ok(
      pendingIds.includes(custA.profile.id) &&
        pendingIds.includes(custB.profile.id),
      "1. Pending registrations should include newly registered customers"
    )
    console.log("  ✓ 1. New customer registrations appear under Pending Registrations")

    // 2. Admin cannot approve without entering a bill number
    const noBillApprove = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custA.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert.equal(noBillApprove.status, 400)
    assert.equal(
      (noBillApprove.json as { code?: string }).code,
      "INVALID_BILL_NUMBER"
    )
    console.log("  ✓ 2. Approve without bill number rejected (400 INVALID_BILL_NUMBER)")

    // 3. Invalid / non-existent bill number is rejected (validate-bill + approve)
    const invalidVal = await apiRequest(
      adminJar,
      `/api/admin/registrations/validate-bill?billNumber=NONEXISTENT-${suffix}&customerId=${custA.profile.id}`
    )
    assert.equal(invalidVal.status, 404)
    assert.equal((invalidVal.json as { error?: string }).error, "Bill number not found.")

    const invalidApprove = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custA.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: `NONEXISTENT-${suffix}`,
        }),
      }
    )
    assert.equal(invalidApprove.status, 404)
    console.log("  ✓ 3. Non-existent bill number rejected on both validate-bill & approve (404)")

    // Seed ineligible bills: exchange bill & below-threshold bill
    const exchangeBillNum = `EXCH-${suffix}`
    const lowBillNum = `LOW-${suffix}`
    const validFirstBillNum = `INV-FP-${suffix}`
    const raceBillNum = `INV-RACE-${suffix}`
    const actualPurchaseDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) // 3 days ago!

    const insertedBills = await db
      .insert(storeBills)
      .values([
        {
          billCode: `BILL-EX-${suffix}`,
          manualBillNumber: exchangeBillNum,
          manualBillNumberNormalized: exchangeBillNum.toUpperCase(),
          customerId: null,
          membershipId: null,
          membershipCodeSnapshot: "WALKIN",
          customerNameSnapshot: "Walk-in Exchange",
          membershipTierSnapshot: "silver",
          qualifyingThresholdSnapshotInr: "1000.00",
          originalAmountInr: "2000.00",
          regularItemsAmountInr: "2000.00",
          offerItemsAmountInr: "0.00",
          manharOfferDiscountInr: "0.00",
          offerItemDiscountInr: "0.00",
          discountAmountInr: "0.00",
          finalPayableAmountInr: "2000.00",
          isExchangePurchase: true,
          badgeEarned: false,
          staffNameSnapshot: `FirstBill Admin ${suffix}`,
          staffRoleSnapshot: "admin",
          billedAt: actualPurchaseDate,
        },
        {
          billCode: `BILL-LO-${suffix}`,
          manualBillNumber: lowBillNum,
          manualBillNumberNormalized: lowBillNum.toUpperCase(),
          customerId: null,
          membershipId: null,
          membershipCodeSnapshot: "WALKIN",
          customerNameSnapshot: "Walk-in Low",
          membershipTierSnapshot: "silver",
          qualifyingThresholdSnapshotInr: "1000.00",
          originalAmountInr: "850.00",
          regularItemsAmountInr: "850.00",
          offerItemsAmountInr: "0.00",
          manharOfferDiscountInr: "0.00",
          offerItemDiscountInr: "0.00",
          discountAmountInr: "0.00",
          finalPayableAmountInr: "850.00",
          isExchangePurchase: false,
          badgeEarned: false,
          staffNameSnapshot: `FirstBill Admin ${suffix}`,
          staffRoleSnapshot: "admin",
          billedAt: actualPurchaseDate,
        },
        {
          billCode: `BILL-FP-${suffix}`,
          manualBillNumber: validFirstBillNum,
          manualBillNumberNormalized: validFirstBillNum.toUpperCase(),
          customerId: null,
          membershipId: null,
          membershipCodeSnapshot: "WALKIN",
          customerNameSnapshot: "Walk-in First Purchase",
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
          itemDescription: "Banarasi Silk Kurta & Offer Stole",
          isExchangePurchase: false,
          badgeEarned: false,
          staffNameSnapshot: `FirstBill Admin ${suffix}`,
          staffRoleSnapshot: "admin",
          billedAt: actualPurchaseDate,
        },
        {
          billCode: `BILL-RC-${suffix}`,
          manualBillNumber: raceBillNum,
          manualBillNumberNormalized: raceBillNum.toUpperCase(),
          customerId: null,
          membershipId: null,
          membershipCodeSnapshot: "WALKIN",
          customerNameSnapshot: "Walk-in Race",
          membershipTierSnapshot: "silver",
          qualifyingThresholdSnapshotInr: "1000.00",
          originalAmountInr: "1600.00",
          regularItemsAmountInr: "1600.00",
          offerItemsAmountInr: "0.00",
          manharOfferDiscountInr: "100.00",
          offerItemDiscountInr: "0.00",
          manharBaseDiscountInr: "100.00",
          manharMemberDiscountInr: "0.00",
          discountAmountInr: "100.00",
          finalPayableAmountInr: "1500.00",
          isExchangePurchase: false,
          badgeEarned: false,
          staffNameSnapshot: `FirstBill Admin ${suffix}`,
          staffRoleSnapshot: "admin",
          billedAt: actualPurchaseDate,
        },
      ])
      .returning()

    for (const b of insertedBills) createdBillIds.push(b.id)
    const validBillRow = insertedBills.find(
      (b) => b.manualBillNumber === validFirstBillNum
    )!

    // Check ineligible bills rejected
    const exchVal = await apiRequest(
      adminJar,
      `/api/admin/registrations/validate-bill?billNumber=${exchangeBillNum}`
    )
    assert.equal(exchVal.status, 400)
    assert.equal((exchVal.json as { code?: string }).code, "BILL_NOT_ELIGIBLE")

    const lowVal = await apiRequest(
      adminJar,
      `/api/admin/registrations/validate-bill?billNumber=${lowBillNum}`
    )
    assert.equal(lowVal.status, 400)
    assert.equal((lowVal.json as { code?: string }).code, "BILL_NOT_ELIGIBLE")
    console.log("  ✓ 4a. Ineligible bills (exchange / below ₹1,000) rejected (400 BILL_NOT_ELIGIBLE)")

    // 4. Existing valid bill number is found and its details are displayed
    const validVal = await apiRequest(
      adminJar,
      `/api/admin/registrations/validate-bill?billNumber=${validFirstBillNum.toLowerCase()}&customerId=${custA.profile.id}`
    )
    assert.equal(validVal.status, 200)
    const preview = (
      validVal.json as {
        valid: boolean
        bill: {
          billId: string
          displayBillNumber: string
          regularItemsAmountInr: number
          offerItemsAmountInr: number
          manharOfferDiscountInr: number
          offerItemDiscountInr: number
          totalBillInr: number
          totalSavedInr: number
          finalPayableAmountInr: number
        }
      }
    ).bill
    assert.equal(preview.billId, validBillRow.id)
    assert.equal(preview.displayBillNumber, validFirstBillNum)
    assert.equal(preview.regularItemsAmountInr, 2500)
    assert.equal(preview.offerItemsAmountInr, 1000)
    assert.equal(preview.manharOfferDiscountInr, 250)
    assert.equal(preview.offerItemDiscountInr, 150)
    assert.equal(preview.totalBillInr, 3500)
    assert.equal(preview.totalSavedInr, 400)
    assert.equal(preview.finalPayableAmountInr, 3100)
    console.log("  ✓ 4b. Existing valid bill found & exact details returned for Admin preview")

    // 5. Approve Customer A with validFirstBillNum
    const approveA = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custA.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: validFirstBillNum,
        }),
      }
    )
    assert.equal(
      approveA.status,
      200,
      `Approve A failed: ${JSON.stringify(approveA.json)}`
    )

    // Verify existing bill was linked without modifying amounts/discounts/billedAt and NO duplicate bill created
    const custABills = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.customerId, custA.profile.id))
    assert.equal(custABills.length, 1, "Must NOT create a duplicate bill")
    assert.equal(custABills[0].id, validBillRow.id)
    assert.equal(Number(custABills[0].originalAmountInr), 3500)
    assert.equal(Number(custABills[0].discountAmountInr), 400)
    assert.equal(Number(custABills[0].finalPayableAmountInr), 3100)
    assert.equal(
      new Date(custABills[0].billedAt).getTime(),
      actualPurchaseDate.getTime(),
      "Original bill purchase date must not be modified"
    )
    console.log("  ✓ 5. Successful approval linked exact existing bill with zero duplicate/modified totals")

    // 6. Already-assigned bill cannot be reused for Customer B (validate-bill + approve)
    const reuseVal = await apiRequest(
      adminJar,
      `/api/admin/registrations/validate-bill?billNumber=${validFirstBillNum}&customerId=${custB.profile.id}`
    )
    assert.equal(reuseVal.status, 409)
    assert.equal(
      (reuseVal.json as { error?: string }).error,
      "This bill is already linked to another customer."
    )

    const reuseApprove = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custB.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: validFirstBillNum,
        }),
      }
    )
    assert.equal(reuseApprove.status, 409)
    assert.equal(
      (reuseApprove.json as { code?: string }).code,
      "BILL_ALREADY_LINKED"
    )
    console.log("  ✓ 6. Already-assigned bill blocked for another customer (409 BILL_ALREADY_LINKED)")

    // 7. Customer A's wallet shows 1st badge with actual bill summary & 1-yr expiry from actual purchase date
    const walletA = await apiRequest(custA.jar, "/api/customer/wallet")
    assert.equal(walletA.status, 200)
    const wData = walletA.json as {
      loyaltyCard: {
        stampsCollected: number
        stamps: {
          position: number
          earned: boolean
          earnedDateIso?: string
          expiryDateIso?: string
          invoiceNumber?: string
          billSummary?: {
            billCode: string
            totalBillInr: number
            totalSavedInr: number
            finalPayableAmountInr: number
            regularItemsAmountInr: number
            offerItemsAmountInr: number
            manharOfferDiscountInr: number
            offerItemDiscountInr: number
          } | null
        }[]
      }
    }
    assert.equal(wData.loyaltyCard.stampsCollected, 1)
    const firstBadge = wData.loyaltyCard.stamps[0]
    assert.equal(firstBadge.earned, true)
    assert.equal(firstBadge.invoiceNumber, validFirstBillNum)
    const expectedPurchaseDateIso = toStoreCalendarDateIso(
      actualPurchaseDate,
      DEFAULT_STORE_TIMEZONE
    )
    assert.equal(firstBadge.earnedDateIso, expectedPurchaseDateIso)
    assert.equal(
      firstBadge.expiryDateIso,
      addCalendarYearsIso(expectedPurchaseDateIso)
    )
    assert.ok(firstBadge.billSummary, "First badge must display actual bill summary")
    assert.equal(firstBadge.billSummary.billCode, validFirstBillNum)
    assert.equal(firstBadge.billSummary.totalBillInr, 3500)
    assert.equal(firstBadge.billSummary.regularItemsAmountInr, 2500)
    assert.equal(firstBadge.billSummary.offerItemsAmountInr, 1000)
    assert.equal(firstBadge.billSummary.manharOfferDiscountInr, 250)
    assert.equal(firstBadge.billSummary.offerItemDiscountInr, 150)
    assert.equal(firstBadge.billSummary.totalSavedInr, 400)
    assert.equal(firstBadge.billSummary.finalPayableAmountInr, 3100)
    console.log("  ✓ 7. First badge displays actual bill summary & 1-yr expiry from actual purchase date")

    // 8. Repeated approval request for Customer A does not create duplicate badges
    const repeatApprove = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custA.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: validFirstBillNum,
        }),
      }
    )
    assert.equal(repeatApprove.status, 409)
    const custAStampsAfterRepeat = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custA.profile.id))
    assert.equal(custAStampsAfterRepeat.length, 1)
    console.log("  ✓ 8. Repeated approval blocked (409) with zero duplicate badges")

    // 9. Next eligible QR Scan & Stamp purchase awards the 2nd badge
    const secondBill = await apiRequest(adminJar, "/api/admin/billing", {
      method: "POST",
      body: JSON.stringify({
        customerId: custA.profile.id,
        manualBillNumber: `INV-2ND-${suffix}`,
        regularItemsAmountInr: 1400,
        offerItemsAmountInr: 0,
        originalAmountInr: 1400,
        manharOfferDiscountInr: 100,
        offerItemDiscountInr: 0,
        source: "qr_scan",
        idempotencyKey: `idem-2nd-${suffix}`,
      }),
    })
    assert.equal(
      secondBill.status,
      201,
      `2nd purchase bill failed: ${JSON.stringify(secondBill.json)}`
    )
    const secondBillData = secondBill.json as {
      badgeEarned: boolean
      currentStamps: number
    }
    assert.equal(secondBillData.badgeEarned, true)
    assert.equal(secondBillData.currentStamps, 2)
    console.log("  ✓ 9. Next eligible QR purchase awarded 2nd badge (1 -> 2/8)")

    // 10. Concurrent approval race test: Customer B and another pending customer D both try to claim raceBillNum
    const custD = await registerPendingCustomer("D", `9874${suffix}`)
    const [race1, race2] = await Promise.all([
      apiRequest(adminJar, `/api/admin/registrations/${custB.profile.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: raceBillNum,
        }),
      }),
      apiRequest(adminJar, `/api/admin/registrations/${custD.profile.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: raceBillNum,
        }),
      }),
    ])
    const statuses = [race1.status, race2.status].sort()
    assert.deepEqual(
      statuses,
      [200, 409],
      `Concurrent race must allow exactly ONE approval (200) and block the other (409), got ${JSON.stringify(statuses)}`
    )
    console.log("  ✓ 10. Concurrent approvals for same bill serialized atomically (1x 200, 1x 409)")

    // 11. Reject Customer C -> receives 0 badges & stays blocked
    const rejectC = await apiRequest(
      adminJar,
      `/api/admin/registrations/${custC.profile.id}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          decision: "reject",
          rejectionReason: "Could not verify store receipt",
        }),
      }
    )
    assert.equal(rejectC.status, 200)
    const custCStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custC.profile.id))
    assert.equal(custCStamps.length, 0)
    const custCWallet = await apiRequest(custC.jar, "/api/customer/wallet")
    assert.equal(custCWallet.status, 403)
    console.log("  ✓ 11. Rejected registration receives 0 badges and remains blocked (403)")

    console.log(
      "\n✅ All First Purchase Bill Integration with Customer Approval checks passed!\n"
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
    "\n❌ First Purchase Bill Approval verification failed:\n",
    err
  )
  process.exit(1)
})
