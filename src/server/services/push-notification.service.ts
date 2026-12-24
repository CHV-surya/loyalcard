import "server-only"

import crypto from "node:crypto"
import * as webpush from "web-push"
import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerNotifications,
  customerProfiles,
  notificationPreferences,
  pushDeliveryLogs,
  pushSubscriptions,
} from "@/db/schema"
import { ATTACH_BUSINESS_ID, BUSINESS_PRESETS } from "@/constants/businesses"
import {
  isCustomerNotificationsEnabled,
  setCustomerNotificationsEnabled,
} from "@/server/services/notification-preferences.service"
import type {
  PushDispatchSummary,
  PushPayload,
  PushPlatform,
  PushSubscriptionDeviceDto,
} from "@/types/push"

export interface PushTransportResult {
  statusCode: number
}

export type PushTransportFn = (
  subscription: {
    endpoint: string
    keys: { p256dh: string; auth: string }
  },
  payloadJson: string
) => Promise<PushTransportResult>

let vapidConfiguredKey = ""

function decodeBase64UrlBytes(value: string): Buffer | null {
  try {
    if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null
    return Buffer.from(value, "base64url")
  } catch {
    return null
  }
}

export function hashPushEndpoint(endpoint: string): string {
  return crypto.createHash("sha256").update(endpoint.trim()).digest("hex")
}

function getVapidConfig() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "")
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "")
  const subject = (
    process.env.VAPID_SUBJECT || "mailto:concierge@manharatelier.in"
  )
    .trim()
    .replace(/^["']|["']$/g, "")

  if (!publicKey || !privateKey || !subject) {
    return {
      configured: false,
      configError: "VAPID environment variables are missing on the server.",
      publicKey,
      privateKey,
      subject,
    }
  }

  const pubBytes = decodeBase64UrlBytes(publicKey)
  if (!pubBytes || pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    return {
      configured: false,
      configError:
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY is invalid (must be a 65-byte base64url ECDSA P-256 public key generated via `npx web-push generate-vapid-keys`).",
      publicKey,
      privateKey,
      subject,
    }
  }

  const privBytes = decodeBase64UrlBytes(privateKey)
  if (!privBytes || privBytes.length !== 32) {
    return {
      configured: false,
      configError:
        "VAPID_PRIVATE_KEY is invalid (must be a 32-byte base64url ECDSA P-256 private key).",
      publicKey,
      privateKey,
      subject,
    }
  }

  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) {
    return {
      configured: false,
      configError: "VAPID_SUBJECT must start with mailto: or https://.",
      publicKey,
      privateKey,
      subject,
    }
  }

  return {
    configured: true,
    configError: null,
    publicKey,
    privateKey,
    subject,
  }
}

function ensureWebPushConfigured(): { ok: boolean; error: string | null } {
  const { configured, configError, publicKey, privateKey, subject } =
    getVapidConfig()
  if (!configured) {
    return { ok: false, error: configError }
  }

  const signature = `${publicKey}:${subject}`
  if (vapidConfiguredKey !== signature) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey)
      vapidConfiguredKey = signature
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to initialize VAPID credentials."
      console.error("[WebPush] VAPID initialization failed:", msg)
      return { ok: false, error: msg }
    }
  }
  return { ok: true, error: null }
}

const defaultWebPushTransport: PushTransportFn = async (
  subscription,
  payloadJson
) => {
  const result = await webpush.sendNotification(subscription, payloadJson, {
    TTL: 86_400,
    urgency: "normal",
  })
  return { statusCode: result.statusCode ?? 201 }
}

function isCategoryAllowedForPush(
  prefs: typeof notificationPreferences.$inferSelect | undefined
): boolean {
  if (!isCustomerNotificationsEnabled(prefs)) return false
  if (prefs?.pushEnabled === false) return false
  return true
}

function isValidHttpsImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.protocol === "https:") return parsed.toString()
  } catch {
    return undefined
  }
  return undefined
}

