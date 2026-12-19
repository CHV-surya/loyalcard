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
  const { ADMIN_NAV_ITEMS, CUSTOMER_BOTTOM_NAV_ITEMS } = await import(
    "../constants/navigation"
  )
  const {
    calculateCategoryBill,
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
        !homeSource.includes("Visit Our Flagship") &&
        !homeSource.includes("Available Rewards"),
      "Customer Home must remove Recent Store Visits, Visit Our Flagship, and Available Rewards"
    )
    const idxCard = homeSource.indexOf("<LoyaltyStampCard")
    const idxPrivileges = homeSource.indexOf("<MemberPrivilegesSection")
    const idxReels = homeSource.indexOf("<InstagramReelsSection")
    assert(
      idxCard > 0 && idxPrivileges > idxCard && idxReels > idxPrivileges,
      "Customer Home order must be Loyalty Card -> Member Privileges -> Instagram Reels"
    )
    assert(
      CUSTOMER_BOTTOM_NAV_ITEMS.some(
        (item) => item.title === "Payment" && item.href === "/customer/payment"
      ) &&
        !CUSTOMER_BOTTOM_NAV_ITEMS.some((item) => item.title === "Rewards") &&
        !ADMIN_NAV_ITEMS.some((item) => item.title === "Rewards") &&
        !ADMIN_NAV_ITEMS.some((item) => item.title === "Notifications") &&
        !ADMIN_NAV_ITEMS.some((item) => item.title === "Reports"),
      "Payment nav must exist and Rewards, Notifications & Reports must be absent from Admin navigation"
    )
    const billingPanelSource = readFileSync(
      join(
        process.cwd(),
        "src/components/admin/scan-stamp/customer-verification-panel.tsx"
      ),
      "utf8"
    )
    const pbStart = billingPanelSource.indexOf("Purchase Breakdown")
    const idxReg = billingPanelSource.indexOf('id="bill-regular-items"', pbStart)
    const idxManharDisc = billingPanelSource.indexOf(
      'id="bill-manhar-offer-discount"',
      pbStart
    )
    const idxOfferItems = billingPanelSource.indexOf(
      'id="bill-offer-items"',
      pbStart
    )
    const idxOfferDisc = billingPanelSource.indexOf(
      'id="bill-offer-item-discount"',
      pbStart
    )
    const idxTotalBill = billingPanelSource.indexOf(
      "Total Bill (Auto-Calculated)",
      pbStart
    )
    assert(
      pbStart > 0 &&
        idxReg > pbStart &&
        idxManharDisc > idxReg &&
        idxOfferItems > idxManharDisc &&
        idxOfferDisc > idxOfferItems &&
        idxTotalBill > idxOfferDisc,
      "Purchase Breakdown field order must be: Regular Items -> MANHAR Offer Discount -> Offer Items -> Offer Discount -> Total Bill"
    )
    console.log(
      "1. [PASS] Branding, Home section order, Payment nav, Rewards/Notifications/Reports removal, & Purchase Breakdown 1–5 field order verified"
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

    // Category-Based Billing math: Regular ₹6,500 + Offer ₹3,000 = ₹9,500; Manual Offer Discount ₹650
    const cSilver = calculateCategoryBill({
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      tier: "Silver",
    })
    const cGold = calculateCategoryBill({
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      tier: "Gold",
    })
    const cPlat = calculateCategoryBill({
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      tier: "Platinum",
    })
    assert(
      cSilver.totalBillInr === 9500 &&
        cSilver.manharOfferDiscountInr === 650 &&
        cSilver.membershipDiscountInr === 325 &&
        cSilver.totalSavedInr === 975 &&
        cSilver.finalPayableInr === 8525,
      `Silver category bill mismatch: ${JSON.stringify(cSilver)}`
    )
    assert(
      cGold.totalBillInr === 9500 &&
        cGold.membershipDiscountInr === 520 &&
        cGold.totalSavedInr === 1170 &&
        cGold.finalPayableInr === 8330,
      `Gold category bill mismatch: ${JSON.stringify(cGold)}`
    )
    assert(
      cPlat.totalBillInr === 9500 &&
        cPlat.membershipDiscountInr === 650 &&
        cPlat.totalSavedInr === 1300 &&
        cPlat.finalPayableInr === 8200,
      `Platinum category bill mismatch: ${JSON.stringify(cPlat)}`
    )

    // Offer Products Exclusion check: Offer Discount MUST NOT contribute to membership discount!
    // Exact example: Regular ₹6,000, MANHAR Offer ₹650, Offer Items ₹3,000, Offer Discount ₹900 (Total ₹9,000)
    const cSilverWithOfferDisc = calculateCategoryBill({
      regularItemsAmountInr: 6000,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 900,
      tier: "Silver",
    })
    const cGoldWithOfferDisc = calculateCategoryBill({
      regularItemsAmountInr: 6000,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 900,
      tier: "Gold",
    })
    const cPlatWithOfferDisc = calculateCategoryBill({
      regularItemsAmountInr: 6000,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 900,
      tier: "Platinum",
    })
    assert(
      cSilverWithOfferDisc.totalBillInr === 9000 &&
        cSilverWithOfferDisc.manharOfferDiscountInr === 650 &&
        cSilverWithOfferDisc.offerItemDiscountInr === 900 &&
        cSilverWithOfferDisc.membershipDiscountInr === 325 &&
        cSilverWithOfferDisc.totalSavedInr === 1875 &&
        cSilverWithOfferDisc.finalPayableInr === 7125,
      `Silver Offer Discount exclusion mismatch: ${JSON.stringify(cSilverWithOfferDisc)}`
    )
    assert(
      cGoldWithOfferDisc.totalBillInr === 9000 &&
        cGoldWithOfferDisc.membershipDiscountInr === 520 &&
        cGoldWithOfferDisc.totalSavedInr === 2070 &&
        cGoldWithOfferDisc.finalPayableInr === 6930,
      `Gold Offer Discount exclusion mismatch: ${JSON.stringify(cGoldWithOfferDisc)}`
    )
    assert(
      cPlatWithOfferDisc.totalBillInr === 9000 &&
        cPlatWithOfferDisc.membershipDiscountInr === 650 &&
        cPlatWithOfferDisc.totalSavedInr === 2200 &&
        cPlatWithOfferDisc.finalPayableInr === 6800,
      `Platinum Offer Discount exclusion mismatch: ${JSON.stringify(cPlatWithOfferDisc)}`
    )

    // Backward-looking Tier-Specific Birthday Eligibility Windows (Asia/Kolkata)
    // Silver (Dec 15 birthday): Dec 13, 14, 15 in-window; Dec 12 & Dec 16 out; ₹300 benefit
    const silverDec12 = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-12T12:00:00+05:30"),
    })
    const silverDec13 = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-13T00:05:00+05:30"),
    })
    const silverDec15 = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-15T23:50:00+05:30"),
    })
    const silverDec16 = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-16T00:05:00+05:30"),
    })
    assert(
      !silverDec12.isWithinWindow &&
        !silverDec12.isEligibleNow &&
        silverDec13.isWithinWindow &&
        silverDec13.isEligibleNow &&
        silverDec13.windowStartIso === "2026-12-13" &&
        silverDec13.windowEndIso === "2026-12-15" &&
        silverDec15.isWithinWindow &&
        silverDec15.isEligibleNow &&
        silverDec15.benefitCapInr === 300 &&
        !silverDec16.isWithinWindow &&
        !silverDec16.isEligibleNow,
      "Silver backward 3-day window (Dec 13–15) & ₹300 benefit check failed"
    )

    // Gold (Dec 15 birthday): Dec 9 through Dec 15 (7 days, ₹500)
    const goldDec8 = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-08T12:00:00+05:30"),
    })
    const goldDec9 = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-09T09:00:00+05:30"),
    })
    const goldDec15 = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-15T18:00:00+05:30"),
    })
    const goldDec16 = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-16T00:05:00+05:30"),
    })
    assert(
      !goldDec8.isEligibleNow &&
        goldDec9.isEligibleNow &&
        goldDec9.windowStartIso === "2026-12-09" &&
        goldDec9.windowEndIso === "2026-12-15" &&
        goldDec15.isEligibleNow &&
        goldDec15.benefitCapInr === 500 &&
        !goldDec16.isEligibleNow,
      "Gold backward 7-day window (Dec 9–15, ₹500) check failed"
    )

    // Platinum (Dec 15 birthday): Nov 15 through Dec 15 (1 calendar month, ₹700)
    const platNov14 = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-12-15",
      now: new Date("2026-11-14T23:50:00+05:30"),
    })
    const platNov15 = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-12-15",
      now: new Date("2026-11-15T00:10:00+05:30"),
    })
    const platDec15 = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-15T23:00:00+05:30"),
    })
    const platDec16 = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-12-15",
      now: new Date("2026-12-16T00:10:00+05:30"),
    })
    assert(
      !platNov14.isEligibleNow &&
        platNov15.isEligibleNow &&
        platNov15.windowStartIso === "2026-11-15" &&
        platNov15.windowEndIso === "2026-12-15" &&
        platDec15.isEligibleNow &&
        platDec15.benefitCapInr === 700 &&
        !platDec16.isEligibleNow,
      "Platinum 1-month window (Nov 15–Dec 15, ₹700) check failed"
    )

    // Month-end, Year-end, & Leap-year edge cases
    const platMar31NonLeap = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-03-31",
      now: new Date("2026-02-28T10:00:00+05:30"),
    })
    const platMar31Leap = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-03-31",
      now: new Date("2028-02-29T10:00:00+05:30"),
    })
    const platMar31LeapBefore = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-03-31",
      now: new Date("2028-02-28T10:00:00+05:30"),
    })
    const platMay31 = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-05-31",
      now: new Date("2026-04-30T10:00:00+05:30"),
    })
    const platYearEnd = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1992-01-15",
      now: new Date("2026-12-15T10:00:00+05:30"),
    })
    const goldYearEnd = evaluateBirthdayBenefitWindow({
      tier: "Gold",
      birthdayIso: "1992-01-03",
      now: new Date("2026-12-28T10:00:00+05:30"),
    })
    const silverYearEnd = evaluateBirthdayBenefitWindow({
      tier: "Silver",
      birthdayIso: "1992-01-01",
      now: new Date("2026-12-30T10:00:00+05:30"),
    })
    const platFeb29Leap = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1996-02-29",
      now: new Date("2028-01-29T10:00:00+05:30"),
    })
    const platFeb29NonLeap = evaluateBirthdayBenefitWindow({
      tier: "Platinum",
      birthdayIso: "1996-02-29",
      now: new Date("2026-01-28T10:00:00+05:30"),
    })
    assert(
      platMar31NonLeap.isEligibleNow &&
        platMar31NonLeap.windowStartIso === "2026-02-28" &&
        platMar31Leap.isEligibleNow &&
        platMar31Leap.windowStartIso === "2028-02-29" &&
        !platMar31LeapBefore.isEligibleNow &&
        platMay31.isEligibleNow &&
        platMay31.windowStartIso === "2026-04-30" &&
        platYearEnd.isEligibleNow &&
        platYearEnd.birthdayYear === 2027 &&
        goldYearEnd.isEligibleNow &&
        goldYearEnd.birthdayYear === 2027 &&
        silverYearEnd.isWithinWindow &&
        silverYearEnd.birthdayYear === 2027 &&
        platFeb29Leap.isEligibleNow &&
        platFeb29Leap.windowEndIso === "2028-02-29" &&
        platFeb29NonLeap.isEligibleNow &&
        platFeb29NonLeap.windowEndIso === "2026-02-28",
      "Month-end, year-end, and leap-year birthday boundary assertions failed"
    )
    console.log(
      "2. [PASS] Category billing (₹9,500 / ₹650 -> Silver ₹975, Gold ₹1,170, Plat ₹1,300) & all 3 tier birthday windows + month/year/leap boundaries verified"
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
          phone: `+91 ${phone}`,
          birthday: todayDob,
          password: strongPass,
        }),
      })
      assert(res.status === 201, `Signup ${tier} customer failed: ${res.status}`)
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
      assert(approveRes.status === 200, `Approve ${tier} customer failed`)

      const [cp] = await db
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, custId))
      assert(cp, `Customer profile for ${fullName} not found`)

      const [membership] = await db
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, cp.id))
      assert(membership, `Membership for ${fullName} not found`)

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

    // Confirm removed standalone Admin Notifications & Reports pages return 404 even for Admin
    const adminNotifPageRes = await fetch(`${BASE_URL}/admin/notifications`, {
      headers: { Cookie: adminCookie },
      redirect: "manual",
    })
    const adminReportsPageRes = await fetch(`${BASE_URL}/admin/reports`, {
      headers: { Cookie: adminCookie },
      redirect: "manual",
    })
    assert(
      adminNotifPageRes.status === 404 && adminReportsPageRes.status === 404,
      `Removed Admin pages must return 404 (got /admin/notifications=${adminNotifPageRes.status}, /admin/reports=${adminReportsPageRes.status})`
    )
    console.log(
      "4. [PASS] Store settings, RBAC, & removed /admin/notifications (404) and /admin/reports (404) verified"
    )

    // 5. Membership Upgrade Workflow: Customer Request -> Pending -> Admin Approve/Reject
    // Silver -> Gold requires 5 active qualifying badges — seed them for this test
    const { seedActiveBadgesForTest } = await import(
      "./test-helpers/seed-active-badges"
    )
    const undoSilverSeed = await seedActiveBadgesForTest(silverCust.id, 5)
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

    // Silver (₹250 paid) submits valid Gold (₹500) upgrade request -> ₹250 difference pending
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
        createUpgradeData.request?.newMembershipFeeInr === 500 &&
        createUpgradeData.request?.existingFeePaidInr === 250 &&
        createUpgradeData.request?.amountInr === 250 &&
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
    await undoSilverSeed()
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

    // 7. Live Counter Billing: Category-Based Format, Manual Discount & Safeguards
    let enhBillSeq = 0
    async function postBill(body: Record<string, unknown>) {
      enhBillSeq += 1
      const res = await fetch(`${BASE_URL}/api/admin/billing`, {
        method: "POST",
        headers: staffHeaders,
        body: JSON.stringify({
          manualBillNumber: `MNH-ENH-${suffix}-${enhBillSeq}`,
          ...body,
        }),
      })
      const data = await res.json()
      return { status: res.status, data }
    }

    // 7a. Safeguard: Regular + Offer != Total Bill -> 400 AMOUNT_MISMATCH
    const mismatchBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      originalAmountInr: 9000,
      manharOfferDiscountInr: 650,
      bypassDuplicateCooldown: true,
    })
    assert(
      mismatchBill.status === 400 && mismatchBill.data.code === "AMOUNT_MISMATCH",
      `Regular + Offer mismatch must return 400 AMOUNT_MISMATCH: ${JSON.stringify(mismatchBill)}`
    )

    // 7b. Safeguard: Negative discount -> 400
    const negDiscountBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: -50,
      bypassDuplicateCooldown: true,
    })
    assert(
      negDiscountBill.status === 400,
      `Negative offer discount must return 400: ${JSON.stringify(negDiscountBill)}`
    )

    // 7b2. Safeguard: Negative Offer Discount -> 400
    const negOfferItemDisc = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: -10,
      bypassDuplicateCooldown: true,
    })
    assert(
      negOfferItemDisc.status === 400,
      `Negative offerItemDiscountInr must return 400: ${JSON.stringify(negOfferItemDisc)}`
    )

    // 7c. Safeguard: Combined Offer + Membership + Offer Discount exceeding Total Bill -> 400 DISCOUNT_EXCEEDS_BILL
    const overDiscountBill = await postBill({
      customerId: platCust.id,
      regularItemsAmountInr: 1000,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 400, // Platinum: 400 + 400 + 300 = 1100 > 1000
      offerItemDiscountInr: 300,
      bypassDuplicateCooldown: true,
    })
    assert(
      overDiscountBill.status === 400 &&
        overDiscountBill.data.code === "DISCOUNT_EXCEEDS_BILL",
      `Combined discounts exceeding bill must return 400 DISCOUNT_EXCEEDS_BILL: ${JSON.stringify(overDiscountBill)}`
    )

    // 7c2. 1st Qualifying Silver bill with BOTH MANHAR Discount (₹650) & separate Offer Discount (₹300):
    // First Silver qualifying purchase excludes Membership Discount (₹0), preserves manual MANHAR Discount (₹650)
    // and Offer Discount (₹300), Total Saved = ₹950, Final Payable = ₹8,550, and STILL earns Badge #1!
    const billSilverSeparateDisc = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      originalAmountInr: 9500,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 300,
      bypassDuplicateCooldown: true,
    })
    assert(
      billSilverSeparateDisc.status === 201 &&
        billSilverSeparateDisc.data.bill?.manharOfferDiscountInr === 650 &&
        billSilverSeparateDisc.data.bill?.offerItemDiscountInr === 300 &&
        billSilverSeparateDisc.data.bill?.membershipBenefitSharePercent === 0 &&
        billSilverSeparateDisc.data.bill?.manharMemberDiscountInr === 0 &&
        billSilverSeparateDisc.data.bill?.totalSavedInr === 950 &&
        billSilverSeparateDisc.data.bill?.finalPayableAmountInr === 8550 &&
        billSilverSeparateDisc.data.badgeEarned === true,
      `Live 1st Silver bill with separate Offer Discount mismatch: ${JSON.stringify(billSilverSeparateDisc)}`
    )
    const [separateDiscRow] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, billSilverSeparateDisc.data.bill.id))
    assert(
      Number(separateDiscRow?.offerItemDiscountInr) === 300 &&
        Number(separateDiscRow?.manharOfferDiscountInr) === 650 &&
        Number(separateDiscRow?.membershipBenefitSharePercentSnapshot) === 0 &&
        Number(separateDiscRow?.manharMemberDiscountInr) === 0,
      "Immutable 1st Silver purchase snapshot mismatch in Neon store_bills"
    )

    // 7d. 2nd Qualifying Silver live bill: Regular ₹6,500 + Offer ₹3,000 = ₹9,500; MANHAR Discount ₹650 -> Normal 50% Member ₹325, Total Saved ₹975, Final Payable ₹8,525
    const billSilver9500 = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      originalAmountInr: 9500,
      manharOfferDiscountInr: 650,
      bypassDuplicateCooldown: true,
    })
    assert(
      billSilver9500.status === 201 &&
        billSilver9500.data.bill?.regularItemsAmountInr === 6500 &&
        billSilver9500.data.bill?.offerItemsAmountInr === 3000 &&
        billSilver9500.data.bill?.originalAmountInr === 9500 &&
        billSilver9500.data.bill?.manharOfferDiscountInr === 650 &&
        billSilver9500.data.bill?.membershipBenefitSharePercent === 50 &&
        billSilver9500.data.bill?.manharMemberDiscountInr === 325 &&
        billSilver9500.data.bill?.totalSavedInr === 975 &&
        billSilver9500.data.bill?.finalPayableAmountInr === 8525 &&
        billSilver9500.data.badgeEarned === true,
      `Live Silver ₹9,500 category bill mismatch: ${JSON.stringify(billSilver9500)}`
    )

    // 7e. Gold live bill: Regular ₹6,500 + Offer ₹3,000 = ₹9,500; Offer Discount ₹650 -> Member ₹520, Total Saved ₹1,170, Final Payable ₹8,330
    const billGold9500 = await postBill({
      customerId: goldCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      bypassDuplicateCooldown: true,
    })
    assert(
      billGold9500.status === 201 &&
        billGold9500.data.bill?.originalAmountInr === 9500 &&
        billGold9500.data.bill?.manharOfferDiscountInr === 650 &&
        billGold9500.data.bill?.membershipBenefitSharePercent === 80 &&
        billGold9500.data.bill?.manharMemberDiscountInr === 520 &&
        billGold9500.data.bill?.totalSavedInr === 1170 &&
        billGold9500.data.bill?.finalPayableAmountInr === 8330,
      `Live Gold ₹9,500 category bill mismatch: ${JSON.stringify(billGold9500)}`
    )

    // 7f. Platinum live bill: Regular ₹6,500 + Offer ₹3,000 = ₹9,500; Offer Discount ₹650 -> Member ₹650, Total Saved ₹1,300, Final Payable ₹8,200
    const billPlat9500 = await postBill({
      customerId: platCust.id,
      regularItemsAmountInr: 6500,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      bypassDuplicateCooldown: true,
    })
    assert(
      billPlat9500.status === 201 &&
        billPlat9500.data.bill?.originalAmountInr === 9500 &&
        billPlat9500.data.bill?.manharOfferDiscountInr === 650 &&
        billPlat9500.data.bill?.membershipBenefitSharePercent === 100 &&
        billPlat9500.data.bill?.manharMemberDiscountInr === 650 &&
        billPlat9500.data.bill?.totalSavedInr === 1300 &&
        billPlat9500.data.bill?.finalPayableAmountInr === 8200,
      `Live Platinum ₹9,500 category bill mismatch: ${JSON.stringify(billPlat9500)}`
    )

    // 7g. Immutable snapshot persisted in Neon
    const [historicalBillRow] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, billSilver9500.data.bill.id))
    assert(
      Number(historicalBillRow?.regularItemsAmountInr) === 6500 &&
        Number(historicalBillRow?.offerItemsAmountInr) === 3000 &&
        Number(historicalBillRow?.manharOfferDiscountInr) === 650 &&
        Number(historicalBillRow?.manharMemberDiscountInr) === 325 &&
        Number(historicalBillRow?.discountAmountInr) === 975 &&
        Number(historicalBillRow?.finalPayableAmountInr) === 8525,
      "Immutable category bill snapshot mismatch in Neon store_bills"
    )
    // 7b. Live Offer Discount Exclusion (Regular ₹6,000, MANHAR Offer ₹650, Offer Items ₹3,000, Offer Discount ₹900)
    // Silver Member Discount MUST be ₹325 (50% of ₹650 ONLY), Total Saved = ₹1,875, Final Payable = ₹7,125
    const silverOfferExclBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 6000,
      offerItemsAmountInr: 3000,
      manharOfferDiscountInr: 650,
      offerItemDiscountInr: 900,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverOfferExclBill.status === 201 &&
        silverOfferExclBill.data.badgeEarned === true &&
        silverOfferExclBill.data.bill?.originalAmountInr === 9000 &&
        silverOfferExclBill.data.bill?.manharOfferDiscountInr === 650 &&
        silverOfferExclBill.data.bill?.offerItemDiscountInr === 900 &&
        silverOfferExclBill.data.bill?.manharMemberDiscountInr === 325 &&
        silverOfferExclBill.data.bill?.totalSavedInr === 1875 &&
        silverOfferExclBill.data.bill?.finalPayableAmountInr === 7125,
      `Live Silver Offer Discount exclusion mismatch: ${JSON.stringify(silverOfferExclBill)}`
    )

    // 7c. Live Exchange Purchase Rule: qualifying amount with isExchangePurchase=true MUST NOT earn badge or increase progress
    const stampsBeforeExchange = silverOfferExclBill.data.currentStamps as number
    const exchangeBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 2000,
      offerItemsAmountInr: 500,
      manharOfferDiscountInr: 200,
      offerItemDiscountInr: 100,
      isExchangePurchase: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      exchangeBill.status === 201 &&
        exchangeBill.data.badgeEarned === false &&
        exchangeBill.data.currentStamps === stampsBeforeExchange &&
        exchangeBill.data.bill?.isExchangePurchase === true &&
        exchangeBill.data.bill?.manharMemberDiscountInr === 100 &&
        exchangeBill.data.bill?.totalSavedInr === 400 &&
        exchangeBill.data.bill?.finalPayableAmountInr === 2100,
      `Exchange bill must NOT earn a badge while preserving discounts: ${JSON.stringify(exchangeBill)}`
    )
    const [exchangeBillRow] = await db
      .select()
      .from(storeBills)
      .where(eq(storeBills.id, exchangeBill.data.bill.id))
    assert(
      exchangeBillRow?.isExchangePurchase === true &&
        exchangeBillRow?.badgeEarned === false &&
        exchangeBillRow?.stampTransactionId === null,
      "Exchange flag and no-badge enforcement must be persisted in Neon store_bills"
    )

    // Next normal qualifying purchase MUST still earn a badge (+1)
    const postExchangeNormalBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 1500,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 0,
      isExchangePurchase: false,
      bypassDuplicateCooldown: true,
    })
    assert(
      postExchangeNormalBill.status === 201 &&
        postExchangeNormalBill.data.badgeEarned === true &&
        postExchangeNormalBill.data.currentStamps === stampsBeforeExchange + 1 &&
        postExchangeNormalBill.data.bill?.isExchangePurchase === false,
      `Normal bill after exchange must earn +1 badge: ${JSON.stringify(postExchangeNormalBill)}`
    )

    console.log(
      "7. [PASS] Live category billing (Silver/Gold/Platinum), Offer Discount exclusion, Exchange no-badge enforcement, validation guards, & immutable Neon snapshots verified"
    )

    // 8. Live Birthday Benefit Billing: Silver ₹300, Gold ₹500, Platinum ₹700 (non-negative cap), once/year, mutual exclusion
    const silverBdayBill = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 1500,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 100,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverBdayBill.status === 201 &&
        silverBdayBill.data.birthdayBenefitRedeemed === true &&
        silverBdayBill.data.bill?.manharOfferDiscountInr === 100 &&
        silverBdayBill.data.bill?.manharMemberDiscountInr === 50 &&
        silverBdayBill.data.bill?.birthdayBenefitAmountInr === 300 &&
        silverBdayBill.data.bill?.totalSavedInr === 450 &&
        silverBdayBill.data.bill?.finalPayableAmountInr === 1050,
      `Silver ₹300 birthday benefit bill mismatch: ${JSON.stringify(silverBdayBill)}`
    )

    // Duplicate same-year Silver birthday redemption -> 409
    const silverBdayDup = await postBill({
      customerId: silverCust.id,
      regularItemsAmountInr: 1000,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 0,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      silverBdayDup.status === 409,
      `Duplicate Silver birthday redemption must return 409, got ${silverBdayDup.status}`
    )

    // Gold birthday benefit (₹500) on ₹1,000 bill with ₹100 manual offer discount:
    // Offer ₹100 + Gold Member ₹80 + Birthday ₹500 = Total Saved ₹680 -> Final Payable ₹320
    const goldBdayBill = await postBill({
      customerId: goldCust.id,
      regularItemsAmountInr: 800,
      offerItemsAmountInr: 200,
      manharOfferDiscountInr: 100,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldBdayBill.status === 201 &&
        goldBdayBill.data.birthdayBenefitRedeemed === true &&
        goldBdayBill.data.bill?.manharOfferDiscountInr === 100 &&
        goldBdayBill.data.bill?.manharMemberDiscountInr === 80 &&
        goldBdayBill.data.bill?.birthdayBenefitAmountInr === 500 &&
        goldBdayBill.data.bill?.totalSavedInr === 680 &&
        goldBdayBill.data.bill?.finalPayableAmountInr === 320,
      `Gold birthday bill mismatch: ${JSON.stringify(goldBdayBill)}`
    )

    // Duplicate same-year Gold birthday redemption -> 409
    const goldBdayDup = await postBill({
      customerId: goldCust.id,
      regularItemsAmountInr: 1000,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 0,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      goldBdayDup.status === 409,
      `Duplicate birthday redemption must return 409, got ${goldBdayDup.status}`
    )

    // Platinum birthday benefit (₹700) on small ₹200 bill -> capped at ₹200 so payable = ₹0 (never negative!)
    const platSmallBday = await postBill({
      customerId: platCust.id,
      regularItemsAmountInr: 200,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 0,
      applyBirthdayBenefit: true,
      bypassDuplicateCooldown: true,
    })
    assert(
      platSmallBday.status === 201 &&
        platSmallBday.data.birthdayBenefitRedeemed === true &&
        platSmallBday.data.bill?.birthdayBenefitAmountInr === 200 &&
        platSmallBday.data.bill?.finalPayableAmountInr === 0,
      `Platinum small birthday bill must never go negative: ${JSON.stringify(platSmallBday)}`
    )

    // Mutual exclusion: Birthday Benefit + Voucher together -> 400; Offer Discount + Voucher together -> 400
    const comboAttempt = await postBill({
      customerId: goldCust.id,
      regularItemsAmountInr: 2000,
      offerItemsAmountInr: 0,
      applyBirthdayBenefit: true,
      applyVoucherCode: "MANHAR-FAKE-VOUCHER",
      bypassDuplicateCooldown: true,
    })
    assert(
      comboAttempt.status === 400,
      `Combining birthday benefit + voucher must return 400, got ${comboAttempt.status}`
    )
    const doubleDiscAttempt = await postBill({
      customerId: goldCust.id,
      regularItemsAmountInr: 2000,
      offerItemsAmountInr: 0,
      manharOfferDiscountInr: 200,
      applyVoucherCode: "MANHAR-FAKE-VOUCHER",
      bypassDuplicateCooldown: true,
    })
    assert(
      doubleDiscAttempt.status === 400 &&
        doubleDiscAttempt.data.code === "CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER",
      `Combining manual offer discount + voucher must return 400: ${JSON.stringify(doubleDiscAttempt)}`
    )

    // Verify customer wallet API exposes birthdayBenefit and memberPrivileges
    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: { Cookie: goldCust.cookie },
    })
    const walletData = await walletRes.json()
    const silverPrivilege = (walletData.memberPrivileges as { tierCode: string; birthdayBenefitInr: number }[]).find(
      (p) => p.tierCode === "silver"
    )
    assert(
      walletRes.status === 200 &&
        walletData.birthdayBenefit?.alreadyRedeemedForYear === true &&
        Array.isArray(walletData.memberPrivileges) &&
        walletData.memberPrivileges.length === 3 &&
        silverPrivilege?.birthdayBenefitInr === 300,
      `Customer wallet enhancements payload mismatch: ${JSON.stringify(walletData)}`
    )
    console.log(
      "8. [PASS] Birthday benefits (Silver ₹300, Gold ₹500, Platinum ₹700 non-negative cap, once/year 409, double-discount & voucher mutual exclusion 400) & Wallet payload verified"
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
