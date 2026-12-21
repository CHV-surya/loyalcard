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

function extractCookieHeader(res: Response): string {
  const rawCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : []
  const pairs = rawCookies
    .map((line) => line.split(";")[0]?.trim())
    .filter(Boolean)
  return pairs.join("; ")
}

function assertNoSensitiveFields(payload: unknown, label: string) {
  const serialized = JSON.stringify(payload)
  assert(
    !serialized.includes('"password"'),
    `${label}: response must not contain password field`
  )
  assert(
    !serialized.includes('"passwordHash"'),
    `${label}: response must not contain passwordHash field`
  )
  assert(
    !serialized.includes('"token"'),
    `${label}: response must not expose raw session token`
  )
}

async function main() {
  const suffix = `${Date.now()}`.slice(-6)
  const adminEmail = `phase8b.admin.${suffix}@vastraatelier.in`
  const staffEmail = `phase8b.staff.${suffix}@vastraatelier.in`
  const custAPhone = `+91 9010${suffix}`
  const custBPhone = `+91 9020${suffix}`
  const escEmail = `phase8b.esc.${suffix}@example.com`
  const strongPass = "VastraTest99!"

  const createdUserIds: string[] = []
  const createdCustomerProfileIds: string[] = []

  const { getDb } = await import("./client")
  const {
    accounts,
    customerNotifications,
    customerProfiles,
    loyaltyMemberships,
    membershipTierAssignments,
    notificationPreferences,
    roles,
    sessions,
    staffProfiles,
    stampTransactions,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()

  async function cleanup() {
    console.log("\nCleaning up Phase 8B test records from Neon PostgreSQL...")
    if (createdCustomerProfileIds.length > 0) {
      await db
        .delete(stampTransactions)
        .where(
          inArray(stampTransactions.customerId, createdCustomerProfileIds)
        )
      await db
        .delete(customerNotifications)
        .where(
          inArray(customerNotifications.customerId, createdCustomerProfileIds)
        )
      await db
        .delete(membershipTierAssignments)
        .where(
          inArray(
            membershipTierAssignments.customerId,
            createdCustomerProfileIds
          )
        )
      await db
        .delete(notificationPreferences)
        .where(
          inArray(notificationPreferences.customerId, createdCustomerProfileIds)
        )
      await db
        .delete(loyaltyMemberships)
        .where(
          inArray(loyaltyMemberships.customerId, createdCustomerProfileIds)
        )
      await db
        .delete(customerProfiles)
        .where(inArray(customerProfiles.id, createdCustomerProfileIds))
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
    console.log(`Running Phase 8B integration tests against ${BASE_URL}...\n`)

    // 1. Seed roles + create temporary test Admin directly via Better Auth password hasher
    await db
      .insert(roles)
      .values([
        {
          code: "admin",
          name: "Store Administrator",
          description: "Store Administrator role",
          permissions: [...ROLE_PERMISSIONS.admin],
        },
        {
          code: "staff",
          name: "Store Staff",
          description: "Store Staff role",
          permissions: [...ROLE_PERMISSIONS.staff],
        },
      ])
      .onConflictDoNothing({ target: roles.code })

    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)
    assert(adminRole, "Admin role row must exist")

    const ctx = await auth.$context
    const adminHash = await ctx.password.hash(strongPass)
    const today = new Date().toISOString().slice(0, 10)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "Test Admin",
        fullName: "Test Admin",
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
      password: adminHash,
    })

    await db.insert(staffProfiles).values({
      userId: adminUser.id,
      roleId: adminRole.id,
      designation: "Store Owner",
      joinedAt: today,
      isActive: true,
    })
    console.log("1. [PASS] Provisioned test Store Admin in Neon PostgreSQL")

    // 2. Unauthenticated route & API protection
    const unauthAdminPage = await fetch(`${BASE_URL}/admin`, {
      redirect: "manual",
    })
    assert(
      unauthAdminPage.status === 307 || unauthAdminPage.status === 302,
      `Unauthenticated /admin must redirect, got ${unauthAdminPage.status}`
    )
    assert(
      unauthAdminPage.headers.get("location")?.includes("/login"),
      "Unauthenticated /admin must redirect to /login"
    )

    const unauthCustPage = await fetch(`${BASE_URL}/customer/home`, {
      redirect: "manual",
    })
    assert(
      unauthCustPage.status === 307 || unauthCustPage.status === 302,
      `Unauthenticated /customer/home must redirect, got ${unauthCustPage.status}`
    )
    assert(
      unauthCustPage.headers.get("location")?.includes("/customer/login"),
      "Unauthenticated /customer/home must redirect to /customer/login"
    )

    const unauthStaffApi = await fetch(`${BASE_URL}/api/admin/staff`)
    assert(
      unauthStaffApi.status === 401,
      `Unauthenticated /api/admin/staff must return 401, got ${unauthStaffApi.status}`
    )

    const unauthMeApi = await fetch(`${BASE_URL}/api/customer/me`)
    assert(
      unauthMeApi.status === 401,
      `Unauthenticated /api/customer/me must return 401, got ${unauthMeApi.status}`
    )
    console.log("2. [PASS] Unauthenticated page redirects & 401 API guards verified")

    // Log in as test Admin so registration approval can also run during auth:verify
    const tempAdminLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(tempAdminLogin.status === 200, "Temp admin login failed")
    const tempAdminHeaders = {
      "Content-Type": "application/json",
      Cookie: extractCookieHeader(tempAdminLogin),
      Origin: BASE_URL,
    }

    // 3. Customer A signup via /api/auth/customer/signup (4 fields: name, phone, birthday, password)
    const signupARes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Patron Alpha",
        phone: custAPhone,
        birthday: "1995-04-12",
        password: strongPass,
      }),
    })
    const signupAData = await signupARes.json()
    assert(
      signupARes.status === 201,
      `Customer A signup failed (${signupARes.status}): ${JSON.stringify(signupAData)}`
    )
    assertNoSensitiveFields(signupAData, "Customer A signup")
    assert(signupAData.user.role === "customer", "Customer A role must be customer")
    assert(
      signupAData.customerProfile.approvalStatus === "PENDING_APPROVAL",
      "New signup must start as PENDING_APPROVAL"
    )
    const approveARes = await fetch(
      `${BASE_URL}/api/admin/registrations/${signupAData.customerProfile.id}`,
      {
        method: "PATCH",
        headers: tempAdminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(approveARes.status === 200, "Admin approve for Patron Alpha failed")
    const approveAData = await approveARes.json()
    assert(
      approveAData.registration.membershipCode.startsWith("VST-"),
      "Customer A must receive a VST-XXXX membership code upon Admin approval"
    )
    const custACookie = extractCookieHeader(signupARes)
    assert(custACookie.includes("better-auth.session_token"), "Customer A must get HTTP-only session cookie")
    createdUserIds.push(signupAData.user.id)
    createdCustomerProfileIds.push(signupAData.customerProfile.id)
    console.log(
      `3. [PASS] Customer A signup + Admin approval created linked profile (${approveAData.registration.membershipCode}) & HTTP-only cookie`
    )

    // 4. Duplicate registration prevention (same phone)
    const dupPhoneRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Duplicate Phone",
        phone: custAPhone,
        birthday: "1995-04-12",
        password: strongPass,
      }),
    })
    assert(
      dupPhoneRes.status === 409,
      `Duplicate phone must return 409, got ${dupPhoneRes.status}`
    )
    console.log("4. [PASS] Duplicate phone registrations blocked (409)")

    // 5. Public role-elevation attempt via Better Auth endpoint directly
    const escRes = await fetch(`${BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        name: "Privilege Escalation Test",
        email: escEmail,
        password: strongPass,
        role: "admin",
      }),
    })
    assert(escRes.ok, `Escalation test signup returned ${escRes.status}`)
    const escData = await escRes.json()
    createdUserIds.push(escData.user.id)
    const [escDbUser] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, escData.user.id))
    assert(
      escDbUser?.role === "customer",
      `Public signup attempted role='admin' but DB role MUST be 'customer', got '${escDbUser?.role}'`
    )
    console.log("5. [PASS] Public role self-assignment blocked (forced to 'customer' in DB)")

    // 6. Customer B signup (for anti-IDOR testing)
    const signupBRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Patron Beta",
        phone: custBPhone,
        birthday: "1996-06-15",
        password: strongPass,
      }),
    })
    const signupBData = await signupBRes.json()
    assert(signupBRes.status === 201, "Customer B signup failed")
    createdUserIds.push(signupBData.user.id)
    createdCustomerProfileIds.push(signupBData.customerProfile.id)
    const approveBRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${signupBData.customerProfile.id}`,
      {
        method: "PATCH",
        headers: tempAdminHeaders,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(approveBRes.status === 200, "Admin approve for Patron Beta failed")

    // Customer A accessing own profile vs Customer B profile (anti-IDOR)
    const ownProfileRes = await fetch(
      `${BASE_URL}/api/customer/${signupAData.customerProfile.id}`,
      { headers: { Cookie: custACookie } }
    )
    assert(
      ownProfileRes.status === 200,
      `Customer A accessing own profile must succeed (200), got ${ownProfileRes.status}`
    )

    const otherProfileRes = await fetch(
      `${BASE_URL}/api/customer/${signupBData.customerProfile.id}`,
      { headers: { Cookie: custACookie } }
    )
    assert(
      otherProfileRes.status === 403,
      `Customer A accessing Customer B profile MUST return 403, got ${otherProfileRes.status}`
    )
    console.log("6. [PASS] Anti-IDOR check verified: Customer A blocked (403) from Customer B data")

    // 7. Customer attempting Admin routes & Admin APIs
    const custAdminPage = await fetch(`${BASE_URL}/admin`, {
      headers: { Cookie: custACookie },
      redirect: "manual",
    })
    assert(
      custAdminPage.status === 307 || custAdminPage.status === 302,
      `Customer hitting /admin must be redirected by server guard, got ${custAdminPage.status}`
    )
    assert(
      custAdminPage.headers.get("location")?.includes("/customer/home"),
      "Customer hitting /admin must be redirected to /customer/home"
    )

    const custAdminApi = await fetch(`${BASE_URL}/api/admin/staff`, {
      headers: { Cookie: custACookie },
    })
    assert(
      custAdminApi.status === 403,
      `Customer hitting /api/admin/staff must return 403, got ${custAdminApi.status}`
    )

    const custStoreLogin = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: signupAData.user.email, password: strongPass }),
    })
    assert(
      custStoreLogin.status === 403,
      `Customer signing in on /api/auth/store/login must return 403, got ${custStoreLogin.status}`
    )
    console.log("7. [PASS] Customer blocked from Admin routes (redirect) & Admin APIs (403)")

    // 8. Invalid password handling
    const badCustPass = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: custAPhone, password: "WrongPassword99" }),
    })
    assert(
      badCustPass.status === 401,
      `Wrong customer password must return 401, got ${badCustPass.status}`
    )

    const badAdminPass = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: "WrongPassword99" }),
    })
    assert(
      badAdminPass.status === 401,
      `Wrong admin password must return 401, got ${badAdminPass.status}`
    )
    console.log("8. [PASS] Invalid passwords rejected with 401 on customer & store portals")

    // 9. Customer login by phone number & session persistence check
    const custPhoneLogin = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ identifier: custAPhone, password: strongPass }),
    })
    assert(
      custPhoneLogin.status === 200,
      `Customer phone login failed (${custPhoneLogin.status})`
    )
    const custPhoneCookie = extractCookieHeader(custPhoneLogin)
    const sessionCheckRes = await fetch(`${BASE_URL}/api/auth/session-profile`, {
      headers: { Cookie: custPhoneCookie },
    })
    const sessionCheckData = await sessionCheckRes.json()
    assert(sessionCheckRes.status === 200, "Session persistence check failed")
    assertNoSensitiveFields(sessionCheckData, "Session profile")
    assert(
      sessionCheckData.user.email === signupAData.user.email &&
        sessionCheckData.customerProfile?.id === signupAData.customerProfile.id,
      "Persisted session user/profile mismatch"
    )
    console.log("9. [PASS] Customer login by mobile number & session persistence verified")

    // 10. Admin login + Staff provisioning via POST /api/admin/staff
    const adminLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    const adminLoginData = await adminLoginRes.json()
    assert(
      adminLoginRes.status === 200,
      `Admin login failed (${adminLoginRes.status}): ${JSON.stringify(adminLoginData)}`
    )
    assertNoSensitiveFields(adminLoginData, "Admin login")
    assert(adminLoginData.user.role === "admin", "Admin role mismatch")
    const adminCookie = extractCookieHeader(adminLoginRes)

    const createStaffRes = await fetch(`${BASE_URL}/api/admin/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Associate Test",
        email: staffEmail,
        password: strongPass,
        role: "staff",
        designation: "Store Style Associate",
      }),
    })
    const createStaffData = await createStaffRes.json()
    assert(
      createStaffRes.status === 201,
      `Admin creating Staff failed (${createStaffRes.status}): ${JSON.stringify(createStaffData)}`
    )
    assertNoSensitiveFields(createStaffData, "Create staff")
    createdUserIds.push(createStaffData.staffMember.userId)

    // Confirm Admin cookie was NOT overwritten and still resolves as Admin
    const adminStillAdmin = await fetch(`${BASE_URL}/api/auth/session-profile`, {
      headers: { Cookie: adminCookie },
    })
    const adminStillData = await adminStillAdmin.json()
    assert(
      adminStillData.user.role === "admin",
      "Admin session must remain admin after provisioning staff"
    )
    console.log("10. [PASS] Admin login & Staff provisioning via /api/admin/staff verified")

    // 11. Staff login & RBAC boundary checks
    const staffLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    const staffLoginData = await staffLoginRes.json()
    assert(staffLoginRes.status === 200, "Staff login failed")
    assert(staffLoginData.user.role === "staff", "Staff role mismatch")
    const staffCookie = extractCookieHeader(staffLoginRes)

    // Staff allowed on operational route
    const staffScanPage = await fetch(`${BASE_URL}/admin/scan-stamp`, {
      headers: { Cookie: staffCookie },
      redirect: "manual",
    })
    assert(
      staffScanPage.status === 200,
      `Staff must access /admin/scan-stamp (200), got ${staffScanPage.status}`
    )

    // Staff blocked from Admin-only pages & APIs
    const staffSettingsPage = await fetch(`${BASE_URL}/admin/settings`, {
      headers: { Cookie: staffCookie },
      redirect: "manual",
    })
    assert(
      staffSettingsPage.status === 307 || staffSettingsPage.status === 302,
      `Staff accessing /admin/settings must be redirected, got ${staffSettingsPage.status}`
    )
    assert(
      staffSettingsPage.headers.get("location")?.includes("restricted=1"),
      "Staff accessing /admin/settings must redirect to /admin?restricted=1"
    )

    const staffCampaignsPage = await fetch(`${BASE_URL}/admin/campaigns`, {
      headers: { Cookie: staffCookie },
      redirect: "manual",
    })
    assert(
      staffCampaignsPage.status === 307 || staffCampaignsPage.status === 302,
      `Staff accessing /admin/campaigns must be redirected, got ${staffCampaignsPage.status}`
    )

    const staffAdminApiGet = await fetch(`${BASE_URL}/api/admin/staff`, {
      headers: { Cookie: staffCookie },
    })
    assert(
      staffAdminApiGet.status === 403,
      `Staff GET /api/admin/staff must return 403, got ${staffAdminApiGet.status}`
    )

    const staffAdminApiPost = await fetch(`${BASE_URL}/api/admin/staff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        fullName: "Unauthorized Staff",
        email: `unauth.${suffix}@vastraatelier.in`,
        password: strongPass,
        role: "admin",
        designation: "Rogue",
      }),
    })
    assert(
      staffAdminApiPost.status === 403,
      `Staff POST /api/admin/staff must return 403, got ${staffAdminApiPost.status}`
    )
    console.log("11. [PASS] Staff RBAC boundaries enforced on pages (redirect) & APIs (403)")

    // 12. Logout & real database session invalidation
    const signOutRes = await fetch(`${BASE_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({}),
    })
    assert(signOutRes.ok, `Sign-out failed (${signOutRes.status})`)

    const postLogoutCheck = await fetch(`${BASE_URL}/api/auth/session-profile`, {
      headers: { Cookie: staffCookie },
    })
    assert(
      postLogoutCheck.status === 401,
      `Revoked session cookie MUST return 401 after logout, got ${postLogoutCheck.status}`
    )
    console.log("12. [PASS] Logout invalidated DB session; reused cookie rejected (401)")

    console.log("\nALL 12 PHASE 8B AUTHENTICATION & RBAC INTEGRATION CHECKS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nPHASE 8B VERIFICATION FAILED:", error)
    process.exit(1)
  })
