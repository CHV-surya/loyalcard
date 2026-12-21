import { config } from "dotenv"
import { and, eq, inArray } from "drizzle-orm"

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
  const adminEmail = `push.admin.${suffix}@manharatelier.in`
  const custAEmail = `push.custa.${suffix}@example.com`
  const custAPhone = `9551${suffix}`
  const custBEmail = `push.custb.${suffix}@example.com`
  const custBPhone = `9552${suffix}`
  const strongPass = "ManharPush99!"

  const { getDb } = await import("./client")
  const {
    accounts,
    customerNotifications,
    customerProfiles,
    instagramUpdates,
    loyaltyMemberships,
    membershipTierAssignments,
    notificationPreferences,
    pushDeliveryLogs,
    pushSubscriptions,
    roles,
    sessions,
    staffProfiles,
    stampTransactions,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")
  const { ROLE_PERMISSIONS } = await import("../lib/rbac")
  const { pushNotificationService } = await import(
    "../server/services/push-notification.service"
  )

  const db = getDb()
  const createdUserIds: string[] = []
  const createdCustomerIds: string[] = []
  const createdInstagramIds: string[] = []

  async function cleanup() {
    console.log("\nCleaning up Web Push test records from Neon PostgreSQL...")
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
        .delete(pushDeliveryLogs)
        .where(inArray(pushDeliveryLogs.customerId, createdCustomerIds))
      await db
        .delete(pushSubscriptions)
        .where(inArray(pushSubscriptions.customerId, createdCustomerIds))
      await db
        .delete(stampTransactions)
        .where(inArray(stampTransactions.customerId, createdCustomerIds))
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
      `Running Web Push Notifications & PWA verification suite against ${BASE_URL}...\n`
    )

    // 1. Verify PWA Manifest, Icons, & Service Worker Headers
    const manifestRes = await fetch(`${BASE_URL}/manifest.webmanifest`)
    const manifestJson = await manifestRes.json()
    assert(
      manifestRes.status === 200 &&
        manifestJson.short_name === "MANHAR" &&
        manifestJson.display === "standalone" &&
        manifestJson.icons?.length >= 2,
      `Invalid PWA manifest: ${JSON.stringify(manifestJson)}`
    )

    const swRes = await fetch(`${BASE_URL}/sw.js`)
    const swText = await swRes.text()
    assert(
      swRes.status === 200 &&
        swRes.headers.get("service-worker-allowed") === "/" &&
        (swRes.headers.get("cache-control") || "").includes("no-cache") &&
        swText.includes('addEventListener("push"') &&
        swText.includes('addEventListener("notificationclick"') &&
        swText.includes('addEventListener("pushsubscriptionchange"') &&
        swText.includes("MANHAR_PUSH_RECEIVED") &&
        swText.includes("showNotification") &&
        !swText.includes('addEventListener("fetch"'),
      "Service worker must serve with no-cache, handle push/notificationclick/pushsubscriptionchange, broadcast refresh, and never cache authenticated APIs"
    )

    const icon192Res = await fetch(`${BASE_URL}/icons/icon-192.png`)
    const badge72Res = await fetch(`${BASE_URL}/icons/badge-72.png`)
    assert(
      icon192Res.status === 200 && badge72Res.status === 200,
      "MANHAR PWA icon-192.png and badge-72.png must be served with 200"
    )
    console.log(
      "1. [PASS] PWA manifest, MANHAR icons, & non-caching Service Worker (/sw.js) verified"
    )

    // 2. Unauthenticated & Wrong-Role Guards on Push Subscription Endpoint
    const unauthGet = await fetch(`${BASE_URL}/api/customer/push/subscription`)
    assert(unauthGet.status === 401, "Unauthenticated GET must return 401")
    const unauthPost = await fetch(`${BASE_URL}/api/customer/push/subscription`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        endpoint: "https://fcm.googleapis.com/fcm/send/unauth-attempt",
        keys: { p256dh: "A".repeat(80), auth: "B".repeat(22) },
      }),
    })
    assert(unauthPost.status === 401, "Unauthenticated POST must return 401")

    // Provision temporary Admin + Customer A + Customer B
    await db
      .insert(roles)
      .values([
        {
          code: "admin",
          name: "Store Administrator",
          description: "Full access",
          permissions: [...ROLE_PERMISSIONS.admin],
        },
      ])
      .onConflictDoNothing({ target: roles.code })
    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)

    const ctx = await auth.$context
    const passwordHash = await ctx.password.hash(strongPass)
    const today = new Date().toISOString().slice(0, 10)

    const [adminUser] = await db
      .insert(users)
      .values({
        name: "Push Test Admin",
        fullName: "Push Test Admin",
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
      password: passwordHash,
    })
    await db.insert(staffProfiles).values({
      userId: adminUser.id,
      roleId: adminRole.id,
      designation: "Owner",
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

    // Admin cannot subscribe on customer push endpoint (403)
    const adminOnCustPush = await fetch(
      `${BASE_URL}/api/customer/push/subscription`,
      { headers: { Cookie: adminHeaders.Cookie } }
    )
    assert(
      adminOnCustPush.status === 403,
      "Admin calling customer push API must receive 403"
    )
    console.log(
      "2. [PASS] Unauthenticated (401) & wrong-role (403) guards on push API verified"
    )

    // Signup Customer A & Customer B
    async function signupCustomer(name: string, phone: string, email: string) {
      const res = await fetch(`${BASE_URL}/api/auth/customer/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          fullName: name,
          phone: `+91 ${phone}`,
          birthday: "1995-07-11",
          password: strongPass,
        }),
      })
      assert(res.status === 201, `Signup failed for ${email}`)
      const cookie = extractCookie(res)
      const data = await res.json()
      const custId = data.customerProfile.id as string
      createdUserIds.push(data.user.id as string)
      createdCustomerIds.push(custId)
      const approveRes = await fetch(
        `${BASE_URL}/api/admin/registrations/${custId}`,
        {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ decision: "approve" }),
        }
      )
      assert(approveRes.status === 200, `Approve failed for ${name}`)
      const [u] = await db.select().from(users).where(eq(users.id, data.user.id))
      const [p] = await db
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, custId))
      return {
        user: u,
        profile: p,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          Origin: BASE_URL,
        },
      }
    }

    const custA = await signupCustomer("Push Patron A", custAPhone, custAEmail)
    const custB = await signupCustomer("Push Patron B", custBPhone, custBEmail)

    // 3. Multi-Device Subscription Registration in Neon + Secret Key Protection
    const endpointDev1 = `https://fcm.googleapis.com/fcm/send/manhar-test-dev1-${suffix}`
    const endpointDev2 = `https://wns2-pn1p.notify.windows.com/w/?token=manhar-test-dev2-${suffix}`
    const fakeP256dh = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM"
    const fakeAuth = "tBHItJI5svbpez7KI4CCXg"

    const sub1Res = await fetch(`${BASE_URL}/api/customer/push/subscription`, {
      method: "POST",
      headers: custA.headers,
      body: JSON.stringify({
        endpoint: endpointDev1,
        keys: { p256dh: fakeP256dh, auth: fakeAuth },
        deviceLabel: "Android Chrome",
        platform: "android",
      }),
    })
    const sub1Data = await sub1Res.json()
    assert(
      sub1Res.status === 201 &&
        sub1Data.configured === true &&
        Boolean(sub1Data.vapidPublicKey) &&
        sub1Data.activeDeviceCount === 1,
      `Device 1 registration failed: ${JSON.stringify(sub1Data)}`
    )

    const sub2Res = await fetch(`${BASE_URL}/api/customer/push/subscription`, {
      method: "POST",
      headers: custA.headers,
      body: JSON.stringify({
        endpoint: endpointDev2,
        keys: { p256dh: fakeP256dh, auth: fakeAuth },
        deviceLabel: "Desktop Edge",
        platform: "desktop",
      }),
    })
    const sub2Data = await sub2Res.json()
    assert(
      sub2Res.status === 201 &&
        sub2Data.activeDeviceCount === 2 &&
        Array.isArray(sub2Data.endpointHashes) &&
        sub2Data.endpointHashes.length === 2,
      "Customer A must support 2 concurrent subscribed devices with SHA-256 endpointHashes"
    )

    // Verify private VAPID key & subscription encryption keys are NEVER exposed
    const statusJsonStr = JSON.stringify(sub2Data)
    assert(
      !statusJsonStr.includes(fakeP256dh) &&
        !statusJsonStr.includes(fakeAuth) &&
        !statusJsonStr.includes(process.env.VAPID_PRIVATE_KEY || "NO_KEY"),
      "Push status API must NEVER expose p256dh, auth, or VAPID_PRIVATE_KEY"
    )
    console.log(
      "3. [PASS] Multi-device subscription saved in Neon & encryption/VAPID secrets protected"
    )

    // 4. Anti-IDOR: Customer B Cannot Delete or Read Customer A's Subscriptions
    const dev1Id = sub1Data.device.id as string
    const idorDelRes = await fetch(
      `${BASE_URL}/api/customer/push/subscription`,
      {
        method: "DELETE",
        headers: custB.headers,
        body: JSON.stringify({ subscriptionId: dev1Id }),
      }
    )
    const idorDelData = await idorDelRes.json()
    assert(
      idorDelRes.status === 200 && idorDelData.removedCount === 0,
      "Customer B must NOT be able to delete Customer A's subscription"
    )
    const custAStatusAfter = await pushNotificationService.getCustomerPushStatus(
      custA.profile.id
    )
    assert(
      custAStatusAfter.activeDeviceCount === 2,
      "Customer A must still retain both devices after Customer B delete attempt"
    )
    console.log("4. [PASS] Anti-IDOR cross-customer push isolation verified")

    // 5. Multi-Device Push Delivery + Payload Shape + Idempotency (No Duplicates)
    const [notif1] = await db
      .insert(customerNotifications)
      .values({
        customerId: custA.profile.id,
        category: "new_collections",
        categoryLabel: "New Collections",
        title: "New Collection Just Dropped!",
        preview: "Check out our latest handwoven linen styles at MANHAR.",
        details: "Discover the festive collection in store today.",
        actionLabel: "View Collection",
        actionHref: "/customer/notifications",
        isRead: false,
        dedupeKey: `push-test-notif1-${suffix}`,
      })
      .returning()

    const capturedPayloads: { endpoint: string; payload: Record<string, unknown> }[] = []
    const mockSuccessTransport = async (
      sub: { endpoint: string; keys: { p256dh: string; auth: string } },
      payloadJson: string
    ) => {
      capturedPayloads.push({
        endpoint: sub.endpoint,
        payload: JSON.parse(payloadJson),
      })
      return { statusCode: 201 }
    }

    const dispatch1 = await pushNotificationService.dispatchForNotificationIds(
      [notif1.id],
      { transport: mockSuccessTransport }
    )
    assert(
      dispatch1.attempted === 2 &&
        dispatch1.sent === 2 &&
        dispatch1.failed === 0 &&
        capturedPayloads.length === 2,
      `Multi-device dispatch must send to both devices: ${JSON.stringify(dispatch1)}`
    )
    assert(
      capturedPayloads[0].payload.title === "MANHAR Shopping Mall" &&
        String(capturedPayloads[0].payload.body).includes(
          "New Collection Just Dropped!"
        ) &&
        capturedPayloads[0].payload.icon === "/icons/icon-192.png" &&
        (capturedPayloads[0].payload.data as { url?: string })?.url ===
          `/customer/notifications?open=${notif1.id}`,
      `Push payload branding/deep-link mismatch: ${JSON.stringify(capturedPayloads[0].payload)}`
    )

    // Re-running dispatch for the same notification ID must skip duplicates
    const dispatchDup = await pushNotificationService.dispatchForNotificationIds(
      [notif1.id],
      { transport: mockSuccessTransport }
    )
    assert(
      dispatchDup.attempted === 0 &&
        dispatchDup.sent === 0 &&
        dispatchDup.skippedDuplicate === 2 &&
        capturedPayloads.length === 2,
      `Duplicate push dispatch must be blocked by idempotency ledger: ${JSON.stringify(dispatchDup)}`
    )
    console.log(
      "5. [PASS] Multi-device push fan-out, MANHAR payload/deep-link, & duplicate prevention verified"
    )

    // 6. Disabled Category Preference & Global Push Toggle Respected
    const prefOffRes = await fetch(`${BASE_URL}/api/customer/preferences`, {
      method: "PATCH",
      headers: custA.headers,
      body: JSON.stringify({ store_announcements: false }),
    })
    assert(prefOffRes.status === 200, "Disabling store_announcements must succeed")

    const [notifDisabledCat] = await db
      .insert(customerNotifications)
      .values({
        customerId: custA.profile.id,
        category: "store_announcements",
        categoryLabel: "Store Announcements",
        title: "Boutique Holiday Hours",
        preview: "Special festive hours this Sunday.",
        details: "Open until 10 PM.",
        isRead: false,
        dedupeKey: `push-test-disabled-cat-${suffix}`,
      })
      .returning()

    const dispatchCatBlocked =
      await pushNotificationService.dispatchForNotificationIds(
        [notifDisabledCat.id],
        { transport: mockSuccessTransport }
      )
    assert(
      dispatchCatBlocked.attempted === 0 &&
        dispatchCatBlocked.skippedByPreference === 1,
      "Disabled category preference must suppress push delivery"
    )

    // Toggle global push OFF -> even enabled loyalty_updates are suppressed for push
    const globalOffRes = await fetch(
      `${BASE_URL}/api/customer/push/subscription`,
      {
        method: "PATCH",
        headers: custA.headers,
        body: JSON.stringify({ pushEnabled: false }),
      }
    )
    assert(globalOffRes.status === 200, "Disabling global push must succeed")

    const [notifGlobalOff] = await db
      .insert(customerNotifications)
      .values({
        customerId: custA.profile.id,
        category: "loyalty_updates",
        categoryLabel: "Loyalty Update",
        title: "Badge #1 Added",
        preview: "1/8 badges collected.",
        details: "Visit MANHAR again soon.",
        isRead: false,
        dedupeKey: `push-test-global-off-${suffix}`,
      })
      .returning()

    const dispatchGlobalOff =
      await pushNotificationService.dispatchForNotificationIds(
        [notifGlobalOff.id],
        { transport: mockSuccessTransport }
      )
    assert(
      dispatchGlobalOff.attempted === 0 &&
        dispatchGlobalOff.skippedByPreference === 1,
      "Global pushEnabled=false must suppress push while keeping in-app notification intact"
    )

    // Re-enable global push & store_announcements for remaining checks
    await fetch(`${BASE_URL}/api/customer/push/subscription`, {
      method: "PATCH",
      headers: custA.headers,
      body: JSON.stringify({ pushEnabled: true }),
    })
    await fetch(`${BASE_URL}/api/customer/preferences`, {
      method: "PATCH",
      headers: custA.headers,
      body: JSON.stringify({ store_announcements: true }),
    })
    console.log(
      "6. [PASS] Category preference opt-out & global push pause verified"
    )

    // 7. Expired Subscription (HTTP 410 Gone) Auto-Removal
    const [notifExpire] = await db
      .insert(customerNotifications)
      .values({
        customerId: custA.profile.id,
        category: "loyalty_updates",
        categoryLabel: "Reward Unlocked",
        title: "Reward Ready!",
        preview: "Your MANHAR reward is ready.",
        details: "Show at counter.",
        isRead: false,
        dedupeKey: `push-test-expire-${suffix}`,
      })
      .returning()

    const expireDev2Transport = async (
      sub: { endpoint: string; keys: { p256dh: string; auth: string } }
    ) => {
      if (sub.endpoint === endpointDev2) {
        const err = Object.assign(new Error("Push subscription has unsubscribed or expired"), {
          statusCode: 410,
        })
        throw err
      }
      return { statusCode: 201 }
    }

    const expireRes = await pushNotificationService.dispatchForNotificationIds(
      [notifExpire.id],
      { transport: expireDev2Transport }
    )
    assert(
      expireRes.sent === 1 && expireRes.expiredRemoved === 1,
      `Expected 1 sent & 1 expiredRemoved, got ${JSON.stringify(expireRes)}`
    )

    const remainingSubs = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.customerId, custA.profile.id))
    assert(
      remainingSubs.length === 1 && remainingSubs[0].endpoint === endpointDev1,
      "HTTP 410 expired subscription (Device 2) must be permanently removed from push_subscriptions"
    )

    const expiredLogs = await db
      .select()
      .from(pushDeliveryLogs)
      .where(
        and(
          eq(pushDeliveryLogs.notificationId, notifExpire.id),
          eq(pushDeliveryLogs.status, "expired_removed")
        )
      )
    assert(
      expiredLogs.length === 1 && expiredLogs[0].httpStatus === 410,
      "Delivery log must preserve HTTP 410 expired_removed audit record"
    )
    console.log(
      "7. [PASS] Expired subscription (HTTP 410) automatically removed & logged"
    )

    // 8. End-to-End Live Trigger: Admin Publishes Instagram Update -> In-App + Push Attempt Logged
    const igRes = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: `New Reel Posted! ${suffix}`,
        caption: "Check out our latest festive collection on Instagram.",
        instagramUrl: "https://www.instagram.com/reel/CxManharPushTest123/",
        contentType: "reel",
        action: "publish",
      }),
    })
    const igData = await igRes.json()
    assert(
      igRes.status === 201 && igData.update?.id,
      `Instagram publish failed: ${JSON.stringify(igData)}`
    )
    createdInstagramIds.push(igData.update.id)

    // Verify in-app notification created for Customer A
    const [igNotif] = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.instagramUpdateId, igData.update.id),
          eq(customerNotifications.customerId, custA.profile.id)
        )
      )
      .limit(1)
    assert(
      Boolean(igNotif),
      "Publishing Instagram update must still create in-app notification for Customer A"
    )

    // Verify external push attempt was automatically triggered and logged for Customer A's device
    const igPushLogs = await db
      .select()
      .from(pushDeliveryLogs)
      .where(eq(pushDeliveryLogs.notificationId, igNotif.id))
    assert(
      igPushLogs.length === 1,
      `Expected automatic external push delivery log on Instagram publish, found ${igPushLogs.length}`
    )
    console.log(
      `8. [PASS] Admin Instagram publish triggered BOTH in-app notification & external push attempt (provider status: ${igPushLogs[0].status}, HTTP ${igPushLogs[0].httpStatus ?? "err"})`
    )

    // 9. Placeholder / Malformed VAPID Keys Must Fail Safely (Never Crash Business APIs)
    const origPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    try {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "replace-with-vapid-public-key"
      const badCfg = pushNotificationService.getPublicConfig()
      assert(
        badCfg.configured === false &&
          badCfg.vapidPublicKey === null &&
          Boolean(badCfg.configError),
        `Placeholder VAPID public key must be rejected: ${JSON.stringify(badCfg)}`
      )
    } finally {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origPub
    }
    console.log(
      "9. [PASS] Malformed/placeholder VAPID keys safely rejected without crashing APIs"
    )

    // 10. Automatic In-App Notification Synchronization Verification
    const fs = await import("node:fs")
    const walletHookSrc = fs.readFileSync(
      "src/hooks/use-customer-wallet.tsx",
      "utf8"
    )
    assert(
      walletHookSrc.includes("NOTIFICATION_POLL_INTERVAL_MS = 15_000") &&
        walletHookSrc.includes('document.addEventListener("visibilitychange"') &&
        walletHookSrc.includes('window.addEventListener("focus"') &&
        walletHookSrc.includes("MANHAR_PUSH_RECEIVED") &&
        walletHookSrc.includes("CustomerNotificationsProvider"),
      "Customer notification hook must provide 15s polling, visibilitychange, focus, and SW message sync"
    )

    // Live cross-session sync: Customer A polls before & after Admin creates a notification
    const beforePollRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      headers: { Cookie: custA.headers.Cookie },
    })
    const beforePoll = await beforePollRes.json()
    const unreadBefore = Number(beforePoll.unreadCount ?? 0)

    const igRes2 = await fetch(`${BASE_URL}/api/admin/instagram-updates`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        title: `Live Sync Test ${suffix}`,
        caption: "Automatic in-app notification sync check without manual reload.",
        instagramUrl: "https://www.instagram.com/p/CxManharSyncTest456/",
        contentType: "post",
        action: "publish",
      }),
    })
    const igData2 = await igRes2.json()
    assert(igRes2.status === 201 && igData2.update?.id, "Second Instagram publish must succeed")
    createdInstagramIds.push(igData2.update.id)

    const afterPollRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      headers: { Cookie: custA.headers.Cookie },
    })
    const afterPoll = await afterPollRes.json()
    const newSyncNotif = (afterPoll.notifications ?? []).find(
      (n: { title: string }) => n.title === `Live Sync Test ${suffix}`
    )
    assert(
      afterPollRes.status === 200 &&
        Boolean(newSyncNotif) &&
        newSyncNotif.read === false &&
        Number(afterPoll.unreadCount) === unreadBefore + 1,
      `Polling endpoint must immediately surface new notification & increment unreadCount (${unreadBefore} -> ${afterPoll.unreadCount})`
    )

    // Marking read decrements unreadCount immediately on next sync
    const readRes = await fetch(`${BASE_URL}/api/customer/notifications`, {
      method: "PATCH",
      headers: custA.headers,
      body: JSON.stringify({ notificationId: newSyncNotif.id }),
    })
    assert(readRes.status === 200, "Mark read must succeed")
    const afterReadPoll = await (
      await fetch(`${BASE_URL}/api/customer/notifications`, {
        headers: { Cookie: custA.headers.Cookie },
      })
    ).json()
    assert(
      Number(afterReadPoll.unreadCount) === unreadBefore,
      "Unread count must synchronize back after marking read"
    )
    console.log(
      "10. [PASS] Automatic 15s/focus/visibility notification sync & cross-session unread synchronization verified"
    )

    console.log("\nALL 10 WEB PUSH, PWA & AUTO-SYNC VERIFICATION CHECKS PASSED!")
  } finally {
    await cleanup()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\nWEB PUSH VERIFICATION FAILED:", err)
    process.exit(1)
  })
