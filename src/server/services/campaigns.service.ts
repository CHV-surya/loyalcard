import "server-only"

import { and, eq, inArray, lte, gt, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  ATTACH_BUSINESS_ID,
  BUSINESS_PRESETS,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import {
  birthdayRewardGrants,
  campaignAudiences,
  campaignExecutionLogs,
  campaigns,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rateLimits,
  rewardVouchers,
  stampTransactions,
  storeSettings,
} from "@/db/schema"
import {
  CAMPAIGN_CATEGORY_LABELS,
  mapCampaignCategoryToNotificationCategory,
} from "@/lib/campaign-utils"
import {
  buildTransactionCode,
  mintEligibleVouchersInTx,
} from "@/server/services/loyalty-transaction.service"
import { isCustomerNotificationsEnabled } from "@/server/services/notification-preferences.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import type { CampaignAudience } from "@/types/campaign"

function daysUntilNextBirthday(birthdayIso: string): number {
  const [, monthStr, dayStr] = birthdayIso.split("-")
  const month = Number.parseInt(monthStr, 10)
  const day = Number.parseInt(dayStr, 10)
  if (Number.isNaN(month) || Number.isNaN(day)) return 999

  const today = new Date()
  const base = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  )
  let nextBday = new Date(Date.UTC(today.getUTCFullYear(), month - 1, day))
  if (nextBday.getTime() < base.getTime()) {
    nextBday = new Date(Date.UTC(today.getUTCFullYear() + 1, month - 1, day))
  }
  return Math.round((nextBday.getTime() - base.getTime()) / (1000 * 60 * 60 * 24))
}

function isPreferenceAllowed(
  prefRow: typeof notificationPreferences.$inferSelect | undefined
): boolean {
  return isCustomerNotificationsEnabled(prefRow)
}

export async function resolveAudienceCustomerIds(
  audience: CampaignAudience,
  birthdayDaysWindow = 35,
  businessId: string = MANHAR_BUSINESS_ID
): Promise<string[]> {
  const db = getDb()
  const profiles = await db.query.customerProfiles.findMany({
    where: and(
      eq(customerProfiles.businessId, businessId),
      eq(customerProfiles.isArchived, false),
      eq(customerProfiles.approvalStatus, "APPROVED")
    ),
    with: { loyaltyMembership: true },
  })

  if (audience === "all") return profiles.map((p) => p.id)

  const now = Date.now()
  const sixtyDaysAgo = now - 60 * 24 * 60 * 60 * 1000
  const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000

  if (audience === "available_vouchers") {
    const eligibleVouchers = await db
      .select({ customerId: rewardVouchers.customerId })
      .from(rewardVouchers)
      .where(eq(rewardVouchers.status, "eligible"))
    const set = new Set(eligibleVouchers.map((v) => v.customerId))
    return profiles.filter((p) => set.has(p.id)).map((p) => p.id)
  }

  return profiles
    .filter((p) => {
      const m = p.loyaltyMembership
      const stamps = m?.currentStamps ?? 0
      const threshold = m?.stampsPerCard ?? 8
      const regMs = new Date(`${p.registrationDate}T00:00:00Z`).getTime()
      const lastVisitMs = new Date(
        `${p.lastVisitDate ?? p.registrationDate}T00:00:00Z`
      ).getTime()

      switch (audience) {
        case "new":
          return regMs >= sixtyDaysAgo
        case "regular":
          return p.status !== "inactive" && p.totalVisits >= 3
        case "vip":
          return (
            p.status === "vip" || m?.tier === "royal" || m?.tier === "gold"
          )
        case "inactive":
          return p.status === "inactive" || lastVisitMs < ninetyDaysAgo
        case "nearing_reward":
          return stamps >= Math.max(1, threshold - 2) && stamps < threshold
        case "upcoming_birthdays":
          return daysUntilNextBirthday(p.birthday) <= birthdayDaysWindow
        default:
          return true
      }
    })
    .map((p) => p.id)
}

const CAMPAIGN_CRON_LOCK_KEY = "lock:cron:campaigns"
const CAMPAIGN_CRON_LOCK_TTL_MS = 90_000

async function acquireCampaignCronLock(nowMs: number): Promise<boolean> {
  const db = getDb()
  const staleBeforeMs = nowMs - CAMPAIGN_CRON_LOCK_TTL_MS
  const acquired = await db
    .insert(rateLimits)
    .values({
      key: CAMPAIGN_CRON_LOCK_KEY,
      count: 1,
      lastRequest: nowMs,
    })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: 1,
        lastRequest: nowMs,
      },
      where: sql`${rateLimits.count} = 0 OR ${rateLimits.lastRequest} < ${staleBeforeMs}::bigint`,
    })
    .returning({ key: rateLimits.key })

  return acquired.length > 0
}

