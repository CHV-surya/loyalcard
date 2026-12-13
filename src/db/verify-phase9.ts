import { config } from "dotenv"
import { eq, inArray, like } from "drizzle-orm"

config({ path: ".env.local" })
config({ path: ".env" })

const BASE_URL = process.env.VASTRA_TEST_BASE_URL || "http://localhost:3099"
const CRON_SECRET = process.env.CRON_SECRET || ""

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
  assert(
    CRON_SECRET.length >= 16,
    "CRON_SECRET must be set (>= 16 chars) in .env.local to test Vercel Cron"
  )

  const suffix = `${Date.now()}`.slice(-6)
  const adminEmail = `p9.admin.${suffix}@vastraatelier.in`
  const staffEmail = `p9.staff.${suffix}@vastraatelier.in`
  const custEmail = `p9.cust.${suffix}@example.com`
  const custPhone = `+91 9250${suffix}`
  const strongPass = "VastraP9Test99!"
  const testRateIp = `203.0.113.${Number(suffix.slice(-2)) % 200 + 10}`

  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdCampaignIds: string[] = []
  const createdHomeIds: string[] = []

  const { getDb } = await import("./client")
  const {
    accounts,
    campaignAudiences,
    campaignExecutionLogs,
    campaigns,
    customerNotifications,
    customerProfiles,
    homeContentItems,
    loyaltyMemberships,
    notificationPreferences,
    rateLimits,
    roles,
    sessions,
    staffProfiles,
    storeSettings,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()

  async function cleanup() {
    console.log("\nCleaning up Phase 9 test records from Neon PostgreSQL...")
    if (createdHomeIds.length > 0) {
      await db
        .delete(homeContentItems)
        .where(inArray(homeContentItems.id, createdHomeIds))
    }
    if (createdCampaignIds.length > 0) {
      await db
        .delete(campaignExecutionLogs)
        .where(inArray(campaignExecutionLogs.campaignId, createdCampaignIds))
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
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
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
    await db
      .delete(rateLimits)
      .where(like(rateLimits.key, `%${testRateIp}%`))
    console.log("Cleanup complete.")
  }

  try {
    console.log(`Running Phase 9 production readiness tests against ${BASE_URL}...\n`)

    // 1. Security HTTP Headers & Sanitized Health Check
    const healthRes = await fetch(`${BASE_URL}/api/health/db`)
    const healthJson = await healthRes.json()
    assert(healthRes.status === 200 && healthJson.status === "ok", "Health check failed")
    assert(
      healthJson.tableCount === undefined,
      "Public /api/health/db must not expose internal schema tableCount"
    )
    assert(
      healthRes.headers.get("x-frame-options") === "DENY",
      "Missing X-Frame-Options: DENY header"
    )
    assert(
      healthRes.headers.get("x-content-type-options") === "nosniff",
      "Missing X-Content-Type-Options: nosniff header"
    )
    assert(
      Boolean(healthRes.headers.get("strict-transport-security")),
      "Missing HSTS header"
    )
    console.log("1. [PASS] Security HTTP headers & sanitized /api/health/db verified")

    // Seed roles + test Admin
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
        name: "Phase9 Admin",
        fullName: "Phase9 Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "P9",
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
    const [adminStaffRow] = await db
      .insert(staffProfiles)
      .values({
        userId: adminUser.id,
        roleId: adminRole.id,
        designation: "Store Owner",
        joinedAt: today,
        isActive: true,
      })
      .returning()

    const adminLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    const adminCookie = extractCookie(adminLogin)
    assert(adminLogin.status === 200, "Admin login failed")

    // Provision Staff & Customer (with formula-like name to test CSV injection neutralization!)
    const staffProv = await fetch(`${BASE_URL}/api/admin/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Phase9 Staff",
        email: staffEmail,
        password: strongPass,
        role: "staff",
        designation: "Associate",
      }),
    })
    const staffProvData = await staffProv.json()
    assert(staffProv.status === 201, "Staff provisioning failed")
    createdUserIds.push(staffProvData.staffMember.userId)
    const staffProfileId = staffProvData.staffMember.id as string

    const staffLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    const staffCookie = extractCookie(staffLogin)
    assert(staffLogin.status === 200, "Staff login failed")

    const custSignup = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "=FormulaTest Patron",
        email: custEmail,
        phone: custPhone,
        password: strongPass,
      }),
    })
    const custData = await custSignup.json()
    assert(custSignup.status === 201, "Customer signup failed")
    createdUserIds.push(custData.user.id)
    createdCustomerIds.push(custData.customerProfile.id)
    const custCookie = extractCookie(custSignup)

    // 2. Admin Reports & Safe CSV Export (RBAC + Formula Injection Neutralization)
    const staffReportRes = await fetch(`${BASE_URL}/api/admin/reports`, {
      headers: { Cookie: staffCookie },
    })
    assert(staffReportRes.status === 403, "Staff must get 403 on /api/admin/reports")

    const adminReportRes = await fetch(
      `${BASE_URL}/api/admin/reports?preset=30d`,
      { headers: { Cookie: adminCookie } }
    )
    const adminReportJson = await adminReportRes.json()
    assert(
      adminReportRes.status === 200 &&
        adminReportJson.report.summary.totalCustomers >= 1,
      "Admin report generation failed"
    )

    const csvRes = await fetch(
      `${BASE_URL}/api/admin/reports?preset=all&format=csv&dataset=customers`,
      { headers: { Cookie: adminCookie } }
    )
    const csvText = await csvRes.text()
    assert(
      csvRes.status === 200 &&
        (csvRes.headers.get("content-type") || "").includes("text/csv"),
      "CSV export failed"
    )
    assert(
      csvText.includes("'=FormulaTest Patron"),
      "CSV export MUST neutralize leading '=' formula injection"
    )
    console.log("2. [PASS] Live Neon Admin Reports, RBAC (403), & formula-safe CSV export verified")

    // 3. Scheduled Campaign External Cron Automation (Auth, Query-Secret Block, Due Execution, Overlap Lock, Deduplication)
    const unauthCron = await fetch(`${BASE_URL}/api/cron/campaigns`)
    assert(unauthCron.status === 401, "Unauthenticated cron must return 401")

    const badSecretCron = await fetch(`${BASE_URL}/api/cron/campaigns`, {
      headers: { Authorization: "Bearer wrong-secret-token-123456" },
    })
    assert(badSecretCron.status === 401, "Wrong cron secret must return 401")

    const querySecretCron = await fetch(
      `${BASE_URL}/api/cron/campaigns?secret=${encodeURIComponent(CRON_SECRET)}`
    )
    assert(
      querySecretCron.status === 400,
      "Secrets passed in query string must be rejected with 400"
    )

    // Create scheduled campaign whose startsAt is in the past and endsAt is in the future
    const schedRes = await fetch(`${BASE_URL}/api/admin/campaigns`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        name: `Scheduled Cron Test ${suffix}`,
        title: "Automated Festive Drop",
        message: "Dispatched automatically by MANHAR scheduled campaign runner.",
        category: "festival_offers",
        audience: "all",
        deliveryChannel: "in_app",
        schedule: {
          startDateTime: "2026-01-01T10:00",
          endDateTime: "2028-01-01T20:00",
        },
        status: "scheduled",
        bannerPreset: "festive-gold",
      }),
    })
    const schedData = await schedRes.json()
    assert(
      schedRes.status === 201 && schedData.notificationsCreated === 0,
      "Scheduled campaign must NOT dispatch before cron runs"
    )
    createdCampaignIds.push(schedData.campaign.id)

    // Invoke external Cron endpoint (POST + Authorization: Bearer <CRON_SECRET>)
    const cronRun1 = await fetch(`${BASE_URL}/api/cron/campaigns`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}` },
    })
    const cronData1 = await cronRun1.json()
    assert(
      cronRun1.status === 200 &&
        (cronRun1.headers.get("cache-control") || "").includes("no-store") &&
        cronData1.skipped === false &&
        cronData1.summary.launchedCount >= 1 &&
        cronData1.summary.notificationsCreated >= 1,
      `Cron run #1 failed to launch due scheduled campaign: ${JSON.stringify(cronData1)}`
    )

    // Re-running Cron must NOT duplicate notifications
    const cronRun2 = await fetch(`${BASE_URL}/api/cron/campaigns`, {
      headers: { Authorization: `Bearer ${CRON_SECRET}` },
    })
    const cronData2 = await cronRun2.json()
    assert(
      cronRun2.status === 200 &&
        cronData2.skipped === false &&
        cronData2.summary.notificationsCreated === 0,
      "Cron run #2 must be idempotent with 0 duplicate notifications"
    )

    // Verify distributed overlap lock skips concurrent execution cleanly
    await db
      .insert(rateLimits)
      .values({
        key: "lock:cron:campaigns",
        count: 1,
        lastRequest: Date.now(),
      })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: { count: 1, lastRequest: Date.now() },
      })
    try {
      const overlapRes = await fetch(`${BASE_URL}/api/cron/campaigns`, {
        method: "POST",
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
      })
      const overlapData = await overlapRes.json()
      assert(
        overlapRes.status === 200 &&
          overlapData.skipped === true &&
          overlapData.summary?.skipReason === "already_running",
        `Expected overlap skip while lock held, got: ${JSON.stringify(overlapData)}`
      )
    } finally {
      await db
        .update(rateLimits)
        .set({ count: 0 })
        .where(eq(rateLimits.key, "lock:cron:campaigns"))
    }
    console.log("3. [PASS] External Cron scheduled campaign execution, secret auth, query-secret block, overlap lock, & dedupe verified")

    // 4. Distributed PostgreSQL Rate Limiter + Honest Unconfigured Password Reset (503 -> 429)
    let hit429 = false
    let hit503 = false
    for (let i = 0; i < 6; i += 1) {
      const resetRes = await fetch(
        `${BASE_URL}/api/auth/password-reset/request`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": testRateIp,
            Origin: BASE_URL,
          },
          body: JSON.stringify({ email: adminEmail }),
        }
      )
      if (resetRes.status === 503) hit503 = true
      if (resetRes.status === 429) {
        assert(
          Boolean(resetRes.headers.get("retry-after")),
          "429 response must include Retry-After header"
        )
        hit429 = true
      }
    }
    assert(
      hit503,
      "Unconfigured email provider must honestly return 503 instead of mocking email delivery"
    )
    assert(
      hit429,
      "PostgreSQL distributed rate limiter must enforce 429 after 5 requests"
    )
    console.log("4. [PASS] Distributed PostgreSQL rate limiter (429) & honest email recovery (503) verified")

    // 5. Staff Deactivation & Immediate DB Session Revocation + Self-Deactivation Guard
    const selfDeact = await fetch(
      `${BASE_URL}/api/admin/staff/${adminStaffRow.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ isActive: false }),
      }
    )
    assert(
      selfDeact.status === 400,
      "Admin must not be allowed to deactivate own account"
    )

    const deactStaff = await fetch(
      `${BASE_URL}/api/admin/staff/${staffProfileId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
          Origin: BASE_URL,
        },
        body: JSON.stringify({ isActive: false }),
      }
    )
    assert(deactStaff.status === 200, "Admin deactivating staff failed")

    // Staff's previously active cookie must IMMEDIATELY fail with 401
    const staffPostDeact = await fetch(`${BASE_URL}/api/auth/session-profile`, {
      headers: { Cookie: staffCookie },
    })
    assert(
      staffPostDeact.status === 401,
      `Deactivated staff cookie must immediately return 401, got ${staffPostDeact.status}`
    )

    // Deactivated staff cannot log back in (403)
    const staffRelogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    assert(
      staffRelogin.status === 403,
      `Deactivated staff login must return 403, got ${staffRelogin.status}`
    )
    console.log("5. [PASS] Staff deactivation, immediate session revocation (401), & re-login block (403) verified")

    // 6. Admin-Managed Customer Home Content CRUD
    const hcCreate = await fetch(`${BASE_URL}/api/admin/home-content`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        contentType: "collection",
        badge: "Winter 2026",
        title: `Royal Silk Edit ${suffix}`,
        subtitle: "Pure Mulberry Silk",
        summary: "Discover limited-edition handwoven silks in store.",
        accentTone: "forest",
        isActive: true,
      }),
    })
    const hcData = await hcCreate.json()
    assert(hcCreate.status === 201, "Home content create failed")
    createdHomeIds.push(hcData.item.id)

    const custHc1 = await (
      await fetch(`${BASE_URL}/api/customer/home-content`, {
        headers: { Cookie: custCookie },
      })
    ).json()
    assert(
      custHc1.collections.some(
        (c: { id: string }) => c.id === hcData.item.id
      ),
      "Active home content item must appear for authenticated customer"
    )

    await fetch(`${BASE_URL}/api/admin/home-content/${hcData.item.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ isActive: false }),
    })

    const custHc2 = await (
      await fetch(`${BASE_URL}/api/customer/home-content`, {
        headers: { Cookie: custCookie },
      })
    ).json()
    assert(
      !custHc2.collections.some(
        (c: { id: string }) => c.id === hcData.item.id
      ),
      "Deactivated home content item must be hidden from customer"
    )
    console.log("6. [PASS] Admin-managed Customer Home Content publish & deactivate verified")

    console.log("\nALL 6 PHASE 9 PRODUCTION READINESS TEST GROUPS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nPHASE 9 VERIFICATION FAILED:", error)
    process.exit(1)
  })
