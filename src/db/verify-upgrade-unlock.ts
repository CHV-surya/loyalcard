import fs from "node:fs"
import path from "node:path"
import { config } from "dotenv"
import { asc, eq, inArray } from "drizzle-orm"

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
  const adminEmail = `upgunlock.admin.${suffix}@manharatelier.in`
  const strongPass = "ManharUpg99!"
  const silverPhone = `9822${suffix}`
  const goldPhone = `9833${suffix}`

  const {
    SILVER_UPGRADE_MIN_ACTIVE_BADGES,
    evaluateUpgradeUnlockEligibility,
    getEligibleUpgradeTiers,
  } = await import("../lib/manhar-benefits")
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
    console.log("\nCleaning up Upgrade Unlock test records from Neon PostgreSQL...")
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
      `Running Badge-Based Membership Upgrade Visibility verification against ${BASE_URL}...\n`
    )

    // =========================================================================
    // 1. Pure Domain Logic Assertions (0..8 badges, Silver/Gold/Platinum)
    // =========================================================================
    assert(
      SILVER_UPGRADE_MIN_ACTIVE_BADGES === 4,
      "SILVER_UPGRADE_MIN_ACTIVE_BADGES must be 4"
    )

    for (const count of [0, 1, 2, 3]) {
      const ev = evaluateUpgradeUnlockEligibility({
        currentTier: "silver",
        activeQualifyingBadges: count,
      })
      const tiers = getEligibleUpgradeTiers({
        currentTier: "silver",
        activeQualifyingBadges: count,
      })
      assert(
        !ev.isUpgradeUnlocked &&
          ev.remainingBadgesToUnlock === 4 - count &&
          tiers.length === 0,
        `Silver with ${count} badges must have upgrades hidden`
      )
    }

    for (const count of [4, 5, 6, 7, 8]) {
      const ev = evaluateUpgradeUnlockEligibility({
        currentTier: "silver",
        activeQualifyingBadges: count,
      })
      const tiers = getEligibleUpgradeTiers({
        currentTier: "silver",
        activeQualifyingBadges: count,
      })
      assert(
        ev.isUpgradeUnlocked &&
          ev.remainingBadgesToUnlock === 0 &&
          JSON.stringify(tiers) === JSON.stringify(["gold", "platinum"]),
        `Silver with ${count} badges must unlock both Gold & Platinum`
      )
    }

    for (const count of [0, 1, 3, 4, 8]) {
      const goldTiers = getEligibleUpgradeTiers({
        currentTier: "gold",
        activeQualifyingBadges: count,
      })
      assert(
        JSON.stringify(goldTiers) === JSON.stringify(["platinum"]),
        `Gold with ${count} badges must remain unaffected and see Platinum`
      )
      const platTiers = getEligibleUpgradeTiers({
        currentTier: "platinum",
        activeQualifyingBadges: count,
      })
      assert(
        platTiers.length === 0,
        `Platinum with ${count} badges must have no upgrades`
      )
    }

    assert(
      getEligibleUpgradeTiers({
        currentTier: "silver",
        activeQualifyingBadges: 6,
        isMembershipActive: false,
      }).length === 0,
      "Inactive Silver member must not see upgrades"
    )
    console.log(
      "1. [PASS] Pure domain rules verified for Silver (0–8), Gold (0–8), Platinum (0–8), and inactive memberships"
    )

    // =========================================================================
    // 2. Static UI Source Verification (Hidden, not merely disabled)
    // =========================================================================
    const privilegesSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/customer/member-privileges-section.tsx"
      ),
      "utf8"
    )
    const paymentSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/customer/(app)/payment/page.tsx"),
      "utf8"
    )
    assert(
      privilegesSrc.includes("eligibility.isUpgradeUnlocked") &&
        privilegesSrc.includes("data-upgrade-unlock-notice"),
      "MemberPrivilegesSection must gate upgrade links on eligibility.isUpgradeUnlocked"
    )
    assert(
      paymentSrc.includes("isSilverUpgradeLocked") &&
        paymentSrc.includes('data-upgrade-locked="true"') &&
        paymentSrc.includes('ctx.currentTier === "platinum"'),
      "Payment page must hide upgrade options when Silver has < 4 active badges and preserve Platinum Highest Membership notice"
    )
    const signupSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/customer/customer-signup-form.tsx"
      ),
      "utf8"
    )
    assert(
      signupSrc.includes('label="Date of Birth"') &&
        signupSrc.includes('register("birthday")'),
      "Customer signup form must ask for Date of Birth"
    )
    console.log(
      "2. [PASS] UI components hide (do not merely disable) Gold & Platinum upgrade options until 4 active badges; signup asks Date of Birth"
    )

    // =========================================================================
    // 3. Provision Temporary Admin Account
    // =========================================================================
    await db
      .insert(roles)
      .values({
        code: "admin",
        name: "Store Administrator",
        description: "Full store access",
        permissions: [...ROLE_PERMISSIONS.admin],
      })
      .onConflictDoNothing({ target: roles.code })

    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)
    assert(adminRole, "Admin role not found")

    const authCtx = await auth.$context
    const passwordHash = await authCtx.password.hash(strongPass)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "Upgrade QA Admin",
        fullName: "Upgrade QA Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "UA",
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
      designation: "Store Administrator",
      joinedAt: new Date().toISOString().slice(0, 10),
    })

    const adminLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        email: adminEmail,
        password: strongPass,
      }),
    })
    assert(
      adminLoginRes.status === 200,
      `Admin login failed (${adminLoginRes.status})`
    )
    const adminCookie = extractCookie(adminLoginRes)
    const adminHeaders = {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      Origin: BASE_URL,
    }

    // =========================================================================
    // 4. Register Fresh Customer via Public Signup -> Defaults to Silver (0 badges)
    // =========================================================================
    const signupRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Silver Unlock QA",
        phone: silverPhone,
        birthday: "1996-08-21",
        password: "test",
      }),
    })
    assert(
      signupRes.status === 201,
      `Customer signup failed: ${signupRes.status}`
    )
    const silverCookie = extractCookie(signupRes)
    const silverHeaders = {
      "Content-Type": "application/json",
      Cookie: silverCookie,
      Origin: BASE_URL,
    }
    const signupData = await signupRes.json()
    const silverCustomerId = signupData.customerProfile.id as string
    const silverCode = signupData.customerProfile.membershipCode as string
    createdCustomerIds.push(silverCustomerId)
    createdUserIds.push(signupData.user.id as string)

    assert(
      signupData.customerProfile.tier === "silver" &&
        signupData.customerProfile.currentStamps === 0,
      "Newly registered customer must default to Silver with 0 badges"
    )
    assert(
      signupData.customerProfile.birthday === "1996-08-21",
      `Signup birthday must be stored, got ${signupData.customerProfile.birthday}`
    )

    // Future / invalid birthdays must be rejected server-side
    for (const badBirthday of ["2999-01-01", "2001-02-30"]) {
      const badRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName: "Bad Birthday QA",
          phone: `9811${suffix}`,
          birthday: badBirthday,
          password: "test",
        }),
      })
      assert(
        badRes.status === 400,
        `Invalid birthday ${badBirthday} must be rejected with 400, got ${badRes.status}`
      )
    }
    console.log(
      `3. [PASS] Fresh customer ${silverCode} registered with default Silver membership (0 badges), birthday stored, invalid birthdays rejected`
    )

    let billSeq = 1
    async function billCustomer(opts: {
      membershipCode: string
      regularItemsAmountInr: number
      isExchangePurchase?: boolean
      applyNinthReward?: boolean
    }) {
      const billNo = `UPGQA-${suffix}-${billSeq++}`
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          customerId: opts.membershipCode,
          manualBillNumber: billNo,
          regularItemsAmountInr: opts.regularItemsAmountInr,
          offerItemsAmountInr: 0,
          manharOfferDiscountInr: 0,
          offerItemDiscountInr: 0,
          isExchangePurchase: opts.isExchangePurchase ?? false,
          applyNinthPurchaseReward: opts.applyNinthReward ?? false,
          bypassDuplicateCooldown: true,
        }),
      })
      const data = await res.json()
      assert(
        res.status === 201,
        `Billing ${billNo} failed (${res.status}): ${JSON.stringify(data)}`
      )
      return data
    }

    async function assertUpgradeState(
      cookieHeaders: Record<string, string>,
      expected: {
        activeBadges: number
        unlocked: boolean
        tiers: string[]
      },
      label: string
    ) {
      const [upgRes, walRes] = await Promise.all([
        fetch(`${BASE_URL}/api/customer/upgrades`, { headers: cookieHeaders }),
        fetch(`${BASE_URL}/api/customer/wallet`, { headers: cookieHeaders }),
      ])
      assert(upgRes.status === 200, `${label}: upgrades GET ${upgRes.status}`)
      assert(walRes.status === 200, `${label}: wallet GET ${walRes.status}`)
      const upg = await upgRes.json()
      const wal = await walRes.json()
      const actualTiers = (upg.availableUpgrades ?? []).map(
        (u: { tierCode: string }) => u.tierCode
      )

      assert(
        upg.activeQualifyingBadges === expected.activeBadges &&
          upg.isUpgradeUnlocked === expected.unlocked &&
          JSON.stringify(actualTiers) === JSON.stringify(expected.tiers),
        `${label}: upgrades mismatch — got active=${upg.activeQualifyingBadges}, unlocked=${upg.isUpgradeUnlocked}, tiers=${JSON.stringify(actualTiers)}`
      )
      assert(
        wal.loyaltyCard.stampsCollected === expected.activeBadges &&
          wal.upgradeEligibility?.isUpgradeUnlocked === expected.unlocked,
        `${label}: wallet mismatch — got stamps=${wal.loyaltyCard.stampsCollected}, unlocked=${wal.upgradeEligibility?.isUpgradeUnlocked}`
      )
    }

    // =========================================================================
    // 5. Verify 0, 1, 2, 3 Active Badges + Exchange Purchases -> Options Hidden & POST 403
    // =========================================================================
    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 0, unlocked: false, tiers: [] },
      "Silver 0 badges"
    )

    // Direct API POST must be rejected at 0 badges
    for (const tier of ["gold", "platinum"] as const) {
      const blockedRes = await fetch(`${BASE_URL}/api/customer/upgrades`, {
        method: "POST",
        headers: silverHeaders,
        body: JSON.stringify({ requestedTier: tier }),
      })
      const blockedBody = await blockedRes.json()
      assert(
        blockedRes.status === 403 &&
          blockedBody.code === "INSUFFICIENT_BADGES_FOR_UPGRADE",
        `Silver at 0 badges POST ${tier} must be 403 INSUFFICIENT_BADGES_FOR_UPGRADE, got ${blockedRes.status}`
      )
    }

    // Exchange purchase must NOT earn a badge or unlock upgrades
    const exch0 = await billCustomer({
      membershipCode: silverCode,
      regularItemsAmountInr: 2500,
      isExchangePurchase: true,
    })
    assert(exch0.badgeEarned === false, "Exchange purchase must not earn a badge")
    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 0, unlocked: false, tiers: [] },
      "Silver after exchange at 0 badges"
    )

    // Earn badges 1, 2, 3 -> still hidden at every step
    for (const expectedCount of [1, 2, 3]) {
      const billed = await billCustomer({
        membershipCode: silverCode,
        regularItemsAmountInr: 1200,
      })
      assert(
        billed.badgeEarned === true,
        `Qualifying bill #${expectedCount} must earn badge`
      )
      await assertUpgradeState(
        silverHeaders,
        { activeBadges: expectedCount, unlocked: false, tiers: [] },
        `Silver ${expectedCount} badges`
      )
      const blocked = await fetch(`${BASE_URL}/api/customer/upgrades`, {
        method: "POST",
        headers: silverHeaders,
        body: JSON.stringify({ requestedTier: "gold" }),
      })
      assert(
        blocked.status === 403,
        `Silver at ${expectedCount} badges must still be blocked (403)`
      )
    }

    // Exchange purchase at 3 badges must STILL keep count at 3 and options hidden
    const exch3 = await billCustomer({
      membershipCode: silverCode,
      regularItemsAmountInr: 3000,
      isExchangePurchase: true,
    })
    assert(
      exch3.badgeEarned === false,
      "Exchange purchase at 3 badges must not earn a 4th badge"
    )
    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 3, unlocked: false, tiers: [] },
      "Silver after exchange at 3 badges"
    )
    console.log(
      "4. [PASS] Silver with 0, 1, 2, 3 active badges + exchange purchases keeps Gold & Platinum hidden (and blocks API POST with 403)"
    )

    // =========================================================================
    // 6. Badge #4 Unlocks BOTH Gold & Platinum
    // =========================================================================
    const bill4 = await billCustomer({
      membershipCode: silverCode,
      regularItemsAmountInr: 1000, // exact Silver threshold
    })
    assert(bill4.badgeEarned === true, "4th qualifying purchase must earn badge")
    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 4, unlocked: true, tiers: ["gold", "platinum"] },
      "Silver 4 badges"
    )
    console.log(
      "5. [PASS] Silver at 4 active badges unlocks BOTH Gold & Platinum upgrade options"
    )

    // =========================================================================
    // 7. Expired Badge Does Not Count (4 -> 1 expired => 3 active => hidden again!)
    // =========================================================================
    const silverStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, silverCustomerId))
      .orderBy(asc(stampTransactions.issuedAt))
    assert(silverStamps.length === 4, "Expected 4 stamp rows")

    // Expire the oldest badge (> 1 year old)
    const twoYearsAgo = new Date()
    twoYearsAgo.setUTCFullYear(twoYearsAgo.getUTCFullYear() - 2)
    const expiredIso = new Date(
      Date.UTC(
        twoYearsAgo.getUTCFullYear() + 1,
        twoYearsAgo.getUTCMonth(),
        twoYearsAgo.getUTCDate()
      )
    )
      .toISOString()
      .slice(0, 10)

    await db
      .update(stampTransactions)
      .set({ issuedAt: twoYearsAgo, expiryDate: expiredIso })
      .where(eq(stampTransactions.id, silverStamps[0].id))

    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 3, unlocked: false, tiers: [] },
      "Silver after 1 of 4 badges expired (3 active)"
    )
    const postAfterExpiry = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverHeaders,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    assert(
      postAfterExpiry.status === 403,
      "Expired badge must not count toward 4-badge upgrade unlock"
    )
    console.log(
      "6. [PASS] Expiring 1 of 4 badges reduces active count to 3 and immediately re-hides & blocks upgrades"
    )

    // =========================================================================
    // 8. Earn Badges Back to 4, 5, 6, 7, 8 -> Both Options Visible at Every Step
    // =========================================================================
    for (const expectedActive of [4, 5, 6, 7, 8]) {
      const billed = await billCustomer({
        membershipCode: silverCode,
        regularItemsAmountInr: 1500,
      })
      assert(
        billed.badgeEarned === true,
        `Qualifying bill reaching ${expectedActive} active badges must earn badge`
      )
      await assertUpgradeState(
        silverHeaders,
        {
          activeBadges: expectedActive,
          unlocked: true,
          tiers: ["gold", "platinum"],
        },
        `Silver ${expectedActive} active badges`
      )
    }
    console.log(
      "7. [PASS] Silver at 4, 5, 6, 7, and 8 active badges shows BOTH Gold & Platinum upgrade options"
    )

    // =========================================================================
    // 9. Ninth Reward Purchase Does NOT Count as an Additional Regular Badge
    // =========================================================================
    const ninthBill = await billCustomer({
      membershipCode: silverCode,
      regularItemsAmountInr: 1200,
      applyNinthReward: true,
    })
    assert(
      ninthBill.rewardRedeemed === true && ninthBill.badgeEarned === false,
      "9th purchase must redeem reward and must NOT earn an extra regular badge"
    )
    await assertUpgradeState(
      silverHeaders,
      { activeBadges: 0, unlocked: false, tiers: [] },
      "Silver after 9th-purchase reward cycle reset (0 active regular badges in new cycle)"
    )
    console.log(
      "8. [PASS] 9th reward purchase does not count as a regular badge; new cycle starts cleanly at 0 active badges"
    )

    // =========================================================================
    // 10. Existing Gold & Platinum Members Remain Unaffected (0 badges still allowed!)
    // =========================================================================
    const goldSignupRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Existing Gold QA",
        phone: goldPhone,
        password: "test",
      }),
    })
    assert(goldSignupRes.status === 201, "Second customer signup failed")
    const goldCookie = extractCookie(goldSignupRes)
    const goldHeaders = {
      "Content-Type": "application/json",
      Cookie: goldCookie,
      Origin: BASE_URL,
    }
    const goldSignupData = await goldSignupRes.json()
    const goldCustomerId = goldSignupData.customerProfile.id as string
    createdCustomerIds.push(goldCustomerId)
    createdUserIds.push(goldSignupData.user.id as string)

    // Admin assigns Gold membership (0 badges!)
    const assignGoldRes = await fetch(
      `${BASE_URL}/api/admin/customers/${goldCustomerId}/membership`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ tier: "gold", notes: "Existing Gold member QA" }),
      }
    )
    assert(assignGoldRes.status === 200, "Admin assign Gold failed")

    // Gold with 0 badges MUST still see Platinum upgrade and be able to submit + get approved!
    await assertUpgradeState(
      goldHeaders,
      { activeBadges: 0, unlocked: true, tiers: ["platinum"] },
      "Existing Gold with 0 badges"
    )

    const goldToPlatRes = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: goldHeaders,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    const goldToPlatData = await goldToPlatRes.json()
    assert(
      goldToPlatRes.status === 201 &&
        goldToPlatData.request?.requestedTier === "platinum" &&
        goldToPlatData.request?.amountInr === 200,
      `Existing Gold (0 badges) upgrade to Platinum failed: ${JSON.stringify(goldToPlatData)}`
    )

    // Admin approves Gold -> Platinum (existing approval workflow unchanged)
    const approveRes = await fetch(
      `${BASE_URL}/api/admin/upgrades/${goldToPlatData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          decision: "approve",
          reviewNote: "Verified Gold -> Platinum QA",
        }),
      }
    )
    assert(approveRes.status === 200, "Admin approval of Gold -> Platinum failed")

    // Platinum member (0 badges) remains Platinum, never downgraded, no upgrades shown
    const platCheckRes = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      headers: goldHeaders,
    })
    const platCheckData = await platCheckRes.json()
    assert(
      platCheckRes.status === 200 &&
        platCheckData.currentTier === "platinum" &&
        (platCheckData.availableUpgrades ?? []).length === 0,
      `Platinum member state mismatch: ${JSON.stringify(platCheckData)}`
    )
    console.log(
      "9. [PASS] Existing Gold (0 badges -> Platinum visible & approved) and Platinum members remain completely unaffected"
    )

    console.log(
      "\nALL BADGE-BASED MEMBERSHIP UPGRADE VISIBILITY TESTS PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
