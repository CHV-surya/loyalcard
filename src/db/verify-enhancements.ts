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

/**
 * Builds a minimal ISO BMFF / MP4 binary with `ftyp` + `moov`/`mvhd` (version 0)
 * encoding the exact requested duration in milliseconds.
 */
function buildSyntheticMp4(durationMs: number): Buffer {
  const ftyp = Buffer.alloc(20)
  ftyp.writeUInt32BE(20, 0)
  ftyp.write("ftyp", 4, "ascii")
  ftyp.write("isom", 8, "ascii")
  ftyp.writeUInt32BE(512, 12)
  ftyp.write("isom", 16, "ascii")

  const mvhd = Buffer.alloc(108)
  mvhd.writeUInt32BE(108, 0)
  mvhd.write("mvhd", 4, "ascii")
  mvhd.writeUInt8(0, 8) // version 0
  mvhd.writeUInt32BE(1000, 20) // timescale = 1000 ticks/sec
  mvhd.writeUInt32BE(durationMs, 24) // duration in ms

  const moov = Buffer.alloc(8 + mvhd.length)
  moov.writeUInt32BE(moov.length, 0)
  moov.write("moov", 4, "ascii")
  mvhd.copy(moov, 8)

  return Buffer.concat([ftyp, moov])
}

function getTodayDateInKolkata(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  const month = parts.find((p) => p.type === "month")?.value ?? "01"
  const day = parts.find((p) => p.type === "day")?.value ?? "01"
  return `1995-${month}-${day}`
}

