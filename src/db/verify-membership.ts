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
  const adminEmail = `mem.admin.${suffix}@manharatelier.in`
  const staffEmail = `mem.staff.${suffix}@manharatelier.in`
  const custLoginEmail = `mem.cust.${suffix}@example.com`
  const custLoginPhone = `9771${suffix}`
  const strongPass = "ManharTier99!"

  const { getDb } = await import("./client")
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
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  async function cleanup() {
    console.log("\nCleaning up Membership test records from Neon PostgreSQL...")
    if (createdCustomerIds.length > 0) {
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
      `Running Silver, Gold & Platinum Membership integration tests against ${BASE_URL}...\n`
    )

    // Seed temporary Admin & Staff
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
    const today = new Date().toISOString().slice(0, 10)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "Tier Test Admin",
        fullName: "Tier Test Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "TA",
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
      joinedAt: today,
      isActive: true,
    })

    const [staffUser] = await db
      .insert(users)
      .values({
        name: "Tier Test Staff",
        fullName: "Tier Test Staff",
        email: staffEmail,
        emailVerified: true,
        role: "staff",
        accountType: "store_staff",
        avatarInitials: "TS",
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
      joinedAt: today,
      isActive: true,
    })

    // Login Admin & Staff
    const adminLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(adminLogin.status === 200, "Admin login must succeed")
    const adminCookie = extractCookie(adminLogin)
    const adminHeaders = {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      Origin: BASE_URL,
    }

    const staffLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    assert(staffLogin.status === 200, "Staff login must succeed")
    const staffCookie = extractCookie(staffLogin)
    const staffHeaders = {
      "Content-Type": "application/json",
      Cookie: staffCookie,
      Origin: BASE_URL,
    }

    // 1. Verify Default Silver / Gold / Platinum Tier Configs & RBAC
    const tiersRes = await fetch(`${BASE_URL}/api/admin/membership-tiers`, {
      headers: { Cookie: adminCookie },
    })
    const tiersData = await tiersRes.json()
    assert(
      tiersRes.status === 200 && tiersData.tiers?.length === 3,
      "Must return 3 membership tiers"
    )
    const [silverCfg, goldCfg, platCfg] = tiersData.tiers
    assert(
      silverCfg.membershipFeeInr === 250 &&
        silverCfg.minQualifyingPurchaseInr === 1000 &&
        silverCfg.badgesRequired === 8 &&
        silverCfg.rewardType === "percentage_discount" &&
        silverCfg.rewardPercent === 50,
      `Silver defaults mismatch: ${JSON.stringify(silverCfg)}`
    )
    assert(
      goldCfg.membershipFeeInr === 500 &&
        goldCfg.minQualifyingPurchaseInr === 1500 &&
        goldCfg.badgesRequired === 8 &&
        goldCfg.rewardType === "free_purchase_cap" &&
        goldCfg.rewardMaxValueInr === 800,
      `Gold defaults mismatch: ${JSON.stringify(goldCfg)}`
    )
    assert(
      platCfg.membershipFeeInr === 700 &&
        platCfg.minQualifyingPurchaseInr === 2000 &&
        platCfg.badgesRequired === 8 &&
        platCfg.rewardType === "free_purchase_cap" &&
        platCfg.rewardMaxValueInr === 1000,
      `Platinum defaults mismatch: ${JSON.stringify(platCfg)}`
    )

    // Staff must NOT edit tier configs
    const staffPatchTier = await fetch(
      `${BASE_URL}/api/admin/membership-tiers`,
      {
        method: "PATCH",
        headers: staffHeaders,
        body: JSON.stringify({
          tierCode: "silver",
          membershipFeeInr: 100,
          minQualifyingPurchaseInr: 500,
          badgesRequired: 8,
          rewardType: "percentage_discount",
          rewardPercent: 50,
        }),
      }
    )
    assert(
      staffPatchTier.status === 403,
      "Staff must be forbidden (403) from editing tier configuration"
    )
    console.log("1. [PASS] Silver/Gold/Platinum defaults & Admin-only config RBAC verified")

    // 2. Admin assigns Silver, Gold, and Platinum customers independently
    async function createTierCustomer(
      name: string,
      phone: string,
      email: string,
      tier: "Silver" | "Gold" | "Platinum"
    ) {
      const res = await fetch(`${BASE_URL}/api/admin/customers`, {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({
          fullName: name,
          phone,
          email,
          birthday: "1994-06-15",
          tier,
        }),
      })
      const data = await res.json()
      assert(
        res.status === 201 && data.customer?.tier === tier,
        `Failed to create ${tier} customer: ${JSON.stringify(data)}`
      )
      createdCustomerIds.push(data.customer.id)
      return data.customer as { id: string; customerId: string; tier: string }
    }

    const silverCust = await createTierCustomer(
      "Silver Patron Test",
      `+91 9772${suffix}`,
      `silver.${suffix}@example.com`,
      "Silver"
    )
    const goldCust = await createTierCustomer(
      "Gold Patron Test",
      `+91 9773${suffix}`,
      `gold.${suffix}@example.com`,
      "Gold"
    )
    const platCust = await createTierCustomer(
      "Platinum Patron Test",
      `+91 9774${suffix}`,
      `plat.${suffix}@example.com`,
      "Platinum"
    )

    // Staff must NOT reassign membership category
    const staffAssignRes = await fetch(
      `${BASE_URL}/api/admin/customers/${silverCust.id}/membership`,
      {
        method: "PATCH",
        headers: staffHeaders,
        body: JSON.stringify({ tier: "Platinum" }),
      }
    )
    assert(
      staffAssignRes.status === 403,
      "Staff must be forbidden (403) from changing customer membership tier"
    )

    // Admin CAN change a customer's membership tier & audit row is recorded
    const assignHistoryBefore = await db
      .select()
      .from(membershipTierAssignments)
      .where(eq(membershipTierAssignments.customerId, silverCust.id))
    assert(
      assignHistoryBefore.length === 1,
      "Initial registration must record a membership assignment row"
    )
    console.log("2. [PASS] Admin tier assignment, audit logging, & Staff 403 guard verified")

    // 3. Staff QR Scan returns customer membership category & threshold
    const qrScanGold = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        payload: `vastra:member:${goldCust.customerId}`,
        mode: "qr",
      }),
    })
    const qrScanData = await qrScanGold.json()
    assert(
      qrScanGold.status === 200 &&
        qrScanData.customer?.tier === "Gold" &&
        qrScanData.tierConfig?.membershipFeeInr === 500 &&
        qrScanData.tierConfig?.minQualifyingPurchaseInr === 1500,
      `QR scan must surface Gold tier rules: ${JSON.stringify(qrScanData)}`
    )
    console.log("3. [PASS] Staff QR scan displays customer membership tier & threshold")

    // 4. Inclusive Purchase Thresholds (>=) across Silver, Gold, Platinum
    async function issueBadge(
      customerId: string,
      amount: number,
      note: string
    ) {
      return fetch(`${BASE_URL}/api/admin/stamps`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({
          customerId,
          purchaseAmountInr: amount,
          purchaseNote: note,
          source: "qr_scan",
          bypassDuplicateCooldown: true,
        }),
      })
    }

    // Silver: ₹999 rejected, ₹1,000 accepted
    const sFail = await issueBadge(silverCust.id, 999, "Below Silver ₹999")
    assert(sFail.status === 400, "Silver ₹999 must NOT qualify (min ₹1,000)")
    const sOk = await issueBadge(silverCust.id, 1000, "Qualifying ₹1,000")
    assert(sOk.status === 201, "Silver ₹1,000 must earn 1 badge")

    // Gold: ₹1,499 rejected, ₹1,500 accepted
    const gFail = await issueBadge(goldCust.id, 1499, "Below Gold ₹1,499")
    assert(gFail.status === 400, "Gold ₹1,499 must NOT qualify (min ₹1,500)")
    const gOk = await issueBadge(goldCust.id, 1500, "Qualifying ₹1,500")
    assert(gOk.status === 201, "Gold ₹1,500 must earn 1 badge")

    // Platinum: ₹1,999 rejected, ₹2,000 accepted
    const pFail = await issueBadge(platCust.id, 1999, "Below Platinum ₹1,999")
    assert(pFail.status === 400, "Platinum ₹1,999 must NOT qualify (min ₹2,000)")
    const pOk = await issueBadge(platCust.id, 2000, "Qualifying ₹2,000")
    assert(pOk.status === 201, "Platinum ₹2,000 must earn 1 badge")
    console.log("4. [PASS] Inclusive qualifying thresholds (>=₹1,000 / >=₹1,500 / >=₹2,000) verified")

    // 5. Complete all 8 badges for Silver, Gold, Platinum & verify exact tier voucher generation
    async function completeRemaining7(
      customerId: string,
      qualifyingAmount: number,
      label: string
    ) {
      let lastCodes: string[] = []
      for (let i = 2; i <= 8; i += 1) {
        const res = await issueBadge(
          customerId,
          qualifyingAmount,
          `${label} Purchase #${i}`
        )
        const data = await res.json()
        assert(
          res.status === 201 && data.transaction?.stampsIssued === 1,
          `${label} badge #${i} failed: ${JSON.stringify(data)}`
        )
        if (i === 8) {
          assert(
            data.rewardJustCompleted === true,
            `${label} 8th badge must complete the card`
          )
          lastCodes = data.mintedVoucherCodes ?? []
        }
      }
      // 9th attempt while card full must be rejected (409)
      const overflowRes = await issueBadge(
        customerId,
        qualifyingAmount,
        `${label} Overflow`
      )
      assert(
        overflowRes.status === 409,
        `${label} 9th badge must be blocked (409 CARD_ALREADY_FULL)`
      )
      return lastCodes
    }

    await completeRemaining7(silverCust.id, 1200, "Silver")
    await completeRemaining7(goldCust.id, 1600, "Gold")
    await completeRemaining7(platCust.id, 2100, "Platinum")

    // Verify Silver customer did NOT auto-upgrade tier even after 8 purchases
    const [silverMemAfter8] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, silverCust.id))
    assert(
      silverMemAfter8.tier === "silver" && silverMemAfter8.currentStamps === 8,
      "Purchases must NEVER automatically upgrade customer tier"
    )

    // Locate each customer's tier completion voucher
    async function getTierVoucher(customerId: string, expectedType: string) {
      const rows = await db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, customerId))
      const tierVouchers = rows.filter(
        (v) => v.rewardTypeSnapshot === expectedType
      )
      assert(
        tierVouchers.length === 1,
        `Expected exactly 1 ${expectedType} voucher, found ${tierVouchers.length}`
      )
      return tierVouchers[0]
    }

    const silverVoucher = await getTierVoucher(
      silverCust.id,
      "percentage_discount"
    )
    const goldVoucher = await getTierVoucher(goldCust.id, "free_purchase_cap")
    const platVoucher = await getTierVoucher(platCust.id, "free_purchase_cap")
    assert(
      Number(silverVoucher.rewardPercentSnapshot) === 50 &&
        Number(goldVoucher.rewardMaxValueSnapshotInr) === 800 &&
        Number(platVoucher.rewardMaxValueSnapshotInr) === 1000,
      "Voucher reward snapshots must match Silver 50%, Gold ₹800, Platinum ₹1,000"
    )
    console.log("5. [PASS] 8-badge completion, no auto-upgrade, & unique tier vouchers verified")

    // 6. Redemption Calculations + Duplicate Prevention + Cycle Reset + History Preservation
    // Reject redemption missing originalPurchaseAmountInr for tier voucher
    const missingBillRes = await fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({ voucherCode: silverVoucher.voucherCode }),
    })
    assert(
      missingBillRes.status === 400,
      "Tier voucher redemption without purchase amount must fail with 400"
    )

    // Silver: ₹1,200 -> 50% discount = ₹600 off, ₹600 payable
    const silverRdmRes = await fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        voucherCode: silverVoucher.voucherCode,
        originalPurchaseAmountInr: 1200,
        notes: "Silver 50% test",
      }),
    })
    const silverRdm = await silverRdmRes.json()
    assert(
      silverRdmRes.status === 200 &&
        silverRdm.cycleResetApplied === true &&
        silverRdm.redemption?.originalPurchaseAmountInr === 1200 &&
        silverRdm.redemption?.discountOrRewardValueInr === 600 &&
        silverRdm.redemption?.finalPayableAmountInr === 600,
      `Silver redemption math mismatch: ${JSON.stringify(silverRdm)}`
    )

    // Gold: ₹1,000 -> up to ₹800 free, customer pays ₹200
    const goldRdmRes = await fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        voucherCode: goldVoucher.voucherCode,
        originalPurchaseAmountInr: 1000,
        notes: "Gold ₹800 cap test",
      }),
    })
    const goldRdm = await goldRdmRes.json()
    assert(
      goldRdmRes.status === 200 &&
        goldRdm.cycleResetApplied === true &&
        goldRdm.redemption?.originalPurchaseAmountInr === 1000 &&
        goldRdm.redemption?.discountOrRewardValueInr === 800 &&
        goldRdm.redemption?.finalPayableAmountInr === 200,
      `Gold redemption math mismatch: ${JSON.stringify(goldRdm)}`
    )

    // Duplicate redemption on Gold voucher must fail with 409
    const goldDupRes = await fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        voucherCode: goldVoucher.voucherCode,
        originalPurchaseAmountInr: 1000,
      }),
    })
    assert(
      goldDupRes.status === 409,
      "Reusing redeemed voucher must return 409 ALREADY_REDEEMED"
    )

    // Platinum: ₹1,200 -> up to ₹1,000 free, customer pays ₹200
    const platRdmRes = await fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        voucherCode: platVoucher.voucherCode,
        originalPurchaseAmountInr: 1200,
        notes: "Platinum ₹1,000 cap test",
      }),
    })
    const platRdm = await platRdmRes.json()
    assert(
      platRdmRes.status === 200 &&
        platRdm.cycleResetApplied === true &&
        platRdm.redemption?.originalPurchaseAmountInr === 1200 &&
        platRdm.redemption?.discountOrRewardValueInr === 1000 &&
        platRdm.redemption?.finalPayableAmountInr === 200,
      `Platinum redemption math mismatch: ${JSON.stringify(platRdm)}`
    )

    // Verify cycle reset to 0/8 AND all 8 historical stamp transactions preserved
    const [goldMemReset] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, goldCust.id))
    const goldHistory = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.customerId, goldCust.id))
    assert(
      goldMemReset.currentStamps === 0 &&
        goldMemReset.currentCycleNumber === 2 &&
        goldHistory.length === 8,
      "Cycle reset must zero current badges, increment cycle, & preserve all 8 historical transactions"
    )
    console.log(
      "6. [PASS] Silver (50%), Gold (₹800 cap), Platinum (₹1,000 cap) math, dedupe (409), & cycle reset verified"
    )

    // 7. Customer Wallet displays membership tier, fee, threshold, & reward
    const custSignup = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Wallet Tier Patron",
        phone: `+91 ${custLoginPhone}`,
        email: custLoginEmail,
        password: strongPass,
      }),
    })
    assert(custSignup.status === 201, "Customer signup must succeed")
    const custCookie = extractCookie(custSignup)
    const [custUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, custLoginEmail))
    createdUserIds.push(custUser.id)
    const [custProf] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, custUser.id))
    createdCustomerIds.push(custProf.id)

    // Admin upgrades this customer to Platinum
    const adminUpgradeRes = await fetch(
      `${BASE_URL}/api/admin/customers/${custProf.id}/membership`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          tier: "Platinum",
          notes: "Paid ₹700 Platinum enrollment fee at counter",
        }),
      }
    )
    assert(adminUpgradeRes.status === 200, "Admin tier change must succeed")

    // Customer wallet reflects Platinum rules immediately
    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: { Cookie: custCookie },
    })
    const walletData = await walletRes.json()
    assert(
      walletRes.status === 200 &&
        walletData.loyaltyCard?.tier === "Platinum" &&
        walletData.loyaltyCard?.membershipTier?.membershipFeeInr === 700 &&
        walletData.loyaltyCard?.membershipTier?.minQualifyingPurchaseInr === 2000 &&
        walletData.loyaltyCard?.membershipTier?.rewardMaxValueInr === 1000,
      `Customer wallet must reflect Platinum details: ${JSON.stringify(walletData.loyaltyCard)}`
    )

    // Customer cannot access Admin tier config
    const custTierBlock = await fetch(
      `${BASE_URL}/api/admin/membership-tiers`,
      { headers: { Cookie: custCookie } }
    )
    assert(
      custTierBlock.status === 403,
      "Customer must receive 403 on Admin membership-tiers endpoint"
    )
    console.log("7. [PASS] Admin tier reassignment, Customer mobile wallet display, & isolation verified")

    console.log("\nALL 7 SILVER/GOLD/PLATINUM MEMBERSHIP INTEGRATION TESTS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nMEMBERSHIP VERIFICATION FAILED:", err)
    process.exit(1)
  })
