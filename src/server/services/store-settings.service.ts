import "server-only"

import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { storeSettings } from "@/db/schema"
import {
  DEFAULT_MANHAR_DISCOUNT_PERCENT,
  DEFAULT_STORE_TIMEZONE,
} from "@/lib/manhar-benefits"
import {
  DEFAULT_PUBLIC_STORE_INFO,
  type PublicStoreInfoDto,
  type StoreSettingsDto,
} from "@/types/store-settings"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx = DbInstance | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

const STORE_KEY = "vastra_flagship"

export function mapStoreSettingsRowToDto(
  row: typeof storeSettings.$inferSelect
): StoreSettingsDto {
  const stampsPerPurchase = Math.min(
    4,
    Math.max(1, Number(row.stampsPerPurchase) || 1)
  )
  const stampsPerCard = Math.min(
    20,
    Math.max(2, Number(row.stampsPerCard) || 8)
  )
  const duplicateStampCooldownSeconds = Math.min(
    600,
    Math.max(0, Number(row.duplicateStampCooldownSeconds ?? 45))
  )

  return {
    storeName: row.storeName || DEFAULT_PUBLIC_STORE_INFO.storeName,
    tagline: row.tagline || DEFAULT_PUBLIC_STORE_INFO.tagline,
    storeTitle: row.storeTitle || DEFAULT_PUBLIC_STORE_INFO.storeTitle,
    location: row.location || DEFAULT_PUBLIC_STORE_INFO.location,
    hours: row.hours || DEFAULT_PUBLIC_STORE_INFO.hours,
    supportPhone: row.supportPhone || DEFAULT_PUBLIC_STORE_INFO.supportPhone,
    supportEmail: row.supportEmail || DEFAULT_PUBLIC_STORE_INFO.supportEmail,
    stampsPerPurchase,
    stampsPerCard,
    completionRewardTitle:
      row.completionRewardTitle ||
      DEFAULT_PUBLIC_STORE_INFO.completionRewardTitle,
    duplicateStampCooldownSeconds,
    birthdayCampaignEnabled: row.birthdayCampaignEnabled,
    birthdayTitle: row.birthdayTitle,
    birthdayMessage: row.birthdayMessage,
    birthdayRewardHighlight: row.birthdayRewardHighlight,
    birthdayGrantBonusStamp: row.birthdayGrantBonusStamp,
    birthdayLookaheadDays: row.birthdayLookaheadDays,
    manharDiscountPercent: Number(
      row.manharDiscountPercent ?? DEFAULT_MANHAR_DISCOUNT_PERCENT
    ),
    storeTimezone: row.storeTimezone || DEFAULT_STORE_TIMEZONE,
    birthdayBenefitMode:
      row.birthdayBenefitMode === "discount" ? "discount" : "capped_credit",
    phonepeQrImageUrl: row.phonepeQrImageUrl ?? "",
    adminWhatsappNumber: row.adminWhatsappNumber || row.supportPhone,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  }
}

export function toPublicStoreInfo(
  settings: StoreSettingsDto
): PublicStoreInfoDto {
  return {
    storeName: settings.storeName,
    tagline: settings.tagline,
    storeTitle: settings.storeTitle,
    location: settings.location,
    hours: settings.hours,
    supportPhone: settings.supportPhone,
    supportEmail: settings.supportEmail,
    stampsPerPurchase: settings.stampsPerPurchase,
    stampsPerCard: settings.stampsPerCard,
    completionRewardTitle: settings.completionRewardTitle,
    duplicateStampCooldownSeconds: settings.duplicateStampCooldownSeconds,
    updatedAt: settings.updatedAt,
  }
}

/**
 * Single authoritative server-side reader for persisted `store_settings`
 * in Neon PostgreSQL. Always fetches fresh DB state (no stale in-memory cache).
 */
export const storeSettingsService = {
  async getStoreSettings(dbOrTx?: DbOrTx): Promise<StoreSettingsDto> {
    const db = dbOrTx ?? getDb()
    const [existing] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeKey, STORE_KEY))
      .limit(1)

    if (existing) {
      return mapStoreSettingsRowToDto(existing)
    }

    const [created] = await db
      .insert(storeSettings)
      .values({ storeKey: STORE_KEY })
      .onConflictDoNothing({ target: storeSettings.storeKey })
      .returning()

    if (created) {
      return mapStoreSettingsRowToDto(created)
    }

    const [fallback] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.storeKey, STORE_KEY))
      .limit(1)

    if (fallback) {
      return mapStoreSettingsRowToDto(fallback)
    }

    return {
      ...DEFAULT_PUBLIC_STORE_INFO,
      duplicateStampCooldownSeconds: 45,
      birthdayCampaignEnabled: true,
      birthdayTitle: "Happy Birthday from MANHAR!",
      birthdayMessage:
        "Wishing you a joyful birthday month. Visit our store for your birthday privilege.",
      birthdayRewardHighlight: "Birthday Benefit",
      birthdayGrantBonusStamp: true,
      birthdayLookaheadDays: 35,
      manharDiscountPercent: DEFAULT_MANHAR_DISCOUNT_PERCENT,
      storeTimezone: DEFAULT_STORE_TIMEZONE,
      birthdayBenefitMode: "capped_credit",
      phonepeQrImageUrl: "",
      adminWhatsappNumber: DEFAULT_PUBLIC_STORE_INFO.supportPhone,
    }
  },

  async getPublicStoreInfo(dbOrTx?: DbOrTx): Promise<PublicStoreInfoDto> {
    const settings = await storeSettingsService.getStoreSettings(dbOrTx)
    return toPublicStoreInfo(settings)
  },

  mapRowToDto: mapStoreSettingsRowToDto,
}
