import fs from "node:fs"
import path from "node:path"
import { config } from "dotenv"
import { eq, inArray } from "drizzle-orm"

config({ path: ".env.local" })
config({ path: ".env" })

const BASE_URL = process.env.VASTRA_TEST_BASE_URL || "http://localhost:3000"

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`)
  }
}

function extractCookie(res: Response): string {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : []
  return list
    .map((line) => line.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ")
}

async function main() {
  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `bexp.admin.${suffix}@manharatelier.in`
  const staffEmail = `bexp.staff.${suffix}@manharatelier.in`
  const strongPass = "ManharBexp99!"

  const {
    addCalendarYearsIso,
    computeBadgeExpiryDateIso,
    evaluateBadgeExpiry,
    partitionCurrentCycleBadges,
  } = await import("../lib/badge-expiry")

  const { getDb, closeDbPool } = await import("./client")
  const {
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
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  async function cleanup() {
    console.log("\nCleaning up Badge Expiry test records from Neon PostgreSQL...")
    if (createdCustomerIds.length > 0) {
      await db
        .delete(storeBills)
        .where(inArray(storeBills.customerId, createdCustomerIds))
      await db
        .delete(membershipTierAssignments)
        .where(inArray(membershipTierAssignments.customerId, createdCustomerIds))
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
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
      await db
        .delete(staffProfiles)
        .where(inArray(staffProfiles.userId, createdUserIds))
      await db
        .delete(sessions)
        .where(inArray(sessions.userId, createdUserIds))
      await db
        .delete(accounts)
        .where(inArray(accounts.userId, createdUserIds))
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDbPool()
    console.log("Cleanup complete.")
  }

  try {
    console.log(
      `Running Individual Badge Expiry & Bill Summary verification against ${BASE_URL}...\n`
    )

    // =========================================================================
    // 1. Static UI Source Checks (Boutique Visit Summary removed; 10 Bill Fields present)
    // =========================================================================
    const cardPageSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/customer/(app)/card/page.tsx"),
      "utf8"
    )
    assert(
      !cardPageSrc.includes("Boutique Visit Summary") &&
        cardPageSrc.includes("BadgeBillSummaryCard"),
      "Boutique Visit Summary must be removed and replaced with BadgeBillSummaryCard"
    )
    const billSummarySrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/shared/badge-bill-summary-card.tsx"
      ),
      "utf8"
    )
    for (const label of [
      "Bill Number",
      "Purchase Date",
      "Regular Items Amount",
      "MANHAR Discount",
      "Offer Items Amount",
      "Offer Discount",
      "Membership Discount",
      "Total Bill",
      "Total Saved",
      "Final Payable Amount",
    ]) {
      assert(
        billSummarySrc.includes(label),
        `BadgeBillSummaryCard missing required field: ${label}`
      )
    }
    console.log(
      "1. [PASS] Boutique Visit Summary removed & all 10 required Bill Summary fields verified"
    )

    // =========================================================================
    // 2. Pure 1-Calendar-Year Expiry Unit Tests (Asia/Kolkata, Month-End, Leap-Year, Year-End)
    // =========================================================================
    // Example: Earned 15 Dec 2026 -> Expires 15 Dec 2027
    assert(
      addCalendarYearsIso("2026-12-15") === "2027-12-15",
      "15 Dec 2026 + 1 year must be 15 Dec 2027"
    )
    const earnedDec15 = new Date("2026-12-15T14:00:00+05:30")
    assert(
      computeBadgeExpiryDateIso(earnedDec15) === "2027-12-15",
      "computeBadgeExpiryDateIso mismatch for 15 Dec 2026"
    )
    const evToday = evaluateBadgeExpiry({
      issuedAt: earnedDec15,
      now: new Date("2026-12-15T20:00:00+05:30"),
    })
    const evDayBefore = evaluateBadgeExpiry({
      issuedAt: earnedDec15,
      now: new Date("2027-12-14T23:55:00+05:30"),
    })
    const evOnExpiry = evaluateBadgeExpiry({
      issuedAt: earnedDec15,
      now: new Date("2027-12-15T23:55:00+05:30"),
    })
    const evAfterExpiry = evaluateBadgeExpiry({
      issuedAt: earnedDec15,
      now: new Date("2027-12-16T00:05:00+05:30"),
    })
    assert(
      evToday.isActive &&
        evDayBefore.isActive &&
        evOnExpiry.isActive &&
        evAfterExpiry.isExpired &&
        evAfterExpiry.expiryDateIso === "2027-12-15",
      "1-year expiry boundary check failed for 15 Dec 2026 -> 15 Dec 2027"
    )

    // Month-end dates
    assert(
      addCalendarYearsIso("2026-01-31") === "2027-01-31" &&
        addCalendarYearsIso("2026-03-31") === "2027-03-31" &&
        addCalendarYearsIso("2026-08-31") === "2027-08-31",
      "Month-end 1-year expiry calculation failed"
    )

    // Leap-year date: 29 Feb 2024 -> 28 Feb 2025
    assert(
      addCalendarYearsIso("2024-02-29") === "2025-02-28",
      "Leap-year 29 Feb 2024 + 1 year must clamp to 28 Feb 2025"
    )
    const leapActive = evaluateBadgeExpiry({
      issuedAt: new Date("2024-02-29T12:00:00+05:30"),
      now: new Date("2025-02-28T23:50:00+05:30"),
    })
    const leapExpired = evaluateBadgeExpiry({
      issuedAt: new Date("2024-02-29T12:00:00+05:30"),
      now: new Date("2025-03-01T00:05:00+05:30"),
    })
    assert(
      leapActive.isActive && leapExpired.isExpired,
      "Leap-year expiry boundary failed"
    )

    // Year-end transition: 31 Dec 2026 -> 31 Dec 2027
    assert(
      addCalendarYearsIso("2026-12-31") === "2027-12-31",
      "Year-end 31 Dec 2026 + 1 year must be 31 Dec 2027"
    )
    const yearEndActive = evaluateBadgeExpiry({
      issuedAt: new Date("2026-12-31T23:30:00+05:30"),
      now: new Date("2027-12-31T23:50:00+05:30"),
    })
    const yearEndExpired = evaluateBadgeExpiry({
      issuedAt: new Date("2026-12-31T23:30:00+05:30"),
      now: new Date("2028-01-01T00:05:00+05:30"),
    })
    assert(
      yearEndActive.isActive && yearEndExpired.isExpired,
      "Year-end expiry boundary failed"
    )

    // Individual expiry across 7 badges with different earning dates (7 -> 6 -> 5)
    const mock7 = [
      { id: "1", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2025-11-01T10:00:00+05:30" },
      { id: "2", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2025-12-01T10:00:00+05:30" },
      { id: "3", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2026-02-15T10:00:00+05:30" },
      { id: "4", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2026-05-15T10:00:00+05:30" },
      { id: "5", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2026-07-15T10:00:00+05:30" },
      { id: "6", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2026-09-15T10:00:00+05:30" },
      { id: "7", cycleNumber: 1, status: "completed", stampsIssued: 1, issuedAt: "2026-11-15T10:00:00+05:30" },
    ]
    const atNov10 = partitionCurrentCycleBadges({
      stamps: mock7,
      currentCycleNumber: 1,
      stampsPerCard: 8,
      now: new Date("2026-11-10T12:00:00+05:30"),
    })
    const atDec10 = partitionCurrentCycleBadges({
      stamps: mock7,
      currentCycleNumber: 1,
      stampsPerCard: 8,
      now: new Date("2026-12-10T12:00:00+05:30"),
    })
    assert(
      atNov10.activeCount === 6 &&
        atNov10.expiredCount === 1 &&
        atDec10.activeCount === 5 &&
        atDec10.expiredCount === 2,
      `Individual progressive expiry (7->6->5) failed: nov=${atNov10.activeCount}, dec=${atDec10.activeCount}`
    )
    console.log(
      "2. [PASS] 1-year calendar-date expiry (today, +1yr, month-end, leap-year, year-end, & 7->6->5 individual expiry) verified"
    )

    // =========================================================================
    // 3. Provision Admin, Staff, Customer A & Customer B in Neon
    // =========================================================================
    await db
      .insert(roles)
      .values([
        {
          code: "admin",
          name: "Store Administrator",
          description: "Full access",
          permissions: [...ROLE_PERMISSIONS.admin],
        },
        {
          code: "staff",
          name: "Store Staff",
          description: "Counter access",
          permissions: [...ROLE_PERMISSIONS.staff],
        },
      ])
      .onConflictDoNothing({ target: roles.code })

    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)
    const [staffRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "staff"))
      .limit(1)

    const ctx = await auth.$context
    const passwordHash = await ctx.password.hash(strongPass)
    const todayIso = new Date().toISOString().slice(0, 10)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "BExp Admin",
        fullName: "BExp Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "BA",
        isActive: true,
      })
      .returning()
    createdUserIds.push(adminUser.id)
    await db.insert(accounts).values({
      userId: adminUser.id,
      accountId: adminUser.id,
      providerId: "credential",
      password: passwordHash,
    })
    await db.insert(staffProfiles).values({
      userId: adminUser.id,
      roleId: adminRole.id,
      designation: "Owner",
      joinedAt: todayIso,
      isActive: true,
    })

    const [staffUser] = await db
      .insert(users)
      .values({
        name: "BExp Staff",
        fullName: "BExp Staff",
        email: staffEmail,
        emailVerified: true,
        role: "staff",
        accountType: "store_staff",
        avatarInitials: "BS",
        isActive: true,
      })
      .returning()
    createdUserIds.push(staffUser.id)
    await db.insert(accounts).values({
      userId: staffUser.id,
      accountId: staffUser.id,
      providerId: "credential",
      password: passwordHash,
    })
    await db.insert(staffProfiles).values({
      userId: staffUser.id,
      roleId: staffRole.id,
      designation: "Associate",
      joinedAt: todayIso,
      isActive: true,
    })

    const adminLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(adminLogin.status === 200, "Admin login failed")
    const adminHeaders = {
      "Content-Type": "application/json",
      Cookie: extractCookie(adminLogin),
      Origin: BASE_URL,
    }

    const staffLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    assert(staffLogin.status === 200, "Staff login failed")
    const staffHeaders = {
      "Content-Type": "application/json",
      Cookie: extractCookie(staffLogin),
      Origin: BASE_URL,
    }

    async function signupCustomer(name: string, phone: string, email: string) {
      const res = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName: name,
          phone: `+91 ${phone}`,
          birthday: "1996-06-15",
          password: strongPass,
        }),
      })
      assert(res.status === 201, `Signup failed for ${email}`)
      const cookie = extractCookie(res)
      const signupJson = await res.json()
      const custId = signupJson.customerProfile.id as string
      createdUserIds.push(signupJson.user.id as string)
      createdCustomerIds.push(custId)
      const firstBillNum = `BEXP-FIRST-${suffix}-${phone.slice(0, 4)}`
      await db.insert(storeBills).values({
        billCode: `BILL-BE-${suffix}-${phone.slice(0, 4)}`,
        manualBillNumber: firstBillNum,
        manualBillNumberNormalized: firstBillNum.toUpperCase(),
        customerId: null,
        membershipId: null,
        membershipCodeSnapshot: "WALKIN",
        customerNameSnapshot: name,
        membershipTierSnapshot: "silver",
        qualifyingThresholdSnapshotInr: "1000.00",
        originalAmountInr: "1500.00",
        regularItemsAmountInr: "1500.00",
        offerItemsAmountInr: "0.00",
        manharOfferDiscountInr: "0.00",
        offerItemDiscountInr: "0.00",
        discountAmountInr: "0.00",
        finalPayableAmountInr: "1500.00",
        isExchangePurchase: false,
        badgeEarned: false,
        staffNameSnapshot: "Badge Expiry Admin",
        staffRoleSnapshot: "admin",
        billedAt: new Date(Date.now() - 120_000),
      })
      const approveRes = await fetch(
        `${BASE_URL}/api/admin/registrations/${custId}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({
            decision: "approve",
            manualBillNumber: firstBillNum,
          }),
        }
      )
      assert(approveRes.status === 200, `Approve failed for ${name}`)
      const [mem] = await db
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, custId))
      return { id: custId, membershipCode: mem.membershipCode, cookie }
    }

    const custA = await signupCustomer(
      "Badge Expiry Patron A",
      `9821${suffix}`,
      `bexp.a.${suffix}@example.com`
    )
    const custB = await signupCustomer(
      "Badge Expiry Patron B",
      `9822${suffix}`,
      `bexp.b.${suffix}@example.com`
    )
    console.log("3. [PASS] Test Admin, Staff, Customer A, and Customer B provisioned")

    let bexpBillSeq = 0
    async function postBill(body: Record<string, unknown>) {
      bexpBillSeq += 1
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({
          manualBillNumber: `MNH-BEXP-${suffix}-${bexpBillSeq}`,
          ...body,
        }),
      })
      const data = await res.json()
      return { status: res.status, data }
    }

    // =========================================================================
    // 4. Customer A Starts With 1st Approval Badge; Earns Purchase Badges #2..7 (Bill A1 on Badge #2);
    //    Customer B Earns Bill B1 on Badge #2 (Anti-IDOR isolation check)
    // =========================================================================
    const billA1 = await postBill({
      customerId: custA.id,
      regularItemsAmountInr: 6000,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 900,
      bypassDuplicateCooldown: true,
    })
    assert(
      billA1.status === 201 &&
        billA1.data.badgeEarned === true &&
        billA1.data.currentStamps === 2,
      `Bill A1 failed: ${JSON.stringify(billA1)}`
    )
    const billA1Code = (billA1.data.bill.manualBillNumber ||
      billA1.data.bill.billCode) as string

    for (let i = 3; i <= 7; i += 1) {
      const b = await postBill({
        customerId: custA.id,
        regularItemsAmountInr: 1200 + i * 100,
        offerItemsAmountInr: 0,
        manharOfferDiscountInr: 100,
        bypassDuplicateCooldown: true,
      })
      assert(
        b.status === 201 &&
          b.data.badgeEarned === true &&
          b.data.currentStamps === i,
        `Bill A${i} failed: ${JSON.stringify(b)}`
      )
    }

    const billB1 = await postBill({
      customerId: custB.id,
      regularItemsAmountInr: 2500,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 0,
      bypassDuplicateCooldown: true,
    })
    assert(billB1.status === 201 && billB1.data.badgeEarned === true, "Bill B1 failed")
    const billB1Code = billB1.data.bill.billCode as string

    // Inspect Customer A wallet: Badge #1 is registration-approval (no fake bill), exact 10-field bill summary on Badge #2, no bill on unearned #8, zero leak of Cust B
    const walletA7 = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: custA.cookie },
      })
    ).json()
    const slot1 = walletA7.loyaltyCard.stamps[0]
    const slot2 = walletA7.loyaltyCard.stamps[1]
    const slot3 = walletA7.loyaltyCard.stamps[2]
    const slot8 = walletA7.loyaltyCard.stamps[7]
    assert(
      walletA7.loyaltyCard.stampsCollected === 7 &&
        walletA7.loyaltyCard.expiredStampsCount === 0 &&
        slot1.earned === true &&
        slot1.source === "REGISTRATION_APPROVAL" &&
        slot1.billSummary?.totalBillInr === 1500 &&
        slot2.earned === true &&
        slot2.isExpired === false &&
        slot2.earnedDateIso &&
        slot2.expiryDateIso === addCalendarYearsIso(slot2.earnedDateIso) &&
        slot2.billSummary?.billCode === billA1Code &&
        slot2.billSummary?.regularItemsAmountInr === 6000 &&
        slot2.billSummary?.manharOfferDiscountInr === 650 &&
        slot2.billSummary?.offerItemsAmountInr === 3000 &&
        slot2.billSummary?.offerItemDiscountInr === 900 &&
        slot2.billSummary?.membershipDiscountInr === 325 &&
        slot2.billSummary?.totalBillInr === 9000 &&
        slot2.billSummary?.totalSavedInr === 1875 &&
        slot2.billSummary?.finalPayableAmountInr === 7125 &&
        slot3.billSummary?.manharOfferDiscountInr === 100 &&
        slot3.billSummary?.membershipDiscountInr === 50 &&
        slot3.billSummary?.totalSavedInr === 150,
      `Active Badge #1/#2/#3 exact Bill Summary mismatch: ${JSON.stringify({ slot1, slot2, slot3 })}`
    )
    assert(
      slot8.earned === false && !slot8.billSummary,
      "Unearned Badge #8 must NOT expose any bill"
    )
    const walletAStr = JSON.stringify(walletA7)
    assert(
      !walletAStr.includes(billB1Code),
      "Anti-IDOR violation: Customer B bill appeared in Customer A wallet!"
    )
    console.log(
      "4. [PASS] Active badge click data (all 10 exact bill fields), unearned badge guard, & anti-IDOR isolation verified"
    )

    // =========================================================================
    // 5. Individual Expiry in Neon: Expire Badge #2 (billA1: 7 -> 6/8), then Badge #3 (6 -> 5/8)
    // =========================================================================
    const aStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custA.id))
    aStamps.sort(
      (x, y) => new Date(x.issuedAt).getTime() - new Date(y.issuedAt).getTime()
    )
    assert(aStamps.length === 7, `Expected 7 stamps for Cust A, got ${aStamps.length}`)

    // Expire Badge #2 (billA1, earned 14 months ago -> expired 2 months ago; remaining 6 stay active today)
    const fourteenMonthsAgo = new Date(Date.now() - 425 * 86_400_000)
    const badge1ExpiredIso = computeBadgeExpiryDateIso(fourteenMonthsAgo)
    await db
      .update(stampTransactions)
      .set({ issuedAt: fourteenMonthsAgo, expiryDate: badge1ExpiredIso })
      .where(eq(stampTransactions.id, aStamps[1].id))

    const walletA6 = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: custA.cookie },
      })
    ).json()
    assert(
      walletA6.loyaltyCard.stampsCollected === 6 &&
        walletA6.loyaltyCard.expiredStampsCount === 1 &&
        walletA6.loyaltyCard.expiredBadges.length === 1 &&
        walletA6.loyaltyCard.expiredBadges[0].isExpired === true &&
        walletA6.loyaltyCard.expiredBadges[0].billSummary?.billCode ===
          billA1Code &&
        walletA6.loyaltyCard.isEligibleForNinthReward === false,
      `After 1 badge expires, active progress must be 6/8 with historical bill accessible: ${JSON.stringify(walletA6.loyaltyCard)}`
    )

    // Verify Admin QR scan & Admin Customer Profile reflect 6/8 active + 1 expired + bill link
    const scanAt6 = await (
      await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({ payload: custA.membershipCode, mode: "manual" }),
      })
    ).json()
    assert(
      scanAt6.customer?.currentStamps === 6 &&
        scanAt6.customer?.expiredStampsCount === 1 &&
        scanAt6.isEligibleForNinthReward === false,
      `Admin QR scan at 6/8 mismatch: ${JSON.stringify(scanAt6)}`
    )
    const adminProfile6 = await (
      await fetch(`${BASE_URL}/api/admin/customers/${custA.id}`, {
        headers: adminHeaders,
      })
    ).json()
    const expiredHistoryRow = (
      adminProfile6.customer.stampHistory as Array<{
        id: string
        isExpired?: boolean
        expiryDateIso?: string
        billSummary?: { billCode: string } | null
      }>
    ).find((h) => h.id === aStamps[1].id)
    assert(
      adminProfile6.customer.currentStamps === 6 &&
        adminProfile6.customer.expiredStampsCount === 1 &&
        expiredHistoryRow?.isExpired === true &&
        expiredHistoryRow?.expiryDateIso === badge1ExpiredIso &&
        expiredHistoryRow?.billSummary?.billCode === billA1Code,
      `Admin customer profile badge expiry inspection mismatch: ${JSON.stringify(expiredHistoryRow)}`
    )

    // Expire Badge #3 as well -> active progress drops 6 -> 5/8 while remaining 5 stay active
    const thirteenMonthsAgo = new Date(Date.now() - 395 * 86_400_000)
    await db
      .update(stampTransactions)
      .set({
        issuedAt: thirteenMonthsAgo,
        expiryDate: computeBadgeExpiryDateIso(thirteenMonthsAgo),
      })
      .where(eq(stampTransactions.id, aStamps[2].id))

    const walletA5 = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: custA.cookie },
      })
    ).json()
    assert(
      walletA5.loyaltyCard.stampsCollected === 5 &&
        walletA5.loyaltyCard.expiredStampsCount === 2 &&
        walletA5.loyaltyCard.expiredBadges.length === 2,
      `After 2nd badge expires, active progress must be 5/8: ${JSON.stringify(walletA5.loyaltyCard)}`
    )
    console.log(
      "5. [PASS] Live Neon progressive expiry (7->6->5), expired historical bill inspection, & Admin Profile/QR sync verified"
    )

    // =========================================================================
    // 6. Reward Cycle Integration: Expired Badge Blocked From 9th-Purchase Reward
    // =========================================================================
    // Earn 3 fresh qualifying purchases (5 -> 6 -> 7 -> 8 active)
    for (let target = 6; target <= 8; target += 1) {
      const res = await postBill({
        customerId: custA.id,
        regularItemsAmountInr: 1500,
        offerItemsAmountInr: 0,
        bypassDuplicateCooldown: true,
      })
      assert(
        res.status === 201 &&
          res.data.badgeEarned === true &&
          res.data.currentStamps === target,
        `Rebuilding active badges to ${target}/8 failed: ${JSON.stringify(res)}`
      )
    }

    // Now expire 1 of those 8 active badges (aStamps[3]) BEFORE 9th-purchase redemption!
    await db
      .update(stampTransactions)
      .set({
        issuedAt: thirteenMonthsAgo,
        expiryDate: computeBadgeExpiryDateIso(thirteenMonthsAgo),
      })
      .where(eq(stampTransactions.id, aStamps[3].id))

    // Server MUST reject 9th-purchase reward with 409 because active badges dropped from 8 -> 7!
    const blockedNinth = await postBill({
      customerId: custA.id,
      regularItemsAmountInr: 600,
      offerItemsAmountInr: 0,
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      blockedNinth.status === 409 &&
        blockedNinth.data.code === "NINTH_REWARD_NOT_ELIGIBLE",
      `Expired badge MUST block 9th-purchase reward (expected 409): ${JSON.stringify(blockedNinth)}`
    )

    // Earn 1 fresh qualifying purchase (7 -> 8 active) and redeem 9th-purchase reward (Silver ₹500 credit, min bill ₹1,500)
    const reach8 = await postBill({
      customerId: custA.id,
      regularItemsAmountInr: 1500,
      offerItemsAmountInr: 0,
      bypassDuplicateCooldown: true,
    })
    assert(
      reach8.status === 201 &&
        reach8.data.currentStamps === 8 &&
        reach8.data.isEligibleForNinthReward === true,
      `Reaching 8/8 active badges failed: ${JSON.stringify(reach8)}`
    )

    const redeem9th = await postBill({
      customerId: custA.id,
      regularItemsAmountInr: 1500,
      offerItemsAmountInr: 0,
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      redeem9th.status === 201 &&
        redeem9th.data.rewardRedeemed === true &&
        redeem9th.data.cycleResetApplied === true &&
        redeem9th.data.currentStamps === 0 &&
        redeem9th.data.bill?.discountAmountInr === 500 &&
        redeem9th.data.bill?.finalPayableAmountInr === 1000,
      `9th-purchase Silver ₹500 redemption failed: ${JSON.stringify(redeem9th)}`
    )

    // Confirm ALL historical stamps, bills, and redemption records are preserved (nothing deleted)
    const finalStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custA.id))
    const finalRedemptions = await db
      .select()
      .from(rewardRedemptions)
      .where(eq(rewardRedemptions.customerId, custA.id))
    const finalBills = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.customerId, custA.id))
    assert(
      finalStamps.length === 11 &&
        finalRedemptions.length === 1 &&
        finalBills.length === 12,
      `Historical audit trail preservation mismatch: stamps=${finalStamps.length}, redemptions=${finalRedemptions.length}, bills=${finalBills.length}`
    )
    console.log(
      "6. [PASS] Expired badge blocked from 9th-purchase reward (409), fresh badge restores 8/8, 9th redemption resets cycle, & full history preserved"
    )

    console.log(
      "\nALL 6 INDIVIDUAL BADGE EXPIRY & BILL SUMMARY VERIFICATION SUITES PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nBadge Expiry verification FAILED:", err)
    process.exit(1)
  })
