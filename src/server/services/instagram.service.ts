import "server-only"

import crypto from "node:crypto"
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"
import { getDb } from "@/db"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import {
  customerNotifications,
  customerProfiles,
  instagramUpdates,
  notificationPreferences,
} from "@/db/schema"
import { isCustomerNotificationsEnabled } from "@/server/services/notification-preferences.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import type {
  InstagramContentType,
  InstagramUpdate,
  InstagramUpdatesSummary,
} from "@/types/instagram"

function mapInstagramUpdateRow(
  row: typeof instagramUpdates.$inferSelect
): InstagramUpdate {
  return {
    id: row.id,
    title: row.title,
    caption: row.caption,
    instagramUrl: row.instagramUrl,
    contentType: row.contentType,
    thumbnailUrl: row.thumbnailUrl ?? undefined,
    videoPreviewUrl: row.videoPreviewUrl ?? undefined,
    videoPreviewObjectKey: row.videoPreviewObjectKey ?? undefined,
    videoPreviewDurationMs: row.videoPreviewDurationMs ?? undefined,
    videoPreviewMimeType: row.videoPreviewMimeType ?? undefined,
    videoPreviewSizeBytes: row.videoPreviewSizeBytes ?? undefined,
    status: row.status,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : undefined,
    publishedBy: row.publishedByNameSnapshot ?? undefined,
    publishedByUserId: row.publishedByUserId ?? undefined,
    notifiedCustomersCount: row.notifiedCustomersCount,
    createdBy: row.createdByNameSnapshot,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

type DbInstance = ReturnType<typeof getDb>
type DbOrTx =
  | DbInstance
  | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

function buildNotificationPreview(caption: string): string {
  const clean = caption.replace(/\s+/g, " ").trim()
  if (clean.length <= 240) return clean
  return `${clean.slice(0, 237)}...`
}

function getContentTypeLabel(contentType: InstagramContentType): string {
  return contentType === "reel" ? "Instagram Reel" : "Instagram Post"
}

export const instagramService = {
  async listUpdatesWithSummary(
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<{
    updates: InstagramUpdate[]
    summary: InstagramUpdatesSummary
  }> {
    const db = getDb()
    const targetBizId = businessId || MANHAR_BUSINESS_ID
    const [rows, activeCountRows] = await Promise.all([
      db
        .select()
        .from(instagramUpdates)
        .where(eq(instagramUpdates.businessId, targetBizId))
        .orderBy(desc(instagramUpdates.createdAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.businessId, targetBizId),
            eq(customerProfiles.isArchived, false),
            eq(customerProfiles.approvalStatus, "APPROVED"),
            inArray(customerProfiles.status, ["active", "vip"])
          )
        ),
    ])

    const updates = rows.map(mapInstagramUpdateRow)
    const publishedCount = updates.filter((u) => u.status === "published").length
    const draftCount = updates.filter((u) => u.status === "draft").length
    const totalNotificationsSent = updates.reduce(
      (sum, u) => sum + u.notifiedCustomersCount,
      0
    )

    return {
      updates,
      summary: {
        totalUpdates: updates.length,
        publishedCount,
        draftCount,
        totalNotificationsSent,
        activeCustomersCount: activeCountRows[0]?.count ?? 0,
      },
    }
  },

  async getUpdateById(
    id: string,
    businessId?: string
  ): Promise<InstagramUpdate | null> {
    const db = getDb()
    const [row] = await db
      .select()
      .from(instagramUpdates)
      .where(
        businessId
          ? and(
              eq(instagramUpdates.id, id),
              eq(instagramUpdates.businessId, businessId)
            )
          : eq(instagramUpdates.id, id)
      )
      .limit(1)

    return row ? mapInstagramUpdateRow(row) : null
  },

  async createUpdate(params: {
    businessId?: string
    title: string
    caption: string
    instagramUrl: string
    contentType: InstagramContentType
    thumbnailUrl?: string
    videoPreviewUrl?: string
    videoPreviewObjectKey?: string
    videoPreviewDurationMs?: number
    videoPreviewMimeType?: string
    videoPreviewSizeBytes?: number
    action: "draft" | "publish"
    adminUserId: string
    adminName: string
  }): Promise<{
    update: InstagramUpdate
    notificationsCreated: number
    alreadyPublished: boolean
  }> {
    const db = getDb()
    const targetBizId = params.businessId || MANHAR_BUSINESS_ID
    const cleanThumbnail = params.thumbnailUrl?.trim() || null
    const cleanVideoUrl =
      params.contentType === "reel" ? params.videoPreviewUrl?.trim() || null : null
    const cleanVideoKey =
      params.contentType === "reel"
        ? params.videoPreviewObjectKey?.trim() || null
        : null
    const cleanVideoDuration =
      params.contentType === "reel"
        ? (params.videoPreviewDurationMs ?? null)
        : null
    const cleanVideoMime =
      params.contentType === "reel"
        ? params.videoPreviewMimeType?.trim() || null
        : null
    const cleanVideoSize =
      params.contentType === "reel" ? (params.videoPreviewSizeBytes ?? null) : null

    if (params.action === "draft") {
      const [created] = await db
        .insert(instagramUpdates)
        .values({
          businessId: targetBizId,
          title: params.title.trim(),
          caption: params.caption.trim(),
          instagramUrl: params.instagramUrl.trim(),
          contentType: params.contentType,
          thumbnailUrl: cleanThumbnail,
          videoPreviewUrl: cleanVideoUrl,
          videoPreviewObjectKey: cleanVideoKey,
          videoPreviewDurationMs: cleanVideoDuration,
          videoPreviewMimeType: cleanVideoMime,
          videoPreviewSizeBytes: cleanVideoSize,
          status: "draft",
          notifiedCustomersCount: 0,
          createdByUserId: params.adminUserId,
          createdByNameSnapshot: params.adminName,
        })
        .returning()

      return {
        update: mapInstagramUpdateRow(created),
        notificationsCreated: 0,
        alreadyPublished: false,
      }
    }

    // Atomic create + publish + notify all active customers
    const txResult = await db.transaction(async (tx) => {
      const now = new Date()
      const [created] = await tx
        .insert(instagramUpdates)
        .values({
          businessId: targetBizId,
          title: params.title.trim(),
          caption: params.caption.trim(),
          instagramUrl: params.instagramUrl.trim(),
          contentType: params.contentType,
          thumbnailUrl: cleanThumbnail,
          videoPreviewUrl: cleanVideoUrl,
          videoPreviewObjectKey: cleanVideoKey,
          videoPreviewDurationMs: cleanVideoDuration,
          videoPreviewMimeType: cleanVideoMime,
          videoPreviewSizeBytes: cleanVideoSize,
          status: "published",
          publishedAt: now,
          publishedByUserId: params.adminUserId,
          publishedByNameSnapshot: params.adminName,
          notifiedCustomersCount: 0,
          createdByUserId: params.adminUserId,
          createdByNameSnapshot: params.adminName,
        })
        .returning()

      const activeCustomers = await tx
        .select({ id: customerProfiles.id })
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.businessId, targetBizId),
            eq(customerProfiles.isArchived, false),
            eq(customerProfiles.approvalStatus, "APPROVED"),
            inArray(customerProfiles.status, ["active", "vip"])
          )
        )

      let createdNotificationIds: string[] = []
      if (activeCustomers.length > 0) {
        const customerIds = activeCustomers.map((c) => c.id)
        const prefRows = await tx
          .select()
          .from(notificationPreferences)
          .where(inArray(notificationPreferences.customerId, customerIds))
        const prefMap = new Map(prefRows.map((p) => [p.customerId, p]))
        const eligibleCustomers = activeCustomers.filter((customer) =>
          isCustomerNotificationsEnabled(prefMap.get(customer.id))
        )

        if (eligibleCustomers.length > 0) {
          const preview = buildNotificationPreview(created.caption)
          const categoryLabel = getContentTypeLabel(created.contentType)
          const inserted = await tx
            .insert(customerNotifications)
            .values(
              eligibleCustomers.map((customer) => ({
                businessId: targetBizId,
                customerId: customer.id,
                instagramUpdateId: created.id,
                category: "store_announcements" as const,
                categoryLabel,
                title: created.title,
                preview,
                details: created.caption,
                bannerUrl: created.thumbnailUrl,
                actionLabel: "View on Instagram",
                actionHref: created.instagramUrl,
                isRead: false,
                dedupeKey: `ig:${created.id}:${customer.id}`,
              }))
            )
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })

          createdNotificationIds = inserted.map((r) => r.id)
        }
      }

      const notificationsCreated = createdNotificationIds.length
      const [finalized] = await tx
        .update(instagramUpdates)
        .set({
          notifiedCustomersCount: notificationsCreated,
          updatedAt: new Date(),
        })
        .where(eq(instagramUpdates.id, created.id))
        .returning()

      return {
        update: mapInstagramUpdateRow(finalized),
        notificationsCreated,
        alreadyPublished: false,
        createdNotificationIds,
      }
    })

    if (txResult.createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        txResult.createdNotificationIds
      )
    }

    return {
      update: txResult.update,
      notificationsCreated: txResult.notificationsCreated,
      alreadyPublished: txResult.alreadyPublished,
    }
  },

  /**
   * Idempotently publishes a saved draft and notifies every active customer once.
   * Uses atomic conditional status claim (`WHERE status = 'draft'`) + per-customer
   * unique `dedupe_key` (`ig:<updateId>:<customerId>`) inside a PostgreSQL transaction.
   */
  async publishDraftUpdate(params: {
    businessId?: string
    id: string
    adminUserId: string
    adminName: string
  }): Promise<{
    update: InstagramUpdate
    notificationsCreated: number
    alreadyPublished: boolean
  }> {
    const db = getDb()

    const txResult = await db.transaction(async (tx) => {
      const now = new Date()

      // Atomic conditional claim: only one concurrent request can transition draft -> published
      const claimed = await tx
        .update(instagramUpdates)
        .set({
          status: "published",
          publishedAt: now,
          publishedByUserId: params.adminUserId,
          publishedByNameSnapshot: params.adminName,
          updatedAt: now,
        })
        .where(
          params.businessId
            ? and(
                eq(instagramUpdates.id, params.id),
                eq(instagramUpdates.businessId, params.businessId),
                eq(instagramUpdates.status, "draft")
              )
            : and(
                eq(instagramUpdates.id, params.id),
                eq(instagramUpdates.status, "draft")
              )
        )
        .returning()

      if (claimed.length === 0) {
        const [existing] = await tx
          .select()
          .from(instagramUpdates)
          .where(eq(instagramUpdates.id, params.id))
          .limit(1)

        if (!existing) {
          throw new Error("NOT_FOUND")
        }

        // Already published — idempotent no-op, zero duplicate notifications
        return {
          update: mapInstagramUpdateRow(existing),
          notificationsCreated: 0,
          alreadyPublished: true,
          createdNotificationIds: [] as string[],
        }
      }

      const target = claimed[0]
      const activeCustomers = await tx
        .select({ id: customerProfiles.id })
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.businessId, target.businessId),
            eq(customerProfiles.isArchived, false),
            eq(customerProfiles.approvalStatus, "APPROVED"),
            inArray(customerProfiles.status, ["active", "vip"])
          )
        )

      let createdNotificationIds: string[] = []
      if (activeCustomers.length > 0) {
        const customerIds = activeCustomers.map((c) => c.id)
        const prefRows = await tx
          .select()
          .from(notificationPreferences)
          .where(inArray(notificationPreferences.customerId, customerIds))
        const prefMap = new Map(prefRows.map((p) => [p.customerId, p]))
        const eligibleCustomers = activeCustomers.filter((customer) =>
          isCustomerNotificationsEnabled(prefMap.get(customer.id))
        )

        if (eligibleCustomers.length > 0) {
          const preview = buildNotificationPreview(target.caption)
          const categoryLabel = getContentTypeLabel(target.contentType)
          const inserted = await tx
            .insert(customerNotifications)
            .values(
              eligibleCustomers.map((customer) => ({
                businessId: target.businessId,
                customerId: customer.id,
                instagramUpdateId: target.id,
                category: "store_announcements" as const,
                categoryLabel,
                title: target.title,
                preview,
                details: target.caption,
                bannerUrl: target.thumbnailUrl,
                actionLabel: "View on Instagram",
                actionHref: target.instagramUrl,
                isRead: false,
                dedupeKey: `ig:${target.id}:${customer.id}`,
              }))
            )
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })

          createdNotificationIds = inserted.map((r) => r.id)
        }
      }

      const notificationsCreated = createdNotificationIds.length
      const [finalized] = await tx
        .update(instagramUpdates)
        .set({
          notifiedCustomersCount: notificationsCreated,
          updatedAt: new Date(),
        })
        .where(eq(instagramUpdates.id, target.id))
        .returning()

      return {
        update: mapInstagramUpdateRow(finalized),
        notificationsCreated,
        alreadyPublished: false,
        createdNotificationIds,
      }
    })

    if (!txResult.alreadyPublished && txResult.createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        txResult.createdNotificationIds
      )
    }

    return {
      update: txResult.update,
      notificationsCreated: txResult.notificationsCreated,
      alreadyPublished: txResult.alreadyPublished,
    }
  },

  /**
   * Re-sends in-app + Web Push notifications for an already-published Instagram Reel/Post
   * to all currently active, approved, notification-enabled customers in the same business.
   * Uses a unique resend batch ID in `dedupe_key` so each deliberate Admin resend delivers
   * a fresh notification without breaking original publish idempotency.
   */
  async resendPublishedUpdateNotifications(params: {
    businessId?: string
    id: string
    adminUserId: string
    adminName: string
  }): Promise<{
    update: InstagramUpdate
    notificationsCreated: number
  }> {
    const db = getDb()
    const resendBatchId = crypto.randomUUID()

    const txResult = await db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(instagramUpdates)
        .where(
          params.businessId
            ? and(
                eq(instagramUpdates.id, params.id),
                eq(instagramUpdates.businessId, params.businessId)
              )
            : eq(instagramUpdates.id, params.id)
        )
        .limit(1)

      if (!target) {
        throw new Error("NOT_FOUND")
      }
      if (target.status !== "published") {
        throw new Error("NOT_PUBLISHED")
      }

      const activeCustomers = await tx
        .select({ id: customerProfiles.id })
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.businessId, target.businessId),
            eq(customerProfiles.isArchived, false),
            eq(customerProfiles.approvalStatus, "APPROVED"),
            inArray(customerProfiles.status, ["active", "vip"])
          )
        )

      let createdNotificationIds: string[] = []
      if (activeCustomers.length > 0) {
        const customerIds = activeCustomers.map((c) => c.id)
        const prefRows = await tx
          .select()
          .from(notificationPreferences)
          .where(inArray(notificationPreferences.customerId, customerIds))
        const prefMap = new Map(prefRows.map((p) => [p.customerId, p]))
        const eligibleCustomers = activeCustomers.filter((customer) =>
          isCustomerNotificationsEnabled(prefMap.get(customer.id))
        )

        if (eligibleCustomers.length > 0) {
          const preview = buildNotificationPreview(target.caption)
          const categoryLabel = getContentTypeLabel(target.contentType)
          const inserted = await tx
            .insert(customerNotifications)
            .values(
              eligibleCustomers.map((customer) => ({
                businessId: target.businessId,
                customerId: customer.id,
                instagramUpdateId: target.id,
                category: "store_announcements" as const,
                categoryLabel,
                title: target.title,
                preview,
                details: target.caption,
                bannerUrl: target.thumbnailUrl,
                actionLabel: "View on Instagram",
                actionHref: target.instagramUrl,
                isRead: false,
                dedupeKey: `ig-resend:${target.id}:${resendBatchId}:${customer.id}`,
              }))
            )
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })

          createdNotificationIds = inserted.map((r) => r.id)
        }
      }

      const notificationsCreated = createdNotificationIds.length
      const [finalized] = await tx
        .update(instagramUpdates)
        .set({
          notifiedCustomersCount: sql`${instagramUpdates.notifiedCustomersCount} + ${notificationsCreated}`,
          updatedAt: new Date(),
        })
        .where(eq(instagramUpdates.id, target.id))
        .returning()

      return {
        update: mapInstagramUpdateRow(finalized),
        notificationsCreated,
        createdNotificationIds,
      }
    })

    if (txResult.createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        txResult.createdNotificationIds
      )
    }

    return {
      update: txResult.update,
      notificationsCreated: txResult.notificationsCreated,
    }
  },

  /**
   * Backfills in-app notifications for all previously published Instagram updates
   * (Reels & Posts) in the customer's business so newly approved/created customers
   * immediately see all past posted Instagram content in their Notification Centre.
   * Idempotent via `ig:<updateId>:<customerId>` dedupeKey.
   */
  async backfillPublishedUpdatesForCustomer(
    dbOrTx: DbOrTx,
    params: {
      businessId: string
      customerId: string
    }
  ): Promise<number> {
    const publishedUpdates = await dbOrTx
      .select()
      .from(instagramUpdates)
      .where(
        and(
          eq(instagramUpdates.businessId, params.businessId),
          eq(instagramUpdates.status, "published")
        )
      )
      .orderBy(asc(instagramUpdates.publishedAt), asc(instagramUpdates.createdAt))

    if (publishedUpdates.length === 0) return 0

    const inserted = await dbOrTx
      .insert(customerNotifications)
      .values(
        publishedUpdates.map((update) => ({
          businessId: params.businessId,
          customerId: params.customerId,
          instagramUpdateId: update.id,
          category: "store_announcements" as const,
          categoryLabel: getContentTypeLabel(update.contentType),
          title: update.title,
          preview: buildNotificationPreview(update.caption),
          details: update.caption,
          bannerUrl: update.thumbnailUrl,
          actionLabel: "View on Instagram",
          actionHref: update.instagramUrl,
          isRead: false,
          dedupeKey: `ig:${update.id}:${params.customerId}`,
          createdAt: update.publishedAt ?? update.createdAt,
        }))
      )
      .onConflictDoNothing({ target: customerNotifications.dedupeKey })
      .returning({
        id: customerNotifications.id,
        instagramUpdateId: customerNotifications.instagramUpdateId,
      })

    const insertedUpdateIds = inserted
      .map((r) => r.instagramUpdateId)
      .filter((id): id is string => Boolean(id))

    if (insertedUpdateIds.length > 0) {
      await dbOrTx
        .update(instagramUpdates)
        .set({
          notifiedCustomersCount: sql`${instagramUpdates.notifiedCustomersCount} + 1`,
          updatedAt: new Date(),
        })
        .where(inArray(instagramUpdates.id, insertedUpdateIds))
    }

    return inserted.length
  },

  /**
   * Edits an existing draft or published update's details.
   * NEVER triggers new customer notifications or modifies publishing status/counts.
   */
  async editUpdate(params: {
    businessId?: string
    id: string
    title: string
    caption: string
    instagramUrl: string
    contentType: InstagramContentType
    thumbnailUrl?: string
    videoPreviewUrl?: string
    videoPreviewObjectKey?: string
    videoPreviewDurationMs?: number
    videoPreviewMimeType?: string
    videoPreviewSizeBytes?: number
  }): Promise<InstagramUpdate> {
    const db = getDb()
    const cleanThumbnail = params.thumbnailUrl?.trim() || null
    const cleanVideoUrl =
      params.contentType === "reel" ? params.videoPreviewUrl?.trim() || null : null
    const cleanVideoKey =
      params.contentType === "reel"
        ? params.videoPreviewObjectKey?.trim() || null
        : null
    const cleanVideoDuration =
      params.contentType === "reel"
        ? (params.videoPreviewDurationMs ?? null)
        : null
    const cleanVideoMime =
      params.contentType === "reel"
        ? params.videoPreviewMimeType?.trim() || null
        : null
    const cleanVideoSize =
      params.contentType === "reel" ? (params.videoPreviewSizeBytes ?? null) : null

    const [updated] = await db
      .update(instagramUpdates)
      .set({
        title: params.title.trim(),
        caption: params.caption.trim(),
        instagramUrl: params.instagramUrl.trim(),
        contentType: params.contentType,
        thumbnailUrl: cleanThumbnail,
        videoPreviewUrl: cleanVideoUrl,
        videoPreviewObjectKey: cleanVideoKey,
        videoPreviewDurationMs: cleanVideoDuration,
        videoPreviewMimeType: cleanVideoMime,
        videoPreviewSizeBytes: cleanVideoSize,
        updatedAt: new Date(),
      })
      .where(
        params.businessId
          ? and(
              eq(instagramUpdates.id, params.id),
              eq(instagramUpdates.businessId, params.businessId)
            )
          : eq(instagramUpdates.id, params.id)
      )
      .returning()

    if (!updated) {
      throw new Error("NOT_FOUND")
    }

    return mapInstagramUpdateRow(updated)
  },

  /**
   * Deletes a saved draft. Published updates are preserved as audit history.
   */
  async deleteDraft(id: string, businessId?: string): Promise<void> {
    const db = getDb()
    const [existing] = await db
      .select({ id: instagramUpdates.id, status: instagramUpdates.status })
      .from(instagramUpdates)
      .where(
        businessId
          ? and(
              eq(instagramUpdates.id, id),
              eq(instagramUpdates.businessId, businessId)
            )
          : eq(instagramUpdates.id, id)
      )
      .limit(1)

    if (!existing) {
      throw new Error("NOT_FOUND")
    }

    if (existing.status === "published") {
      throw new Error("CANNOT_DELETE_PUBLISHED")
    }

    await db.delete(instagramUpdates).where(eq(instagramUpdates.id, id))
  },
}