function buildPushPayload(
  notification: typeof customerNotifications.$inferSelect
): PushPayload {
  const rawBody = notification.preview?.trim()
    ? `${notification.title} — ${notification.preview.trim()}`
    : notification.title
  const body = rawBody.length > 200 ? `${rawBody.slice(0, 197)}...` : rawBody

  // Always open inside MANHAR so the notification is marked read cleanly
  // and external links (e.g. Instagram) are shown with full context.
  let destinationUrl = `/customer/notifications?open=${encodeURIComponent(notification.id)}`
  if (
    notification.actionHref &&
    notification.actionHref.startsWith("/customer/") &&
    notification.actionHref !== "/customer/notifications" &&
    !notification.instagramUpdateId
  ) {
    destinationUrl = notification.actionHref
  }

  const brandDisplayName =
    notification.businessId === ATTACH_BUSINESS_ID
      ? BUSINESS_PRESETS.ATTACH.displayName
      : BUSINESS_PRESETS.MANHAR.displayName

  return {
    title: brandDisplayName,
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: isValidHttpsImageUrl(notification.bannerUrl),
    tag: notification.id,
    data: {
      url: destinationUrl,
      notificationId: notification.id,
      category: notification.category,
    },
  }
}

export function detectPlatformFromUserAgent(ua?: string | null): PushPlatform {
  const s = (ua || "").toLowerCase()
  if (/iphone|ipad|ipod/.test(s)) return "ios"
  if (/android/.test(s)) return "android"
  if (/windows|macintosh|linux|cros/.test(s)) return "desktop"
  return "unknown"
}

export function buildDeviceLabel(ua?: string | null): string {
  const s = (ua || "").toLowerCase()
  const platform = detectPlatformFromUserAgent(ua)
  const browser = /edg\//.test(s)
    ? "Edge"
    : /chrome\//.test(s) && !/edg\//.test(s)
      ? "Chrome"
      : /safari\//.test(s) && !/chrome\//.test(s)
        ? "Safari"
        : /firefox\//.test(s)
          ? "Firefox"
          : "Browser"

  if (platform === "ios") return `iPhone / iPad (${browser})`
  if (platform === "android") return `Android (${browser})`
  if (platform === "desktop") {
    const os = /windows/.test(s)
      ? "Windows"
      : /macintosh/.test(s)
        ? "macOS"
        : "Desktop"
    return `${os} ${browser}`
  }
  return `MANHAR Device (${browser})`
}

function mapSubscriptionDto(
  row: typeof pushSubscriptions.$inferSelect
): PushSubscriptionDeviceDto {
  const platform = (
    ["android", "ios", "desktop", "unknown"].includes(row.platform)
      ? row.platform
      : "unknown"
  ) as PushPlatform

  return {
    id: row.id,
    deviceLabel: row.deviceLabel || buildDeviceLabel(row.userAgent),
    platform,
    status: row.status === "revoked" ? "revoked" : "active",
    createdAt: row.createdAt.toISOString(),
    lastSuccessAt: row.lastSuccessAt ? row.lastSuccessAt.toISOString() : null,
  }
}

