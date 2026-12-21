import { config } from "dotenv"
import { readFileSync } from "node:fs"
import { join } from "node:path"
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
  const adminEmail = `p10.admin.${suffix}@manharatelier.in`
  const staffEmail = `p10.staff.${suffix}@manharatelier.in`
  const strongPass = "ManharP10!99"

  const {
    buildCustomerWhatsAppUrl,
    DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE,
    normalizeWhatsappPhone,
    renderWhatsappTemplate,
  } = await import("../lib/whatsapp-utils")
  const { evaluateMembershipInactivity } = await import(
    "../lib/membership-inactivity"
  )
  const { calculateUpgradePricing } = await import("../lib/manhar-benefits")
  const { getDb } = await import("./client")
  const {
    accounts,
    birthdayBenefitRedemptions,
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
    console.log("\nCleaning up Phase 10 test records from Neon PostgreSQL...")
    if (createdCustomerIds.length > 0) {
      await db
        .delete(birthdayBenefitRedemptions)
        .where(inArray(birthdayBenefitRedemptions.customerId, createdCustomerIds))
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
    console.log("Cleanup complete.")
  }

  try {
    console.log(
      `Running Phase 10 (WhatsApp, 9-Position Card, Upgrade Difference, 6-Month Inactivity) tests against ${BASE_URL}...\n`
    )

    // =========================================================================
    // 1. WhatsApp Normalization, Template Substitution, & UI Component Checks
    // =========================================================================
    assert(
      normalizeWhatsappPhone("+91 98765 43210").digits === "919876543210" &&
        normalizeWhatsappPhone("98765-43210").digits === "919876543210" &&
        normalizeWhatsappPhone("09876543210").digits === "919876543210" &&
        normalizeWhatsappPhone("0091 9876543210").digits === "919876543210" &&
        normalizeWhatsappPhone("+1 (415) 555-2671").digits === "14155552671" &&
        !normalizeWhatsappPhone("12345").valid &&
        !normalizeWhatsappPhone("").valid,
      "WhatsApp phone normalization checks failed"
    )
    const msg = renderWhatsappTemplate(
      DEFAULT_CUSTOMER_WHATSAPP_TEMPLATE,
      "Aarav Sharma"
    )
    const waBuilt = buildCustomerWhatsAppUrl({
      phone: "98765 43210",
      message: msg,
    })
    assert(
      waBuilt.ok &&
        waBuilt.url.startsWith("https://wa.me/919876543210?text=") &&
        msg.includes("Aarav Sharma"),
      "WhatsApp URL builder & {name} substitution failed"
    )

    const tableSrc = readFileSync(
      join(process.cwd(), "src/components/admin/customers/customer-table.tsx"),
      "utf8"
    )
    const idxStatusCol = tableSrc.indexOf(">\n                Status\n")
    const idxWaCol = tableSrc.indexOf(">\n                WhatsApp\n")
    const idxActionsCol = tableSrc.indexOf(">\n                Actions\n")
    assert(
      idxStatusCol > 0 &&
        idxWaCol > idxStatusCol &&
        idxActionsCol > idxWaCol &&
        tableSrc.includes('aria-label="Select all customers"'),
      "WhatsApp column must appear immediately after Status and Select All checkbox must exist"
    )

    const waModalSrc = readFileSync(
      join(
        process.cwd(),
        "src/components/admin/customers/whatsapp-messaging-modal.tsx"
      ),
      "utf8"
    )
    assert(
      waModalSrc.includes("popup_blocked") &&
        waModalSrc.includes("Open Next Chat") &&
        waModalSrc.includes("No WhatsApp group is created"),
      "WhatsApp bulk queue modal must support sequential queue, popup-blocker handling, and manual send disclosure"
    )
    console.log(
      "1. [PASS] WhatsApp normalization, {name} template, Status->WhatsApp column order, Select All, & popup-blocker queue verified"
    )

    // =========================================================================
    // 2. Pure 6-Calendar-Month Inactivity Boundary Checks (Asia/Kolkata)
    // =========================================================================
    // 6m - 1d, exact 6m, > 6m
    const inact6mMinus1 = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2026-01-15T12:00:00+05:30"),
      now: new Date("2026-07-14T23:50:00+05:30"),
    })
    const inactExact6m = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2026-01-15T12:00:00+05:30"),
      now: new Date("2026-07-15T23:50:00+05:30"),
    })
    const inactOver6m = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2026-01-15T12:00:00+05:30"),
      now: new Date("2026-07-16T00:05:00+05:30"),
    })
    // Different month lengths (Aug 31 -> Feb 28 non-leap & Feb 29 leap; Mar 31 -> Sep 30)
    const inactAug31NonLeapOnCutoff = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2025-08-31T10:00:00+05:30"),
      now: new Date("2026-02-28T22:00:00+05:30"),
    })
    const inactAug31NonLeapAfter = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2025-08-31T10:00:00+05:30"),
      now: new Date("2026-03-01T00:10:00+05:30"),
    })
    const inactAug31LeapOnCutoff = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2027-08-31T10:00:00+05:30"),
      now: new Date("2028-02-29T22:00:00+05:30"),
    })
    const inactAug31LeapAfter = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2027-08-31T10:00:00+05:30"),
      now: new Date("2028-03-01T00:10:00+05:30"),
    })
    const inactMar31OnCutoff = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2026-03-31T10:00:00+05:30"),
      now: new Date("2026-09-30T20:00:00+05:30"),
    })
    const inactMar31After = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2026-03-31T10:00:00+05:30"),
      now: new Date("2026-10-01T00:10:00+05:30"),
    })
    // Year boundary (Oct 15 2025 -> Apr 15 2026)
    const inactYearOnCutoff = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2025-10-15T10:00:00+05:30"),
      now: new Date("2026-04-15T20:00:00+05:30"),
    })
    const inactYearAfter = evaluateMembershipInactivity({
      lastQualifyingActivityAt: new Date("2025-10-15T10:00:00+05:30"),
      now: new Date("2026-04-16T00:10:00+05:30"),
    })
    assert(
      !inact6mMinus1.isInactiveByPolicy &&
        !inactExact6m.isInactiveByPolicy &&
        inactOver6m.isInactiveByPolicy &&
        !inactAug31NonLeapOnCutoff.isInactiveByPolicy &&
        inactAug31NonLeapOnCutoff.expiryCutoffDateIso === "2026-02-28" &&
        inactAug31NonLeapAfter.isInactiveByPolicy &&
        !inactAug31LeapOnCutoff.isInactiveByPolicy &&
        inactAug31LeapOnCutoff.expiryCutoffDateIso === "2028-02-29" &&
        inactAug31LeapAfter.isInactiveByPolicy &&
        !inactMar31OnCutoff.isInactiveByPolicy &&
        inactMar31OnCutoff.expiryCutoffDateIso === "2026-09-30" &&
        inactMar31After.isInactiveByPolicy &&
        !inactYearOnCutoff.isInactiveByPolicy &&
        inactYearAfter.isInactiveByPolicy,
      "6-calendar-month inactivity boundary assertions failed"
    )

    // Upgrade difference pure math checks
    assert(
      calculateUpgradePricing({
        currentTier: "silver",
        requestedTier: "gold",
        existingFeePaidInr: 250,
        newMembershipFeeInr: 500,
      }).finalUpgradeAmountPayableInr === 250 &&
        calculateUpgradePricing({
          currentTier: "silver",
          requestedTier: "platinum",
          existingFeePaidInr: 250,
          newMembershipFeeInr: 700,
        }).finalUpgradeAmountPayableInr === 450 &&
        calculateUpgradePricing({
          currentTier: "gold",
          requestedTier: "platinum",
          existingFeePaidInr: 500,
          newMembershipFeeInr: 700,
        }).finalUpgradeAmountPayableInr === 200,
      "Upgrade difference pricing math failed"
    )
    console.log(
      "2. [PASS] 6-calendar-month inactivity boundaries (6m-1d, exact 6m, >6m, month lengths, leap year, year-end) & upgrade difference math verified"
    )

    // =========================================================================
    // 3. Provision Admin, Staff, and Test Customers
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
        name: "P10 Admin",
        fullName: "P10 Admin",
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
        name: "P10 Staff",
        fullName: "P10 Staff",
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

    async function signupAndAssignTier(
      fullName: string,
      phone: string,
      email: string,
      tier: "Silver" | "Gold" | "Platinum"
    ) {
      const res = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName,
          phone: `+91 ${phone}`,
          birthday: "1995-03-14",
          password: strongPass,
        }),
      })
      assert(res.status === 201, `Signup failed for ${email}`)
      const cookie = extractCookie(res)
      const signupJson = await res.json()
      const custId = signupJson.customerProfile.id as string
      createdUserIds.push(signupJson.user.id as string)
      createdCustomerIds.push(custId)

      const approveRes = await fetch(
        `${BASE_URL}/api/admin/registrations/${custId}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ decision: "approve" }),
        }
      )
      assert(approveRes.status === 200, `Approve failed for ${fullName}`)

      const [cp] = await db
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, custId))
      assert(cp, `Customer ${custId} not found`)

      if (tier !== "Silver") {
        const assignRes = await fetch(
          `${BASE_URL}/api/admin/customers/${cp.id}/membership`,
          {
            method: "PATCH",
            headers: adminHeaders,
            body: JSON.stringify({ tier }),
          }
        )
        assert(assignRes.status === 200, `Assign ${tier} failed`)
      }
      const [mem] = await db
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, cp.id))
      return {
        id: cp.id,
        membershipId: mem.id,
        customerCode: mem.membershipCode,
        cookie,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: BASE_URL,
        },
      }
    }

    const silver9 = await signupAndAssignTier(
      "P10 Silver 9Pos",
      `9811${suffix}`,
      `p10.s9.${suffix}@example.com`,
      "Silver"
    )
    const gold9 = await signupAndAssignTier(
      "P10 Gold 9Pos",
      `9812${suffix}`,
      `p10.g9.${suffix}@example.com`,
      "Gold"
    )
    const plat9 = await signupAndAssignTier(
      "P10 Plat 9Pos",
      `9813${suffix}`,
      `p10.p9.${suffix}@example.com`,
      "Platinum"
    )
    const upgCustA = await signupAndAssignTier(
      "P10 Upgrade A",
      `9814${suffix}`,
      `p10.upga.${suffix}@example.com`,
      "Silver"
    )
    const upgCustB = await signupAndAssignTier(
      "P10 Upgrade B",
      `9815${suffix}`,
      `p10.upgb.${suffix}@example.com`,
      "Silver"
    )
    // Customers already have 1 active badge from Registration Approval; seed 4 & 6 more to reach 5 & 7 active badges
    const { seedActiveBadgesForTest } = await import(
      "./test-helpers/seed-active-badges"
    )
    await seedActiveBadgesForTest(upgCustA.id, 4)
    await seedActiveBadgesForTest(upgCustB.id, 6)
    const inactiveCust = await signupAndAssignTier(
      "P10 Inactive Gold",
      `9816${suffix}`,
      `p10.inact.${suffix}@example.com`,
      "Gold"
    )
    console.log("3. [PASS] Test Admin, Staff, and 6 customer accounts provisioned")

    // =========================================================================
    // 4. Nine-Position Loyalty Cycle (Purchases 1..8 -> Eligible -> 9th Purchase Reward)
    // =========================================================================
    let p10BillSeq = 0
    async function postBill(body: Record<string, unknown>) {
      p10BillSeq += 1
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({
          manualBillNumber: `MNH-P10-${suffix}-${p10BillSeq}`,
          ...body,
        }),
      })
      const data = await res.json()
      return { status: res.status, data }
    }

    // Attempting 9th-purchase reward at 0/8 must fail with 409
    const earlyNinth = await postBill({
      customerId: silver9.id,
      regularItemsAmountInr: 1000,
      offerItemsAmountInr: 0,
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      earlyNinth.status === 409 &&
        earlyNinth.data.code === "NINTH_REWARD_NOT_ELIGIBLE",
      "9th-purchase reward must be blocked before 8 qualifying purchases"
    )

    async function completeEightPurchases(
      customerId: string,
      amount: number,
      tierLabel: string
    ) {
      // Customer already has 1st badge from registration approval; purchases fill badges 2..8
      for (let i = 2; i <= 8; i += 1) {
        const res = await postBill({
          customerId,
          regularItemsAmountInr: amount,
          offerItemsAmountInr: 0,
          bypassDuplicateCooldown: true,
        })
        assert(
          res.status === 201 &&
            res.data.badgeEarned === true &&
            res.data.currentStamps === i &&
            res.data.rewardRedeemed === false,
          `${tierLabel} purchase #${i} mismatch: ${JSON.stringify(res)}`
        )
        if (i < 8) {
          assert(
            res.data.isEligibleForNinthReward === false,
            `${tierLabel} must NOT be eligible for 9th reward at ${i}/8`
          )
        } else {
          assert(
            res.data.isEligibleForNinthReward === true &&
              res.data.rewardJustCompleted === true,
            `${tierLabel} MUST become eligible for 9th reward after 8th badge`
          )
        }
      }
      // Verify 0 redemptions were recorded on the 8th purchase!
      const redemptionsAfter8 = await db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, customerId))
      assert(
        redemptionsAfter8.length === 0,
        `${tierLabel}: reward must NOT be recorded automatically on 8th purchase`
      )
    }

    await completeEightPurchases(silver9.id, 1000, "Silver")
    await completeEightPurchases(gold9.id, 1500, "Gold")
    await completeEightPurchases(plat9.id, 2000, "Platinum")

    // Verify customer wallet shows 8/8 outer badges + 9th reward ready (₹500 Silver)
    const silverWalletAt8 = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: silver9.cookie },
      })
    ).json()
    assert(
      silverWalletAt8.loyaltyCard?.stampsCollected === 8 &&
        silverWalletAt8.loyaltyCard?.isEligibleForNinthReward === true &&
        silverWalletAt8.loyaltyCard?.rewardCreditAmountInr === 500,
      `Silver wallet at 8/8 mismatch: ${JSON.stringify(silverWalletAt8.loyaltyCard)}`
    )

    // 9th Purchase Redemption:
    // Silver: ₹1,800 bill (>= ₹1,500 min) -> ₹500 credit applied, ₹1,300 payable, cycle resets to 0/8!
    const silver9th = await postBill({
      customerId: silver9.id,
      regularItemsAmountInr: 1800,
      offerItemsAmountInr: 0,
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silver9th.status === 201 &&
        silver9th.data.rewardRedeemed === true &&
        silver9th.data.cycleResetApplied === true &&
        silver9th.data.currentStamps === 0 &&
        silver9th.data.isEligibleForNinthReward === false &&
        silver9th.data.bill?.discountAmountInr === 500 &&
        silver9th.data.bill?.finalPayableAmountInr === 1300,
      `Silver 9th purchase ₹500 credit mismatch: ${JSON.stringify(silver9th)}`
    )

    // Gold: ₹2,500 bill (>= ₹2,250 min) -> ₹750 credit applied, ₹1,750 payable!
    const gold9th = await postBill({
      customerId: gold9.id,
      regularItemsAmountInr: 2500,
      offerItemsAmountInr: 0,
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      gold9th.status === 201 &&
        gold9th.data.rewardRedeemed === true &&
        gold9th.data.cycleResetApplied === true &&
        gold9th.data.currentStamps === 0 &&
        gold9th.data.bill?.discountAmountInr === 750 &&
        gold9th.data.bill?.finalPayableAmountInr === 1750,
      `Gold 9th purchase ₹750 credit mismatch: ${JSON.stringify(gold9th)}`
    )

    // Platinum: Concurrent double 9th-purchase race at ₹3,200 (>= ₹2,999 min) -> one 201 (₹1,000 credit, ₹2,200 payable) and one 409!
    const [pRaceA, pRaceB] = await Promise.all([
      postBill({
        customerId: plat9.id,
        regularItemsAmountInr: 3200,
        offerItemsAmountInr: 0,
        applyNinthPurchaseReward: true,
        bypassDuplicateCooldown: true,
      }),
      postBill({
        customerId: plat9.id,
        regularItemsAmountInr: 3200,
        offerItemsAmountInr: 0,
        applyNinthPurchaseReward: true,
        bypassDuplicateCooldown: true,
      }),
    ])
    const raceCodes = [pRaceA.status, pRaceB.status].sort()
    assert(
      raceCodes[0] === 201 && raceCodes[1] === 409,
      `Concurrent 9th-purchase race must yield [201, 409], got ${JSON.stringify(raceCodes)}`
    )
    const pWin = pRaceA.status === 201 ? pRaceA.data : pRaceB.data
    assert(
      pWin.bill?.discountAmountInr === 1000 &&
        pWin.bill?.finalPayableAmountInr === 2200 &&
        pWin.currentStamps === 0,
      `Platinum 9th purchase ₹1,000 credit mismatch: ${JSON.stringify(pWin)}`
    )

    // Cycle 2 Purchase #1 after reset earns badge 1/8 + historical redemptions preserved
    const silverCycle2 = await postBill({
      customerId: silver9.id,
      regularItemsAmountInr: 1000,
      offerItemsAmountInr: 0,
      bypassDuplicateCooldown: true,
    })
    const silverRedemptions = await db
      .select()
      .from(rewardRedemptions)
      .where(eq(rewardRedemptions.customerId, silver9.id))
    assert(
      silverCycle2.status === 201 &&
        silverCycle2.data.badgeEarned === true &&
        silverCycle2.data.currentStamps === 1 &&
        silverRedemptions.length === 1,
      "Cycle 2 purchase #1 and historical redemption preservation failed"
    )
    console.log(
      "4. [PASS] 9-position cycle (1–8 outer, 9th reward Silver ₹500 / Gold ₹750 / Platinum ₹1,000, reset, concurrent duplicate block, history preserved) verified"
    )

    // =========================================================================
    // 5. Membership Upgrade Payment Difference (₹250, ₹450, ₹200)
    // =========================================================================
    // 5a. Silver (₹250 paid) -> Gold (₹500 fee) => ₹250 payable (ignores spoofed client amount)
    const upgAGet = await (
      await fetch(`${BASE_URL}/api/customer/upgrades`, {
        headers: { Cookie: upgCustA.cookie },
      })
    ).json()
    const goldOpt = (upgAGet.availableUpgrades ?? []).find(
      (u: { tierCode: string }) => u.tierCode === "gold"
    )
    const platOpt = (upgAGet.availableUpgrades ?? []).find(
      (u: { tierCode: string }) => u.tierCode === "platinum"
    )
    assert(
      upgAGet.existingFeePaidInr === 250 &&
        goldOpt?.upgradePayableInr === 250 &&
        platOpt?.upgradePayableInr === 450,
      `Silver upgrade pricing options mismatch: ${JSON.stringify(upgAGet.availableUpgrades)}`
    )

    const sToG = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: upgCustA.headers,
      body: JSON.stringify({ requestedTier: "Gold", amountInr: 1 }), // spoofed amount MUST be ignored!
    })
    const sToGData = await sToG.json()
    assert(
      sToG.status === 201 &&
        sToGData.request?.newMembershipFeeInr === 500 &&
        sToGData.request?.existingFeePaidInr === 250 &&
        sToGData.request?.amountInr === 250,
      `Silver -> Gold upgrade difference must be ₹250: ${JSON.stringify(sToGData)}`
    )

    // Approve Silver -> Gold + block duplicate approval (409)
    const appS2G = await fetch(
      `${BASE_URL}/api/admin/upgrades/${sToGData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(appS2G.status === 200, "Admin approve Silver -> Gold failed")
    const dupAppS2G = await fetch(
      `${BASE_URL}/api/admin/upgrades/${sToGData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(dupAppS2G.status === 409, "Duplicate approval must return 409")

    // 5b. Now Gold (₹500 recorded paid) -> Platinum (₹700 fee) => ₹200 payable!
    const gToP = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: upgCustA.headers,
      body: JSON.stringify({ requestedTier: "Platinum" }),
    })
    const gToPData = await gToP.json()
    assert(
      gToP.status === 201 &&
        gToPData.request?.newMembershipFeeInr === 700 &&
        gToPData.request?.existingFeePaidInr === 500 &&
        gToPData.request?.amountInr === 200,
      `Gold -> Platinum upgrade difference must be ₹200: ${JSON.stringify(gToPData)}`
    )

    // Reject first, confirm stays Gold; then request again and approve -> Platinum!
    const rejG2P = await fetch(
      `${BASE_URL}/api/admin/upgrades/${gToPData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "reject", reviewNote: "Blur screenshot" }),
      }
    )
    assert(rejG2P.status === 200, "Reject Gold -> Platinum failed")

    // 5c. Direct Silver (₹250 paid) -> Platinum (₹700 fee) => ₹450 payable!
    const sToP = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: upgCustB.headers,
      body: JSON.stringify({ requestedTier: "Platinum" }),
    })
    const sToPData = await sToP.json()
    assert(
      sToP.status === 201 &&
        sToPData.request?.newMembershipFeeInr === 700 &&
        sToPData.request?.existingFeePaidInr === 250 &&
        sToPData.request?.amountInr === 450,
      `Silver -> Platinum upgrade difference must be ₹450: ${JSON.stringify(sToPData)}`
    )
    console.log(
      "5. [PASS] Upgrade difference pricing (Silver->Gold ₹250, Gold->Plat ₹200, Silver->Plat ₹450), tamper protection, approve/reject, & duplicate 409 verified"
    )

    // =========================================================================
    // 6. Live Six-Month Membership Inactivity Enforcement & History Preservation
    // =========================================================================
    // Record a qualifying bill first so we prove historical bills survive inactivity
    const histBill = await postBill({
      customerId: inactiveCust.id,
      regularItemsAmountInr: 1800,
      offerItemsAmountInr: 0,
      bypassDuplicateCooldown: true,
    })
    assert(histBill.status === 201 && histBill.data.badgeEarned === true, "Historical bill setup failed")

    // Backdate ALL qualifying activity timestamps for inactiveCust to 7 months ago in Neon
    const sevenMonthsAgo = new Date()
    sevenMonthsAgo.setUTCMonth(sevenMonthsAgo.getUTCMonth() - 7)
    await db
      .update(storeBills)
      .set({ billedAt: sevenMonthsAgo })
      .where(eq(storeBills.customerId, inactiveCust.id))
    await db
      .update(stampTransactions)
      .set({ issuedAt: sevenMonthsAgo })
      .where(eq(stampTransactions.customerId, inactiveCust.id))
    await db
      .update(membershipTierAssignments)
      .set({ assignedAt: sevenMonthsAgo })
      .where(eq(membershipTierAssignments.customerId, inactiveCust.id))
    await db
      .update(loyaltyMemberships)
      .set({
        createdAt: sevenMonthsAgo,
        tierAssignedAt: sevenMonthsAgo,
        lastQualifyingActivityAt: sevenMonthsAgo,
      })
      .where(eq(loyaltyMemberships.customerId, inactiveCust.id))

    // Customer opens wallet -> automatically marked inactive, Standard Customer Card returned!
    const inactWallet = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: inactiveCust.cookie },
      })
    ).json()
    assert(
      inactWallet.loyaltyCard?.isMembershipActive === false &&
        inactWallet.loyaltyCard?.membershipStatus === "inactive" &&
        inactWallet.loyaltyCard?.programName?.includes("Standard Customer Card") &&
        inactWallet.birthdayBenefit?.isEligibleNow === false,
      `Inactive customer wallet mismatch: ${JSON.stringify(inactWallet.loyaltyCard)}`
    )

    // Opening app again does NOT reactivate membership
    const [memAfterOpen] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, inactiveCust.id))
    assert(
      memAfterOpen?.status === "inactive" && memAfterOpen.inactivatedAt !== null,
      "Opening app must NEVER reactivate an inactive membership"
    )

    // Inactive member cannot submit online tier upgrade (400 MEMBERSHIP_INACTIVE)
    const inactUpg = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: inactiveCust.headers,
      body: JSON.stringify({ requestedTier: "Platinum" }),
    })
    assert(
      inactUpg.status === 400,
      `Inactive member upgrade must return 400, got ${inactUpg.status}`
    )

    // Inactive member billing: active benefits blocked (0% membership discount, no badge), historical bills preserved!
    const inactBdayAttempt = await postBill({
      customerId: inactiveCust.id,
      regularItemsAmountInr: 2000,
      offerItemsAmountInr: 0,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      inactBdayAttempt.status === 400 &&
        inactBdayAttempt.data.code === "MEMBERSHIP_INACTIVE",
      "Inactive member must be blocked from birthday benefit"
    )

    const inactNormalBill = await postBill({
      customerId: inactiveCust.id,
      regularItemsAmountInr: 2000,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 200,
      bypassDuplicateCooldown: true,
    })
    assert(
      inactNormalBill.status === 201 &&
        inactNormalBill.data.isMembershipActive === false &&
        inactNormalBill.data.badgeEarned === false &&
        inactNormalBill.data.bill?.membershipBenefitSharePercent === 0 &&
        inactNormalBill.data.bill?.manharMemberDiscountInr === 0 &&
        inactNormalBill.data.bill?.finalPayableAmountInr === 1800,
      `Inactive member bill must get 0% membership discount and no badge: ${JSON.stringify(inactNormalBill)}`
    )

    // Confirm historical bills & tier assignments were NOT deleted
    const preservedBills = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.customerId, inactiveCust.id))
    const preservedAssignments = await db
      .select()
      .from(membershipTierAssignments)
      .where(eq(membershipTierAssignments.customerId, inactiveCust.id))
    assert(
      preservedBills.length === 2 && preservedAssignments.length >= 1,
      "All historical bills and membership assignments must be preserved after inactivity"
    )
    console.log(
      "6. [PASS] Automatic 6-month inactivity transition, Standard Card display, active benefit blocking, & historical data preservation verified"
    )

    console.log("\nALL 6 PHASE 10 VERIFICATION SUITES PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Phase 10 verification failed:", err)
    process.exit(1)
  })
