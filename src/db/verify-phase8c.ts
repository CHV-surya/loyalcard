import { config } from "dotenv"
import { eq, inArray } from "drizzle-orm"

config({ path: ".env.local" })
config({ path: ".env" })

const BASE_URL = process.env.VASTRA_TEST_BASE_URL || "http://localhost:3099"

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

// Valid minimal 1x1 PNG buffer (with real PNG magic bytes)
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
)

async function main() {
  const suffix = `${Date.now()}`.slice(-6)
  const adminEmail = `p8c.admin.${suffix}@vastraatelier.in`
  const staffEmail = `p8c.staff.${suffix}@vastraatelier.in`
  const custAEmail = `p8c.custa.${suffix}@example.com`
  const custAPhone = `+91 9110${suffix}`
  const custBEmail = `p8c.custb.${suffix}@example.com`
  const custBPhone = `+91 9120${suffix}`
  const adminCreatedPhone = `+91 9130${suffix}`
  const migPhone = `+91 9140${suffix}`
  const strongPass = "VastraP8cTest99!"

  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdRewardIds: string[] = []
  const createdCampaignIds: string[] = []
  const createdMediaIds: string[] = []

  const { getDb } = await import("./client")
  const {
    accounts,
    birthdayRewardGrants,
    campaignAudiences,
    campaigns,
    customerNotifications,
    customerProfiles,
    loyaltyMemberships,
    mediaAssets,
    membershipTierAssignments,
    notificationPreferences,
    rewardDefinitions,
    rewardRedemptions,
    rewardVouchers,
    roles,
    sessions,
    staffProfiles,
    stampTransactions,
    storeSettings,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()

  async function cleanup() {
    console.log("\nCleaning up Phase 8C test data from Neon PostgreSQL...")
    if (createdCampaignIds.length > 0) {
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.campaignId, createdCampaignIds))
      await db
        .delete(campaignAudiences)
        .where(inArray(campaignAudiences.campaignId, createdCampaignIds))
      await db
        .delete(campaigns)
        .where(inArray(campaigns.id, createdCampaignIds))
    }
    if (createdCustomerIds.length > 0) {
      await db
        .delete(birthdayRewardGrants)
        .where(inArray(birthdayRewardGrants.customerId, createdCustomerIds))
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
        .delete(membershipTierAssignments)
        .where(inArray(membershipTierAssignments.customerId, createdCustomerIds))
      await db
        .delete(loyaltyMemberships)
        .where(inArray(loyaltyMemberships.customerId, createdCustomerIds))
      await db
        .delete(customerProfiles)
        .where(inArray(customerProfiles.id, createdCustomerIds))
    }
    if (createdRewardIds.length > 0) {
      await db
        .delete(rewardRedemptions)
        .where(inArray(rewardRedemptions.rewardId, createdRewardIds))
      await db
        .delete(rewardVouchers)
        .where(inArray(rewardVouchers.rewardId, createdRewardIds))
      await db
        .delete(rewardDefinitions)
        .where(inArray(rewardDefinitions.id, createdRewardIds))
    }
    if (createdMediaIds.length > 0) {
      await db
        .delete(mediaAssets)
        .where(inArray(mediaAssets.id, createdMediaIds))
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
    console.log(`Running Phase 8C end-to-end integration tests against ${BASE_URL}...\n`)

    // Seed roles & default store settings + temporary test Admin
    await db
      .insert(roles)
      .values([
        {
          code: "admin",
          name: "Store Administrator",
          description: "Full store access",
          permissions: [...ROLE_PERMISSIONS.admin],
        },
        {
          code: "staff",
          name: "Store Staff",
          description: "Operational access",
          permissions: [...ROLE_PERMISSIONS.staff],
        },
      ])
      .onConflictDoNothing({ target: roles.code })

    await db
      .insert(storeSettings)
      .values({ storeKey: "vastra_flagship" })
      .onConflictDoNothing({ target: storeSettings.storeKey })

    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)

    const ctx = await auth.$context
    const hash = await ctx.password.hash(strongPass)
    const today = new Date().toISOString().slice(0, 10)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "Phase8C Admin",
        fullName: "Phase8C Admin",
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
      password: hash,
    })
    await db.insert(staffProfiles).values({
      userId: adminUser.id,
      roleId: adminRole.id,
      designation: "Store Owner",
      joinedAt: today,
      isActive: true,
    })

    // Login Admin & provision Staff
    const adminLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(adminLoginRes.status === 200, "Admin login failed")
    const adminCookie = extractCookie(adminLoginRes)

    const staffProvRes = await fetch(`${BASE_URL}/api/admin/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Phase8C Staff",
        email: staffEmail,
        password: strongPass,
        role: "staff",
        designation: "Style Associate",
      }),
    })
    const staffProvData = await staffProvRes.json()
    assert(staffProvRes.status === 201, "Staff provisioning failed")
    createdUserIds.push(staffProvData.staffMember.userId)

    const staffLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    assert(staffLoginRes.status === 200, "Staff login failed")
    const staffCookie = extractCookie(staffLoginRes)

    // 1. Customer registration & login
    const custASignup = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Aarav Patron",
        email: custAEmail,
        phone: custAPhone,
        password: strongPass,
      }),
    })
    const custAData = await custASignup.json()
    assert(custASignup.status === 201, "Customer A signup failed")
    createdUserIds.push(custAData.user.id)
    createdCustomerIds.push(custAData.customerProfile.id)
    const custACookie = extractCookie(custASignup)
    const custACode = custAData.customerProfile.membershipCode
    const custAId = custAData.customerProfile.id

    const custBSignup = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Diya Patron",
        email: custBEmail,
        phone: custBPhone,
        password: strongPass,
      }),
    })
    const custBData = await custBSignup.json()
    assert(custBSignup.status === 201, "Customer B signup failed")
    createdUserIds.push(custBData.user.id)
    createdCustomerIds.push(custBData.customerProfile.id)
    console.log(`1. [PASS] Customer registration & login (${custACode})`)

    // 2. Admin creates a customer + Admin creates a 2-stamp reward definition (cycle-resetting)
    const adminCustRes = await fetch(`${BASE_URL}/api/admin/customers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "In-Store Patron",
        phone: adminCreatedPhone,
        email: `instore.${suffix}@example.com`,
        birthday: "1994-12-20",
      }),
    })
    const adminCustData = await adminCustRes.json()
    assert(adminCustRes.status === 201, "Admin create customer failed")
    createdCustomerIds.push(adminCustData.customer.id)

    const createRewardRes = await fetch(`${BASE_URL}/api/admin/rewards`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        name: `Test Linen Shirt ${suffix}`,
        subtitle: "2-stamp cycle test reward",
        description: "Test reward unlocked at 2 stamps to verify voucher & cycle reset.",
        category: "Signature Apparel",
        requiredStamps: 2,
        validityDays: 60,
        availability: "always",
        resetsLoyaltyCycle: true,
        status: "active",
        imagePreset: "linen-shirt",
        terms: ["Valid in-store only."],
      }),
    })
    const createRewardData = await createRewardRes.json()
    assert(createRewardRes.status === 201, "Admin create reward failed")
    createdRewardIds.push(createRewardData.reward.id)
    console.log("2. [PASS] Admin created customer & reward definition in Neon")

    // 3. Staff scans customer's QR code
    const qrValidateRes = await fetch(`${BASE_URL}/api/admin/stamps/validate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        payload: `vastra:member:${custACode}`,
        mode: "qr",
      }),
    })
    const qrValidateData = await qrValidateRes.json()
    assert(
      qrValidateRes.status === 200 && qrValidateData.customer.id === custAId,
      "Staff QR scan validation failed"
    )
    console.log("3. [PASS] Staff scanned and validated customer QR payload")

    // 4 & 9. Concurrent stamp issuance attempts (Promise.all) — only ONE must succeed!
    const [race1, race2] = await Promise.all([
      fetch(`${BASE_URL}/api/admin/stamps`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: staffCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({
          customerId: custAId,
          purchaseAmountInr: 4500,
          purchaseNote: "Handwoven Kurta",
          source: "qr_scan",
        }),
      }),
      fetch(`${BASE_URL}/api/admin/stamps`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: staffCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({
          customerId: custAId,
          purchaseAmountInr: 4500,
          purchaseNote: "Concurrent Duplicate Attempt",
          source: "qr_scan",
        }),
      }),
    ])

    const statuses = [race1.status, race2.status].sort()
    assert(
      statuses[0] === 201 && statuses[1] === 409,
      `Concurrent stamp race MUST allow exactly one (201) and block duplicate (409), got ${statuses.join(", ")}`
    )
    console.log("4. [PASS] Staff stamp issuance & concurrent duplicate lock verified (201 + 409)")

    // 5. Customer sees updated stamp progress in a separate fresh login session (second browser)
    const freshCustLogin = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: custAPhone, password: strongPass }),
    })
    const secondBrowserCookie = extractCookie(freshCustLogin)

    const walletRes1 = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: { Cookie: secondBrowserCookie },
    })
    const walletData1 = await walletRes1.json()
    assert(
      walletRes1.status === 200 && walletData1.loyaltyCard.stampsCollected === 1,
      `Customer second browser wallet must show 1 stamp, got ${walletData1.loyaltyCard?.stampsCollected}`
    )
    console.log("5. [PASS] Cross-browser customer wallet sees updated stamp progress (1/8)")

    // 6. Issue 2nd stamp (bypass cooldown intentionally for test) -> auto-mints unique voucher!
    const stamp2Res = await fetch(`${BASE_URL}/api/admin/stamps`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        customerId: custAId,
        purchaseAmountInr: 5200,
        purchaseNote: "Linen Shirt Purchase",
        bypassDuplicateCooldown: true,
      }),
    })
    const stamp2Data = await stamp2Res.json()
    assert(
      stamp2Res.status === 201 && stamp2Data.mintedVoucherCodes.length >= 1,
      `2nd stamp must auto-mint eligible voucher, got ${JSON.stringify(stamp2Data)}`
    )
    const mintedCode = stamp2Data.mintedVoucherCodes[0] as string
    console.log(`6. [PASS] Automatic unique voucher generated (${mintedCode})`)

    // 7 & 8. Voucher redemption + concurrent double-redemption prevention + cycle reset
    const [rdm1, rdm2] = await Promise.all([
      fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: staffCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({
          voucherCode: mintedCode,
          notes: "Handed over at boutique counter",
        }),
      }),
      fetch(`${BASE_URL}/api/admin/vouchers/redeem`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: staffCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({
          voucherCode: mintedCode,
          notes: "Concurrent double redemption attempt",
        }),
      }),
    ])
    const rdmStatuses = [rdm1.status, rdm2.status].sort()
    assert(
      rdmStatuses[0] === 200 && rdmStatuses[1] === 409,
      `Concurrent redemption MUST allow exactly one (200) and block reuse (409), got ${rdmStatuses.join(", ")}`
    )

    // Verify cycle reset to 0 while preserving 2 historical stamp transactions & 1 redemption
    const walletAfterRedeem = await (
      await fetch(`${BASE_URL}/api/customer/wallet`, {
        headers: { Cookie: secondBrowserCookie },
      })
    ).json()
    assert(
      walletAfterRedeem.loyaltyCard.stampsCollected === 0 &&
        walletAfterRedeem.visits.length === 2 &&
        walletAfterRedeem.customerRedemptions.length === 1,
      "Cycle reset must zero current stamps while preserving historical stamps & redemptions"
    )
    console.log("7. [PASS] Atomic voucher redemption, double-redeem block (409), & cycle reset verified")

    // 10. Customer profile update + notification preference opt-out
    const profilePatch = await fetch(`${BASE_URL}/api/customer/me`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: custACookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Aarav Patron Updated",
        address: "Indiranagar, Bengaluru",
      }),
    })
    assert(profilePatch.status === 200, "Customer profile update failed")

    const prefOptOut = await fetch(`${BASE_URL}/api/customer/preferences`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: custACookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ new_collections: false }),
    })
    assert(prefOptOut.status === 200, "Customer preference update failed")
    console.log("8. [PASS] Customer profile & notification preferences persisted in Neon")

    // 11, 12, 13. Campaign creation & publication respecting customer preferences
    const cmpRes = await fetch(`${BASE_URL}/api/admin/campaigns`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        name: `Winter Collection ${suffix}`,
        title: "New Handloom Arrival",
        message: "Explore our new winter handloom collection at VASTRA Flagship.",
        category: "new_collections",
        audience: "all",
        deliveryChannel: "in_app",
        schedule: {
          startDateTime: "2026-12-13T10:00",
          endDateTime: "2026-12-30T20:00",
        },
        status: "active",
        bannerPreset: "winter-handloom",
      }),
    })
    const cmpData = await cmpRes.json()
    assert(cmpRes.status === 201, `Campaign create failed: ${JSON.stringify(cmpData)}`)
    createdCampaignIds.push(cmpData.campaign.id)
    assert(
      cmpData.skippedByPreferences >= 1,
      `Customer A opted out of new_collections so skippedByPreferences must be >= 1, got ${cmpData.skippedByPreferences}`
    )

    // Verify Customer A received stamp/redemption notifications, can mark read, and did NOT receive opted-out campaign
    const custANotifsRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      headers: { Cookie: custACookie },
    })
    const custANotifs = await custANotifsRes.json()
    assert(
      !custANotifs.notifications.some(
        (n: { campaignId?: string }) => n.campaignId === cmpData.campaign.id
      ),
      "Customer A opted out of new_collections and must not receive that campaign notification"
    )
    assert(
      custANotifs.notifications.length >= 1,
      "Customer A must have loyalty notifications from stamps/redemption"
    )
    const markAllRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: custACookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ markAll: true }),
    })
    assert(markAllRes.status === 200, "Mark all notifications read failed")
    console.log("9. [PASS] Campaign dispatch, preference opt-out enforcement, & mark-as-read verified")

    // 14. Birthday reward grant & duplicate-year prevention
    const bday1 = await fetch(`${BASE_URL}/api/admin/birthday/grant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ customerId: custAId, birthdayYear: 2026 }),
    })
    assert(bday1.status === 201, "Initial birthday reward grant failed")

    const bday2 = await fetch(`${BASE_URL}/api/admin/birthday/grant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ customerId: custAId, birthdayYear: 2026 }),
    })
    assert(
      bday2.status === 409,
      `Duplicate birthday grant in same year must return 409, got ${bday2.status}`
    )
    console.log("10. [PASS] Birthday reward grant & same-year duplicate block (409) verified")

    // 15 & 16. RBAC & Customer Isolation
    const staffCreateReward = await fetch(`${BASE_URL}/api/admin/rewards`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ name: "Unauthorized" }),
    })
    assert(staffCreateReward.status === 403, "Staff must get 403 creating rewards")

    const staffArchiveCust = await fetch(
      `${BASE_URL}/api/admin/customers/${custAId}`,
      {
        method: "DELETE",
        headers: { Cookie: staffCookie, Origin: BASE_URL },
      }
    )
    assert(staffArchiveCust.status === 403, "Staff must get 403 archiving customers")

    const custAccessAdmin = await fetch(`${BASE_URL}/api/admin/customers`, {
      headers: { Cookie: custACookie },
    })
    assert(custAccessAdmin.status === 403, "Customer must get 403 on admin customers")

    const custIdor = await fetch(
      `${BASE_URL}/api/customer/${custBData.customerProfile.id}`,
      { headers: { Cookie: custACookie } }
    )
    assert(custIdor.status === 403, "Customer A must get 403 accessing Customer B")
    console.log("11. [PASS] Admin/Staff RBAC boundaries & Customer isolation verified")

    // 17. Logout & re-login data persistence
    await fetch(`${BASE_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: custACookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({}),
    })
    const reLogin = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: custAEmail, password: strongPass }),
    })
    const reLoginCookie = extractCookie(reLogin)
    const persistedPrefs = await (
      await fetch(`${BASE_URL}/api/customer/preferences`, {
        headers: { Cookie: reLoginCookie },
      })
    ).json()
    assert(
      persistedPrefs.preferences.new_collections === false,
      "Preferences must persist in Neon across logout/login"
    )
    console.log("12. [PASS] Persistence across logout & re-login verified")

    // 18. Migration preview, idempotent double execution, & invalid record reporting
    const migPayload = {
      customers: [
        {
          id: `mig-c-${suffix}`,
          customerId: `VST-8${suffix.slice(-3)}`,
          fullName: "Migrated Patron",
          phone: migPhone,
          email: `mig.${suffix}@example.com`,
          birthday: "1991-06-15",
          registrationDate: "2026-10-01",
          status: "active",
          tier: "Gold",
          totalVisits: 4,
          currentStamps: 3,
          stampsPerCard: 8,
          totalStampsEarned: 3,
          availableRewards: 0,
          totalRewardsRedeemed: 0,
          lastVisitDate: "2026-12-01",
          purchases: [],
          stampHistory: [],
          rewardHistory: [],
          activities: [],
        },
        {
          id: "mig-bad",
          customerId: "",
          fullName: "",
          phone: "123",
          email: "",
          birthday: "bad",
          registrationDate: "bad",
          status: "active",
          tier: "Silver",
          totalVisits: 0,
          currentStamps: 0,
          stampsPerCard: 8,
          totalStampsEarned: 0,
          availableRewards: 0,
          totalRewardsRedeemed: 0,
          lastVisitDate: "bad",
          purchases: [],
          stampHistory: [],
          rewardHistory: [],
          activities: [],
        },
      ],
    }

    const previewRes = await fetch(`${BASE_URL}/api/admin/migration`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ mode: "preview", payload: migPayload }),
    })
    const previewJson = await previewRes.json()
    assert(
      previewRes.status === 200 &&
        previewJson.report.counts.customers.imported === 1 &&
        previewJson.report.counts.customers.failed === 1,
      "Migration preview must report 1 valid + 1 failed record"
    )

    const exec1 = await (
      await fetch(`${BASE_URL}/api/admin/migration`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ mode: "execute", payload: migPayload }),
      })
    ).json()
    assert(
      exec1.report.counts.customers.imported === 1 &&
        exec1.report.counts.customers.failed === 1,
      "First migration run must import 1 and report 1 failure"
    )

    const exec2 = await (
      await fetch(`${BASE_URL}/api/admin/migration`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ mode: "execute", payload: migPayload }),
      })
    ).json()
    assert(
      exec2.report.counts.customers.imported === 0 &&
        exec2.report.counts.customers.skipped === 1 &&
        exec2.report.counts.customers.failed === 1,
      "Second migration run must be 100% idempotent (0 imported, 1 skipped)"
    )

    const [migCustRow] = await db
      .select({ id: customerProfiles.id })
      .from(customerProfiles)
      .where(eq(customerProfiles.email, `mig.${suffix}@example.com`))
      .limit(1)
    if (migCustRow) createdCustomerIds.push(migCustRow.id)
    console.log("13. [PASS] Migration preview, idempotent re-run, & failure reporting verified")

    // 19. Cloud Object Storage upload + magic byte validation
    const badForm = new FormData()
    badForm.append(
      "file",
      new Blob([Buffer.from("not-a-real-png-file-contents")], {
        type: "image/png",
      }),
      "spoofed.png"
    )
    badForm.append("entityType", "reward")
    const badUpload = await fetch(`${BASE_URL}/api/media/upload`, {
      method: "POST",
      headers: { Cookie: adminCookie, Origin: BASE_URL },
      body: badForm,
    })
    assert(
      badUpload.status === 400,
      `Spoofed PNG magic bytes must be rejected (400), got ${badUpload.status}`
    )

    const goodForm = new FormData()
    goodForm.append(
      "file",
      new Blob([TINY_PNG_BUFFER], { type: "image/png" }),
      "vastra-test.png"
    )
    goodForm.append("entityType", "reward")
    const goodUpload = await fetch(`${BASE_URL}/api/media/upload`, {
      method: "POST",
      headers: { Cookie: adminCookie, Origin: BASE_URL },
      body: goodForm,
    })
    const goodUploadData = await goodUpload.json()
    assert(
      goodUpload.status === 201 &&
        goodUploadData.asset.url.startsWith("https://"),
      `Neon Object Storage upload failed: ${JSON.stringify(goodUploadData)}`
    )
    createdMediaIds.push(goodUploadData.asset.id)
    console.log(`14. [PASS] Neon S3 Object Storage upload & magic-byte validation verified`)

    // 20. Live Dashboard Analytics
    const dashRes = await fetch(`${BASE_URL}/api/admin/dashboard?preset=30d`, {
      headers: { Cookie: adminCookie },
    })
    const dashData = await dashRes.json()
    assert(
      dashRes.status === 200 && dashData.dataset.kpis.length === 4,
      "Live dashboard analytics query failed"
    )
    console.log("15. [PASS] Live Neon PostgreSQL Dashboard Analytics verified")

    console.log("\nALL 15 PHASE 8C END-TO-END INTEGRATION TEST GROUPS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nPHASE 8C VERIFICATION FAILED:", error)
    process.exit(1)
  })