async function releaseCampaignCronLock(lockOwnerMs: number): Promise<void> {
  const db = getDb()
  await db
    .update(rateLimits)
    .set({ count: 0 })
    .where(
      and(
        eq(rateLimits.key, CAMPAIGN_CRON_LOCK_KEY),
        eq(rateLimits.lastRequest, lockOwnerMs)
      )
    )
}

export const campaignsService = {
  /**
   * Synchronizes `campaign_audiences` for a campaign and, when `dispatchNow` is true,
   * creates deduplicated in-app notifications respecting EACH customer's individual
   * `notification_preferences` row in Neon PostgreSQL.
   */
  async syncAndDispatchCampaign(params: {
    campaignId: string
    dispatchNow: boolean
  }): Promise<{
    targetedCount: number
    notificationsCreated: number
    skippedByPreferences: number
  }> {
    const db = getDb()
    const [campaign] = await db
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, params.campaignId))
      .limit(1)

    if (!campaign) {
      throw new Error("CAMPAIGN_NOT_FOUND")
    }

    const [settings] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.businessId, campaign.businessId))
      .limit(1)

    const targetIds = await resolveAudienceCustomerIds(
      campaign.audienceType,
      settings?.birthdayLookaheadDays ?? 35,
      campaign.businessId
    )

    if (targetIds.length === 0) {
      return { targetedCount: 0, notificationsCreated: 0, skippedByPreferences: 0 }
    }

    const notifCategory = mapCampaignCategoryToNotificationCategory(
      campaign.category
    )

    const dispatchResult = await db.transaction(async (tx) => {
      // 1. Ensure campaign_audiences rows exist for all targeted customers
      await tx
        .insert(campaignAudiences)
        .values(
          targetIds.map((customerId) => ({
            campaignId: campaign.id,
            customerId,
            notified: false,
            skippedByPreference: false,
          }))
        )
        .onConflictDoNothing({
          target: [campaignAudiences.campaignId, campaignAudiences.customerId],
        })

      if (!params.dispatchNow) {
        return {
          targetedCount: targetIds.length,
          notificationsCreated: 0,
          skippedByPreferences: 0,
          createdNotificationIds: [] as string[],
        }
      }

      // 2. Load current audience rows & customer preferences
      const audienceRows = await tx
        .select()
        .from(campaignAudiences)
        .where(eq(campaignAudiences.campaignId, campaign.id))

      const prefRows = await tx
        .select()
        .from(notificationPreferences)
        .where(inArray(notificationPreferences.customerId, targetIds))

      const prefMap = new Map(prefRows.map((p) => [p.customerId, p]))

      const createdNotificationIds: string[] = []
      let notificationsCreated = 0
      let skippedByPreferences = 0
      const now = new Date()

      for (const row of audienceRows) {
        if (row.notified) continue

        const allowed = isPreferenceAllowed(prefMap.get(row.customerId))

        if (!allowed) {
          skippedByPreferences += 1
          await tx
            .update(campaignAudiences)
            .set({ skippedByPreference: true })
            .where(eq(campaignAudiences.id, row.id))
          continue
        }

        const dedupeKey = `cmp:${campaign.id}:cust:${row.customerId}`
        const inserted = await tx
          .insert(customerNotifications)
          .values({
            businessId: campaign.businessId,
            customerId: row.customerId,
            campaignId: campaign.id,
            category: notifCategory,
            categoryLabel: CAMPAIGN_CATEGORY_LABELS[campaign.category],
            title: campaign.title,
            preview:
              campaign.message.length > 115
                ? `${campaign.message.slice(0, 112)}...`
                : campaign.message,
            details: campaign.message,
            bannerUrl: campaign.bannerUrl,
            actionLabel:
              campaign.category === "loyalty_updates"
                ? "Open Loyalty Card"
                : "Explore Rewards",
            actionHref:
              campaign.category === "loyalty_updates"
                ? "/customer/card"
                : "/customer/rewards",
            isRead: false,
            dedupeKey,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
          .returning({ id: customerNotifications.id })

        if (inserted.length > 0) {
          notificationsCreated += 1
          createdNotificationIds.push(inserted[0].id)
        }

        await tx
          .update(campaignAudiences)
          .set({
            notified: true,
            skippedByPreference: false,
            notifiedAt: now,
          })
          .where(eq(campaignAudiences.id, row.id))
      }

      // Compute authoritative total skipped count for this campaign
      const allAudienceAfter = await tx
        .select({ skipped: campaignAudiences.skippedByPreference })
        .from(campaignAudiences)
        .where(eq(campaignAudiences.campaignId, campaign.id))

      const totalSkipped = allAudienceAfter.filter((r) => r.skipped).length

      await tx
        .update(campaigns)
        .set({
          launchedAt: campaign.launchedAt ?? now,
          skippedByPreferencesCount: totalSkipped,
          updatedAt: now,
        })
        .where(eq(campaigns.id, campaign.id))

      return {
        targetedCount: targetIds.length,
        notificationsCreated,
        skippedByPreferences,
        createdNotificationIds,
      }
    })

    if (dispatchResult.createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        dispatchResult.createdNotificationIds
      )
    }

    return {
      targetedCount: dispatchResult.targetedCount,
      notificationsCreated: dispatchResult.notificationsCreated,
      skippedByPreferences: dispatchResult.skippedByPreferences,
    }
  },

  /**
   * Atomically grants a birthday reward for `(customerId, birthdayYear)` with strict
   * PostgreSQL duplicate prevention, optional +1 bonus stamp, and preference-aware notification.
   */
  async grantBirthdayRewardAtomic(params: {
    businessId?: string
    customerId: string
    birthdayYear: number
    staffUserId?: string
    staffName: string
    staffRole: "admin" | "manager" | "staff"
  }) {
    const db = getDb()
    const txResult = await db.transaction(async (tx) => {
      const createdNotificationIds: string[] = []
      const [customer] = await tx
        .select()
        .from(customerProfiles)
        .where(
          params.businessId
            ? and(
                eq(customerProfiles.id, params.customerId),
                eq(customerProfiles.businessId, params.businessId)
              )
            : eq(customerProfiles.id, params.customerId)
        )
        .for("update")

      if (!customer || customer.isArchived) {
        throw new Error("CUSTOMER_NOT_FOUND")
      }

      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, customer.id))
        .for("update")

      if (!membership) {
        throw new Error("MEMBERSHIP_NOT_FOUND")
      }

      const [existingGrant] = await tx
        .select()
        .from(birthdayRewardGrants)
        .where(
          and(
            eq(birthdayRewardGrants.customerId, customer.id),
            eq(birthdayRewardGrants.birthdayYear, params.birthdayYear)
          )
        )
        .limit(1)

      if (existingGrant) {
        throw new Error(
          `DUPLICATE_BIRTHDAY_GRANT:${existingGrant.grantedAt.toISOString().slice(0, 10)}`
        )
      }

      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.businessId, customer.businessId))
        .limit(1)

      const biz =
        customer.businessId === ATTACH_BUSINESS_ID
          ? BUSINESS_PRESETS.ATTACH
          : BUSINESS_PRESETS.MANHAR
      const grantBonusStamp = settings?.birthdayGrantBonusStamp ?? true
      const title =
        settings?.birthdayTitle ?? `Happy Birthday from ${biz.name}!`
      const message =
        settings?.birthdayMessage ??
        "Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style."

      let bonusStampAwarded = false
      let stampTransactionId: string | null = null

      if (grantBonusStamp && membership.currentStamps < membership.stampsPerCard) {
        const previousStamps = membership.currentStamps
        const newStamps = Math.min(membership.stampsPerCard, previousStamps + 1)
        const cardCompleted = newStamps >= membership.stampsPerCard
        const txnCode = buildTransactionCode()

        const [txn] = await tx
          .insert(stampTransactions)
          .values({
            businessId: customer.businessId,
            locationId: customer.locationId,
            transactionCode: txnCode,
            customerId: customer.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: customer.fullName,
            cycleNumber: membership.currentCycleNumber,
            stampsIssued: 1,
            previousStamps,
            newStamps,
            stampsThresholdSnapshot: membership.stampsPerCard,
            source: "birthday_bonus",
            status: cardCompleted ? "card_completed" : "completed",
            staffUserId: params.staffUserId ?? null,
            staffNameSnapshot: params.staffName,
            staffRoleSnapshot: params.staffRole,
            purchaseAmountInr: "0.00",
            purchaseNote: `Birthday Bonus Stamp (${params.birthdayYear})`,
            invoiceNumber: `BDAY-${params.birthdayYear}-${membership.membershipCode.slice(-4)}`,
            idempotencyKey: `bday-stamp:${params.birthdayYear}:${customer.id}`,
          })
          .returning()

        await tx
          .update(loyaltyMemberships)
          .set({
            currentStamps: newStamps,
            lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(loyaltyMemberships.id, membership.id))

        bonusStampAwarded = true
        stampTransactionId = txn.id

        await mintEligibleVouchersInTx(tx, {
          customer,
          membership: {
            id: membership.id,
            membershipCode: membership.membershipCode,
            tier: membership.tier,
            currentStamps: newStamps,
            currentCycleNumber: membership.currentCycleNumber,
          },
          notifyCustomer: true,
          createdNotificationIds,
        })
      }

      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customer.id))
        .limit(1)

      let notificationId: string | null = null
      let skippedNotificationByPref = false

      if (isCustomerNotificationsEnabled(prefs)) {
        const [notif] = await tx
          .insert(customerNotifications)
          .values({
            businessId: customer.businessId,
            customerId: customer.id,
            category: "birthday_gifts",
            categoryLabel: "Birthday Rewards",
            title,
            preview: bonusStampAwarded
              ? `Happy Birthday, ${customer.fullName.split(" ")[0]}! +1 Bonus Stamp has been added to your card.`
              : message.slice(0, 110),
            details: `${message}${
              bonusStampAwarded
                ? ` We also credited +1 complimentary Birthday Bonus Stamp to your ${biz.name} digital loyalty card!`
                : ""
            }`,
            actionLabel: bonusStampAwarded
              ? "View Loyalty Card"
              : "Explore Rewards",
            actionHref: bonusStampAwarded
              ? "/customer/card"
              : "/customer/rewards",
            isRead: false,
            dedupeKey: `bday:${params.birthdayYear}:cust:${customer.id}`,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
          .returning({ id: customerNotifications.id })
        notificationId = notif?.id ?? null
        if (notificationId) {
          createdNotificationIds.push(notificationId)
        }
      } else {
        skippedNotificationByPref = true
      }

      const [grant] = await tx
        .insert(birthdayRewardGrants)
        .values({
          businessId: customer.businessId,
          locationId: customer.locationId,
          customerId: customer.id,
          membershipId: membership.id,
          birthdayYear: params.birthdayYear,
          bonusStampAwarded,
          stampTransactionId,
          notificationId,
          staffUserId: params.staffUserId ?? null,
          staffNameSnapshot: params.staffName,
        })
        .returning()

      return {
        grant,
        customer,
        membership,
        bonusStampAwarded,
        skippedNotificationByPref,
        createdNotificationIds,
      }
    })

    if (txResult.createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        txResult.createdNotificationIds
      )
    }

    return {
      grant: txResult.grant,
      customer: txResult.customer,
      membership: txResult.membership,
      bonusStampAwarded: txResult.bonusStampAwarded,
      skippedNotificationByPref: txResult.skippedNotificationByPref,
    }
  },

  /**
   * Executes due scheduled campaigns (`status = 'scheduled'` and `starts_at <= now < ends_at`)
   * and auto-completes expired campaigns (`status IN ('active', 'scheduled')` and `ends_at <= now`).
   * Safe for external 5-minute schedulers (e.g. cron-job.org) and manual Admin triggers:
   * uses a PostgreSQL distributed lease lock to prevent overlapping executions, row-level
   * conditional status claims, deduplicated notifications, and per-campaign error isolation.
   */
  async executeScheduledCampaigns(triggerType: "cron" | "manual" = "cron"): Promise<{
    executedAt: string
    skipped: boolean
    skipReason?: "already_running"
    launchedCount: number
    completedCount: number
    failedCount: number
    notificationsCreated: number
    skippedByPreferences: number
    results: Array<{
      campaignId: string
      campaignName: string
      action: "launched" | "completed" | "failed"
      notificationsCreated: number
      skippedByPreferences: number
      error?: string
    }>
  }> {
    const db = getDb()
    const now = new Date()
    const lockOwnerMs = now.getTime()

    const acquired = await acquireCampaignCronLock(lockOwnerMs)
    if (!acquired) {
      return {
        executedAt: now.toISOString(),
        skipped: true,
        skipReason: "already_running",
        launchedCount: 0,
        completedCount: 0,
        failedCount: 0,
        notificationsCreated: 0,
        skippedByPreferences: 0,
        results: [],
      }
    }

    const results: Array<{
      campaignId: string
      campaignName: string
      action: "launched" | "completed" | "failed"
      notificationsCreated: number
      skippedByPreferences: number
      error?: string
    }> = []

    let launchedCount = 0
    let completedCount = 0
    let failedCount = 0
    let totalNotifications = 0
    let totalSkipped = 0

    try {
      // 1. Find due scheduled campaigns whose start time has arrived and window is still open
      const dueScheduled = await db
        .select()
        .from(campaigns)
        .where(
          and(
            eq(campaigns.status, "scheduled"),
            lte(campaigns.startsAt, now),
            gt(campaigns.endsAt, now)
          )
        )

      for (const cmp of dueScheduled) {
        try {
          // Atomic conditional claim: only one serverless worker can transition scheduled -> active
          const claimed = await db
            .update(campaigns)
            .set({
              status: "active",
              launchedAt: cmp.launchedAt ?? now,
              lastExecutedAt: now,
              lastExecutionStatus: "running",
              lastExecutionError: null,
              updatedAt: now,
            })
            .where(and(eq(campaigns.id, cmp.id), eq(campaigns.status, "scheduled")))
            .returning({ id: campaigns.id })

          if (claimed.length === 0) {
            continue // Another concurrent worker already claimed it
          }

          const dispatch = await this.syncAndDispatchCampaign({
            campaignId: cmp.id,
            dispatchNow: true,
          })

          await db
            .update(campaigns)
            .set({
              lastExecutedAt: new Date(),
              lastExecutionStatus: "succeeded",
              lastExecutionError: null,
              updatedAt: new Date(),
            })
            .where(eq(campaigns.id, cmp.id))

          await db.insert(campaignExecutionLogs).values({
            campaignId: cmp.id,
            triggerType,
            status: "succeeded",
            targetedCount: dispatch.targetedCount,
            notificationsCreated: dispatch.notificationsCreated,
            skippedByPreferences: dispatch.skippedByPreferences,
          })

          launchedCount += 1
          totalNotifications += dispatch.notificationsCreated
          totalSkipped += dispatch.skippedByPreferences
          results.push({
            campaignId: cmp.id,
            campaignName: cmp.name,
            action: "launched",
            notificationsCreated: dispatch.notificationsCreated,
            skippedByPreferences: dispatch.skippedByPreferences,
          })
        } catch (err) {
          const safeErr =
            err instanceof Error ? err.message.slice(0, 300) : "Execution error"
          failedCount += 1
          await db
            .update(campaigns)
            .set({
              status: "scheduled",
              lastExecutedAt: new Date(),
              lastExecutionStatus: "failed",
              lastExecutionError: safeErr,
              updatedAt: new Date(),
            })
            .where(eq(campaigns.id, cmp.id))
            .catch(() => {})

          await db
            .insert(campaignExecutionLogs)
            .values({
              campaignId: cmp.id,
              triggerType,
              status: "failed",
              targetedCount: 0,
              notificationsCreated: 0,
              skippedByPreferences: 0,
              errorMessage: safeErr,
            })
            .catch(() => {})

          results.push({
            campaignId: cmp.id,
            campaignName: cmp.name,
            action: "failed",
            notificationsCreated: 0,
            skippedByPreferences: 0,
            error: safeErr,
          })
        }
      }

      // 2. Mark expired active/scheduled campaigns as completed
      const expiredCampaigns = await db
        .select()
        .from(campaigns)
        .where(
          and(
            inArray(campaigns.status, ["active", "scheduled"]),
            lte(campaigns.endsAt, now)
          )
        )

      for (const exp of expiredCampaigns) {
        const updated = await db
          .update(campaigns)
          .set({
            status: "completed",
            lastExecutedAt: now,
            lastExecutionStatus: "completed",
            updatedAt: now,
          })
          .where(
            and(
              eq(campaigns.id, exp.id),
              inArray(campaigns.status, ["active", "scheduled"])
            )
          )
          .returning({ id: campaigns.id })

        if (updated.length === 0) continue

        await db.insert(campaignExecutionLogs).values({
          campaignId: exp.id,
          triggerType,
          status: "completed",
          targetedCount: 0,
          notificationsCreated: 0,
          skippedByPreferences: 0,
        })

        completedCount += 1
        results.push({
          campaignId: exp.id,
          campaignName: exp.name,
          action: "completed",
          notificationsCreated: 0,
          skippedByPreferences: 0,
        })
      }

      return {
        executedAt: now.toISOString(),
        skipped: false,
        launchedCount,
        completedCount,
        failedCount,
        notificationsCreated: totalNotifications,
        skippedByPreferences: totalSkipped,
        results,
      }
    } finally {
      await releaseCampaignCronLock(lockOwnerMs).catch((releaseErr) => {
        console.error(
          "[campaignsService.executeScheduledCampaigns] Failed to release distributed lock:",
          releaseErr
        )
      })
    }
  },
}
