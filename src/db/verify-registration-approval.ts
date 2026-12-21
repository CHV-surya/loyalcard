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
  const adminEmail = `reg.admin.${suffix}@manharatelier.in`
  const staffEmail = `reg.staff.${suffix}@manharatelier.in`
  const strongPass = "ManharReg99!"
  const pendingToApprovePhone = `9845${suffix}`
  const pendingToRejectPhone = `9846${suffix}`
  const preExistingPhone = `9847${suffix}`

  const {
    addCalendarYearsIso,
    toStoreCalendarDateIso,
  } = await import("../lib/badge-expiry")
  const { DEFAULT_STORE_TIMEZONE } = await import("../lib/manhar-benefits")
  const { getDb, closeDbPool } = await import("./client")
  const {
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
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  async function cleanup() {
    console.log(
      "\nCleaning up Customer Registration Approval test records from Neon PostgreSQL..."
    )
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
    if (createdUserIds.length > 0) {
      await db.delete(sessions).where(inArray(sessions.userId, createdUserIds))
      await db.delete(accounts).where(inArray(accounts.userId, createdUserIds))
      await db
        .delete(staffProfiles)
        .where(inArray(staffProfiles.userId, createdUserIds))
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDbPool()
  }

  try {
    console.log("=== Customer Registration Approval E2E Verification ===")
    const todayIst = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)
    const [yearStr, monthStr, dayStr] = todayIst.split("-")
    const futureYear = Number(yearStr) + 1
    const futureDate = `${futureYear}-${monthStr}-${dayStr}`
    const todayBirthday = `1996-${monthStr}-${dayStr}`

    // 0. Provision temporary Admin + Staff accounts + 1 pre-existing APPROVED customer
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
    assert(adminRole && staffRole, "Admin and Staff roles must exist")

    async function createStoreUser(
      email: string,
      name: string,
      roleCode: "admin" | "staff",
      roleId: string
    ) {
      const signUp = await auth.api.signUpEmail({
        body: { email, password: strongPass, name },
      })
      assert(signUp?.user?.id, `Failed creating ${roleCode}`)
      createdUserIds.push(signUp.user.id)
      await db
        .update(users)
        .set({
          role: roleCode,
          fullName: name,
          avatarInitials: "MA",
          isActive: true,
        })
        .where(eq(users.id, signUp.user.id))
      await db.insert(staffProfiles).values({
        userId: signUp.user.id,
        roleId,
        designation: roleCode === "admin" ? "Store Admin" : "Store Associate",
        joinedAt: todayIst,
      })
      const loginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({ email, password: strongPass }),
      })
      assert(loginRes.status === 200, `${roleCode} login failed`)
      return {
        id: signUp.user.id,
        headers: {
          "Content-Type": "application/json",
          Cookie: extractCookie(loginRes),
          Origin: BASE_URL,
        },
      }
    }

    const adminUser = await createStoreUser(
      adminEmail,
      "Reg Verification Admin",
      "admin",
      adminRole.id
    )
    const staffUser = await createStoreUser(
      staffEmail,
      "Reg Verification Staff",
      "staff",
      staffRole.id
    )
    void ROLE_PERMISSIONS

    // Create one pre-existing approved customer via Admin endpoint
    const adminCreateRes = await fetch(`${BASE_URL}/api/admin/customers`, {
      method: "POST",
      headers: adminUser.headers,
      body: JSON.stringify({
        fullName: "Existing Approved Member",
        phone: `+91 ${preExistingPhone}`,
        email: `existing.${suffix}@example.com`,
        birthday: "1994-05-12",
        membershipTier: "Silver",
      }),
    })
    assert(
      adminCreateRes.status === 201,
      `Admin customer creation failed (${adminCreateRes.status})`
    )
    const adminCreatedCust = await adminCreateRes.json()
    createdCustomerIds.push(adminCreatedCust.customer.id as string)
    console.log("0. [PASS] Provisioned Admin, Staff, and pre-existing APPROVED customer")

    // 1. Signup validation checks (no birthday, future birthday, short password)
    const missingBdayRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Test User",
        phone: pendingToApprovePhone,
        password: "pass",
      }),
    })
    assert(
      missingBdayRes.status === 400,
      `Signup without birthday must fail 400, got ${missingBdayRes.status}`
    )

    const futureBdayRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Future Birthday User",
        phone: pendingToApprovePhone,
        birthday: futureDate,
        password: "pass",
      }),
    })
    assert(
      futureBdayRes.status === 400,
      `Signup with future birthday must fail 400, got ${futureBdayRes.status}`
    )

    const shortPwRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Short Password User",
        phone: pendingToApprovePhone,
        birthday: todayBirthday,
        password: "123",
      }),
    })
    assert(
      shortPwRes.status === 400,
      `Signup with 3-char password must fail 400, got ${shortPwRes.status}`
    )
    console.log("1. [PASS] Signup validation rejects missing/future birthday and <4-char password")

    // 2. Valid 4-field Customer A registration -> PENDING_APPROVAL + NO active Silver membership
    const signupARes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Aarav Pending Patron",
        phone: `+91 ${pendingToApprovePhone}`,
        birthday: todayBirthday,
        password: "pass",
      }),
    })
    assert(
      signupARes.status === 201,
      `Customer A signup failed: ${signupARes.status}`
    )
    const custACookie = extractCookie(signupARes)
    const custAHeaders = {
      "Content-Type": "application/json",
      Cookie: custACookie,
      Origin: BASE_URL,
    }
    const signupAData = await signupARes.json()
    const custAId = signupAData.customerProfile.id as string
    createdCustomerIds.push(custAId)
    createdUserIds.push(signupAData.user.id as string)

    assert(
      signupAData.customerProfile.approvalStatus === "PENDING_APPROVAL",
      `Expected PENDING_APPROVAL, got ${signupAData.customerProfile.approvalStatus}`
    )
    assert(
      signupAData.customerProfile.membershipActivated === false &&
        signupAData.customerProfile.tier === null,
      "Silver membership must NOT be activated on signup"
    )
    const pendingStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custAId))
    assert(
      pendingStamps.length === 0,
      `Pending customer must have 0 badges, found ${pendingStamps.length}`
    )

    // Duplicate phone registration blocked
    const dupRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Duplicate Phone",
        phone: pendingToApprovePhone,
        birthday: "1998-04-10",
        password: "pass",
      }),
    })
    assert(dupRes.status === 409, `Duplicate phone must return 409, got ${dupRes.status}`)
    console.log("2. [PASS] Customer registration saves PENDING_APPROVAL without Silver card and blocks duplicates")

    // 3. Pending customer access enforcement (APIs 403, protected pages 307, pending page 200)
    const statusARes = await fetch(`${BASE_URL}/api/customer/registration-status`, {
      headers: custAHeaders,
    })
    assert(statusARes.status === 200, `registration-status must return 200, got ${statusARes.status}`)
    const statusAData = await statusARes.json()
    assert(
      statusAData.approvalStatus === "PENDING_APPROVAL" &&
        statusAData.birthday === todayBirthday &&
        statusAData.fullName === "Aarav Pending Patron",
      `Unexpected registration-status payload: ${JSON.stringify(statusAData)}`
    )

    for (const protectedApi of [
      "/api/customer/wallet",
      "/api/customer/me",
      "/api/customer/upgrades",
      "/api/customer/notifications",
    ]) {
      const apiRes = await fetch(`${BASE_URL}${protectedApi}`, {
        headers: custAHeaders,
      })
      assert(
        apiRes.status === 403,
        `Pending customer calling ${protectedApi} must receive 403, got ${apiRes.status}`
      )
      const errBody = await apiRes.json()
      assert(
        errBody.code === "REGISTRATION_PENDING_APPROVAL",
        `Expected REGISTRATION_PENDING_APPROVAL code on ${protectedApi}`
      )
    }

    for (const protectedRoute of [
      "/customer/home",
      "/customer/card",
      "/customer/profile",
    ]) {
      const pageRes = await fetch(`${BASE_URL}${protectedRoute}`, {
        headers: custAHeaders,
        redirect: "manual",
      })
      const loc = pageRes.headers.get("location") || ""
      assert(
        pageRes.status === 307 && loc.includes("/customer/pending-approval"),
        `Pending customer accessing ${protectedRoute} must redirect to /customer/pending-approval (got ${pageRes.status} -> ${loc})`
      )
    }

    const pendingPageRes = await fetch(`${BASE_URL}/customer/pending-approval`, {
      headers: custAHeaders,
      redirect: "manual",
    })
    assert(
      pendingPageRes.status === 200,
      `Pending customer accessing /customer/pending-approval must receive 200, got ${pendingPageRes.status}`
    )
    console.log("3. [PASS] Pending customer blocked from protected pages (307) & APIs (403) while /customer/pending-approval works")

    // 4. Admin Registrations API & RBAC
    const staffRegRes = await fetch(`${BASE_URL}/api/admin/registrations`, {
      headers: staffUser.headers,
    })
    assert(
      staffRegRes.status === 403,
      `Staff role must be blocked from /api/admin/registrations (got ${staffRegRes.status})`
    )

    const adminListBeforeRes = await fetch(
      `${BASE_URL}/api/admin/registrations`,
      { headers: adminUser.headers }
    )
    assert(adminListBeforeRes.status === 200, "Admin must access /api/admin/registrations")
    const adminListBefore = await adminListBeforeRes.json()
    const foundCustA = adminListBefore.requests.find(
      (r: { id: string }) => r.id === custAId
    )
    assert(
      foundCustA &&
        foundCustA.approvalStatus === "PENDING_APPROVAL" &&
        foundCustA.birthday === todayBirthday,
      "Customer A must appear in Admin pending registrations with accurate birthday"
    )

    // Ensure pending customer is NOT in Active Customer Directory yet
    const dirBeforeRes = await fetch(`${BASE_URL}/api/admin/customers`, {
      headers: adminUser.headers,
    })
    const dirBefore = await dirBeforeRes.json()
    assert(
      !dirBefore.customers.some((c: { id: string }) => c.id === custAId),
      "Pending customer must NOT appear in active customers directory before approval"
    )
    assert(
      dirBefore.customers.some(
        (c: { id: string }) => c.id === adminCreatedCust.customer.id
      ),
      "Pre-existing approved customer must remain intact in active directory"
    )
    console.log("4. [PASS] Admin pending registrations list, RBAC enforcement, and directory isolation verified")

    // 5. Admin Approves Customer A with existing first-purchase bill -> Silver membership active + 1st badge linked to bill
    const custAFirstBillNum = `REG-FIRST-${suffix}`
    const custAFirstBillDate = new Date(Date.now() - 120_000)
    const [seededFirstBill] = await db
      .insert(storeBills)
      .values({
        billCode: `BILL-REG-${suffix}`,
        manualBillNumber: custAFirstBillNum,
        manualBillNumberNormalized: custAFirstBillNum.toUpperCase(),
        customerId: null,
        membershipId: null,
        membershipCodeSnapshot: "WALKIN",
        customerNameSnapshot: "Pending Approve Patron",
        membershipTierSnapshot: "silver",
        qualifyingThresholdSnapshotInr: "1000.00",
        originalAmountInr: "1800.00",
        regularItemsAmountInr: "1800.00",
        offerItemsAmountInr: "0.00",
        manharOfferDiscountInr: "150.00",
        offerItemDiscountInr: "0.00",
        itemDescription: "First Purchase Festive Kurta",
        manharDiscountPercentSnapshot: "0.00",
        membershipBenefitSharePercentSnapshot: "0.00",
        manharBaseDiscountInr: "150.00",
        manharMemberDiscountInr: "0.00",
        birthdayBenefitApplied: false,
        birthdayBenefitAmountInr: "0.00",
        voucherDiscountAmountInr: "0.00",
        discountAmountInr: "150.00",
        finalPayableAmountInr: "1650.00",
        isExchangePurchase: false,
        badgeEarned: false,
        staffNameSnapshot: "Reg Test Admin",
        staffRoleSnapshot: "admin",
        billedAt: custAFirstBillDate,
      })
      .returning()

    const approveRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: custAFirstBillNum,
        }),
      }
    )
    assert(
      approveRes.status === 200,
      `Admin approve failed (${approveRes.status})`
    )
    const approveData = await approveRes.json()
    assert(
      approveData.registration.approvalStatus === "APPROVED" &&
        approveData.registration.membershipTier === "silver" &&
        approveData.registration.membershipCode?.startsWith("VST-") &&
        approveData.registration.currentStamps === 1 &&
        approveData.registration.firstPurchaseBillNumber === custAFirstBillNum,
      `Approved payload unexpected (expected Silver + 1st badge + linked bill): ${JSON.stringify(approveData)}`
    )

    // Assert exact DB records: 1 REGISTRATION_APPROVAL badge linked to the EXISTING bill (no duplicate bill!)
    const [custAApprovalStamps, custABills, custAMembership, custAProfileRow] =
      await Promise.all([
        db
          .select()
          .from(stampTransactions)
          .where(eq(stampTransactions.customerId, custAId)),
        db
          .select()
          .from(storeBills)
          .where(eq(storeBills.customerId, custAId)),
        db
          .select()
          .from(loyaltyMemberships)
          .where(eq(loyaltyMemberships.customerId, custAId)),
        db
          .select()
          .from(customerProfiles)
          .where(eq(customerProfiles.id, custAId)),
      ])

    assert(
      custAApprovalStamps.length === 1 &&
        custAApprovalStamps[0].source === "REGISTRATION_APPROVAL" &&
        custAApprovalStamps[0].stampsIssued === 1 &&
        custAApprovalStamps[0].previousStamps === 0 &&
        custAApprovalStamps[0].newStamps === 1 &&
        Number(custAApprovalStamps[0].purchaseAmountInr) === 1800 &&
        custAApprovalStamps[0].invoiceNumber === custAFirstBillNum &&
        custAApprovalStamps[0].expiryDate ===
          addCalendarYearsIso(
            toStoreCalendarDateIso(custAFirstBillDate, DEFAULT_STORE_TIMEZONE)
          ) &&
        Math.abs(
          new Date(custAApprovalStamps[0].issuedAt).getTime() -
            custAFirstBillDate.getTime()
        ) <= 1000,
      `Approval badge DB fields mismatch: ${JSON.stringify(custAApprovalStamps[0])}`
    )
    assert(
      custABills.length === 1 &&
        custABills[0].id === seededFirstBill.id &&
        custABills[0].stampTransactionId === custAApprovalStamps[0].id &&
        custAProfileRow[0]?.firstPurchaseBillId === seededFirstBill.id,
      `Approval must link the exact existing bill without creating duplicates (found ${custABills.length})`
    )
    assert(
      custAMembership[0]?.currentStamps === 1 &&
        custAMembership[0]?.lifetimeStampsEarned === 1,
      `Membership badge counters must equal 1: ${JSON.stringify(custAMembership[0])}`
    )

    // Repeated approve/reject prevented via API (409) AND DB unique partial index blocks duplicate REGISTRATION_APPROVAL badge
    const dupApproveApiRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({
          decision: "approve",
          manualBillNumber: custAFirstBillNum,
        }),
      }
    )
    assert(
      dupApproveApiRes.status === 409,
      `Repeated approve must fail 409, got ${dupApproveApiRes.status}`
    )

    const dupApproveRejectRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({ decision: "reject" }),
      }
    )
    assert(
      dupApproveRejectRes.status === 409,
      `Duplicate review must fail 409, got ${dupApproveRejectRes.status}`
    )

    let duplicateDbBlocked = false
    try {
      await db.insert(stampTransactions).values({
        transactionCode: `DUP-REG-${suffix}`,
        customerId: custAId,
        membershipId: custAMembership[0].id,
        membershipCodeSnapshot: custAMembership[0].membershipCode,
        customerNameSnapshot: custAProfileRow[0].fullName,
        cycleNumber: 1,
        stampsIssued: 1,
        previousStamps: 1,
        newStamps: 2,
        stampsThresholdSnapshot: 8,
        source: "REGISTRATION_APPROVAL",
        status: "completed",
        staffNameSnapshot: "Duplicate Check",
        staffRoleSnapshot: "admin",
      })
    } catch {
      duplicateDbBlocked = true
    }
    assert(
      duplicateDbBlocked,
      "DB unique partial index must reject a second REGISTRATION_APPROVAL badge per customer"
    )

    // Verify existing pre-approved customer created earlier did NOT receive any approval badge
    const preExistingStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, adminCreatedCust.customer.id))
    assert(
      preExistingStamps.length === 0,
      "Pre-existing approved customer must not receive a retroactive first badge"
    )

    // Polling registration-status using SAME session (no re-login!) detects APPROVED
    const statusAfterApproveRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: custAHeaders }
    )
    const statusAfterApprove = await statusAfterApproveRes.json()
    assert(
      statusAfterApprove.approvalStatus === "APPROVED",
      `Expected APPROVED after admin approval, got ${statusAfterApprove.approvalStatus}`
    )

    // /customer/pending-approval now redirects to /customer/home; /customer/home returns 200
    const pendingRedirectRes = await fetch(
      `${BASE_URL}/customer/pending-approval`,
      { headers: custAHeaders, redirect: "manual" }
    )
    assert(
      pendingRedirectRes.status === 307 &&
        (pendingRedirectRes.headers.get("location") || "").includes(
          "/customer/home"
        ),
      "Approved customer visiting /customer/pending-approval must redirect to /customer/home"
    )

    const homeRes = await fetch(`${BASE_URL}/customer/home`, {
      headers: custAHeaders,
      redirect: "manual",
    })
    assert(
      homeRes.status === 200,
      `Approved customer accessing /customer/home must succeed 200, got ${homeRes.status}`
    )

    // /api/customer/wallet shows 1st badge filled, 7 remaining, Silver card & active birthday benefit
    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: custAHeaders,
    })
    assert(
      walletRes.status === 200,
      `Approved customer /api/customer/wallet failed: ${walletRes.status}`
    )
    const walletData = await walletRes.json()
    assert(
      walletData.loyaltyCard?.tier === "Silver" &&
        walletData.loyaltyCard?.stampsCollected === 1 &&
        walletData.loyaltyCard?.remainingStamps === 7 &&
        walletData.loyaltyCard?.stamps?.[0]?.earned === true &&
        walletData.loyaltyCard?.stamps?.[0]?.source === "REGISTRATION_APPROVAL" &&
        walletData.loyaltyCard?.stamps?.[0]?.billSummary?.billCode === custAFirstBillNum &&
        walletData.loyaltyCard?.stamps?.[0]?.billSummary?.totalBillInr === 1800 &&
        walletData.loyaltyCard?.stamps?.[1]?.earned === false &&
        walletData.birthdayBenefit?.tier === "silver" &&
        walletData.birthdayBenefit?.isEligibleNow === true &&
        walletData.birthdayBenefit?.benefitCapInr === 300,
      `Approved customer 1st badge, Silver & Birthday verification failed: ${JSON.stringify({ loyaltyCard: walletData.loyaltyCard, birthdayBenefit: walletData.birthdayBenefit })}`
    )
    console.log(
      "5. [PASS] Admin Approve fills 1st REGISTRATION_APPROVAL badge (no fake bill, idempotent, 1-yr expiry) & preserves existing customers"
    )

    // 6. Next eligible QR scan awards 2nd badge -> 4 more purchases reach 5 badges (Gold eligible), +2 = 7 (Platinum eligible) -> 1-yr expiry deducts it
    const scanBillRes = await fetch(`${BASE_URL}/api/admin/billing`, {
      method: "POST",
      headers: staffUser.headers,
      body: JSON.stringify({
        customerId: approveData.registration.membershipCode,
        manualBillNumber: `MNH-REG2-${suffix}-1`,
        regularItemsAmountInr: 1500,
        offerItemsAmountInr: 0,
        manharOfferDiscountInr: 100,
        source: "qr_scan",
        bypassDuplicateCooldown: true,
      }),
    })
    const scanBillData = await scanBillRes.json()
    assert(
      scanBillRes.status === 201 &&
        scanBillData.badgeEarned === true &&
        scanBillData.currentStamps === 2 &&
        scanBillData.bill?.manharMemberDiscountInr === 50 &&
        scanBillData.firstSilverPurchaseDiscountExcluded === false,
      `Next qualifying QR scan (2nd purchase) must award 2nd badge & apply 50% Silver membership discount: ${JSON.stringify(scanBillData)}`
    )

    // Purchases 2..4 earn badges 3..5 (total 5 active = 1 approval + 4 purchases -> unlocks Gold at 5!)
    for (let pos = 3; pos <= 5; pos += 1) {
      const bRes = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffUser.headers,
        body: JSON.stringify({
          customerId: custAId,
          manualBillNumber: `MNH-REG2-${suffix}-${pos}`,
          regularItemsAmountInr: 1200,
          offerItemsAmountInr: 0,
          source: "qr_scan",
          bypassDuplicateCooldown: true,
        }),
      })
      const bData = await bRes.json()
      assert(
        bRes.status === 201 && bData.currentStamps === pos,
        `Purchase earning badge #${pos} failed: ${JSON.stringify(bData)}`
      )
    }

    const upgAt5Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      headers: custAHeaders,
    })
    const upgAt5 = await upgAt5Res.json()
    const goldAt5Opt = upgAt5.availableUpgrades.find(
      (o: { tierCode: string }) => o.tierCode === "gold"
    )
    const platAt5Opt = upgAt5.availableUpgrades.find(
      (o: { tierCode: string }) => o.tierCode === "platinum"
    )
    assert(
      upgAt5.activeQualifyingBadges === 5 &&
        goldAt5Opt?.isEligible === true &&
        platAt5Opt?.isEligible === false,
      `1 approval + 4 purchases must equal 5 active badges (Gold eligible, Platinum locked): ${JSON.stringify(upgAt5)}`
    )

    // Earn badges 6 & 7 -> 7 active badges -> Platinum unlocked!
    for (let pos = 6; pos <= 7; pos += 1) {
      const bRes = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffUser.headers,
        body: JSON.stringify({
          customerId: custAId,
          manualBillNumber: `MNH-REG2-${suffix}-${pos}`,
          regularItemsAmountInr: 1200,
          offerItemsAmountInr: 0,
          source: "qr_scan",
          bypassDuplicateCooldown: true,
        }),
      })
      const bData = await bRes.json()
      assert(
        bRes.status === 201 && bData.currentStamps === pos,
        `Purchase earning badge #${pos} failed: ${JSON.stringify(bData)}`
      )
    }
    const upgAt7Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      headers: custAHeaders,
    })
    const upgAt7 = await upgAt7Res.json()
    const platAt7Opt = upgAt7.availableUpgrades.find(
      (o: { tierCode: string }) => o.tierCode === "platinum"
    )
    assert(
      upgAt7.activeQualifyingBadges === 7 && platAt7Opt?.isEligible === true,
      `1 approval + 6 purchases must equal 7 active badges (Platinum eligible): ${JSON.stringify(upgAt7)}`
    )

    // Expire ONLY the REGISTRATION_APPROVAL badge (>1 year ago) -> drops 7 -> 6 active, Platinum re-locked!
    const twoYearsAgo = new Date()
    twoYearsAgo.setUTCFullYear(twoYearsAgo.getUTCFullYear() - 2)
    await db
      .update(stampTransactions)
      .set({
        issuedAt: twoYearsAgo,
        expiryDate: addCalendarYearsIso(
          toStoreCalendarDateIso(twoYearsAgo, DEFAULT_STORE_TIMEZONE)
        ),
      })
      .where(eq(stampTransactions.id, custAApprovalStamps[0].id))

    const walletAfterApprovalExp = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, { headers: custAHeaders })
    ).json()
    assert(
      walletAfterApprovalExp.loyaltyCard?.stampsCollected === 6 &&
        walletAfterApprovalExp.loyaltyCard?.expiredStampsCount === 1 &&
        walletAfterApprovalExp.upgradeEligibility?.activeQualifyingBadges === 6,
      `Expired approval badge must deduct from active progress & upgrade count: ${JSON.stringify(walletAfterApprovalExp.loyaltyCard)}`
    )
    console.log(
      "6. [PASS] Sequential QR badges (2..7), Gold(5)/Platinum(7) upgrade eligibility, & 1-yr expiry of approval badge verified"
    )

    // 7. Admin Reject Flow (Customer B) -> 0 badges ever created
    const signupBRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Rohan Rejected Patron",
        phone: `+91 ${pendingToRejectPhone}`,
        birthday: "1992-08-21",
        password: "pass",
      }),
    })
    assert(signupBRes.status === 201, "Customer B signup failed")
    const custBCookie = extractCookie(signupBRes)
    const custBHeaders = {
      "Content-Type": "application/json",
      Cookie: custBCookie,
      Origin: BASE_URL,
    }
    const signupBData = await signupBRes.json()
    const custBId = signupBData.customerProfile.id as string
    createdCustomerIds.push(custBId)
    createdUserIds.push(signupBData.user.id as string)

    const rejectRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custBId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({
          decision: "reject",
          rejectionReason: "Verification mismatch at store desk",
        }),
      }
    )
    assert(rejectRes.status === 200, `Admin reject failed (${rejectRes.status})`)
    const rejectData = await rejectRes.json()
    assert(
      rejectData.registration.approvalStatus === "REJECTED" &&
        rejectData.registration.rejectionReason ===
          "Verification mismatch at store desk",
      "Rejection audit metadata mismatch"
    )

    const statusBRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: custBHeaders }
    )
    const statusBData = await statusBRes.json()
    assert(
      statusBData.approvalStatus === "REJECTED" &&
        statusBData.rejectionReason === "Verification mismatch at store desk",
      "Rejected customer status check failed"
    )

    const walletBRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: custBHeaders,
    })
    assert(
      walletBRes.status === 403,
      `Rejected customer calling /api/customer/wallet must be blocked 403, got ${walletBRes.status}`
    )
    const walletBBody = await walletBRes.json()
    assert(
      walletBBody.code === "REGISTRATION_REJECTED",
      "Expected REGISTRATION_REJECTED error code"
    )

    // Login again with Customer B succeeds cleanly (to view rejected status screen) but stays blocked from dashboard
    const reloginBRes = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        identifier: pendingToRejectPhone,
        password: "pass",
      }),
    })
    assert(reloginBRes.status === 200, "Rejected customer relogin should load status screen")
    const reloginBData = await reloginBRes.json()
    assert(
      reloginBData.customerProfile.approvalStatus === "REJECTED",
      "Relogin payload must reflect REJECTED status"
    )
    const homeBRes = await fetch(`${BASE_URL}/customer/home`, {
      headers: {
        Cookie: extractCookie(reloginBRes),
      },
      redirect: "manual",
    })
    assert(
      homeBRes.status === 307 &&
        (homeBRes.headers.get("location") || "").includes(
          "/customer/pending-approval"
        ),
      "Rejected customer must be redirected away from /customer/home"
    )
    const rejectedStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, custBId))
    assert(
      rejectedStamps.length === 0,
      `Rejected customer must NEVER receive a badge (found ${rejectedStamps.length})`
    )
    console.log(
      "7. [PASS] Admin Reject grants 0 badges, permanently blocks customer dashboard/API access, & preserves audit record"
    )

    // 8. Normal Pending Customer Logout + Deleted-Account Session Invalidation
    const logoutPhone = `9848${suffix}`
    const signupCRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Meera Pending Logout",
        phone: `+91 ${logoutPhone}`,
        birthday: "1997-03-10",
        password: "pass",
      }),
    })
    assert(signupCRes.status === 201, "Customer C signup failed")
    const custCCookie = extractCookie(signupCRes)
    const signupCData = await signupCRes.json()
    const custCId = signupCData.customerProfile.id as string
    const custCUserId = signupCData.user.id as string
    createdCustomerIds.push(custCId)
    createdUserIds.push(custCUserId)

    // Pending screen SSR HTML includes the top-right Logout button
    const pendingHtmlRes = await fetch(`${BASE_URL}/customer/pending-approval`, {
      headers: { Cookie: custCCookie },
    })
    const pendingHtml = await pendingHtmlRes.text()
    assert(
      pendingHtmlRes.status === 200 &&
        pendingHtml.includes("pending-approval-logout-btn"),
      "Pending Approval screen must render visible top-right Logout button"
    )

    // Normal logout invalidates session on server and blocks reused cookie
    const signOutRes = await fetch(`${BASE_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: custCCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({}),
    })
    assert(signOutRes.status === 200, `Customer sign-out failed (${signOutRes.status})`)

    const postLogoutStatusRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: { Cookie: custCCookie } }
    )
    assert(
      postLogoutStatusRes.status === 401,
      `Logged-out session must return 401 on registration-status, got ${postLogoutStatusRes.status}`
    )
    const postLogoutHomeRes = await fetch(`${BASE_URL}/customer/home`, {
      headers: { Cookie: custCCookie },
      redirect: "manual",
    })
    assert(
      postLogoutHomeRes.status === 307 &&
        (postLogoutHomeRes.headers.get("location") || "").includes(
          "/customer/login"
        ),
      "Logged-out session must redirect /customer/home -> /customer/login"
    )

    // Deleted account handling: Admin deletes Customer A -> session invalidated, cannot re-login, never shows Pending Approval
    const deleteCustARes = await fetch(
      `${BASE_URL}/api/admin/customers/${custAId}`,
      {
        method: "DELETE",
        headers: adminUser.headers,
      }
    )
    assert(
      deleteCustARes.status === 200,
      `Admin DELETE customer A failed (${deleteCustARes.status})`
    )

    const [deletedProfileRow] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.id, custAId))
    const [deletedUserRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, signupAData.user.id))
    const remainingSessionsA = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, signupAData.user.id))
    assert(
      deletedProfileRow?.isArchived === true &&
        deletedUserRow?.isActive === false &&
        remainingSessionsA.length === 0,
      "Deleting customer must archive profile, deactivate user, and purge all active sessions"
    )

    const deletedPollRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: custAHeaders }
    )
    assert(
      deletedPollRes.status === 401,
      `Deleted customer polling registration-status must receive 401, got ${deletedPollRes.status}`
    )

    const deletedReloginRes = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        identifier: pendingToApprovePhone,
        password: "pass",
      }),
    })
    const deletedReloginBody = await deletedReloginRes.json()
    assert(
      deletedReloginRes.status === 403 &&
        String(deletedReloginBody.error || "").includes(
          "Your account is no longer active"
        ),
      `Deleted customer re-login must be blocked 403 with inactive message: ${JSON.stringify(deletedReloginBody)}`
    )

    // Legacy archived-profile edge case (profile archived while user still active & logged in):
    // registration-status MUST return 403 ACCOUNT_INACTIVE and purge the session
    const reloginCRes = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: logoutPhone, password: "pass" }),
    })
    assert(reloginCRes.status === 200, "Customer C relogin failed")
    const custCCookie2 = extractCookie(reloginCRes)
    await db
      .update(customerProfiles)
      .set({ isArchived: true, archivedAt: new Date(), status: "inactive" })
      .where(eq(customerProfiles.id, custCId))
    const legacyArchivedPoll = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: { Cookie: custCCookie2 } }
    )
    const legacyArchivedBody = await legacyArchivedPoll.json()
    assert(
      legacyArchivedPoll.status === 403 &&
        legacyArchivedBody.code === "ACCOUNT_INACTIVE",
      `Archived profile with active user must return 403 ACCOUNT_INACTIVE: ${JSON.stringify(legacyArchivedBody)}`
    )
    const sessionsAfterLegacy = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, custCUserId))
    assert(
      sessionsAfterLegacy.length === 0,
      "Legacy archived-profile poll must invalidate server session"
    )

    console.log(
      "8. [PASS] Pending screen top-right Logout, session invalidation, & deleted-account detection/blocking verified"
    )

    console.log(
      "\nALL CUSTOMER REGISTRATION APPROVAL WORKFLOW CHECKS PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
