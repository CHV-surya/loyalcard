import { config } from "dotenv"
import { and, eq, inArray, sql } from "drizzle-orm"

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
  const adminEmail = `ig.admin.${suffix}@manharatelier.in`
  const staffEmail = `ig.staff.${suffix}@manharatelier.in`
  const activeCustEmail = `ig.active.${suffix}@example.com`
  const activeCustPhone = `9875${suffix}`
  const inactiveCustEmail = `ig.inactive.${suffix}@example.com`
  const inactiveCustPhone = `9876${suffix}`
  const strongPass = "ManharIgTest99!"

  const { getDb } = await import("./client")
  const {
    accounts,
    customerNotifications,
    customerProfiles,
    instagramUpdates,
    loyaltyMemberships,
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
  const createdUpdateIds: string[] = []

  async function cleanup() {
    console.log("\nCleaning up Instagram test records from Neon PostgreSQL...")
    if (createdUpdateIds.length > 0) {
      await db
        .delete(customerNotifications)
        .where(
          inArray(customerNotifications.instagramUpdateId, createdUpdateIds)
        )
      await db
        .delete(instagramUpdates)
        .where(inArray(instagramUpdates.id, createdUpdateIds))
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
    console.log("Cleanup complete.")
  }

  try {
    console.log(
      `Running Instagram Updates integration tests against ${BASE_URL}...\n`
    )

    // Ensure roles exist
    await db
      .insert(roles)
      .values([
        {
          code: "admin",
          name: "Store Administrator",
          description: "Full access to MANHAR store administration.",
          permissions: [...ROLE_PERMISSIONS.admin],
        },
        {
          code: "staff",
          name: "Store Staff",
          description: "Operational access.",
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

    // Seed temporary Admin & Staff
    const [adminUser] = await db
      .insert(users)
      .values({
        name: "IG Test Admin",
        fullName: "IG Test Admin",
        email: adminEmail,
        emailVerified: true,
        role: "admin",
        accountType: "store_staff",
        avatarInitials: "IA",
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
        name: "IG Test Staff",
        fullName: "IG Test Staff",
        email: staffEmail,
        emailVerified: true,
        role: "staff",
        accountType: "store_staff",
        avatarInitials: "IS",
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
    const adminLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: adminEmail, password: strongPass }),
    })
    assert(adminLoginRes.status === 200, "Admin login must succeed")
    const adminCookie = extractCookie(adminLoginRes)

    const staffLoginRes = await fetch(`${BASE_URL}/api/auth/store/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({ email: staffEmail, password: strongPass }),
    })
    assert(staffLoginRes.status === 200, "Staff login must succeed")
    const staffCookie = extractCookie(staffLoginRes)

    // Register an active customer via live signup API
    const signupRes = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        fullName: "IG Active Patron",
        phone: `+91 ${activeCustPhone}`,
        email: activeCustEmail,
        password: strongPass,
      }),
    })
    assert(signupRes.status === 201, "Active customer signup must succeed")
    const custCookie = extractCookie(signupRes)
    const [activeCustUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, activeCustEmail))
      .limit(1)
    createdUserIds.push(activeCustUser.id)
    const [activeProfile] = await db
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, activeCustUser.id))
      .limit(1)
    createdCustomerIds.push(activeProfile.id)

    // Seed an inactive customer directly to verify inactive customers are NOT notified
    const [inactiveProfile] = await db
      .insert(customerProfiles)
      .values({
        fullName: "IG Inactive Patron",
        phone: `+91 ${inactiveCustPhone}`,
        phoneNormalized: `91${inactiveCustPhone}`,
        email: inactiveCustEmail,
        birthday: "1995-05-12",
        status: "inactive",
        registrationDate: today,
        totalVisits: 1,
        isArchived: false,
      })
      .returning()
    createdCustomerIds.push(inactiveProfile.id)

    const adminHeaders = {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      Origin: BASE_URL,
    }

    // Count all currently active customers in DB (including existing real patrons)
    const [activeCountRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.isArchived, false),
          inArray(customerProfiles.status, ["active", "vip"])
        )
      )
    const expectedActiveCount = activeCountRow.count

    // 1. Validation: Reject non-Instagram URL
    const badUrlRes = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: "Invalid Link Test",
        caption: "Attempting non-Instagram URL",
        instagramUrl: "https://evil.example.com/reel/123",
        contentType: "reel",
        action: "draft",
      }),
    })
    assert(badUrlRes.status === 400, "Non-Instagram URL must be rejected (400)")
    console.log("1. [PASS] Instagram URL validation rejects invalid domains")

    // 2. Create Draft -> MUST NOT generate notifications
    const draftRes = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: "New Reel Posted!",
        caption:
          "Check out our latest collection. We've just shared something new on Instagram.",
        instagramUrl: "https://www.instagram.com/reel/ManharDemo123/",
        contentType: "reel",
        thumbnailUrl: "https://example.com/manhar-reel-cover.jpg",
        action: "draft",
      }),
    })
    const draftData = await draftRes.json()
    assert(
      draftRes.status === 201 &&
        draftData.update?.status === "draft" &&
        draftData.notificationsCreated === 0,
      `Draft creation failed: ${JSON.stringify(draftData)}`
    )
    const draftId: string = draftData.update.id
    createdUpdateIds.push(draftId)

    const draftNotifRows = await db
      .select({ id: customerNotifications.id })
      .from(customerNotifications)
      .where(eq(customerNotifications.instagramUpdateId, draftId))
    assert(
      draftNotifRows.length === 0,
      "Draft must generate ZERO notifications in PostgreSQL"
    )
    console.log("2. [PASS] Admin draft creation produces 0 customer notifications")

    // 3. Publish Draft -> notifies EVERY active customer, NOT inactive customers
    const pubRes = await fetch(
      `${BASE_URL}/api/admin/instagram-updates/${draftId}/publish`,
      {
        method: "POST",
        headers: adminHeaders,
      }
    )
    const pubData = await pubRes.json()
    assert(
      pubRes.status === 200 &&
        pubData.alreadyPublished === false &&
        pubData.update?.status === "published" &&
        pubData.update?.publishedByUserId === adminUser.id &&
        pubData.notificationsCreated === expectedActiveCount &&
        pubData.update?.notifiedCustomersCount === expectedActiveCount,
      `Publish failed or count mismatch (expected ${expectedActiveCount}): ${JSON.stringify(pubData)}`
    )

    const inactiveNotifs = await db
      .select({ id: customerNotifications.id })
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.instagramUpdateId, draftId),
          eq(customerNotifications.customerId, inactiveProfile.id)
        )
      )
    assert(
      inactiveNotifs.length === 0,
      "Inactive customers must NOT receive Instagram update notifications"
    )
    console.log(
      `3. [PASS] Publishing notified all ${expectedActiveCount} active customers (0 inactive)`
    )

    // 4. Customer sees notification with thumbnail + View on Instagram URL, & read/unread works
    const custNotifsRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      headers: { Cookie: custCookie },
    })
    const custNotifsData = await custNotifsRes.json()
    const igNotif = (custNotifsData.notifications ?? []).find(
      (n: { instagramUpdateId?: string }) => n.instagramUpdateId === draftId
    )
    assert(
      custNotifsRes.status === 200 &&
        igNotif &&
        igNotif.title === "New Reel Posted!" &&
        igNotif.actionLabel === "View on Instagram" &&
        igNotif.actionHref === "https://www.instagram.com/reel/ManharDemo123/" &&
        igNotif.bannerDataUrl === "https://example.com/manhar-reel-cover.jpg" &&
        igNotif.read === false &&
        custNotifsData.unreadCount >= 1,
      `Customer notification payload mismatch: ${JSON.stringify(igNotif)}`
    )

    // Mark as read and verify persistence
    const readRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: custCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({ notificationId: igNotif.id }),
    })
    assert(readRes.status === 200, "Marking notification as read must succeed")

    const afterReadRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      headers: { Cookie: custCookie },
    })
    const afterReadData = await afterReadRes.json()
    const updatedIgNotif = (afterReadData.notifications ?? []).find(
      (n: { id: string }) => n.id === igNotif.id
    )
    assert(
      updatedIgNotif?.read === true &&
        afterReadData.unreadCount === custNotifsData.unreadCount - 1,
      "Read status and unreadCount decrement must persist in PostgreSQL"
    )
    console.log(
      "4. [PASS] Customer notification link, thumbnail, and read/unread persistence verified"
    )

    // 5. Duplicate Publishing Protection (concurrent + repeated calls create 0 duplicates)
    const [dup1, dup2] = await Promise.all([
      fetch(`${BASE_URL}/api/admin/instagram-updates/${draftId}/publish`, {
        method: "POST",
        headers: adminHeaders,
      }),
      fetch(`${BASE_URL}/api/admin/instagram-updates/${draftId}/publish`, {
        method: "POST",
        headers: adminHeaders,
      }),
    ])
    const [dupData1, dupData2] = await Promise.all([dup1.json(), dup2.json()])
    assert(
      dup1.status === 200 &&
        dup2.status === 200 &&
        dupData1.alreadyPublished === true &&
        dupData2.alreadyPublished === true &&
        dupData1.notificationsCreated === 0 &&
        dupData2.notificationsCreated === 0,
      `Duplicate publish did not short-circuit idempotently: ${JSON.stringify({ dupData1, dupData2 })}`
    )

    const totalNotifsAfterDup = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerNotifications)
      .where(eq(customerNotifications.instagramUpdateId, draftId))
    assert(
      totalNotifsAfterDup[0].count === expectedActiveCount,
      "DB notification count must remain strictly equal to expectedActiveCount"
    )
    console.log(
      "5. [PASS] Duplicate & concurrent publish prevention verified (0 duplicate notifications)"
    )

    // 6. Editing Published Update MUST NOT resend notifications; deleting published is blocked
    const editPubRes = await fetch(
      `${BASE_URL}/api/admin/instagram-updates/${draftId}`,
      {
        method: "PATCH",
        headers: adminHeaders,
        body: JSON.stringify({
          title: "New Reel Posted — Festive Silk Edit",
          caption:
            "Updated caption note without triggering duplicate customer notifications.",
          instagramUrl: "https://www.instagram.com/reel/ManharDemo123/",
          contentType: "reel",
          thumbnailUrl: "https://example.com/manhar-reel-cover.jpg",
        }),
      }
    )
    const editPubData = await editPubRes.json()
    assert(
      editPubRes.status === 200 &&
        editPubData.notificationsCreated === 0 &&
        editPubData.update?.title === "New Reel Posted — Festive Silk Edit" &&
        editPubData.update?.status === "published",
      `Editing published update failed: ${JSON.stringify(editPubData)}`
    )

    const totalNotifsAfterEdit = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerNotifications)
      .where(eq(customerNotifications.instagramUpdateId, draftId))
    assert(
      totalNotifsAfterEdit[0].count === expectedActiveCount,
      "Editing published update must NOT create additional notifications"
    )

    const delPubRes = await fetch(
      `${BASE_URL}/api/admin/instagram-updates/${draftId}`,
      { method: "DELETE", headers: adminHeaders }
    )
    assert(
      delPubRes.status === 400,
      "Deleting a published Instagram update must be blocked (400)"
    )
    console.log(
      "6. [PASS] Editing published update does not resend notifications; published history protected"
    )

    // 7. Draft Edit + Draft Delete works cleanly
    const tempDraftRes = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: "Temporary Post Draft",
        caption: "Draft caption to edit and delete.",
        instagramUrl: "https://www.instagram.com/p/ManharPost999/",
        contentType: "post",
        action: "draft",
      }),
    })
    const tempDraftData = await tempDraftRes.json()
    const tempDraftId: string = tempDraftData.update.id
    createdUpdateIds.push(tempDraftId)

    const delDraftRes = await fetch(
      `${BASE_URL}/api/admin/instagram-updates/${tempDraftId}`,
      { method: "DELETE", headers: adminHeaders }
    )
    assert(delDraftRes.status === 200, "Deleting a saved draft must succeed")
    console.log("7. [PASS] Draft deletion verified")

    // 8. RBAC: Unauthenticated (401), Staff (403), Customer (403) blocked on API & page route
    const unauthApi = await fetch(`${BASE_URL}/api/admin/instagram-updates`)
    assert(unauthApi.status === 401, "Unauthenticated API access must return 401")

    const staffApiGet = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      headers: { Cookie: staffCookie },
    })
    const staffApiPost = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: staffCookie,
        Origin: BASE_URL,
      },
      body: JSON.stringify({
        title: "Staff Attempt",
        caption: "Staff should not publish",
        instagramUrl: "https://www.instagram.com/reel/StaffNo/",
        contentType: "reel",
        action: "publish",
      }),
    })
    const custApiGet = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      headers: { Cookie: custCookie },
    })
    const custApiPublish = await fetch(
      `${BASE_URL}/api/admin/instagram-updates/${draftId}/publish`,
      {
        method: "POST",
        headers: { Cookie: custCookie, Origin: BASE_URL },
      }
    )
    const staffPage = await fetch(`${BASE_URL}/admin/instagram-updates`, {
      headers: { Cookie: staffCookie },
      redirect: "manual",
    })
    const custPage = await fetch(`${BASE_URL}/admin/instagram-updates`, {
      headers: { Cookie: custCookie },
      redirect: "manual",
    })

    assert(
      staffApiGet.status === 403 &&
        staffApiPost.status === 403 &&
        custApiGet.status === 403 &&
        custApiPublish.status === 403 &&
        staffPage.status === 307 &&
        custPage.status === 307,
      `RBAC check failed: staffGet=${staffApiGet.status}, staffPost=${staffApiPost.status}, custGet=${custApiGet.status}, custPub=${custApiPublish.status}, staffPage=${staffPage.status}, custPage=${custPage.status}`
    )
    console.log(
      "8. [PASS] RBAC verified: Staff & Customer blocked (403 API / 307 page) from Instagram Updates"
    )

    console.log("\nALL 8 INSTAGRAM UPDATES INTEGRATION TESTS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nINSTAGRAM UPDATES VERIFICATION FAILED:", err)
    process.exit(1)
  })