async function main() {
  const suffix = Date.now().toString().slice(-6)
  const adminEmail = `enh.admin.${suffix}@manharatelier.in`
  const staffEmail = `enh.staff.${suffix}@manharatelier.in`
  const silverEmail = `enh.silver.${suffix}@example.com`
  const goldEmail = `enh.gold.${suffix}@example.com`
  const platEmail = `enh.plat.${suffix}@example.com`
  const strongPass = "ManharEnh99!"

  const { BRAND } = await import("../constants/brand")
  const { CUSTOMER_BOTTOM_NAV_ITEMS } = await import("../constants/navigation")
  const {
    calculateManharDiscount,
    evaluateBirthdayBenefitWindow,
    getAvailableUpgradeTiers,
    isValidUpgradeTransition,
  } = await import("../lib/manhar-benefits")
  const { getDb } = await import("./client")
  const {
    accounts,
    birthdayBenefitRedemptions,
    customerNotifications,
    customerProfiles,
    instagramUpdates,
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
    storeSettings,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdInstagramIds: string[] = []

  // Snapshot original store_settings to restore unconditionally in finally
  const [originalStoreSettings] = await db.select().from(storeSettings).limit(1)

  async function cleanup() {
    console.log("\nCleaning up Enhancements test records from Neon PostgreSQL...")
    if (originalStoreSettings) {
      await db
        .update(storeSettings)
        .set({
          tagline: originalStoreSettings.tagline,
          manharDiscountPercent: originalStoreSettings.manharDiscountPercent,
          storeTimezone: originalStoreSettings.storeTimezone,
          birthdayBenefitMode: originalStoreSettings.birthdayBenefitMode,
          phonepeQrImageUrl: originalStoreSettings.phonepeQrImageUrl,
          adminWhatsappNumber: originalStoreSettings.adminWhatsappNumber,
          updatedAt: new Date(),
        })
        .where(eq(storeSettings.id, originalStoreSettings.id))
    }
    if (createdInstagramIds.length > 0) {
      await db
        .delete(customerNotifications)
        .where(
          inArray(customerNotifications.instagramUpdateId, createdInstagramIds)
        )
      await db
        .delete(instagramUpdates)
        .where(inArray(instagramUpdates.id, createdInstagramIds))
    }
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
      `Running MANHAR Shopping Mall Enhancements verification against ${BASE_URL}...\n`
    )

    // 1. Branding & Customer Home Layout & Bottom Navigation
    assert(
      BRAND.tagline === "MANHAR Shopping Mall",
      `Expected BRAND.tagline === 'MANHAR Shopping Mall', got '${BRAND.tagline}'`
    )
    const manifestRaw = readFileSync(
      join(process.cwd(), "public/manifest.webmanifest"),
      "utf8"
    )
    assert(
      manifestRaw.includes("MANHAR Shopping Mall") &&
        !manifestRaw.includes("Style. Loyalty. Rewards."),
      "manifest.webmanifest must use 'MANHAR Shopping Mall'"
    )
    const homeSource = readFileSync(
      join(process.cwd(), "src/app/customer/(app)/home/page.tsx"),
      "utf8"
    )
    assert(
      !homeSource.includes("Recent Store Visits") &&
        !homeSource.includes("Visit Our Flagship"),
      "Customer Home must remove Recent Store Visits and Visit Our Flagship"
    )
    const idxRewards = homeSource.indexOf("Available Rewards")
    const idxPrivileges = homeSource.indexOf("<MemberPrivilegesSection")
    const idxReels = homeSource.indexOf("<InstagramReelsSection")
    assert(
      idxRewards > 0 && idxPrivileges > idxRewards && idxReels > idxPrivileges,
      "Customer Home order must be Available Rewards -> Member Privileges -> Instagram Reels"
    )
    assert(
      CUSTOMER_BOTTOM_NAV_ITEMS.some(
        (item) => item.title === "Payment" && item.href === "/customer/payment"
      ),
      "Customer bottom navigation must include Payment (/customer/payment)"
    )
    console.log(
      "1. [PASS] Branding ('MANHAR Shopping Mall'), Home section order, & Payment bottom nav verified"
    )

    // 2. Pure Benefit Math & Upgrade Visibility Rules
    assert(
      JSON.stringify(getAvailableUpgradeTiers("Silver")) ===
        JSON.stringify(["gold", "platinum"]),
      "Silver must see gold and platinum upgrades only"
    )
    assert(
      JSON.stringify(getAvailableUpgradeTiers("Gold")) ===
        JSON.stringify(["platinum"]),
      "Gold must see platinum upgrade only"
    )
    assert(
      JSON.stringify(getAvailableUpgradeTiers("Platinum")) ===
        JSON.stringify([]),
      "Platinum must have no higher upgrade options"
    )
    assert(
      !isValidUpgradeTransition("Gold", "Silver") &&
        !isValidUpgradeTransition("Platinum", "Platinum"),
      "Downgrade and equal tier upgrades must be rejected"
    )

    // MANHAR Discount math for ₹9,999 at 10%
    const dSilver = calculateManharDiscount({
      originalAmountInr: 9999,
      manharDiscountPercent: 10,
      tier: "Silver",
    })
    const dGold = calculateManharDiscount({
      originalAmountInr: 9999,
      manharDiscountPercent: 10,
      tier: "Gold",
    })
    const dPlat = calculateManharDiscount({
      originalAmountInr: 9999,
      manharDiscountPercent: 10,
      tier: "Platinum",
    })
    assert(
      dSilver.baseDiscountInr === 999.9 &&
        dSilver.customerDiscountInr === 499.95 &&
        dSilver.finalPayableInr === 9499.05,
      `Silver ₹9,999 @ 10% mismatch: ${JSON.stringify(dSilver)}`
    )
    assert(
      dGold.baseDiscountInr === 999.9 &&
        dGold.customerDiscountInr === 799.92 &&
        dGold.finalPayableInr === 9199.08,
      `Gold ₹9,999 @ 10% mismatch: ${JSON.stringify(dGold)}`
    )
    assert(
      dPlat.baseDiscountInr === 999.9 &&
        dPlat.customerDiscountInr === 999.9 &&
        dPlat.finalPayableInr === 8999.1,
      `Platinum ₹9,999 @ 10% mismatch: ${JSON.stringify(dPlat)}`
    )

    // Birthday 3-calendar-day window checks (Asia/Kolkata)
    const bdayDayBefore = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-05-15",
      redeemedYears: [],
      now: new Date("2026-05-14T10:00:00+05:30"),
    })
    const bdayExact = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-05-15",
      redeemedYears: [],
      now: new Date("2026-05-15T10:00:00+05:30"),
    })
    const bdayDayAfter = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-05-15",
      redeemedYears: [],
      now: new Date("2026-05-16T22:30:00+05:30"),
    })
    const bdayOutside = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-05-15",
      redeemedYears: [],
      now: new Date("2026-05-17T00:05:00+05:30"),
    })
    const bdayYearRollover = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-01-01",
      redeemedYears: [],
      now: new Date("2026-12-31T12:00:00+05:30"),
    })
    const bdaySilver = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-05-15",
      redeemedYears: [],
      now: new Date("2026-05-15T12:00:00+05:30"),
    })
    assert(
      bdayDayBefore.isEligibleNow &&
        bdayExact.isEligibleNow &&
        bdayDayAfter.isEligibleNow &&
        bdayDayAfter.benefitCapInr === 700 &&
        !bdayOutside.isEligibleNow &&
        bdayYearRollover.isEligibleNow &&
        bdayYearRollover.birthdayYear === 2027 &&
        !bdaySilver.isEligibleNow &&
        bdaySilver.benefitCapInr === 0,
      "Birthday 3-calendar-day window & Silver exclusion unit assertions failed"
    )
    console.log(
      "2. [PASS] Upgrade visibility, MANHAR ₹9,999 @ 10% math (₹499.95 / ₹799.92 / ₹999.90), & 3-day Kolkata birthday window verified"
    )

    // 3. Seed temporary Admin, Staff, and Silver/Gold/Platinum Customer accounts (DOB = today in Asia/Kolkata)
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
        name: "Enh Test Admin",
        fullName: "Enh Test Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "EA",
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
        name: "Enh Test Staff",
        fullName: "Enh Test Staff",
        email: staffEmail,
        emailVerified: true,
        role: "staff",
        accountType: "store_staff",
        avatarInitials: "ES",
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
      joinedAt: todayIso,
      isActive: true,
    })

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

    const todayDob = getTodayDateInKolkata()

    async function registerCustomerWithTier(
      fullName: string,
      email: string,
      phone: string,
      tier: "Silver" | "Gold" | "Platinum"
    ) {
      const res = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName,
          email,
          phone: `+91 ${phone}`,
          password: strongPass,
        }),
      })
      assert(res.status === 201, `Signup ${tier} customer failed: ${res.status}`)
      const cookie = extractCookie(res)
      const [u] = await db.select().from(users).where(eq(users.email, email))
      assert(u, `User ${email} not found`)
      createdUserIds.push(u.id)
      const [cp] = await db
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.userId, u.id))
      assert(cp, `Customer profile for ${email} not found`)
      createdCustomerIds.push(cp.id)

      const [membership] = await db
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, cp.id))
      assert(membership, `Membership for ${email} not found`)

      // Assign requested tier & DOB = today via Admin PATCH
      const patchRes = await fetch(`${BASE_URL}/api/admin/customers/${cp.id}`, {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          fullName,
          phone: `+91 ${phone}`,
          email,
          birthday: todayDob,
          status: "active",
          tier,
        }),
      })
      assert(patchRes.status === 200, `Assign tier ${tier} failed: ${patchRes.status}`)
      return {
        id: cp.id,
        customerId: membership.membershipCode,
        name: fullName,
        cookie,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: BASE_URL,
        },
      }
    }

    const silverCust = await registerCustomerWithTier(
      "Enh Silver Patron",
      silverEmail,
      `9771${suffix}`,
      "Silver"
    )
    const goldCust = await registerCustomerWithTier(
      "Enh Gold Patron",
      goldEmail,
      `9772${suffix}`,
      "Gold"
    )
    const platCust = await registerCustomerWithTier(
      "Enh Platinum Patron",
      platEmail,
      `9773${suffix}`,
      "Platinum"
    )
    console.log("3. [PASS] Test Admin, Staff, and Silver/Gold/Platinum patrons provisioned")

    // 4. Admin configures MANHAR Discount (10%), PhonePe QR, and Admin WhatsApp Number
    const settingsRes = await fetch(`${BASE_URL}/api/store/settings`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({
        tagline: "MANHAR Shopping Mall",
        manharDiscountPercent: 10,
        storeTimezone: "Asia/Kolkata",
        birthdayBenefitMode: "capped_credit",
        phonepeQrImageUrl: "https://example.com/manhar-phonepe-qr.png",
        adminWhatsappNumber: "+91 98765 43210",
      }),
    })
    const settingsData = await settingsRes.json()
    assert(
      settingsRes.status === 200 &&
        settingsData.settings?.manharDiscountPercent === 10 &&
        settingsData.settings?.adminWhatsappNumber === "+91 98765 43210",
      `Store settings update failed: ${JSON.stringify(settingsData)}`
    )

    // Staff cannot update store settings (RBAC)
    const staffSettingsRes = await fetch(`${BASE_URL}/api/store/settings`, {
      method: "PATCH",
      headers: staffHeaders,
      body: JSON.stringify({ manharDiscountPercent: 25 }),
    })
    assert(staffSettingsRes.status === 403, "Staff must be forbidden from updating store settings")
    console.log("4. [PASS] Store settings (MANHAR 10% discount, PhonePe QR, WhatsApp) & RBAC verified")

    // 5. Membership Upgrade Workflow: Customer Request -> Pending -> Admin Approve/Reject
    const custUpgradesRes = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      headers: { Cookie: silverCust.cookie },
    })
    const custUpgradesData = await custUpgradesRes.json()
    assert(
      custUpgradesRes.status === 200 &&
        custUpgradesData.currentTierLabel === "Silver" &&
        JSON.stringify(
          (custUpgradesData.availableUpgrades ?? []).map(
            (u: { tierCode: string }) => u.tierCode
          )
        ) === JSON.stringify(["gold", "platinum"]) &&
        custUpgradesData.phonepeQrImageUrl ===
          "https://example.com/manhar-phonepe-qr.png",
      `Customer upgrades GET mismatch: ${JSON.stringify(custUpgradesData)}`
    )

    // Silver attempts invalid equal-tier upgrade -> 400
    const badUpgrade = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "Silver" }),
    })
    assert(badUpgrade.status === 400, "Equal/downgrade upgrade request must return 400")

    // Silver submits valid Gold upgrade request ("I Have Paid") -> 201 pending
    const createUpgrade = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "Gold" }),
    })
    const createUpgradeData = await createUpgrade.json()
    assert(
      createUpgrade.status === 201 &&
        createUpgradeData.request?.status === "pending" &&
        createUpgradeData.request?.currentTierLabel === "Silver" &&
        createUpgradeData.request?.requestedTierLabel === "Gold" &&
        createUpgradeData.request?.amountInr === 500 &&
        typeof createUpgradeData.request?.whatsappUrl === "string" &&
        createUpgradeData.request.whatsappUrl.includes("919876543210") &&
        createUpgradeData.request.whatsappUrl.includes(
          encodeURIComponent(createUpgradeData.request.requestCode)
        ),
      `Upgrade request creation failed: ${JSON.stringify(createUpgradeData)}`
    )
    const upgradeId = createUpgradeData.request.id as string

    // Duplicate pending request for same tier -> 409
    const dupUpgrade = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "Gold" }),
    })
    assert(dupUpgrade.status === 409, "Duplicate pending upgrade request must return 409")

    // Verify customer is STILL Silver prior to Admin approval (no auto-upgrade!)
    const [preApproveMem] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, silverCust.id))
    assert(
      preApproveMem?.tier === "silver",
      "Customer must NOT be upgraded before Admin approval"
    )

    // Staff & Customer forbidden from admin upgrades endpoint
    const staffUpgradesRes = await fetch(`${BASE_URL}/api/admin/upgrades`, {
      headers: { Cookie: staffCookie },
    })
    assert(staffUpgradesRes.status === 403, "Staff must be forbidden from /api/admin/upgrades")
    const custAdminUpgradesRes = await fetch(`${BASE_URL}/api/admin/upgrades`, {
      headers: { Cookie: silverCust.cookie },
    })
    assert(custAdminUpgradesRes.status === 403, "Customer must be forbidden from /api/admin/upgrades")

    // Admin approves Silver -> Gold upgrade
    const approveRes = await fetch(`${BASE_URL}/api/admin/upgrades/${upgradeId}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({
        decision: "approve",
        reviewNote: "Verified PhonePe screenshot in WhatsApp",
      }),
    })
    const approveData = await approveRes.json()
    assert(
      approveRes.status === 200 && approveData.request?.status === "approved",
      `Admin approval failed: ${JSON.stringify(approveData)}`
    )

    // Duplicate approval must fail with 409
    const dupApprove = await fetch(`${BASE_URL}/api/admin/upgrades/${upgradeId}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ decision: "approve" }),
    })
    assert(dupApprove.status === 409, "Duplicate upgrade approval must return 409")

    // Confirm customer is now Gold in Neon
    const [postApproveMem] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, silverCust.id))
    assert(
      postApproveMem?.tier === "gold",
      "Customer tier must be upgraded to gold after Admin approval"
    )

    // Test Rejection Path: now-Gold customer requests Platinum -> Admin rejects -> stays Gold
    const reqPlat = await fetch(`${BASE_URL}/api/customer/upgrades`, {
      method: "POST",
      headers: silverCust.headers,
      body: JSON.stringify({ requestedTier: "Platinum" }),
    })
    const reqPlatData = await reqPlat.json()
    assert(reqPlat.status === 201, "Gold -> Platinum request must succeed")
    const rejectRes = await fetch(
      `${BASE_URL}/api/admin/upgrades/${reqPlatData.request.id}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          decision: "reject",
          reviewNote: "Screenshot UTR did not match",
        }),
      }
    )
    assert(rejectRes.status === 200, "Admin reject must return 200")
    const [afterRejectMem] = await db
      .select()
      .from(loyaltyMemberships)
      .where(eq(loyaltyMemberships.customerId, silverCust.id))
    assert(
      afterRejectMem?.tier === "gold",
      "Rejected upgrade must preserve gold tier"
    )

    // Reset silverCust back to Silver for subsequent MANHAR discount & birthday tests
    await fetch(`${BASE_URL}/api/admin/customers/${silverCust.id}/membership`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ tier: "Silver", reason: "Reset for test" }),
    })
    console.log(
      "5. [PASS] Membership upgrade request, WhatsApp link, duplicate block, RBAC, Admin approve & reject verified"
    )

    // 6. Instagram Reel 2–3s Video Preview Upload & Customer Reels Feed
    // 6a. Reject spoofed non-video file
    const badFd = new FormData()
    badFd.append(
      "file",
      new Blob([Buffer.from("not a real video")], { type: "video/mp4" }),
      "fake.mp4"
    )
    const badVideoRes = await fetch(`${BASE_URL}/api/media/video-preview`, {
      method: "POST",
      headers: { Cookie: adminCookie, Origin: BASE_URL },
      body: badFd,
    })
    assert(badVideoRes.status === 400, "Spoofed non-video bytes must be rejected with 400")

    // 6b. Reject >3.5s MP4 (8000ms) so full original video is NEVER saved
    const longFd = new FormData()
    longFd.append(
      "file",
      new Blob([new Uint8Array(buildSyntheticMp4(8000))], { type: "video/mp4" }),
      "full-reel.mp4"
    )
    const longVideoRes = await fetch(`${BASE_URL}/api/media/video-preview`, {
      method: "POST",
      headers: { Cookie: adminCookie, Origin: BASE_URL },
      body: longFd,
    })
    assert(
      longVideoRes.status === 400,
      `Over-length 8s video must be rejected with 400, got ${longVideoRes.status}`
    )

    // 6c. Staff forbidden from uploading video preview
    const staffFd = new FormData()
    staffFd.append(
      "file",
      new Blob([new Uint8Array(buildSyntheticMp4(2500))], { type: "video/mp4" }),
      "preview.mp4"
    )
    const staffVideoRes = await fetch(`${BASE_URL}/api/media/video-preview`, {
      method: "POST",
      headers: { Cookie: staffCookie, Origin: BASE_URL },
      body: staffFd,
    })
    assert(staffVideoRes.status === 403, "Staff must be forbidden from uploading Reel previews")

    // 6d. Valid 2.5s preview uploads cleanly to Neon S3 Object Storage
    const validFd = new FormData()
    validFd.append(
      "file",
      new Blob([new Uint8Array(buildSyntheticMp4(2500))], { type: "video/mp4" }),
      "manhar-preview.mp4"
    )
    validFd.append("durationMs", "2500")
    const validVideoRes = await fetch(`${BASE_URL}/api/media/video-preview`, {
      method: "POST",
      headers: { Cookie: adminCookie, Origin: BASE_URL },
      body: validFd,
    })
    const validVideoData = await validVideoRes.json()
    const previewAsset = validVideoData.asset
    assert(
      validVideoRes.status === 201 &&
        typeof previewAsset?.url === "string" &&
        previewAsset.durationMs === 2500,
      `Valid 2.5s Reel preview upload failed: ${JSON.stringify(validVideoData)}`
    )

    // Confirm uploaded preview is publicly readable from Neon S3 Object Storage
    const s3Fetch = await fetch(previewAsset.url)
    assert(s3Fetch.status === 200, `Uploaded S3 preview must be readable (HTTP 200), got ${s3Fetch.status}`)

    // Publish Instagram Reel with this preview & verify GET /api/customer/reels returns it
    const reelCreateRes = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: `Festive Silk Reel ${suffix}`,
        caption: "New festive drapes now live at MANHAR Shopping Mall.",
        instagramUrl: `https://www.instagram.com/reel/ManharEnh${suffix}/`,
        contentType: "reel",
        videoPreviewUrl: previewAsset.url,
        videoPreviewObjectKey: previewAsset.objectKey,
        videoPreviewDurationMs: previewAsset.durationMs,
        videoPreviewMimeType: previewAsset.mimeType,
        videoPreviewSizeBytes: previewAsset.sizeBytes,
        action: "publish",
      }),
    })
    const reelCreateData = await reelCreateRes.json()
    assert(reelCreateRes.status === 201 && reelCreateData.update?.id, "Reel creation failed")
    createdInstagramIds.push(reelCreateData.update.id)

    const customerReelsRes = await fetch(`${BASE_URL}/api/customer/reels`, {
      headers: { Cookie: goldCust.cookie },
    })
    const customerReelsData = await customerReelsRes.json()
    const foundReel = (customerReelsData.reels ?? []).find(
      (r: { id: string }) => r.id === reelCreateData.update.id
    )
    assert(
      customerReelsRes.status === 200 &&
        foundReel &&
        foundReel.videoPreviewUrl === previewAsset.url &&
        foundReel.videoPreviewDurationMs === 2500,
      `Published Reel preview missing from /api/customer/reels: ${JSON.stringify(customerReelsData)}`
    )
    console.log(
      "6. [PASS] 2.5s Reel preview S3 upload, >3.5s & spoof rejection, RBAC, & customer Reels feed verified"
    )

    // 7. Live Counter Billing: MANHAR Discount Snapshots & Dynamic Settings Immunity
    async function postBill(body: Record<string, unknown>) {
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify(body),
      })
      const data = await res.json()
      return { status: res.status, data }
    }

    const billS9999 = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 9999,
      itemDescription: "Silver Silk Sherwani",
      bypassDuplicateCooldown: true,
    })
    assert(
      billS9999.status === 201 &&
        billS9999.data.bill?.manharDiscountPercent === 10 &&
        billS9999.data.bill?.membershipBenefitSharePercent === 50 &&
        billS9999.data.bill?.manharMemberDiscountInr === 499.95 &&
        billS9999.data.bill?.finalPayableAmountInr === 9499.05,
      `Live Silver ₹9,999 bill mismatch: ${JSON.stringify(billS9999)}`
    )

    const billG9999 = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 9999,
      itemDescription: "Gold Bridal Lehenga",
      bypassDuplicateCooldown: true,
    })
    assert(
      billG9999.status === 201 &&
        billG9999.data.bill?.manharMemberDiscountInr === 799.92 &&
        billG9999.data.bill?.finalPayableAmountInr === 9199.08,
      `Live Gold ₹9,999 bill mismatch: ${JSON.stringify(billG9999)}`
    )

    const billP9999 = await postBill({
      customerId: platCust.id,
      originalAmountInr: 9999,
      itemDescription: "Platinum Couture Bandhgala",
      bypassDuplicateCooldown: true,
    })
    assert(
      billP9999.status === 201 &&
        billP9999.data.bill?.manharMemberDiscountInr === 999.9 &&
        billP9999.data.bill?.finalPayableAmountInr === 8999.1,
      `Live Platinum ₹9,999 bill mismatch: ${JSON.stringify(billP9999)}`
    )

    // Change MANHAR discount to 15% -> new Silver ₹2,000 bill gets ₹150 off; historical bill stays 10%
    await fetch(`${BASE_URL}/api/store/settings`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ manharDiscountPercent: 15 }),
    })
    const billS2000At15 = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 2000,
      itemDescription: "Silver Kurta at 15%",
      bypassDuplicateCooldown: true,
    })
    assert(
      billS2000At15.status === 201 &&
        billS2000At15.data.bill?.manharDiscountPercent === 15 &&
        billS2000At15.data.bill?.manharMemberDiscountInr === 150 &&
        billS2000At15.data.bill?.finalPayableAmountInr === 1850,
      `Live 15% Silver bill mismatch: ${JSON.stringify(billS2000At15)}`
    )
    const [historicalBillRow] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, billS9999.data.bill.id))
    assert(
      Number(historicalBillRow?.manharDiscountPercentSnapshot) === 10 &&
        Number(historicalBillRow?.manharMemberDiscountInr) === 499.95,
      "Historical bill snapshot must remain unchanged when MANHAR discount changes"
    )

    // Restore MANHAR discount to 10%
    await fetch(`${BASE_URL}/api/store/settings`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ manharDiscountPercent: 10 }),
    })
    console.log(
      "7. [PASS] Live MANHAR discount billing (10% & 15%) & immutable historical snapshots verified"
    )

    // 8. Live Birthday Benefit Billing: Silver excluded, Gold ₹500, Platinum ₹700 (non-negative cap), once/year, mutual exclusion
    const silverBdayAttempt = await postBill({
      customerId: silverCust.id,
      originalAmountInr: 1500,
      itemDescription: "Silver Birthday Check",
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverBdayAttempt.status === 400,
      `Silver must not be eligible for birthday benefit, got ${silverBdayAttempt.status}`
    )

    // Gold birthday benefit (₹500) on ₹1,000 bill: MANHAR Gold 8% (₹80) + Birthday ₹500 = ₹580 -> ₹420 payable
    const goldBdayBill = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 1000,
      itemDescription: "Gold Birthday Gift Purchase",
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldBdayBill.status === 201 &&
        goldBdayBill.data.birthdayBenefitRedeemed === true &&
        goldBdayBill.data.bill?.manharMemberDiscountInr === 80 &&
        goldBdayBill.data.bill?.birthdayBenefitAmountInr === 500 &&
        goldBdayBill.data.bill?.discountAmountInr === 580 &&
        goldBdayBill.data.bill?.finalPayableAmountInr === 420,
      `Gold birthday bill mismatch: ${JSON.stringify(goldBdayBill)}`
    )

    // Duplicate same-year Gold birthday redemption -> 409
    const goldBdayDup = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 1000,
      itemDescription: "Duplicate Birthday Attempt",
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldBdayDup.status === 409,
      `Duplicate birthday redemption must return 409, got ${goldBdayDup.status}`
    )

    // Platinum birthday benefit (₹700) on small ₹200 bill -> capped so payable = ₹0 (never negative!)
    const platSmallBday = await postBill({
      customerId: platCust.id,
      originalAmountInr: 200,
      itemDescription: "Platinum Small Birthday Accessory",
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      platSmallBday.status === 201 &&
        platSmallBday.data.birthdayBenefitRedeemed === true &&
        platSmallBday.data.bill?.manharMemberDiscountInr === 20 &&
        platSmallBday.data.bill?.birthdayBenefitAmountInr === 180 &&
        platSmallBday.data.bill?.finalPayableAmountInr === 0,
      `Platinum small birthday bill must never go negative: ${JSON.stringify(platSmallBday)}`
    )

    // Mutual exclusion: Birthday Benefit + Voucher together -> 400
    const comboAttempt = await postBill({
      customerId: goldCust.id,
      originalAmountInr: 2000,
      itemDescription: "Combo Rejection Test",
      applyBirthdayBenefit: true,
      applyVoucherCode: "MANHAR-FAKE-VOUCHER",
      bypassDuplicateCooldown: true,
    })
    assert(
      comboAttempt.status === 400,
      `Combining birthday benefit + voucher must return 400, got ${comboAttempt.status}`
    )

    // Verify customer wallet API exposes manharDiscountPercent, birthdayBenefit, and memberPrivileges
    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: { Cookie: goldCust.cookie },
    })
    const walletData = await walletRes.json()
    assert(
      walletRes.status === 200 &&
        walletData.manharDiscountPercent === 10 &&
        walletData.birthdayBenefit?.alreadyRedeemedForYear === true &&
        Array.isArray(walletData.memberPrivileges) &&
        walletData.memberPrivileges.length === 3,
      `Customer wallet enhancements payload mismatch: ${JSON.stringify(walletData)}`
    )
    console.log(
      "8. [PASS] Birthday benefits (Silver excluded, Gold ₹500, Platinum non-negative cap, once/year 409, mutual exclusion 400) & Wallet payload verified"
    )

    console.log(
      "\nALL 8 MANHAR SHOPPING MALL ENHANCEMENT VERIFICATION SUITES PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Enhancements verification failed:", err)
    process.exit(1)
  })
