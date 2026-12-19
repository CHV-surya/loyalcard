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

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, out)
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full)
    }
  }
  return out
}

async function main() {
  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `p11.admin.${suffix}@manharatelier.in`
  const staffEmail = `p11.staff.${suffix}@manharatelier.in`
  const strongPass = "ManharP11Pass9!"

  const { getTierBadgeStyle } = await import("../lib/membership-rules")
  const { customerSignupSchema, customerLoginSchema, storeLoginSchema } =
    await import("../lib/validations/auth")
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
    console.log("\nCleaning up Phase 11 test records from Neon PostgreSQL...")
    if (createdCustomerIds.length > 0) {
      await db
        .delete(membershipUpgradeRequests)
        .where(inArray(membershipUpgradeRequests.customerId, createdCustomerIds))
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
      `Running Phase 11 (Upgrade Notifications, MANHAR Discount Rename, Manual Bill #, Search Bill, Tier Card Colours, Branding & Phone-Only Auth) verification against ${BASE_URL}...\n`
    )

    // =========================================================================
    // 1. Static Checks: MANHAR Offer Discount -> MANHAR Discount, Atelier Cycle/Circle
    //    removed from customer auth, Tier Colours, & Upgrade Notification Components
    // =========================================================================
    const uiFiles = [
      ...walkFiles(path.join(process.cwd(), "src/app")),
      ...walkFiles(path.join(process.cwd(), "src/components")),
    ]
    for (const file of uiFiles) {
      const content = fs.readFileSync(file, "utf8")
      assert(
        !content.includes("MANHAR Offer Discount"),
        `Found leftover "MANHAR Offer Discount" UI label in ${file}`
      )
    }

    for (const rel of [
      "src/app/customer/login/page.tsx",
      "src/app/customer/signup/page.tsx",
      "src/app/customer/layout.tsx",
      "src/components/customer/customer-login-form.tsx",
      "src/components/customer/customer-signup-form.tsx",
      "src/components/customer/welcome-splash.tsx",
    ]) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8")
      assert(
        !content.includes("Atelier Cycle") &&
          !content.includes("Atelier Circle") &&
          !content.includes("MANHAR Circle"),
        `Found leftover Atelier/Circle branding in ${rel}`
      )
    }

    const silverStyle = getTierBadgeStyle("Silver")
    const goldStyle = getTierBadgeStyle("Gold")
    const platStyle = getTierBadgeStyle("Platinum")
    assert(
      silverStyle.cardBg.includes("#DCE1E7") &&
        silverStyle.cardBg.includes("#B7C0CA") &&
        goldStyle.cardBg.includes("#063D2E") &&
        platStyle.cardBg.includes("#561428"),
      `Membership colour palettes mismatch: silver=${silverStyle.cardBg}, gold=${goldStyle.cardBg}, plat=${platStyle.cardBg}`
    )

    const adminShellSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/admin/admin-shell.tsx"),
      "utf8"
    )
    const adminSidebarSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/admin/admin-sidebar.tsx"),
      "utf8"
    )
    const toastStackSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/admin/upgrade-request-toast-stack.tsx"
      ),
      "utf8"
    )
    assert(
      adminShellSrc.includes("AdminUpgradeNotificationsProvider") &&
        adminShellSrc.includes("UpgradeRequestToastStack") &&
        adminSidebarSrc.includes("sidebar-customers-pending-badge") &&
        toastStackSrc.includes("View Request") &&
        toastStackSrc.includes("req.customerPhone") &&
        toastStackSrc.includes("req.currentTierLabel") &&
        toastStackSrc.includes("req.requestedTierLabel"),
      "Admin upgrade request notification components/wiring missing required elements"
    )

    // Frontend Zod validation checks (customer signup: Full Name + Mobile + Birthday + min 4-char password without email; store login remains min 8)
    assert(
      customerSignupSchema.safeParse({
        fullName: "Meera Nair",
        phone: "9880123456",
        birthday: "1996-05-14",
        password: "1234",
      }).success === true,
      "Frontend customerSignupSchema must accept Full Name + Mobile + Birthday + 4-char password without email"
    )
    assert(
      customerSignupSchema.safeParse({
        fullName: "Meera Nair",
        phone: "9880123456",
        password: "1234",
      }).success === false,
      "Frontend customerSignupSchema must require birthday date"
    )
    assert(
      customerSignupSchema.safeParse({
        fullName: "Meera Nair",
        phone: "9880123456",
        birthday: "1996-05-14",
        password: "123",
      }).success === false,
      "Frontend customerSignupSchema must reject <4-char password"
    )
    assert(
      customerLoginSchema.safeParse({
        identifier: "9880123456",
        password: "1234",
      }).success === true &&
        storeLoginSchema.safeParse({
          email: "admin@manharatelier.in",
          password: "1234",
        }).success === false,
      "Customer login must allow 4-char password while Store Admin/Staff login stays >=8 chars"
    )
    console.log(
      "1. [PASS] MANHAR Discount rename, Atelier removal, Silver/Gold/Platinum colours, upgrade popup wiring, & Zod schemas verified"
    )

    // =========================================================================
    // 2. Provision Admin & Staff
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
        name: "P11 Admin",
        fullName: "P11 Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "PA",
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
        name: "P11 Staff",
        fullName: "P11 Staff",
        email: staffEmail,
        emailVerified: true,
        role: "staff",
        accountType: "store_staff",
        avatarInitials: "PS",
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
    assert(adminLogin.status === 200, "Admin login must remain unaffected")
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
    assert(staffLogin.status === 200, "Staff login must remain unaffected")
    const staffHeaders = {
      "Content-Type": "application/json",
      Cookie: extractCookie(staffLogin),
      Origin: BASE_URL,
    }

    // Confirm Admin staff provisioning still enforces >=8 char password
    const weakStaffAttempt = await fetch(`${BASE_URL}/api/admin/staff`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        fullName: "Weak Pass Staff",
        email: `weak.${suffix}@manharatelier.in`,
        password: "1234",
        role: "staff",
        designation: "Associate",
      }),
    })
    assert(
      weakStaffAttempt.status === 400,
      "Admin staff creation must still reject 4-char passwords"
    )
    console.log("2. [PASS] Admin & Staff authentication and >=8 char staff rule unaffected")

    // =========================================================================
    // 3. Customer Registration Without Email + 4-Char Password + Duplicate Mobile Guard
    // =========================================================================
    const phoneA = `9831${suffix}`
    const phoneB = `9832${suffix}`

    // Reject 3-char password
    const shortPassRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Short Pass Patron",
        phone: `+91 ${phoneA}`,
        password: "123",
      }),
    })
    assert(
      shortPassRes.status === 400,
      `3-char password must be rejected with 400, got ${shortPassRes.status}`
    )

    // Accept phone-only registration with 4-char password (NO email!)
    const signupARes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "P11 Phone Patron A",
        phone: `+91 ${phoneA}`,
        birthday: "1995-09-12",
        password: "4321",
      }),
    })
    const signupAData = await signupARes.json()
    assert(
      signupARes.status === 201 && signupAData.authenticated === true,
      `Phone-only 4-char signup failed: ${JSON.stringify(signupAData)}`
    )
    const custACookie = extractCookie(signupARes)
    createdUserIds.push(signupAData.user.id)
    createdCustomerIds.push(signupAData.customerProfile.id)
    const custAId = signupAData.customerProfile.id as string
    const approveARes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(approveARes.status === 200, "Admin approve Patron A failed")

    // Duplicate mobile number must be rejected with 409
    const dupPhoneRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Duplicate Phone Patron",
        phone: phoneA,
        birthday: "1995-09-12",
        password: "9999",
      }),
    })
    assert(
      dupPhoneRes.status === 409,
      `Duplicate mobile signup must return 409, got ${dupPhoneRes.status}`
    )

    // Login with mobile number + 4-char password must succeed
    const loginARes = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: phoneA, password: "4321" }),
    })
    assert(
      loginARes.status === 200,
      `Customer login with mobile + 4-char password failed: ${loginARes.status}`
    )

    // Second customer (approved after signup)
    const signupBRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "P11 Patron B",
        phone: `+91 ${phoneB}`,
        birthday: "1993-11-05",
        password: strongPass,
      }),
    })
    const signupBData = await signupBRes.json()
    assert(signupBRes.status === 201, "Patron B signup must succeed")
    const custBCookie = extractCookie(signupBRes)
    createdUserIds.push(signupBData.user.id)
    createdCustomerIds.push(signupBData.customerProfile.id)
    const custBId = signupBData.customerProfile.id as string
    const approveBRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custBId}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(approveBRes.status === 200, "Admin approve Patron B failed")

    const loginBByPhone = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: phoneB, password: strongPass }),
    })
    assert(loginBByPhone.status === 200, "Customer B login must succeed")
    console.log(
      "3. [PASS] Phone-only registration (no email, 4-char password), <4 rejection, duplicate mobile 409, & existing account login verified"
    )

    // =========================================================================
    // 4. Manual Bill Number & Search Bill (Exact Match, Duplicate Block, Immutable Historical Snapshot)
    // =========================================================================
    // Missing Bill Number -> 400 MISSING_BILL_NUMBER
    const missingBillNum = await fetch(`${BASE_URL}/api/admin/billing`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        customerId: custAId,
        regularItemsAmountInr: 1500,
        offerItemsAmountInr: 0,
        bypassDuplicateCooldown: true,
      }),
    })
    const missingData = await missingBillNum.json()
    assert(
      missingBillNum.status === 400 && missingData.code === "MISSING_BILL_NUMBER",
      `Missing manualBillNumber must return 400 MISSING_BILL_NUMBER: ${JSON.stringify(missingData)}`
    )

    // Valid Manual Bill Number -> 201 + persisted permanently
    const manualNo = `MNH-P11-${suffix}`
    const createdBillRes = await fetch(`${BASE_URL}/api/admin/billing`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        customerId: custAId,
        manualBillNumber: manualNo,
        regularItemsAmountInr: 6000,
        offerItemsAmountInr: 3000,
        manharOfferDiscountInr: 650,
        offerItemDiscountInr: 900,
        bypassDuplicateCooldown: true,
      }),
    })
    const createdBillData = await createdBillRes.json()
    assert(
      createdBillRes.status === 201 &&
        createdBillData.bill?.manualBillNumber === manualNo &&
        createdBillData.bill?.manharMemberDiscountInr === 0 &&
        createdBillData.bill?.totalSavedInr === 1550 &&
        createdBillData.bill?.finalPayableAmountInr === 7450 &&
        createdBillData.badgeEarned === true,
      `Bill creation with manualBillNumber failed: ${JSON.stringify(createdBillData)}`
    )

    // Duplicate Manual Bill Number (different casing) -> 409 DUPLICATE_BILL_NUMBER
    const dupBillRes = await fetch(`${BASE_URL}/api/admin/billing`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        customerId: custBId,
        manualBillNumber: manualNo.toLowerCase(),
        regularItemsAmountInr: 1200,
        offerItemsAmountInr: 0,
        bypassDuplicateCooldown: true,
      }),
    })
    const dupBillData = await dupBillRes.json()
    assert(
      dupBillRes.status === 409 && dupBillData.code === "DUPLICATE_BILL_NUMBER",
      `Duplicate bill number must return 409 DUPLICATE_BILL_NUMBER: ${JSON.stringify(dupBillData)}`
    )

    // Upgrade Customer A from Silver -> Gold, then search the earlier bill:
    // Search Bill MUST return the original 1st-Silver snapshot (₹0 member discount, NOT recalculated Gold ₹520)!
    const upgradeTierRes = await fetch(
      `${BASE_URL}/api/admin/customers/${custAId}/membership`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ tier: "Gold" }),
      }
    )
    assert(upgradeTierRes.status === 200, "Admin tier change to Gold failed")

    // Search Bill exact match (Admin & Staff permitted; Customer 403; Unauth 401)
    const unauthSearch = await fetch(
      `${BASE_URL}/api/admin/billing/search?billNumber=${encodeURIComponent(manualNo)}`
    )
    assert(unauthSearch.status === 401, "Unauthenticated Search Bill must return 401")

    const custSearch = await fetch(
      `${BASE_URL}/api/admin/billing/search?billNumber=${encodeURIComponent(manualNo)}`,
      { headers: { Cookie: custACookie } }
    )
    assert(custSearch.status === 403, "Customer Search Bill must return 403")

    const staffSearchRes = await fetch(
      `${BASE_URL}/api/admin/billing/search?billNumber=${encodeURIComponent(manualNo)}`,
      { headers: staffHeaders }
    )
    const staffSearchData = await staffSearchRes.json()
    assert(
      staffSearchRes.status === 200 &&
        staffSearchData.found === true &&
        staffSearchData.bill?.manualBillNumber === manualNo &&
        staffSearchData.bill?.customerName === "P11 Phone Patron A" &&
        staffSearchData.bill?.customerPhone === `+91 ${phoneA}` &&
        staffSearchData.bill?.regularItemsAmountInr === 6000 &&
        staffSearchData.bill?.manharOfferDiscountInr === 650 &&
        staffSearchData.bill?.offerItemsAmountInr === 3000 &&
        staffSearchData.bill?.offerItemDiscountInr === 900 &&
        staffSearchData.bill?.membershipDiscountInr === 0 &&
        staffSearchData.bill?.totalBillInr === 9000 &&
        staffSearchData.bill?.totalSavedInr === 1550 &&
        staffSearchData.bill?.finalPayableAmountInr === 7450 &&
        staffSearchData.bill?.membershipTier === "Silver" &&
        staffSearchData.bill?.badgeInfo?.badgeEarned === true &&
        staffSearchData.bill?.isExchangePurchase === false,
      `Search Bill must return exact original historical Silver snapshot: ${JSON.stringify(staffSearchData)}`
    )

    // No-result case
    const notFoundSearch = await (
      await fetch(
        `${BASE_URL}/api/admin/billing/search?billNumber=NON-EXISTENT-${suffix}`,
        { headers: adminHeaders }
      )
    ).json()
    assert(
      notFoundSearch.found === false && notFoundSearch.bill === null,
      "Unknown bill number must return found: false"
    )

    // Historical bill without manual_bill_number remains searchable by bill_code
    const [memB] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, custBId))
    const legacyBillCode = `BILL-HIST-${suffix}`
    await db.insert(storeBills).values({
      billCode: legacyBillCode,
      manualBillNumber: null,
      manualBillNumberNormalized: null,
      customerId: custBId,
      membershipId: memB.id,
      membershipCodeSnapshot: memB.membershipCode,
      customerNameSnapshot: "P11 Email Patron B",
      membershipTierSnapshot: "silver",
      qualifyingThresholdSnapshotInr: "1000.00",
      originalAmountInr: "1400.00",
      regularItemsAmountInr: "1400.00",
      offerItemsAmountInr: "0.00",
      manharOfferDiscountInr: "0.00",
      offerItemDiscountInr: "0.00",
      finalPayableAmountInr: "1400.00",
      discountAmountInr: "0.00",
      badgeEarned: false,
      isExchangePurchase: false,
      staffNameSnapshot: "P11 Staff",
      staffRoleSnapshot: "staff",
    })
    const legacySearch = await (
      await fetch(
        `${BASE_URL}/api/admin/billing/search?billNumber=${encodeURIComponent(legacyBillCode)}`,
        { headers: adminHeaders }
      )
    ).json()
    assert(
      legacySearch.found === true &&
        legacySearch.bill?.billCode === legacyBillCode &&
        legacySearch.bill?.isHistoricalWithoutManualNumber === true,
      `Historical bill without manualBillNumber must remain accessible: ${JSON.stringify(legacySearch)}`
    )
    console.log(
      "4. [PASS] Manual Bill Number required/unique/persisted & Search Bill exact lookup, RBAC, no-result, historical preservation, & non-recalculation verified"
    )

    // =========================================================================
    // 5. Admin Upgrade Request Pending Count Lifecycle (0 -> +1 -> +2 -> approve -> reject -> baseline)
    // =========================================================================
    const baselineUpgrades = await (
      await fetch(`${BASE_URL}/api/admin/upgrades`, { headers: adminHeaders })
    ).json()
    const basePending = baselineUpgrades.pendingCount as number

    // Silver -> Gold requires 5 active qualifying badges — seed Cust B for this test
    const { seedActiveBadgesForTest } = await import(
      "./test-helpers/seed-active-badges"
    )
    const undoCustBSeed = await seedActiveBadgesForTest(custBId, 5)

    // Cust A (Gold) requests Platinum -> pendingCount = base + 1
    const reqA = await (
      await fetch(`${BASE_URL}/api/customer/upgrades`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: custACookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ requestedTier: "Platinum" }),
      })
    ).json()
    assert(reqA.ok === true && reqA.request?.id, "Upgrade request A failed")

    // Cust B (Silver) requests Gold -> pendingCount = base + 2
    const reqB = await (
      await fetch(`${BASE_URL}/api/customer/upgrades`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: custBCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ requestedTier: "Gold" }),
      })
    ).json()
    assert(reqB.ok === true && reqB.request?.id, "Upgrade request B failed")

    const afterTwo = await (
      await fetch(`${BASE_URL}/api/admin/upgrades`, { headers: adminHeaders })
    ).json()
    assert(
      afterTwo.pendingCount === basePending + 2,
      `Expected pendingCount ${basePending + 2}, got ${afterTwo.pendingCount}`
    )

    // Approve Request A -> pendingCount drops by 1
    const approveA = await fetch(
      `${BASE_URL}/api/admin/upgrades/${reqA.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(approveA.status === 200, "Approve request A failed")

    const afterApprove = await (
      await fetch(`${BASE_URL}/api/admin/upgrades`, { headers: adminHeaders })
    ).json()
    assert(
      afterApprove.pendingCount === basePending + 1,
      `Expected pendingCount ${basePending + 1} after approve, got ${afterApprove.pendingCount}`
    )

    // Reject Request B -> pendingCount returns to baseline
    const rejectB = await fetch(
      `${BASE_URL}/api/admin/upgrades/${reqB.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          decision: "reject",
          reviewNote: "Screenshot unclear",
        }),
      }
    )
    assert(rejectB.status === 200, "Reject request B failed")

    const afterReject = await (
      await fetch(`${BASE_URL}/api/admin/upgrades`, { headers: adminHeaders })
    ).json()
    assert(
      afterReject.pendingCount === basePending,
      `Expected pendingCount ${basePending} after reject, got ${afterReject.pendingCount}`
    )
    await undoCustBSeed()
    console.log(
      "5. [PASS] Admin pending upgrade request notification counts (+1, +2, approve -1, reject -1) verified"
    )

    console.log("\nALL 5 PHASE 11 VERIFICATION SUITES PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nPhase 11 verification FAILED:", err)
    process.exit(1)
  })
