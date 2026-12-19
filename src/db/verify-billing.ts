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
  const adminEmail = `bill.admin.${suffix}@manharatelier.in`
  const staffEmail = `bill.staff.${suffix}@manharatelier.in`
  const custEmail = `bill.cust.${suffix}@example.com`
  const custPhone = `9661${suffix}`
  const strongPass = "ManharBill99!"

  const { ADMIN_NAV_ITEMS } = await import("../constants/navigation")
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
    storeBills,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  async function cleanup() {
    console.log("\nCleaning up Billing test records from Neon PostgreSQL...")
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
    console.log("Cleanup complete.")
  }

  try {
    console.log(
      `Running Counter Billing & Loyalty Automation tests against ${BASE_URL}...\n`
    )

    // 1. Verify exact Admin Sidebar Navigation Order (Rewards, Notifications & Reports removed; Search Bill added)
    const expectedOrder = [
      "Dashboard",
      "Scan & Stamp",
      "Search Bill",
      "Customers",
      "Campaigns",
      "Instagram Updates",
      "Store Settings",
    ]
    const actualOrder = ADMIN_NAV_ITEMS.map((item) => item.title)
    assert(
      actualOrder.length === expectedOrder.length &&
        actualOrder.every((label, idx) => label === expectedOrder[idx]) &&
        !actualOrder.includes("Rewards") &&
        !actualOrder.includes("Notifications") &&
        !actualOrder.includes("Reports"),
      `Sidebar order mismatch. Expected ${JSON.stringify(expectedOrder)}, got ${JSON.stringify(actualOrder)}`
    )
    console.log(
      "1. [PASS] Admin sidebar order verified (Rewards, Notifications & Reports removed)"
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
        name: "Billing Test Admin",
        fullName: "Billing Test Admin",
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
      joinedAt: today,
      isActive: true,
    })

    const [staffUser] = await db
      .insert(users)
      .values({
        name: "Billing Test Staff",
        fullName: "Billing Test Staff",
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
      designation: "Counter Associate",
      joinedAt: today,
      isActive: true,
    })

    const adminLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(adminLogin.status === 200, "Admin login must succeed")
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
    assert(staffLogin.status === 200, "Staff login must succeed")
    const staffHeaders = {
      "Content-Type": "application/json",
      Cookie: extractCookie(staffLogin),
      Origin: BASE_URL,
    }

    // Create Silver, Gold, and Platinum customers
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
          birthday: "1993-08-20",
          tier,
        }),
      })
      const data = await res.json()
      assert(
        res.status === 201 && data.customer?.tier === tier,
        `Failed to create ${tier} customer`
      )
      createdCustomerIds.push(data.customer.id)
      return data.customer as { id: string; customerId: string; tier: string }
    }

    const silverCust = await createTierCustomer(
      "Billing Silver Patron",
      `+91 9662${suffix}`,
      `bill.silver.${suffix}@example.com`,
      "Silver"
    )
    const goldCust = await createTierCustomer(
      "Billing Gold Patron",
      `+91 9663${suffix}`,
      `bill.gold.${suffix}@example.com`,
      "Gold"
    )
    const platCust = await createTierCustomer(
      "Billing Platinum Patron",
      `+91 9664${suffix}`,
      `bill.plat.${suffix}@example.com`,
      "Platinum"
    )

    // 2. QR Scanning & Manual Lookup Verification
    const qrRes = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        payload: `vastra:member:${silverCust.customerId}`,
        mode: "qr",
      }),
    })
    const qrData = await qrRes.json()
    assert(
      qrRes.status === 200 &&
        qrData.customer?.customerId === silverCust.customerId &&
        Array.isArray(qrData.eligibleVouchers),
      "QR lookup must return verified customer and eligibleVouchers array"
    )

    const manualRes = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        payload: goldCust.customerId,
        mode: "manual",
      }),
    })
    assert(manualRes.status === 200, "Manual ID lookup must succeed")
    console.log("2. [PASS] QR scanning & manual membership ID lookup verified")

    let billSeq = 0
    async function postBill(body: Record<string, unknown>, headers = staffHeaders) {
      billSeq += 1
      const payload = {
        manualBillNumber: `MNH-BV-${suffix}-${billSeq}`,
        ...body,
      }
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      return { status: res.status, data }
    }

    // 3. Inclusive Threshold Boundaries (>=) + Non-Qualifying Bill Recording (dynamic against configured tier minimums)
    const tiersRes = await fetch(`${BASE_URL}/api/admin/membership-tiers`, {
      headers: { Cookie: adminHeaders.Cookie },
    })
    const tiersData = (await tiersRes.json()) as {
      tiers?: { tierCode: string; minQualifyingPurchaseInr: number }[]
    }
    const minByTier = new Map<string, number>()
    for (const t of tiersData.tiers ?? []) {
      minByTier.set(t.tierCode, Number(t.minQualifyingPurchaseInr))
    }
    const silverMin = minByTier.get("silver") ?? 1000
    const goldMin = minByTier.get("gold") ?? 1500
    const platMin = minByTier.get("platinum") ?? 2000

    // Silver: (silverMin - 1) recorded without badge, silverMin earns 1 badge
    const sBelow = await postBill({
      customerId: silverCust.id,
      originalAmountInr: silverMin - 1,
      itemDescription: "Cotton Pocket Square",
      bypassDuplicateCooldown: true,
    })
    assert(
      sBelow.status === 201 &&
        sBelow.data.badgeEarned === false &&
        sBelow.data.currentStamps === 0 &&
        sBelow.data.bill?.originalAmountInr === silverMin - 1 &&
        sBelow.data.bill?.manharOfferDiscountInr === 0 &&
        sBelow.data.bill?.manharMemberDiscountInr === 0 &&
        sBelow.data.bill?.finalPayableAmountInr === silverMin - 1,
      `Silver ₹${silverMin - 1} must record bill with no badge and ₹${silverMin - 1} payable: ${JSON.stringify(sBelow)}`
    )

    const sExact = await postBill({
      customerId: silverCust.id,
      originalAmountInr: silverMin,
      itemDescription: "Linen Shirt",
      bypassDuplicateCooldown: true,
    })
    assert(
      sExact.status === 201 &&
        sExact.data.badgeEarned === true &&
        sExact.data.currentStamps === 1,
      `Silver ₹${silverMin} must earn 1 badge: ${JSON.stringify(sExact)}`
    )

    // Gold: (goldMin - 1) recorded without badge, goldMin earns 1 badge
    const gBelow = await postBill({
      customerId: goldCust.id,
      originalAmountInr: goldMin - 1,
      itemDescription: "Silk Tie",
      bypassDuplicateCooldown: true,
    })
    assert(
      gBelow.status === 201 &&
        gBelow.data.badgeEarned === false &&
        gBelow.data.currentStamps === 0,
      `Gold ₹${goldMin - 1} must record bill without badge`
    )
    const gExact = await postBill({
      customerId: goldCust.id,
      originalAmountInr: goldMin,
      itemDescription: "Festive Kurta",
      bypassDuplicateCooldown: true,
    })
    assert(
      gExact.status === 201 &&
        gExact.data.badgeEarned === true &&
        gExact.data.currentStamps === 1,
      `Gold ₹${goldMin} must earn 1 badge`
    )

    // Platinum: (platMin - 1) recorded without badge, platMin earns 1 badge
    const pBelow = await postBill({
      customerId: platCust.id,
      originalAmountInr: platMin - 1,
      itemDescription: "Embroidered Stole",
      bypassDuplicateCooldown: true,
    })
    assert(
      pBelow.status === 201 &&
        pBelow.data.badgeEarned === false &&
        pBelow.data.currentStamps === 0,
      `Platinum ₹${platMin - 1} must record bill without badge`
    )
    const pExact = await postBill({
      customerId: platCust.id,
      originalAmountInr: platMin,
      itemDescription: "Bandhgala Jacket",
      bypassDuplicateCooldown: true,
    })
    assert(
      pExact.status === 201 &&
        pExact.data.badgeEarned === true &&
        pExact.data.currentStamps === 1,
      `Platinum ₹${platMin} must earn 1 badge`
    )
    console.log(
      `3. [PASS] Inclusive thresholds (₹${silverMin - 1}/₹${silverMin}, ₹${goldMin - 1}/₹${goldMin}, ₹${platMin - 1}/₹${platMin}) & non-qualifying bill logging verified`
    )

    // 4. Complete Remaining 7 Qualifying Bills -> Unlock Tier Rewards
    async function completeSevenBills(
      customerId: string,
      amount: number,
      label: string
    ) {
      let lastRes: { status: number; data: Record<string, unknown> } | null =
        null
      for (let i = 2; i <= 8; i += 1) {
        lastRes = await postBill({
          customerId,
          originalAmountInr: amount,
          itemDescription: `${label} Garment #${i}`,
          bypassDuplicateCooldown: true,
        })
        assert(
          lastRes.status === 201 && lastRes.data.badgeEarned === true,
          `${label} bill #${i} must earn badge`
        )
      }
      assert(
        lastRes?.data.rewardJustCompleted === true &&
          lastRes?.data.currentStamps === 8 &&
          lastRes?.data.isEligibleForNinthReward === true,
        `${label} 8th bill must complete outer 8 badges and unlock 9th-purchase reward`
      )
      return true
    }

    await completeSevenBills(silverCust.id, 1100, "Silver")
    await completeSevenBills(goldCust.id, 1600, "Gold")
    await completeSevenBills(platCust.id, 2200, "Platinum")

    // Verify QR scan surfaces 9th-purchase reward eligibility for staff during billing
    const qrWithReward = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        payload: `vastra:member:${silverCust.customerId}`,
        mode: "qr",
      }),
    })
    const qrWithRewardData = await qrWithReward.json()
    assert(
      qrWithRewardData.isEligibleForNinthReward === true,
      "QR scan must surface 9th-purchase reward eligibility at 8/8"
    )
    console.log(
      "4. [PASS] Automatic 8-badge outer completion & 9th-purchase reward eligibility detection verified"
    )

    // 5. Reward NOT Applied on Bill -> Progress Stays 8/8 & 9th-Purchase Reward Remains Eligible
    const skipRewardBill = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 1200,
      itemDescription: "Saving 9th-purchase reward for later",
      bypassDuplicateCooldown: true,
    })
    assert(
      skipRewardBill.status === 201 &&
        skipRewardBill.data.rewardRedeemed === false &&
        skipRewardBill.data.cycleResetApplied === false &&
        skipRewardBill.data.currentStamps === 8 &&
        skipRewardBill.data.isEligibleForNinthReward === true,
      "Skipping 9th-purchase reward on bill must preserve eligibility and NOT reset 8/8 progress"
    )
    console.log(
      "5. [PASS] Unapplied 9th-purchase reward remains eligible & badge progress preserved at 8/8"
    )

    // 6. Atomic 9th-Purchase Reward Redemption on Bill Confirmation
    // Silver: ₹500 credit (min bill ₹1,500). Below-min ₹1,499 MUST reject with 400!
    const silverMinFail = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 1499,
      itemDescription: "Silver Below-Min 9th Test",
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverMinFail.status === 400 &&
        silverMinFail.data.code === "NINTH_REWARD_MIN_PURCHASE_NOT_MET",
      `Silver below-min 9th bill (₹1,499) must reject with 400: ${JSON.stringify(silverMinFail)}`
    )

    // Silver: ₹1,500 -> ₹500 free purchase credit, ₹1,000 payable
    const silverRedeemBill = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 1500,
      itemDescription: "Silver 9th Purchase Kurta Set",
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverRedeemBill.status === 201 &&
        silverRedeemBill.data.rewardRedeemed === true &&
        silverRedeemBill.data.cycleResetApplied === true &&
        silverRedeemBill.data.currentStamps === 0 &&
        silverRedeemBill.data.bill?.originalAmountInr === 1500 &&
        silverRedeemBill.data.bill?.discountAmountInr === 500 &&
        silverRedeemBill.data.bill?.finalPayableAmountInr === 1000,
      `Silver 9th-purchase reward bill mismatch: ${JSON.stringify(silverRedeemBill)}`
    )

    // Gold: below min (₹2,249) must reject; ₹2,250 -> ₹750 cap, ₹1,500 payable
    const goldMinFail = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 2249,
      itemDescription: "Gold Below-Min 9th Test",
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldMinFail.status === 400 &&
        goldMinFail.data.code === "NINTH_REWARD_MIN_PURCHASE_NOT_MET",
      `Gold below-min 9th bill (₹2,249) must reject with 400: ${JSON.stringify(goldMinFail)}`
    )

    const goldRedeemBill = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 2250,
      itemDescription: "Gold 9th Purchase Tunic",
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldRedeemBill.status === 201 &&
        goldRedeemBill.data.rewardRedeemed === true &&
        goldRedeemBill.data.cycleResetApplied === true &&
        goldRedeemBill.data.currentStamps === 0 &&
        goldRedeemBill.data.bill?.originalAmountInr === 2250 &&
        goldRedeemBill.data.bill?.discountAmountInr === 750 &&
        goldRedeemBill.data.bill?.finalPayableAmountInr === 1500,
      `Gold 9th-purchase reward bill mismatch: ${JSON.stringify(goldRedeemBill)}`
    )

    // Platinum: below min (₹2,998) must reject; concurrent double-redemption race at ₹2,999 -> exactly one 201 (₹1,000 cap, ₹1,999 payable) & one 409!
    const platMinFail = await postBill({
      customerId: platCust.id,
      originalAmountInr: 2998,
      itemDescription: "Platinum Below-Min 9th Test",
      applyNinthPurchaseReward: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      platMinFail.status === 400 &&
        platMinFail.data.code === "NINTH_REWARD_MIN_PURCHASE_NOT_MET",
      `Platinum below-min 9th bill (₹2,998) must reject with 400: ${JSON.stringify(platMinFail)}`
    )

    const [platRaceA, platRaceB] = await Promise.all([
      postBill({
        customerId: platCust.id,
        originalAmountInr: 2999,
        itemDescription: "Platinum 9th Purchase Blazer",
        applyNinthPurchaseReward: true,
        bypassDuplicateCooldown: true,
      }),
      postBill({
        customerId: platCust.id,
        originalAmountInr: 2999,
        itemDescription: "Platinum 9th Purchase Blazer (Concurrent)",
        applyNinthPurchaseReward: true,
        bypassDuplicateCooldown: true,
      }),
    ])
    const raceStatuses = [platRaceA.status, platRaceB.status].sort()
    assert(
      raceStatuses[0] === 201 && raceStatuses[1] === 409,
      `Concurrent 9th-purchase redemption must yield [201, 409], got ${JSON.stringify(raceStatuses)}`
    )
    const platWinner = platRaceA.status === 201 ? platRaceA.data : platRaceB.data
    assert(
      platWinner.rewardRedeemed === true &&
        platWinner.cycleResetApplied === true &&
        platWinner.currentStamps === 0 &&
        platWinner.bill?.originalAmountInr === 2999 &&
        platWinner.bill?.discountAmountInr === 1000 &&
        platWinner.bill?.finalPayableAmountInr === 1999,
      `Platinum 9th-purchase reward bill mismatch: ${JSON.stringify(platWinner)}`
    )
    console.log(
      "6. [PASS] Silver (₹500 / min ₹1,500), Gold (₹750 / min ₹2,250), Platinum (₹1,000 / min ₹2,999) atomic 9th-purchase redemption, min-bill enforcement, cycle reset, & concurrency safety verified"
    )

    // 7. Next Qualifying Purchase After Reset Earns Badge 1/8 of Cycle 2 + History Preserved
    const cycle2First = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 1000,
      itemDescription: "Cycle 2 Opening Shirt",
      bypassDuplicateCooldown: true,
    })
    assert(
      cycle2First.status === 201 &&
        cycle2First.data.badgeEarned === true &&
        cycle2First.data.currentStamps === 1,
      `Next qualifying purchase after reset must earn Badge 1/8: ${JSON.stringify(cycle2First)}`
    )

    // Verify all historical bills (1 non-qualifying + 8 cycle1 + 1 skipped + 1 redeem + 1 cycle2 = 12) preserved
    const profileRes = await fetch(
      `${BASE_URL}/api/admin/customers/${silverCust.id}`,
      { headers: { Cookie: staffHeaders.Cookie } }
    )
    const profileData = await profileRes.json()
    assert(
      profileRes.status === 200 &&
        profileData.customer?.bills?.length === 12 &&
        profileData.customer?.stampHistory?.length === 9 &&
        profileData.customer?.rewardHistory?.length === 1,
      `Historical bills/stamps/redemptions must be preserved: bills=${profileData.customer?.bills?.length}, stamps=${profileData.customer?.stampHistory?.length}, rewards=${profileData.customer?.rewardHistory?.length}`
    )
    console.log(
      "7. [PASS] Next qualifying purchase earns Cycle 2 Badge 1/8 & full billing/stamp/redemption history preserved"
    )

    // 8. Duplicate Submission Prevention (Idempotency Key Replay + Rapid Cooldown 409)
    const idemKey = `verify-idem-${suffix}`
    const firstBill = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 1500,
      itemDescription: "Idempotency Test Kurta",
      idempotencyKey: idemKey,
      bypassDuplicateCooldown: true,
    })
    assert(firstBill.status === 201 && firstBill.data.currentStamps === 1, "Initial idempotent bill must succeed")

    const replayBill = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 1500,
      itemDescription: "Idempotency Test Kurta",
      idempotencyKey: idemKey,
      bypassDuplicateCooldown: true,
    })
    assert(
      replayBill.status === 200 &&
        replayBill.data.idempotentReplay === true &&
        replayBill.data.bill?.id === firstBill.data.bill?.id &&
        replayBill.data.currentStamps === 1,
      `Idempotency replay must return 200 with original bill without creating duplicate bill or badge: ${JSON.stringify(replayBill)}`
    )

    // Without bypassDuplicateCooldown, immediate second bill is rejected with 409 DUPLICATE_RECENT
    const rapidDup = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 1500,
      itemDescription: "Rapid Duplicate Attempt",
    })
    assert(
      rapidDup.status === 409 && rapidDup.data.code === "DUPLICATE_RECENT",
      `Rapid duplicate bill must be rejected with 409 DUPLICATE_RECENT: ${JSON.stringify(rapidDup)}`
    )
    console.log(
      "8. [PASS] Idempotency replay & rapid duplicate cooldown (409) verified"
    )

    // 9. Customer Isolation (403 on Billing API) & Wallet Synchronization
    const custSignup = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Wallet Sync Patron",
        phone: `+91 ${custPhone}`,
        email: custEmail,
        password: strongPass,
      }),
    })
    assert(custSignup.status === 201, "Customer signup must succeed")
    const custCookie = extractCookie(custSignup)
    const [custUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, custEmail))
    createdUserIds.push(custUser.id)
    const [custProf] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, custUser.id))
    createdCustomerIds.push(custProf.id)

    // Customer must receive 403 trying to call POST /api/admin/billing
    const custBillAttempt = await postBill(
      { customerId: custProf.id, originalAmountInr: 5000 },
      { "Content-Type": "application/json", Cookie: custCookie, Origin: BASE_URL }
    )
    assert(
      custBillAttempt.status === 403,
      "Customer must be forbidden (403) from calling counter billing API"
    )

    // Staff bills this Silver customer ₹1,000 -> Customer Wallet reflects 1/8 immediately
    const syncBill = await postBill({
      customerId: custProf.id,
      originalAmountInr: 1000,
      itemDescription: "Sync Check Linen Shirt",
      bypassDuplicateCooldown: true,
    })
    assert(syncBill.status === 201 && syncBill.data.badgeEarned === true, "Staff billing for customer must succeed")

    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: { Cookie: custCookie },
    })
    const walletData = await walletRes.json()
    assert(
      walletRes.status === 200 &&
        walletData.loyaltyCard?.stampsCollected === 1 &&
        walletData.loyaltyCard?.stampsRequired === 8 &&
        walletData.loyaltyCard?.remainingStamps === 7,
      `Customer wallet must immediately reflect 1/8 badge: ${JSON.stringify(walletData.loyaltyCard)}`
    )
    console.log(
      "9. [PASS] Customer 403 RBAC isolation & live customer wallet synchronization verified"
    )

    console.log("\nALL 9 COUNTER BILLING WORKFLOW INTEGRATION TESTS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nBILLING VERIFICATION FAILED:", err)
    process.exit(1)
  })