export const pushNotificationService = {
  getPublicConfig() {
    const { configured, configError, publicKey } = getVapidConfig()
    return {
      configured,
      configError,
      vapidPublicKey: configured ? publicKey : null,
    }
  },

  async getCustomerPushStatus(customerId: string) {
    const db = getDb()
    const [prefsRows, subRows] = await Promise.all([
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customerId))
        .limit(1),
      db
        .select()
        .from(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.customerId, customerId),
            eq(pushSubscriptions.status, "active")
          )
        )
        .orderBy(desc(pushSubscriptions.updatedAt)),
    ])

    const { configured, configError, vapidPublicKey } = this.getPublicConfig()
    const devices = subRows.map(mapSubscriptionDto)
    const endpointHashes = subRows.map((row) => hashPushEndpoint(row.endpoint))

    return {
      configured,
      configError,
      vapidPublicKey,
      pushEnabled:
        isCustomerNotificationsEnabled(prefsRows[0]) &&
        prefsRows[0]?.pushEnabled !== false,
      activeDeviceCount: devices.length,
      endpointHashes,
      devices,
    }
  },

  async upsertSubscription(params: {
    customerId: string
    userId?: string | null
    endpoint: string
    p256dh: string
    auth: string
    userAgent?: string | null
    deviceLabel?: string | null
    platform?: PushPlatform
  }): Promise<PushSubscriptionDeviceDto> {
    const db = getDb()
    const now = new Date()
    const cleanUa = params.userAgent?.slice(0, 400) || null
    const resolvedPlatform =
      params.platform || detectPlatformFromUserAgent(cleanUa)
    const resolvedLabel =
      params.deviceLabel?.trim().slice(0, 120) || buildDeviceLabel(cleanUa)

    const [saved] = await db
      .insert(pushSubscriptions)
      .values({
        customerId: params.customerId,
        userId: params.userId ?? null,
        endpoint: params.endpoint.trim(),
        p256dh: params.p256dh.trim(),
        auth: params.auth.trim(),
        userAgent: cleanUa,
        deviceLabel: resolvedLabel,
        platform: resolvedPlatform,
        status: "active",
        failureCount: 0,
        lastError: null,
        revokedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          customerId: params.customerId,
          userId: params.userId ?? null,
          p256dh: params.p256dh.trim(),
          auth: params.auth.trim(),
          userAgent: cleanUa,
          deviceLabel: resolvedLabel,
          platform: resolvedPlatform,
          status: "active",
          failureCount: 0,
          lastError: null,
          revokedAt: null,
          updatedAt: now,
        },
      })
      .returning()

    // Ensure global notification preference is enabled when the customer actively subscribes this device
    await setCustomerNotificationsEnabled(params.customerId, true)

    return mapSubscriptionDto(saved)
  },

  async removeSubscription(params: {
    customerId: string
    endpoint?: string
    subscriptionId?: string
    removeAllForCustomer?: boolean
  }): Promise<number> {
    const db = getDb()
    if (params.removeAllForCustomer) {
      const removed = await db
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.customerId, params.customerId))
        .returning({ id: pushSubscriptions.id })
      return removed.length
    }

    if (params.subscriptionId) {
      const removed = await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.id, params.subscriptionId),
            eq(pushSubscriptions.customerId, params.customerId)
          )
        )
        .returning({ id: pushSubscriptions.id })
      return removed.length
    }

    if (params.endpoint) {
      const removed = await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.endpoint, params.endpoint.trim()),
            eq(pushSubscriptions.customerId, params.customerId)
          )
        )
        .returning({ id: pushSubscriptions.id })
      return removed.length
    }

    return 0
  },

  async setGlobalPushEnabled(customerId: string, enabled: boolean) {
    await setCustomerNotificationsEnabled(customerId, enabled)
  },

  /**
   * Dispatches external Web Push notifications for newly created `customer_notifications` IDs.
   * - Respects customer `push_enabled` and category preferences.
   * - Supports multiple subscribed devices per customer.
   * - Uses `push_delivery_logs.dedupe_key` (`push:<notificationId>:<subscriptionId>`) for
   *   strict idempotency so retries or double-triggers never send duplicate pushes.
   * - Permanently deletes subscriptions when the push provider returns HTTP 404 or 410.
   * - Never throws unhandled errors into business transactions.
   */
  async dispatchForNotificationIds(
    notificationIds: string[],
    options?: { transport?: PushTransportFn }
  ): Promise<PushDispatchSummary> {
    const uniqueIds = Array.from(new Set(notificationIds.filter(Boolean)))
    const summary: PushDispatchSummary = {
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      expiredRemoved: 0,
      skippedByPreference: 0,
      skippedDuplicate: 0,
    }

    if (uniqueIds.length === 0) {
      summary.configured = getVapidConfig().configured
      return summary
    }

    const useCustomTransport = Boolean(options?.transport)
    const vapidInit = useCustomTransport
      ? { ok: true, error: null }
      : ensureWebPushConfigured()
    const isReady = vapidInit.ok
    summary.configured = isReady
    if (!isReady) {
      console.warn(
        "[WebPush] Skipping external push dispatch:",
        vapidInit.error || "VAPID keys not configured."
      )
    }

    const db = getDb()

    try {
      const notifications = await db
        .select()
        .from(customerNotifications)
        .where(inArray(customerNotifications.id, uniqueIds))

      if (notifications.length === 0) return summary

      const customerIds = Array.from(
        new Set(
          notifications
            .map((n) => n.customerId)
            .filter((id): id is string => Boolean(id))
        )
      )
      if (customerIds.length === 0) return summary

      const [prefRows, subRows] = await Promise.all([
        db
          .select()
          .from(notificationPreferences)
          .where(inArray(notificationPreferences.customerId, customerIds)),
        db
          .select()
          .from(pushSubscriptions)
          .where(
            and(
              inArray(pushSubscriptions.customerId, customerIds),
              eq(pushSubscriptions.status, "active")
            )
          ),
      ])

      const prefMap = new Map(prefRows.map((p) => [p.customerId, p]))
      const subsByCustomer = new Map<
        string,
        (typeof pushSubscriptions.$inferSelect)[]
      >()
      for (const sub of subRows) {
        const list = subsByCustomer.get(sub.customerId) ?? []
        list.push(sub)
        subsByCustomer.set(sub.customerId, list)
      }

      const transport = options?.transport ?? defaultWebPushTransport

      for (const notif of notifications) {
        if (!notif.customerId) continue

        const prefs = prefMap.get(notif.customerId)
        if (!isCategoryAllowedForPush(prefs)) {
          summary.skippedByPreference += 1
          continue
        }

        const subs = subsByCustomer.get(notif.customerId) ?? []
        if (subs.length === 0) continue

        const payloadJson = JSON.stringify(buildPushPayload(notif))

        for (const sub of subs) {
          const dedupeKey = `push:${notif.id}:${sub.id}`

          // Idempotency claim: only the first caller inserts this (notification, device) row
          const claimed = await db
            .insert(pushDeliveryLogs)
            .values({
              notificationId: notif.id,
              subscriptionId: sub.id,
              customerId: notif.customerId,
              endpointSnapshot: sub.endpoint,
              dedupeKey,
              status: isReady ? "pending" : "skipped_unconfigured",
              httpStatus: null,
              errorMessage: isReady
                ? null
                : vapidInit.error || "VAPID keys not configured on server.",
            })
            .onConflictDoNothing({ target: pushDeliveryLogs.dedupeKey })
            .returning({ id: pushDeliveryLogs.id })

          if (claimed.length === 0) {
            summary.skippedDuplicate += 1
            continue
          }

          const logId = claimed[0].id
          if (!isReady) {
            continue
          }

          summary.attempted += 1

          try {
            const res = await transport(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payloadJson
            )
            const now = new Date()
            await Promise.all([
              db
                .update(pushDeliveryLogs)
                .set({
                  status: "sent",
                  httpStatus: res.statusCode,
                  errorMessage: null,
                  attemptedAt: now,
                })
                .where(eq(pushDeliveryLogs.id, logId)),
              db
                .update(pushSubscriptions)
                .set({
                  failureCount: 0,
                  lastError: null,
                  lastSuccessAt: now,
                  updatedAt: now,
                })
                .where(eq(pushSubscriptions.id, sub.id)),
            ])
            summary.sent += 1
          } catch (err) {
            const statusCode =
              typeof (err as { statusCode?: unknown })?.statusCode === "number"
                ? (err as { statusCode: number }).statusCode
                : null
            const message =
              err instanceof Error
                ? err.message.slice(0, 400)
                : "Push provider request failed"

            if (statusCode === 404 || statusCode === 410) {
              console.warn(
                `[WebPush] Removing expired subscription (${statusCode}) for customer ${notif.customerId}`
              )
              // Permanent subscription expiration — log and remove stale subscription
              await db
                .update(pushDeliveryLogs)
                .set({
                  status: "expired_removed",
                  httpStatus: statusCode,
                  errorMessage: message,
                  attemptedAt: new Date(),
                })
                .where(eq(pushDeliveryLogs.id, logId))

              await db
                .delete(pushSubscriptions)
                .where(eq(pushSubscriptions.id, sub.id))

              summary.expiredRemoved += 1
            } else {
              console.error(
                `[WebPush] Push delivery failed (HTTP ${statusCode ?? "ERR"}) for customer ${notif.customerId}: ${message}`
              )
              await Promise.all([
                db
                  .update(pushDeliveryLogs)
                  .set({
                    status: "failed",
                    httpStatus: statusCode,
                    errorMessage: message,
                    attemptedAt: new Date(),
                  })
                  .where(eq(pushDeliveryLogs.id, logId)),
                db
                  .update(pushSubscriptions)
                  .set({
                    failureCount: sql`${pushSubscriptions.failureCount} + 1`,
                    lastError: message,
                    updatedAt: new Date(),
                  })
                  .where(eq(pushSubscriptions.id, sub.id)),
              ])
              summary.failed += 1
            }
          }
        }
      }
    } catch (error) {
      console.error("[pushNotificationService.dispatchForNotificationIds] Failed:", error)
    }

    return summary
  },

  /**
   * Sends a direct self-test push notification to all active subscribed devices
   * belonging to the authenticated customer. Never creates duplicate in-app alerts.
   */
  async sendSelfTestPush(
    customerId: string,
    options?: { transport?: PushTransportFn }
  ): Promise<PushDispatchSummary> {
    const summary: PushDispatchSummary = {
      configured: false,
      attempted: 0,
      sent: 0,
      failed: 0,
      expiredRemoved: 0,
      skippedByPreference: 0,
      skippedDuplicate: 0,
    }

    const useCustomTransport = Boolean(options?.transport)
    const vapidInit = useCustomTransport
      ? { ok: true, error: null }
      : ensureWebPushConfigured()
    const isReady = vapidInit.ok
    summary.configured = isReady
    if (!isReady) return summary

    const db = getDb()
    const [prefsRow] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.customerId, customerId))
      .limit(1)

    if (!isCategoryAllowedForPush(prefsRow)) {
      summary.skippedByPreference += 1
      return summary
    }

    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.customerId, customerId),
          eq(pushSubscriptions.status, "active")
        )
      )

    if (subs.length === 0) return summary

    const [profileRow] = await db
      .select({ businessId: customerProfiles.businessId })
      .from(customerProfiles)
      .where(eq(customerProfiles.id, customerId))
      .limit(1)
    const brandDisplayName =
      profileRow?.businessId === ATTACH_BUSINESS_ID
        ? BUSINESS_PRESETS.ATTACH.displayName
        : BUSINESS_PRESETS.MANHAR.displayName

    const testKey = `test-${Date.now()}`
    const payloadJson = JSON.stringify({
      title: brandDisplayName,
      body: `Device notifications are active! You will receive ${brandDisplayName} updates, rewards, and new drops here.`,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      tag: testKey,
      data: {
        url: "/customer/notifications",
      },
    } satisfies PushPayload)

    const transport = options?.transport ?? defaultWebPushTransport

    for (const sub of subs) {
      summary.attempted += 1
      const dedupeKey = `push:${testKey}:${sub.id}`

      try {
        const res = await transport(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payloadJson
        )
        const now = new Date()
        await Promise.all([
          db.insert(pushDeliveryLogs).values({
            notificationId: null,
            subscriptionId: sub.id,
            customerId,
            endpointSnapshot: sub.endpoint,
            dedupeKey,
            status: "sent",
            httpStatus: res.statusCode,
            errorMessage: null,
            attemptedAt: now,
          }),
          db
            .update(pushSubscriptions)
            .set({
              failureCount: 0,
              lastError: null,
              lastSuccessAt: now,
              updatedAt: now,
            })
            .where(eq(pushSubscriptions.id, sub.id)),
        ])
        summary.sent += 1
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: unknown })?.statusCode === "number"
            ? (err as { statusCode: number }).statusCode
            : null
        const message =
          err instanceof Error
            ? err.message.slice(0, 400)
            : "Test push delivery failed"

        if (statusCode === 404 || statusCode === 410) {
          await db.insert(pushDeliveryLogs).values({
            notificationId: null,
            subscriptionId: sub.id,
            customerId,
            endpointSnapshot: sub.endpoint,
            dedupeKey,
            status: "expired_removed",
            httpStatus: statusCode,
            errorMessage: message,
          })
          await db
            .delete(pushSubscriptions)
            .where(eq(pushSubscriptions.id, sub.id))
          summary.expiredRemoved += 1
        } else {
          await db.insert(pushDeliveryLogs).values({
            notificationId: null,
            subscriptionId: sub.id,
            customerId,
            endpointSnapshot: sub.endpoint,
            dedupeKey,
            status: "failed",
            httpStatus: statusCode,
            errorMessage: message,
          })
          summary.failed += 1
        }
      }
    }

    return summary
  },
}
