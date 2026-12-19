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
  const adminEmail = `reg.admin.${suffix}@manharatelier.in`
  const staffEmail = `reg.staff.${suffix}@manharatelier.in`
  const strongPass = "ManharReg99!"
  const pendingToApprovePhone = `9845${suffix}`
  const pendingToRejectPhone = `9846${suffix}`
  const preExistingPhone = `9847${suffix}`

  const { toStoreCalendarDateIso } = await import("../lib/badge-expiry")
  const { DEFAULT_STORE_TIMEZONE } = await import("../lib/manhar-benefits")
  const { getDb, closeDbPool } = await import("./client")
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
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []

  async function cleanup() {
    console.log(
      "\nCleaning up Customer Registration Approval test records from Neon PostgreSQL..."
    )
    if (createdCustomerIds.length > 0) {
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
      await db
        .delete(membershipTierAssignments)
        .where(inArray(membershipTierAssignments.customerId, createdCustomerIds))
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
      await db.delete(sessions).where(inArray(sessions.userId, createdUserIds))
      await db.delete(accounts).where(inArray(accounts.userId, createdUserIds))
      await db
        .delete(staffProfiles)
        .where(inArray(staffProfiles.userId, createdUserIds))
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDbPool()
  }

  try {
    console.log("=== Customer Registration Approval E2E Verification ===")
    const todayIst = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)
    const [yearStr, monthStr, dayStr] = todayIst.split("-")
    const futureYear = Number(yearStr) + 1
    const futureDate = `${futureYear}-${monthStr}-${dayStr}`
    const todayBirthday = `1996-${monthStr}-${dayStr}`

    // 0. Provision temporary Admin + Staff accounts + 1 pre-existing APPROVED customer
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
    assert(adminRole && staffRole, "Admin and Staff roles must exist")

    async function createStoreUser(
      email: string,
      name: string,
      roleCode: "admin" | "staff",
      roleId: string
    ) {
      const signUp = await auth.api.signUpEmail({
        body: { email, password: strongPass, name },
      })
      assert(signUp?.user?.id, `Failed creating ${roleCode}`)
      createdUserIds.push(signUp.user.id)
      await db
        .update(users)
        .set({
          role: roleCode,
          fullName: name,
          avatarInitials: "MA",
          isActive: true,
        })
        .where(eq(users.id, signUp.user.id))
      await db.insert(staffProfiles).values({
        userId: signUp.user.id,
        roleId,
        designation: roleCode === "admin" ? "Store Admin" : "Store Associate",
        joinedAt: todayIst,
      })
      const loginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({ email, password: strongPass }),
      })
      assert(loginRes.status === 200, `${roleCode} login failed`)
      return {
        id: signUp.user.id,
        headers: {
          "Content-Type": "application/json",
          Cookie: extractCookie(loginRes),
          Origin: BASE_URL,
        },
      }
    }

    const adminUser = await createStoreUser(
      adminEmail,
      "Reg Verification Admin",
      "admin",
      adminRole.id
    )
    const staffUser = await createStoreUser(
      staffEmail,
      "Reg Verification Staff",
      "staff",
      staffRole.id
    )
    void ROLE_PERMISSIONS

    // Create one pre-existing approved customer via Admin endpoint
    const adminCreateRes = await fetch(`${BASE_URL}/api/admin/customers`, {
      method: "POST",
      headers: adminUser.headers,
      body: JSON.stringify({
        fullName: "Existing Approved Member",
        phone: `+91 ${preExistingPhone}`,
        email: `existing.${suffix}@example.com`,
        birthday: "1994-05-12",
        membershipTier: "Silver",
      }),
    })
    assert(
      adminCreateRes.status === 201,
      `Admin customer creation failed (${adminCreateRes.status})`
    )
    const adminCreatedCust = await adminCreateRes.json()
    createdCustomerIds.push(adminCreatedCust.customer.id as string)
    console.log("0. [PASS] Provisioned Admin, Staff, and pre-existing APPROVED customer")

    // 1. Signup validation checks (no birthday, future birthday, short password)
    const missingBdayRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Test User",
        phone: pendingToApprovePhone,
        password: "pass",
      }),
    })
    assert(
      missingBdayRes.status === 400,
      `Signup without birthday must fail 400, got ${missingBdayRes.status}`
    )

    const futureBdayRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Future Birthday User",
        phone: pendingToApprovePhone,
        birthday: futureDate,
        password: "pass",
      }),
    })
    assert(
      futureBdayRes.status === 400,
      `Signup with future birthday must fail 400, got ${futureBdayRes.status}`
    )

    const shortPwRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Short Password User",
        phone: pendingToApprovePhone,
        birthday: todayBirthday,
        password: "123",
      }),
    })
    assert(
      shortPwRes.status === 400,
      `Signup with 3-char password must fail 400, got ${shortPwRes.status}`
    )
    console.log("1. [PASS] Signup validation rejects missing/future birthday and <4-char password")

    // 2. Valid 4-field Customer A registration -> PENDING_APPROVAL + NO active Silver membership
    const signupARes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Aarav Pending Patron",
        phone: `+91 ${pendingToApprovePhone}`,
        birthday: todayBirthday,
        password: "pass",
      }),
    })
    assert(
      signupARes.status === 201,
      `Customer A signup failed: ${signupARes.status}`
    )
    const custACookie = extractCookie(signupARes)
    const custAHeaders = {
      "Content-Type": "application/json",
      Cookie: custACookie,
      Origin: BASE_URL,
    }
    const signupAData = await signupARes.json()
    const custAId = signupAData.customerProfile.id as string
    createdCustomerIds.push(custAId)
    createdUserIds.push(signupAData.user.id as string)

    assert(
      signupAData.customerProfile.approvalStatus === "PENDING_APPROVAL",
      `Expected PENDING_APPROVAL, got ${signupAData.customerProfile.approvalStatus}`
    )
    assert(
      signupAData.customerProfile.membershipActivated === false &&
        signupAData.customerProfile.tier === null,
      "Silver membership must NOT be activated on signup"
    )

    // Duplicate phone registration blocked
    const dupRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Duplicate Phone",
        phone: pendingToApprovePhone,
        birthday: "1998-04-10",
        password: "pass",
      }),
    })
    assert(dupRes.status === 409, `Duplicate phone must return 409, got ${dupRes.status}`)
    console.log("2. [PASS] Customer registration saves PENDING_APPROVAL without Silver card and blocks duplicates")

    // 3. Pending customer access enforcement (APIs 403, protected pages 307, pending page 200)
    const statusARes = await fetch(`${BASE_URL}/api/customer/registration-status`, {
      headers: custAHeaders,
    })
    assert(statusARes.status === 200, `registration-status must return 200, got ${statusARes.status}`)
    const statusAData = await statusARes.json()
    assert(
      statusAData.approvalStatus === "PENDING_APPROVAL" &&
        statusAData.birthday === todayBirthday &&
        statusAData.fullName === "Aarav Pending Patron",
      `Unexpected registration-status payload: ${JSON.stringify(statusAData)}`
    )

    for (const protectedApi of [
      "/api/customer/wallet",
      "/api/customer/me",
      "/api/customer/upgrades",
      "/api/customer/notifications",
    ]) {
      const apiRes = await fetch(`${BASE_URL}${protectedApi}`, {
        headers: custAHeaders,
      })
      assert(
        apiRes.status === 403,
        `Pending customer calling ${protectedApi} must receive 403, got ${apiRes.status}`
      )
      const errBody = await apiRes.json()
      assert(
        errBody.code === "REGISTRATION_PENDING_APPROVAL",
        `Expected REGISTRATION_PENDING_APPROVAL code on ${protectedApi}`
      )
    }

    for (const protectedRoute of [
      "/customer/home",
      "/customer/card",
      "/customer/profile",
    ]) {
      const pageRes = await fetch(`${BASE_URL}${protectedRoute}`, {
        headers: custAHeaders,
        redirect: "manual",
      })
      const loc = pageRes.headers.get("location") || ""
      assert(
        pageRes.status === 307 && loc.includes("/customer/pending-approval"),
        `Pending customer accessing ${protectedRoute} must redirect to /customer/pending-approval (got ${pageRes.status} -> ${loc})`
      )
    }

    const pendingPageRes = await fetch(`${BASE_URL}/customer/pending-approval`, {
      headers: custAHeaders,
      redirect: "manual",
    })
    assert(
      pendingPageRes.status === 200,
      `Pending customer accessing /customer/pending-approval must receive 200, got ${pendingPageRes.status}`
    )
    console.log("3. [PASS] Pending customer blocked from protected pages (307) & APIs (403) while /customer/pending-approval works")

    // 4. Admin Registrations API & RBAC
    const staffRegRes = await fetch(`${BASE_URL}/api/admin/registrations`, {
      headers: staffUser.headers,
    })
    assert(
      staffRegRes.status === 403,
      `Staff role must be blocked from /api/admin/registrations (got ${staffRegRes.status})`
    )

    const adminListBeforeRes = await fetch(
      `${BASE_URL}/api/admin/registrations`,
      { headers: adminUser.headers }
    )
    assert(adminListBeforeRes.status === 200, "Admin must access /api/admin/registrations")
    const adminListBefore = await adminListBeforeRes.json()
    const foundCustA = adminListBefore.requests.find(
      (r: { id: string }) => r.id === custAId
    )
    assert(
      foundCustA &&
        foundCustA.approvalStatus === "PENDING_APPROVAL" &&
        foundCustA.birthday === todayBirthday,
      "Customer A must appear in Admin pending registrations with accurate birthday"
    )

    // Ensure pending customer is NOT in Active Customer Directory yet
    const dirBeforeRes = await fetch(`${BASE_URL}/api/admin/customers`, {
      headers: adminUser.headers,
    })
    const dirBefore = await dirBeforeRes.json()
    assert(
      !dirBefore.customers.some((c: { id: string }) => c.id === custAId),
      "Pending customer must NOT appear in active customers directory before approval"
    )
    assert(
      dirBefore.customers.some(
        (c: { id: string }) => c.id === adminCreatedCust.customer.id
      ),
      "Pre-existing approved customer must remain intact in active directory"
    )
    console.log("4. [PASS] Admin pending registrations list, RBAC enforcement, and directory isolation verified")

    // 5. Admin Approves Customer A -> Silver membership active + auto access without re-login + birthday benefit
    const approveRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({ decision: "approve" }),
      }
    )
    assert(
      approveRes.status === 200,
      `Admin approve failed (${approveRes.status})`
    )
    const approveData = await approveRes.json()
    assert(
      approveData.registration.approvalStatus === "APPROVED" &&
        approveData.registration.membershipTier === "silver" &&
        approveData.registration.membershipCode?.startsWith("VST-"),
      `Approved payload unexpected: ${JSON.stringify(approveData)}`
    )

    // Duplicate approve/reject prevented (409)
    const dupApproveRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custAId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({ decision: "reject" }),
      }
    )
    assert(
      dupApproveRes.status === 409,
      `Duplicate review must fail 409, got ${dupApproveRes.status}`
    )

    // Polling registration-status using SAME session (no re-login!) detects APPROVED
    const statusAfterApproveRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: custAHeaders }
    )
    const statusAfterApprove = await statusAfterApproveRes.json()
    assert(
      statusAfterApprove.approvalStatus === "APPROVED",
      `Expected APPROVED after admin approval, got ${statusAfterApprove.approvalStatus}`
    )

    // /customer/pending-approval now redirects to /customer/home; /customer/home returns 200
    const pendingRedirectRes = await fetch(
      `${BASE_URL}/customer/pending-approval`,
      { headers: custAHeaders, redirect: "manual" }
    )
    assert(
      pendingRedirectRes.status === 307 &&
        (pendingRedirectRes.headers.get("location") || "").includes(
          "/customer/home"
        ),
      "Approved customer visiting /customer/pending-approval must redirect to /customer/home"
    )

    const homeRes = await fetch(`${BASE_URL}/customer/home`, {
      headers: custAHeaders,
      redirect: "manual",
    })
    assert(
      homeRes.status === 200,
      `Approved customer accessing /customer/home must succeed 200, got ${homeRes.status}`
    )

    // /api/customer/wallet returns Silver card + active birthday benefit for today's birthday
    const walletRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: custAHeaders,
    })
    assert(
      walletRes.status === 200,
      `Approved customer /api/customer/wallet failed: ${walletRes.status}`
    )
    const walletData = await walletRes.json()
    assert(
      walletData.loyaltyCard?.tier === "Silver" &&
        walletData.birthdayBenefit?.tier === "silver" &&
        walletData.birthdayBenefit?.isEligibleNow === true &&
        walletData.birthdayBenefit?.benefitCapInr === 300,
      `Approved customer Silver & Birthday verification failed: ${JSON.stringify({ loyaltyCard: walletData.loyaltyCard, birthdayBenefit: walletData.birthdayBenefit })}`
    )
    console.log("5. [PASS] Admin Approve activates Silver membership, preserves birthday benefit, and auto-unlocks session without re-login")

    // 6. Admin Reject Flow (Customer B)
    const signupBRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "Rohan Rejected Patron",
        phone: `+91 ${pendingToRejectPhone}`,
        birthday: "1992-08-21",
        password: "pass",
      }),
    })
    assert(signupBRes.status === 201, "Customer B signup failed")
    const custBCookie = extractCookie(signupBRes)
    const custBHeaders = {
      "Content-Type": "application/json",
      Cookie: custBCookie,
      Origin: BASE_URL,
    }
    const signupBData = await signupBRes.json()
    const custBId = signupBData.customerProfile.id as string
    createdCustomerIds.push(custBId)
    createdUserIds.push(signupBData.user.id as string)

    const rejectRes = await fetch(
      `${BASE_URL}/api/admin/registrations/${custBId}`,
      {
        method: "PATCH",
        headers: adminUser.headers,
        body: JSON.stringify({
          decision: "reject",
          rejectionReason: "Verification mismatch at store desk",
        }),
      }
    )
    assert(rejectRes.status === 200, `Admin reject failed (${rejectRes.status})`)
    const rejectData = await rejectRes.json()
    assert(
      rejectData.registration.approvalStatus === "REJECTED" &&
        rejectData.registration.rejectionReason ===
          "Verification mismatch at store desk",
      "Rejection audit metadata mismatch"
    )

    const statusBRes = await fetch(
      `${BASE_URL}/api/customer/registration-status`,
      { headers: custBHeaders }
    )
    const statusBData = await statusBRes.json()
    assert(
      statusBData.approvalStatus === "REJECTED" &&
        statusBData.rejectionReason === "Verification mismatch at store desk",
      "Rejected customer status check failed"
    )

    const walletBRes = await fetch(`${BASE_URL}/api/customer/wallet`, {
      headers: custBHeaders,
    })
    assert(
      walletBRes.status === 403,
      `Rejected customer calling /api/customer/wallet must be blocked 403, got ${walletBRes.status}`
    )
    const walletBBody = await walletBRes.json()
    assert(
      walletBBody.code === "REGISTRATION_REJECTED",
      "Expected REGISTRATION_REJECTED error code"
    )

    // Login again with Customer B succeeds cleanly (to view rejected status screen) but stays blocked from dashboard
    const reloginBRes = await fetch(`${BASE_URL}/api/auth/customer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        identifier: pendingToRejectPhone,
        password: "pass",
      }),
    })
    assert(reloginBRes.status === 200, "Rejected customer relogin should load status screen")
    const reloginBData = await reloginBRes.json()
    assert(
      reloginBData.customerProfile.approvalStatus === "REJECTED",
      "Relogin payload must reflect REJECTED status"
    )
    const homeBRes = await fetch(`${BASE_URL}/customer/home`, {
      headers: {
        Cookie: extractCookie(reloginBRes),
      },
      redirect: "manual",
    })
    assert(
      homeBRes.status === 307 &&
        (homeBRes.headers.get("location") || "").includes(
          "/customer/pending-approval"
        ),
      "Rejected customer must be redirected away from /customer/home"
    )
    console.log("6. [PASS] Admin Reject permanently blocks customer dashboard/API access & preserves audit record")

    console.log(
      "\nALL CUSTOMER REGISTRATION APPROVAL WORKFLOW CHECKS PASSED!"
    )
  } finally {
    await cleanup()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
