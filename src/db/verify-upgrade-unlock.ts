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
  const concurrentSilverPhone = `9823${suffix}`
  const ninthCyclePhone = `9824${suffix}`
  const goldPhone = `9833${suffix}`

  const {
    SILVER_UPGRADE_GOLD_MIN_BADGES,
    SILVER_UPGRADE_PLATINUM_MIN_BADGES,
    MEMBERSHIP_DISCOUNT_SHARE_PERCENT,
    MEMBERSHIP_BIRTHDAY_BENEFIT_INR,
    calculateCategoryBill,
    evaluateTargetUpgradeEligibility,
    evaluateUpgradeUnlockEligibility,
    getAvailableUpgradeTiers,
    getEligibleUpgradeTiers,
  } = await import("../lib/manhar-benefits")
  const { DEFAULT_MEMBERSHIP_TIER_CONFIGS, getTierBadgeStyle } = await import(
    "../lib/membership-rules"
  )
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
      "\nCleaning up Silver 1st-Purchase & Upgrade Eligibility test records from Neon PostgreSQL..."
    )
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
      `Running First Silver Purchase & 5/7 Badge Upgrade Eligibility verification against ${BASE_URL}...\n`
    )

    // =========================================================================
    // 1. Pure Domain Rules (Category Bill Exclusion + 5/7 Upgrade Eligibility)
    // =========================================================================
    assert(
      SILVER_UPGRADE_GOLD_MIN_BADGES === 5 &&
        SILVER_UPGRADE_PLATINUM_MIN_BADGES === 7,
      "Thresholds must be 5 badges for Silver->Gold and 7 badges for Silver->Platinum"
    )
    assert(
      DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver.rewardMaxValueInr === 500 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver.minNinthPurchaseInr === 1500 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver.membershipFeeInr === 250 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.gold.rewardMaxValueInr === 750 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.gold.minNinthPurchaseInr === 2250 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.gold.membershipFeeInr === 500 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.platinum.rewardMaxValueInr === 1000 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.platinum.minNinthPurchaseInr === 2999 &&
        DEFAULT_MEMBERSHIP_TIER_CONFIGS.platinum.membershipFeeInr === 700 &&
        MEMBERSHIP_DISCOUNT_SHARE_PERCENT.silver === 50 &&
        MEMBERSHIP_DISCOUNT_SHARE_PERCENT.gold === 80 &&
        MEMBERSHIP_DISCOUNT_SHARE_PERCENT.platinum === 100 &&
        MEMBERSHIP_BIRTHDAY_BENEFIT_INR.silver === 300 &&
        MEMBERSHIP_BIRTHDAY_BENEFIT_INR.gold === 500 &&
        MEMBERSHIP_BIRTHDAY_BENEFIT_INR.platinum === 700 &&
        getTierBadgeStyle("silver").cardBg.includes("#DCE1E7") &&
        getTierBadgeStyle("gold").cardBg.includes("#063D2E") &&
        getTierBadgeStyle("platinum").cardBg.includes("#561428"),
      "Ninth-purchase rewards, minimums, fees, discounts, birthday caps, and metallic Silver theme mismatch"
    )

    const firstSilverBillMath = calculateCategoryBill({
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 300,
      tier: "silver",
      excludeMembershipDiscount: true,
    })
    assert(
      firstSilverBillMath.totalBillInr === 9500 &&
        firstSilverBillMath.manharOfferDiscountInr === 650 &&
        firstSilverBillMath.offerItemDiscountInr === 300 &&
        firstSilverBillMath.membershipSharePercent === 0 &&
        firstSilverBillMath.membershipDiscountInr === 0 &&
        firstSilverBillMath.totalSavedInr === 950 &&
        firstSilverBillMath.finalPayableInr === 8550,
      `First Silver purchase bill math mismatch: ${JSON.stringify(firstSilverBillMath)}`
    )

    const secondSilverBillMath = calculateCategoryBill({
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 300,
      tier: "silver",
      excludeMembershipDiscount: false,
    })
    assert(
      secondSilverBillMath.membershipSharePercent === 50 &&
        secondSilverBillMath.membershipDiscountInr === 325 &&
        secondSilverBillMath.totalSavedInr === 1275 &&
        secondSilverBillMath.finalPayableInr === 8225,
      `Second Silver purchase bill math mismatch: ${JSON.stringify(secondSilverBillMath)}`
    )

    for (const count of [0, 1, 2, 3, 4]) {
      const goldElig = evaluateTargetUpgradeEligibility({
        currentTier: "silver",
        requestedTier: "gold",
        activeQualifyingBadges: count,
      })
      const platElig = evaluateTargetUpgradeEligibility({
        currentTier: "silver",
        requestedTier: "platinum",
        activeQualifyingBadges: count,
      })
      assert(
        !goldElig.isEligible &&
          goldElig.ineligibilityMessage ===
            "You need to complete 5 badges to upgrade to Gold." &&
          !platElig.isEligible &&
          platElig.ineligibilityMessage ===
            "You need to complete 7 badges to upgrade to Platinum." &&
          getEligibleUpgradeTiers({
            currentTier: "silver",
            activeQualifyingBadges: count,
          }).length === 0,
        `Silver with ${count} badges must fail both Gold & Platinum eligibility with exact messages`
      )
    }

    for (const count of [5, 6]) {
      const goldElig = evaluateTargetUpgradeEligibility({
        currentTier: "silver",
        requestedTier: "gold",
        activeQualifyingBadges: count,
      })
      const platElig = evaluateTargetUpgradeEligibility({
        currentTier: "silver",
        requestedTier: "platinum",
        activeQualifyingBadges: count,
      })
      assert(
        goldElig.isEligible &&
          goldElig.ineligibilityMessage === null &&
          !platElig.isEligible &&
          platElig.ineligibilityMessage ===
            "You need to complete 7 badges to upgrade to Platinum." &&
          JSON.stringify(
            getEligibleUpgradeTiers({
              currentTier: "silver",
              activeQualifyingBadges: count,
            })
          ) === JSON.stringify(["gold"]),
        `Silver with ${count} badges must unlock Gold only and keep Platinum ineligible`
      )
    }

    for (const count of [7, 8]) {
      const ev = evaluateUpgradeUnlockEligibility({
        currentTier: "silver",
        activeQualifyingBadges: count,
      })
      assert(
        ev.goldEligibility.isEligible &&
          ev.platinumEligibility.isEligible &&
          JSON.stringify(
            getEligibleUpgradeTiers({
              currentTier: "silver",
              activeQualifyingBadges: count,
            })
          ) === JSON.stringify(["gold", "platinum"]),
        `Silver with ${count} badges must unlock both Gold & Platinum`
      )
    }

    for (const count of [0, 1, 4, 6, 8]) {
      const goldElig = evaluateTargetUpgradeEligibility({
        currentTier: "gold",
        requestedTier: "platinum",
        activeQualifyingBadges: count,
      })
      assert(
        goldElig.isEligible &&
          goldElig.requiredBadges === 0 &&
          JSON.stringify(getAvailableUpgradeTiers("gold")) ===
            JSON.stringify(["platinum"]),
        `Gold with ${count} badges must preserve existing eligibility for Platinum`
      )
    }
    console.log(
      "1. [PASS] Pure domain rules verified (First Silver discount exclusion + Silver 5/7 upgrade rules + Gold preserved)"
    )

    // =========================================================================
    // 2. Static UI Source Verification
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
    const billingPanelSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/admin/scan-stamp/customer-verification-panel.tsx"
      ),
      "utf8"
    )
    const stampCardSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/components/customer/loyalty-stamp-card.tsx"
      ),
      "utf8"
    )
    assert(
      !privilegesSrc.includes("data-upgrade-unlock-notice") &&
        privilegesSrc.includes("isValidUpgradeTransition(currentCode, plan.tierCode)") &&
        privilegesSrc.includes("#DCE1E7") &&
        privilegesSrc.includes("Min 9th-purchase bill"),
      "MemberPrivilegesSection must use metallic silver theme, show min 9th-purchase bills, and keep upgrades visible"
    )
    assert(
      stampCardSrc.includes("tierStyle.cardBg") &&
        stampCardSrc.includes("#CFD6DE") &&
        stampCardSrc.includes("#063D2E") &&
        stampCardSrc.includes("#3F0D1D") &&
        !stampCardSrc.includes("#FBF8F0"),
      "LoyaltyStampCard must use metallic Silver, deep forest Green Gold, and premium Maroon Platinum themes"
    )
    assert(
      !paymentSrc.includes("data-upgrade-locked") &&
        paymentSrc.includes("data-upgrade-ineligible") &&
        paymentSrc.includes("Proceed to Payment"),
      "Payment page must keep Gold & Platinum visible and enforce eligibility with Proceed to Payment"
    )
    assert(
      billingPanelSrc.includes("isFirstSilverPurchaseDiscountExcluded") &&
        billingPanelSrc.includes("data-first-silver-purchase"),
      "Counter billing panel must reflect server-side first Silver purchase discount exclusion"
    )
    console.log(
      "2. [PASS] UI components keep upgrades visible, enforce 5/7 messages on selection/proceed, & render 1st Silver rule"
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

    async function registerCustomer(name: string, phone: string, birthday: string) {
      const res = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName: name,
          phone,
          birthday,
          password: "test",
        }),
      })
      assert(res.status === 201, `Signup for ${name} failed: ${res.status}`)
      const cookie = extractCookie(res)
      const data = await res.json()
      const custId = data.customerProfile.id as string
      createdCustomerIds.push(custId)
      createdUserIds.push(data.user.id as string)
      const approveRes = await fetch(
        `${BASE_URL}/api/admin/registrations/${custId}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ decision: "approve" }),
        }
      )
      assert(
        approveRes.status === 200,
        `Approve failed for ${name}: ${approveRes.status}`
      )
      const approveData = await approveRes.json()
      return {
        id: custId,
        code: approveData.registration.membershipCode as string,
        tier: approveData.registration.membershipTier as string,
        currentStamps: approveData.registration.currentStamps as number,
        cookie,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: BASE_URL,
        },
      }
    }

    let billSeq = 1
    async function billCustomer(opts: {
      customerId: string
      regularItemsAmountInr: number
      offerItemsAmountInr?: number
      manharOfferDiscountInr?: number
      offerItemDiscountInr?: number
      isExchangePurchase?: boolean
      applyNinthPurchaseReward?: boolean
    }) {
      const billNo = `UPG57-${suffix}-${billSeq++}`
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          customerId: opts.customerId,
          manualBillNumber: billNo,
          regularItemsAmountInr: opts.regularItemsAmountInr,
          offerItemsAmountInr: opts.offerItemsAmountInr ?? 0,
          manharOfferDiscountInr: opts.manharOfferDiscountInr ?? 0,
          offerItemDiscountInr: opts.offerItemDiscountInr ?? 0,
          isExchangePurchase: opts.isExchangePurchase ?? false,
          applyNinthPurchaseReward: opts.applyNinthPurchaseReward ?? false,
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

    // =========================================================================
    // 4. First Silver Qualifying Purchase vs Second Qualifying Purchase
    // =========================================================================
    const silverCust = await registerCustomer(
      "Silver First Bill QA",
      silverPhone,
      "1996-08-21"
    )
    assert(
      silverCust.tier === "silver" && silverCust.currentStamps === 1,
      "Newly approved customer must default to Silver with 1st registration-approval badge"
    )

    // Validate QR endpoint reports first Silver purchase exclusion before 1st qualifying purchase
    const valPreRes = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ payload: silverCust.code, mode: "manual" }),
    })
    const valPreData = await valPreRes.json()
    assert(
      valPreRes.status === 200 &&
        valPreData.isFirstSilverPurchaseDiscountExcluded === true,
      `Validate must flag first Silver purchase exclusion: ${JSON.stringify(valPreData)}`
    )

    // Exchange purchase & below-threshold bill BEFORE 1st qualifying purchase must NOT unlock membership discount or count as badge
    const exchBefore1st = await billCustomer({
      customerId: silverCust.code,
      regularItemsAmountInr: 2000,
      manharOfferDiscountInr: 200,
      isExchangePurchase: true,
    })
    assert(
      exchBefore1st.badgeEarned === false &&
        exchBefore1st.bill.manharOfferDiscountInr === 200 &&
        exchBefore1st.bill.manharMemberDiscountInr === 0 &&
        exchBefore1st.isFirstSilverPurchaseDiscountExcludedNext === true,
      "Exchange before 1st qualifying purchase must exclude membership discount & earn no badge"
    )

    // First Qualifying Silver Purchase (Regular ₹6,500 + Offer ₹3,000, MANHAR Discount ₹650, Offer Discount ₹300)
    // Earns 2nd loyalty badge (after 1st welcome registration-approval badge)
    const firstQualSilver = await billCustomer({
      customerId: silverCust.code,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 300,
    })
    assert(
      firstQualSilver.badgeEarned === true &&
        firstQualSilver.currentStamps === 2 &&
        firstQualSilver.bill.manharOfferDiscountInr === 650 &&
        firstQualSilver.bill.offerItemDiscountInr === 300 &&
        firstQualSilver.bill.membershipBenefitSharePercent === 0 &&
        firstQualSilver.bill.manharMemberDiscountInr === 0 &&
        firstQualSilver.bill.totalSavedInr === 950 &&
        firstQualSilver.bill.finalPayableAmountInr === 8550 &&
        firstQualSilver.isFirstSilverPurchaseDiscountExcludedNext === false,
      `First Silver qualifying purchase mismatch: ${JSON.stringify(firstQualSilver)}`
    )

    // Verify immutable bill snapshot in Neon
    const [firstBillRow] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, firstQualSilver.bill.id))
    assert(
      Number(firstBillRow.manharMemberDiscountInr) === 0 &&
        Number(firstBillRow.membershipBenefitSharePercentSnapshot) === 0 &&
        Number(firstBillRow.manharOfferDiscountInr) === 650 &&
        Number(firstBillRow.offerItemDiscountInr) === 300 &&
        Number(firstBillRow.discountAmountInr) === 950,
      "Immutable 1st Silver snapshot in Neon mismatch"
    )

    // Second Qualifying Silver Purchase -> Normal 50% Silver membership discount MUST apply!
    const secondQualSilver = await billCustomer({
      customerId: silverCust.code,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 300,
    })
    assert(
      secondQualSilver.badgeEarned === true &&
        secondQualSilver.currentStamps === 3 &&
        secondQualSilver.bill.membershipBenefitSharePercent === 50 &&
        secondQualSilver.bill.manharMemberDiscountInr === 325 &&
        secondQualSilver.bill.totalSavedInr === 1275 &&
        secondQualSilver.bill.finalPayableAmountInr === 8225,
      `Second Silver qualifying purchase mismatch: ${JSON.stringify(secondQualSilver)}`
    )
    console.log(
      "3. [PASS] First Silver purchase excludes membership discount (0%) while preserving MANHAR/Offer discounts & earning Badge #1; 2nd purchase applies normal 50%"
    )

    // =========================================================================
    // 5. Concurrent Billing Requests on Fresh Silver Customer (Row Lock Safety)
    // =========================================================================
    const concSilver = await registerCustomer(
      "Concurrent Silver QA",
      concurrentSilverPhone,
      "1997-04-12"
    )
    const [concA, concB] = await Promise.all([
      billCustomer({
        customerId: concSilver.code,
        regularItemsAmountInr: 2000,
        manharOfferDiscountInr: 200,
      }),
      billCustomer({
        customerId: concSilver.code,
        regularItemsAmountInr: 2000,
        manharOfferDiscountInr: 200,
      }),
    ])
    const memberDiscounts = [
      concA.bill.manharMemberDiscountInr as number,
      concB.bill.manharMemberDiscountInr as number,
    ].sort((a, b) => a - b)
    assert(
      concA.badgeEarned === true &&
        concB.badgeEarned === true &&
        JSON.stringify(memberDiscounts) === JSON.stringify([0, 100]),
      `Concurrent Silver bills must apply 0% to exactly one and 50% (₹100) to the other: ${JSON.stringify(memberDiscounts)}`
    )
    console.log(
      "4. [PASS] Concurrent Silver billing requests serialized atomically (one excluded 0%, one 50% ₹100)"
    )

    // =========================================================================
    // 6. Silver Upgrade Eligibility: Visible Options + 5 (Gold) / 7 (Platinum) Enforcement
    // =========================================================================
    async function assertVisibleUpgradeState(
      cookieHeaders: Record<string, string>,
      expected: {
        activeBadges: number
        goldEligible: boolean
        platinumEligible: boolean
      },
      label: string
    ) {
      const res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
        headers: cookieHeaders,
      })
      assert(res.status === 200, `${label}: GET upgrades ${res.status}`)
      const data = await res.json()
      const options = data.availableUpgrades as Array<{
        tierCode: string
        isEligible: boolean
        requiredBadges: number
        ineligibilityMessage: string | null
      }>
      // Both Gold & Platinum MUST remain visible for Silver!
      assert(
        JSON.stringify(options.map((o) => o.tierCode)) ===
          JSON.stringify(["gold", "platinum"]),
        `${label}: Both Gold & Platinum must stay visible, got ${JSON.stringify(options.map((o) => o.tierCode))}`
      )
      const goldOpt = options.find((o) => o.tierCode === "gold")!
      const platOpt = options.find((o) => o.tierCode === "platinum")!
      assert(
        data.activeQualifyingBadges === expected.activeBadges &&
          goldOpt.isEligible === expected.goldEligible &&
          platOpt.isEligible === expected.platinumEligible &&
          (expected.goldEligible ||
            goldOpt.ineligibilityMessage ===
              "You need to complete 5 badges to upgrade to Gold.") &&
          (expected.platinumEligible ||
            platOpt.ineligibilityMessage ===
              "You need to complete 7 badges to upgrade to Platinum."),
        `${label}: eligibility mismatch: ${JSON.stringify({ active: data.activeQualifyingBadges, goldOpt, platOpt })}`
      )
    }

    // silverCust currently has 3 active badges (1st approval + 2 purchases); earn badge #4
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })
    // Exchange purchase at 4 badges must NOT count as badge #5
    await billCustomer({
      customerId: silverCust.code,
      regularItemsAmountInr: 5000,
      isExchangePurchase: true,
    })

    await assertVisibleUpgradeState(
      silverCust.headers,
      { activeBadges: 4, goldEligible: false, platinumEligible: false },
      "Silver 4 badges"
    )

    // Direct API POST at 4 badges -> 403 with exact required messages
    const goldAt4Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "gold" }),
    })
    const goldAt4Body = await goldAt4Res.json()
    assert(
      goldAt4Res.status === 403 &&
        goldAt4Body.error === "You need to complete 5 badges to upgrade to Gold.",
      `Silver with 4 badges POST gold mismatch: ${goldAt4Res.status} ${JSON.stringify(goldAt4Body)}`
    )

    const platAt4Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    const platAt4Body = await platAt4Res.json()
    assert(
      platAt4Res.status === 403 &&
        platAt4Body.error ===
          "You need to complete 7 badges to upgrade to Platinum.",
      `Silver with 4 badges POST platinum mismatch: ${platAt4Res.status} ${JSON.stringify(platAt4Body)}`
    )
    console.log(
      "5. [PASS] Silver with 4 active badges keeps Gold/Platinum visible and rejects both via API with exact 5/7 messages"
    )

    // Earn Badge #5 -> Gold eligible, Platinum STILL ineligible!
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })
    await assertVisibleUpgradeState(
      silverCust.headers,
      { activeBadges: 5, goldEligible: true, platinumEligible: false },
      "Silver 5 badges"
    )

    // Earn Badge #6 -> Platinum STILL rejected with exact message
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })
    await assertVisibleUpgradeState(
      silverCust.headers,
      { activeBadges: 6, goldEligible: true, platinumEligible: false },
      "Silver 6 badges"
    )
    const platAt6Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    const platAt6Body = await platAt6Res.json()
    assert(
      platAt6Res.status === 403 &&
        platAt6Body.error ===
          "You need to complete 7 badges to upgrade to Platinum.",
      `Silver with 6 badges POST platinum mismatch: ${platAt6Res.status} ${JSON.stringify(platAt6Body)}`
    )

    // Expire 2 badges (6 -> 4 active) -> Gold becomes ineligible again too!
    const stampsToExpire = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, silverCust.id))
      .orderBy(asc(stampTransactions.issuedAt))
    assert(stampsToExpire.length === 6, "Expected 6 active stamp rows")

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
      .where(
        inArray(stampTransactions.id, [
          stampsToExpire[0].id,
          stampsToExpire[1].id,
        ])
      )

    await assertVisibleUpgradeState(
      silverCust.headers,
      { activeBadges: 4, goldEligible: false, platinumEligible: false },
      "Silver after 2 of 6 badges expired (4 active)"
    )
    const goldAfterExp = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "gold" }),
    })
    assert(
      goldAfterExp.status === 403,
      "Expired badges must not count toward 5-badge Gold upgrade"
    )
    console.log(
      "6. [PASS] Silver 5/6 badge states & expired-badge exclusion verified (4 active re-locks Gold with 403)"
    )

    // Earn badges 5, 6, 7 -> Silver at 7 active badges can upgrade to Platinum!
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })
    await billCustomer({ customerId: silverCust.code, regularItemsAmountInr: 1200 })

    await assertVisibleUpgradeState(
      silverCust.headers,
      { activeBadges: 7, goldEligible: true, platinumEligible: true },
      "Silver 7 badges"
    )

    const platAt7Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    const platAt7Data = await platAt7Res.json()
    assert(
      platAt7Res.status === 201 &&
        platAt7Data.request?.requestedTier === "platinum" &&
        platAt7Data.request?.amountInr === 450,
      `Silver with 7 badges upgrade to Platinum must succeed (₹450 diff): ${JSON.stringify(platAt7Data)}`
    )
    console.log(
      "7. [PASS] Silver at 7 active badges can upgrade to Platinum (₹450 diff)"
    )

    // =========================================================================
    // 7. Silver at 5 Badges Can Upgrade to Gold + 9th Reward Purchase Excluded
    // =========================================================================
    // cycleSilver starts with 1st approval badge; purchases 2..5 reach 5 active badges
    const cycleSilver = await registerCustomer(
      "Silver 5-Gold & 9th QA",
      ninthCyclePhone,
      "1994-11-05"
    )
    for (let i = 2; i <= 5; i += 1) {
      await billCustomer({
        customerId: cycleSilver.code,
        regularItemsAmountInr: 1200,
      })
    }
    const goldAt5Res = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: cycleSilver.headers,
      body: JSON.stringify({ requestedTier: "gold" }),
    })
    const goldAt5Data = await goldAt5Res.json()
    assert(
      goldAt5Res.status === 201 &&
        goldAt5Data.request?.requestedTier === "gold" &&
        goldAt5Data.request?.amountInr === 250,
      `Silver with 5 badges upgrade to Gold must succeed (₹250 diff): ${JSON.stringify(goldAt5Data)}`
    )

    // Reject that pending request so customer stays Silver and finishes 8 badges + 9th reward
    await fetch(`${BASE_URL}/api/admin/upgrades/${goldAt5Data.request.id}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ decision: "reject", reviewNote: "Test reset" }),
    })
    for (let i = 6; i <= 8; i += 1) {
      await billCustomer({
        customerId: cycleSilver.code,
        regularItemsAmountInr: 1200,
      })
    }
    const ninthBill = await billCustomer({
      customerId: cycleSilver.code,
      regularItemsAmountInr: 1500,
      applyNinthPurchaseReward: true,
    })
    assert(
      ninthBill.rewardRedeemed === true && ninthBill.badgeEarned === false,
      "9th purchase must redeem reward without earning an extra regular badge"
    )
    await assertVisibleUpgradeState(
      cycleSilver.headers,
      { activeBadges: 0, goldEligible: false, platinumEligible: false },
      "Silver after 9th reward reset (0 active badges in new cycle)"
    )
    console.log(
      "8. [PASS] Silver at 5 badges upgrades to Gold (₹250 diff) & 9th reward purchase does not add a regular badge"
    )

    // =========================================================================
    // 8. Existing Gold & Platinum Members Remain Completely Unaffected (0 badges)
    // =========================================================================
    const goldCust = await registerCustomer(
      "Existing Gold QA",
      goldPhone,
      "1993-02-14"
    )
    const assignGoldRes = await fetch(
      `${BASE_URL}/api/admin/customers/${goldCust.id}/membership`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ tier: "gold", notes: "Existing Gold QA" }),
      }
    )
    assert(assignGoldRes.status === 200, "Admin assign Gold failed")

    // Gold 1st purchase still gets normal 80% membership discount
    const goldFirstBill = await billCustomer({
      customerId: goldCust.code,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
    })
    assert(
      goldFirstBill.bill.membershipBenefitSharePercent === 80 &&
        goldFirstBill.bill.manharMemberDiscountInr === 520,
      `Gold 1st purchase must remain 80% (₹520): ${JSON.stringify(goldFirstBill)}`
    )

    // Gold at 1 badge can upgrade to Platinum immediately (existing Gold rule preserved)
    const goldUpgRes = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: goldCust.headers,
      body: JSON.stringify({ requestedTier: "platinum" }),
    })
    const goldUpgData = await goldUpgRes.json()
    assert(
      goldUpgRes.status === 201 && goldUpgData.request?.amountInr === 200,
      `Existing Gold -> Platinum must stay enabled: ${JSON.stringify(goldUpgData)}`
    )
    const approveRes = await fetch(
      `${BASE_URL}/api/admin/upgrades/${goldUpgData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({ decision: "approve", reviewNote: "Verified" }),
      }
    )
    assert(approveRes.status === 200, "Admin approval of Gold -> Platinum failed")

    // Platinum 1st purchase stays 100% unchanged
    const platBill = await billCustomer({
      customerId: goldCust.code,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
    })
    assert(
      platBill.bill.membershipBenefitSharePercent === 100 &&
        platBill.bill.manharMemberDiscountInr === 650,
      `Platinum purchase must remain 100% (₹650): ${JSON.stringify(platBill)}`
    )
    console.log(
      "9. [PASS] Existing Gold (80% discount + 0-badge Platinum upgrade) and Platinum (100% discount) remain unaffected"
    )

    console.log(
      "\nALL FIRST SILVER PURCHASE & 5/7 BADGE UPGRADE ELIGIBILITY TESTS PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
