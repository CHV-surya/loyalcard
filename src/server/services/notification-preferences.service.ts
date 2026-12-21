import "server-only"

import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { notificationPreferences } from "@/db/schema"

export type NotificationPreferenceRow =
  typeof notificationPreferences.$inferSelect

/**
 * Authoritative server-side check for whether a customer allows optional
 * notifications across all supported categories and channels (campaigns,
 * Instagram updates, birthday alerts, loyalty updates, and Web Push).
 *
 * Defaults to `true` when no row exists yet (standard default for new customers).
 */
export function isCustomerNotificationsEnabled(
  row: NotificationPreferenceRow | null | undefined
): boolean {
  if (!row) return true
  return row.notificationsEnabled !== false
}

/**
 * Persists the single global customer notification preference in Neon PostgreSQL
 * and synchronizes legacy per-category/push columns so no code path can drift.
 */
export async function setCustomerNotificationsEnabled(
  customerId: string,
  enabled: boolean
): Promise<NotificationPreferenceRow> {
  const db = getDb()
  const now = new Date()

  const [saved] = await db
    .insert(notificationPreferences)
    .values({
      customerId,
      notificationsEnabled: enabled,
      newCollections: enabled,
      storeAnnouncements: enabled,
      birthdayGifts: enabled,
      loyaltyUpdates: enabled,
      specialInvitations: enabled,
      proximityOffers: false,
      pushEnabled: enabled,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: notificationPreferences.customerId,
      set: {
        notificationsEnabled: enabled,
        newCollections: enabled,
        storeAnnouncements: enabled,
        birthdayGifts: enabled,
        loyaltyUpdates: enabled,
        specialInvitations: enabled,
        proximityOffers: false,
        pushEnabled: enabled,
        updatedAt: now,
      },
    })
    .returning()

  return saved
}

export async function getCustomerNotificationPreferenceRow(
  customerId: string
): Promise<NotificationPreferenceRow | null> {
  const db = getDb()
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.customerId, customerId))
    .limit(1)
  return row ?? null
}
