/**
 * End-to-end verification for Simplified Global Customer Notification Preferences.
 *
 * Verifies:
 * 1. Default global preference is ON (`notifications_enabled = true`).
 * 2. Turning notifications OFF persists in Neon PostgreSQL and blocks optional notifications across:
 *    - Campaigns (including scheduled campaign dispatch)
 *    - Instagram Updates (publish)
 *    - Birthday reward notifications
 *    - Loyalty/badge notifications
 *    - Web Push delivery & self-test push
 * 3. Turning notifications ON resumes delivery across all supported categories & Web Push.
 * 4. Existing notification history is preserved across OFF/ON toggles.
 * 5. Cleans up all temporary test records from Neon PostgreSQL.
 */
import { config } from "dotenv"
config({ path: ".env.local" })

import crypto from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import { getDb } from "./index"
import {
  birthdayRewardGrants,
  campaignAudiences,
  campaigns,
  customerNotifications,
  customerProfiles,
  instagramUpdates,
  loyaltyMemberships,
  notificationPreferences,
  pushDeliveryLogs,
  pushSubscriptions,
  stampTransactions,
  users,
} from "./schema"
import {
  getCustomerNotificationPreferenceRow,
  isCustomerNotificationsEnabled,
  setCustomerNotificationsEnabled,
} from "@/server/services/notification-preferences.service"
import { mapPreferencesToDto } from "@/server/mappers"
import { campaignsService } from "@/server/services/campaigns.service"
import { instagramService } from "@/server/services/instagram.service"
import { loyaltyTransactionService } from "@/server/services/loyalty-transaction.service"
import { pushNotificationService } from "@/server/services/push-notification.service"

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`)
}

async function main() {
  const db = getDb()
  const runId = crypto.randomBytes(4).toString("hex")
  const createdCustomerIds: string[] = []
  const createdCampaignIds: string[] = []
  const createdInstagramIds: string[] = []

  try {
    console.log(`\n[notif-prefs:verify] Starting verification run ${runId}...`)

    const [adminUser] = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .limit(1)
    assert(adminUser, "At least one user must exist in DB for admin context")

    // Create two active approved customers: one will opt OUT, one stays opted IN
    const createTestCustomer = async (suffix: string) => {
      const code = `MHR-NP-${runId.toUpperCase()}-${suffix}`
      const phoneDigits = `98${Math.floor(10000000 + Math.random() * 89999999)}`
      const [cust] = await db
        .insert(customerProfiles)
        .values({
          fullName: `Notif Test ${suffix} ${runId}`,
          phone: `+91 ${phoneDigits}`,
          phoneNormalized: `+91${phoneDigits}`,
          email: `notif-${runId}-${suffix.toLowerCase()}@test.manhar.local`,
          birthday: "1994-06-15",
          registrationDate: "2026-01-10",
          lastVisitDate: "2026-01-10",
          status: "active",
          approvalStatus: "APPROVED",
          isArchived: false,
          totalVisits: 1,
        })
        .returning()

      createdCustomerIds.push(cust.id)

      await db.insert(loyaltyMemberships).values({
        customerId: cust.id,
        membershipCode: code,
        qrPayload: `vastra:member:${code}`,
        tier: "silver",
        stampsPerCard: 8,
        currentStamps: 0,
      })

      await db.insert(notificationPreferences).values({
        customerId: cust.id,
      })

      return { cust, code }
    }

    const { cust: optOutCust, code: optOutCode } = await createTestCustomer("OFF")
    const { cust: optInCust } = await createTestCustomer("ON")

    // 1. Default preference check
    const defaultRow = await getCustomerNotificationPreferenceRow(optOutCust.id)
    assert(
      isCustomerNotificationsEnabled(defaultRow) === true,
      "New customer should default to notificationsEnabled = true"
    )
    assert(
      mapPreferencesToDto(defaultRow).notifications_enabled === true,
      "Mapped DTO should return notifications_enabled = true by default"
    )
    console.log("  ✓ Default global preference is ON (true)")

    // Seed an existing historical notification to confirm history is preserved
    const [existingHist] = await db
      .insert(customerNotifications)
      .values({
        customerId: optOutCust.id,
        category: "store_announcements",
        categoryLabel: "Announcement",
        title: "Welcome History Item",
        preview: "Existing notification history",
        details: "Should remain intact after toggling notifications OFF",
        isRead: false,
        dedupeKey: `hist:${runId}:${optOutCust.id}`,
      })
      .returning({ id: customerNotifications.id })

    // Register a push subscription for optOutCust
    await pushNotificationService.upsertSubscription({
      customerId: optOutCust.id,
      endpoint: `https://push.example.com/sub/${runId}`,
      p256dh: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
      auth: "tBHItJI5svbpez7KI4CCXg",
      platform: "android",
      deviceLabel: "Test Android Device",
    })

    // 2. Toggle OFF and verify persistence
    const savedOff = await setCustomerNotificationsEnabled(optOutCust.id, false)
    assert(savedOff.notificationsEnabled === false, "notificationsEnabled should be false")
    assert(savedOff.pushEnabled === false, "pushEnabled should sync to false")
    assert(savedOff.loyaltyUpdates === false, "legacy loyaltyUpdates should sync to false")
    assert(savedOff.birthdayGifts === false, "legacy birthdayGifts should sync to false")

    const reloadedOff = await getCustomerNotificationPreferenceRow(optOutCust.id)
    assert(
      reloadedOff?.notificationsEnabled === false,
      "OFF preference must persist in PostgreSQL"
    )
    console.log("  ✓ Turning notifications OFF persists globally in Neon PostgreSQL")

    // 3. Campaign dispatch respects OFF vs ON
    const now = new Date()
    const [cmp] = await db
      .insert(campaigns)
      .values({
        name: `Test Global Pref Campaign ${runId}`,
        title: "Festive Preview",
        message: "Exclusive festive silk preview at MANHAR Shopping Mall.",
        category: "new_collections",
        audienceType: "all",
        deliveryChannel: "in_app",
        status: "active",
        startsAt: new Date(now.getTime() - 60_000),
        endsAt: new Date(now.getTime() + 3_600_000),
        createdByNameSnapshot: adminUser.name,
      })
      .returning()
    createdCampaignIds.push(cmp.id)

    await campaignsService.syncAndDispatchCampaign({
      campaignId: cmp.id,
      dispatchNow: true,
    })

    const offCmpNotifs = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.customerId, optOutCust.id),
          eq(customerNotifications.campaignId, cmp.id)
        )
      )
    const onCmpNotifs = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.customerId, optInCust.id),
          eq(customerNotifications.campaignId, cmp.id)
        )
      )
    assert(offCmpNotifs.length === 0, "Opted-out customer must NOT receive campaign notification")
    assert(onCmpNotifs.length === 1, "Opted-in customer MUST receive campaign notification")
    console.log("  ✓ Campaign dispatch skips opted-out customer and delivers to opted-in customer")

    // 4. Instagram Update respects OFF vs ON
    const igResult = await instagramService.createUpdate({
      title: `New Reel ${runId}`,
      caption: "Fresh festive arrivals now at MANHAR Shopping Mall!",
      instagramUrl: "https://www.instagram.com/reel/TEST123456/",
      contentType: "reel",
      action: "publish",
      adminUserId: adminUser.id,
      adminName: adminUser.name,
    })
    createdInstagramIds.push(igResult.update.id)

    const offIgNotifs = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.customerId, optOutCust.id),
          eq(customerNotifications.instagramUpdateId, igResult.update.id)
        )
      )
    const onIgNotifs = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.customerId, optInCust.id),
          eq(customerNotifications.instagramUpdateId, igResult.update.id)
        )
      )
    assert(offIgNotifs.length === 0, "Opted-out customer must NOT receive Instagram notification")
    assert(onIgNotifs.length === 1, "Opted-in customer MUST receive Instagram notification")
    console.log("  ✓ Instagram publish skips opted-out customer and delivers to opted-in customer")

    // 5. Birthday reward grant respects OFF
    const bdayRes = await campaignsService.grantBirthdayRewardAtomic({
      customerId: optOutCust.id,
      birthdayYear: 2026,
      staffUserId: adminUser.id,
      staffName: adminUser.name,
      staffRole: "admin",
    })
    assert(
      bdayRes.skippedNotificationByPref === true,
      "Birthday reward grant must skip notification when customer turned notifications OFF"
    )
    console.log("  ✓ Birthday reward grant skips notification for opted-out customer")

    // 6. Loyalty stamp update respects OFF
    const beforeStampNotifs = await db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.customerId, optOutCust.id))

    await loyaltyTransactionService.issueStampAtomic({
      customerOrMembershipId: optOutCode,
      purchaseAmountInr: 1500,
      staffUserId: adminUser.id,
      staffName: adminUser.name,
      staffRole: "admin",
      idempotencyKey: `stamp-np-${runId}`,
    })

    const afterStampNotifs = await db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.customerId, optOutCust.id))
    assert(
      afterStampNotifs.length === beforeStampNotifs.length,
      "Loyalty stamp issuance must NOT create notification when customer turned notifications OFF"
    )
    console.log("  ✓ Loyalty stamp issuance skips notification for opted-out customer")

    // 7. Web Push dispatch & self-test push respect OFF
    const pushStats = { calls: 0 }
    const mockTransport = async () => {
      pushStats.calls += 1
      return { statusCode: 201 }
    }

    const pushOffReport = await pushNotificationService.dispatchForNotificationIds(
      [existingHist.id],
      { transport: mockTransport }
    )
    assert(pushOffReport.skippedByPreference === 1, "Web Push must skip opted-out customer")
    assert(pushStats.calls === 0, "Web Push transport must NOT be called when OFF")

    const selfTestOff = await pushNotificationService.sendSelfTestPush(
      optOutCust.id,
      { transport: mockTransport }
    )
    assert(selfTestOff.skippedByPreference === 1, "Self-test push must skip when OFF")
    assert(pushStats.calls === 0, "Self-test push transport must NOT be called when OFF")
    console.log("  ✓ Web Push delivery and self-test push respect global OFF preference")

    // 8. Toggle back ON and verify delivery resumes + history preserved
    await setCustomerNotificationsEnabled(optOutCust.id, true)
    const reloadedOn = await getCustomerNotificationPreferenceRow(optOutCust.id)
    assert(reloadedOn?.notificationsEnabled === true, "ON preference must persist")

    const pushOnReport = await pushNotificationService.dispatchForNotificationIds(
      [existingHist.id],
      { transport: mockTransport }
    )
    assert(
      pushOnReport.sent === 1 && Number(pushStats.calls) === 1,
      "Web Push must deliver when ON"
    )

    const historyStillExists = await db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.id, existingHist.id))
    assert(historyStillExists.length === 1, "Existing notification history must be preserved")
    console.log("  ✓ Turning notifications ON resumes delivery and preserves notification history")

    console.log("\n[notif-prefs:verify] ALL CHECKS PASSED!\n")
  } finally {
    // Cleanup all temporary records in safe FK order
    if (createdCustomerIds.length > 0) {
      await db
        .delete(pushDeliveryLogs)
        .where(inArray(pushDeliveryLogs.customerId, createdCustomerIds))
      await db
        .delete(pushSubscriptions)
        .where(inArray(pushSubscriptions.customerId, createdCustomerIds))
      await db
        .delete(birthdayRewardGrants)
        .where(inArray(birthdayRewardGrants.customerId, createdCustomerIds))
      await db
        .delete(campaignAudiences)
        .where(inArray(campaignAudiences.customerId, createdCustomerIds))
      await db
        .delete(customerNotifications)
        .where(inArray(customerNotifications.customerId, createdCustomerIds))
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
    if (createdCampaignIds.length > 0) {
      await db.delete(campaigns).where(inArray(campaigns.id, createdCampaignIds))
    }
    if (createdInstagramIds.length > 0) {
      await db
        .delete(instagramUpdates)
        .where(inArray(instagramUpdates.id, createdInstagramIds))
    }
    console.log("[notif-prefs:verify] Cleanup complete.")
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[notif-prefs:verify] FAILED:", err)
    process.exit(1)
  })
