import "server-only"

import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { storeSettings } from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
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
  const silverBirthdayBenefitInr = Math.max(
    0,
    Math.round(
      Number(
        row.silverBirthdayBenefitInr ??
          DEFAULT_PUBLIC_STORE_INFO.silverBirthdayBenefitInr
      )
    )
  )
  const goldBirthdayBenefitInr = Math.max(
    0,
    Math.round(
      Number(
        row.goldBirthdayBenefitInr ??
          DEFAULT_PUBLIC_STORE_INFO.goldBirthdayBenefitInr
      )
    )
  )
  const platinumBirthdayBenefitInr = Math.max(
    0,
    Math.round(
      Number(
        row.platinumBirthdayBenefitInr ??
          DEFAULT_PUBLIC_STORE_INFO.platinumBirthdayBenefitInr
      )
    )
  )

  const rawTagline = row.tagline || DEFAULT_PUBLIC_STORE_INFO.tagline
  const sanitizedTagline =
    row.businessId === ATTACH_BUSINESS_ID
      ? rawTagline.replace(/\s*loyalty\s*club\s*(admin)?/gi, "").trim() ||
        "ATTACH"
      : rawTagline

  return {
    storeName: row.storeName || DEFAULT_PUBLIC_STORE_INFO.storeName,
    tagline: sanitizedTagline,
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
    silverBirthdayBenefitInr,
    goldBirthdayBenefitInr,
    platinumBirthdayBenefitInr,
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
    silverBirthdayBenefitInr: settings.silverBirthdayBenefitInr,
    goldBirthdayBenefitInr: settings.goldBirthdayBenefitInr,
    platinumBirthdayBenefitInr: settings.platinumBirthdayBenefitInr,
    updatedAt: settings.updatedAt,
  }
}

export function getBirthdayBenefitAmountsMap(settings: {
  silverBirthdayBenefitInr?: number | null
  goldBirthdayBenefitInr?: number | null
  platinumBirthdayBenefitInr?: number | null
}) {
  return {
    silver: Math.max(
      0,
      Math.round(
        Number(
          settings.silverBirthdayBenefitInr ??
            DEFAULT_PUBLIC_STORE_INFO.silverBirthdayBenefitInr
        )
      )
    ),
    gold: Math.max(
      0,
      Math.round(
        Number(
          settings.goldBirthdayBenefitInr ??
            DEFAULT_PUBLIC_STORE_INFO.goldBirthdayBenefitInr
        )
      )
    ),
    platinum: Math.max(
      0,
      Math.round(
        Number(
          settings.platinumBirthdayBenefitInr ??
            DEFAULT_PUBLIC_STORE_INFO.platinumBirthdayBenefitInr
        )
      )
    ),
  }
}

const SETTINGS_CACHE_TTL_MS = 30_000
const storeSettingsCache = new Map<
  string,
  { value: StoreSettingsDto; expiresAt: number }
>()

/**
 * Single authoritative server-side reader for persisted `store_settings`
 * in Neon PostgreSQL with short-TTL caching invalidated immediately on writes.
 */
export const storeSettingsService = {
  invalidateCache(businessId?: string) {
    if (businessId) {
      storeSettingsCache.delete(businessId)
    } else {
      storeSettingsCache.clear()
    }
  },

  async getStoreSettings(
    dbOrTx?: DbOrTx,
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<StoreSettingsDto> {
    const targetBusinessId = businessId || MANHAR_BUSINESS_ID
    if (!dbOrTx) {
      const cached = storeSettingsCache.get(targetBusinessId)
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value
      }
    }

    const db = dbOrTx ?? getDb()
    const targetStoreKey =
      targetBusinessId === ATTACH_BUSINESS_ID
        ? "attach_flagship"
        : STORE_KEY

    const [existing] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.businessId, targetBusinessId))
      .limit(1)

    if (existing) {
      const dto = mapStoreSettingsRowToDto(existing)
      if (!dbOrTx) {
        storeSettingsCache.set(targetBusinessId, {
          value: dto,
          expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
        })
      }
      return dto
    }

    const [created] = await db
      .insert(storeSettings)
      .values({
        businessId: targetBusinessId,
        storeKey: targetStoreKey,
        ...(targetBusinessId === ATTACH_BUSINESS_ID
          ? {
              storeName: "ATTACH",
              tagline: "ATTACH",
              storeTitle: "ATTACH",
              location: "Vizag (Visakhapatnam) & Bobbili",
              supportEmail: "concierge@attachretail.in",
            }
          : {}),
      })
      .onConflictDoNothing({ target: storeSettings.businessId })
      .returning()

    if (created) {
      return mapStoreSettingsRowToDto(created)
    }

    const [fallback] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.businessId, targetBusinessId))
      .limit(1)

    if (fallback) {
      return mapStoreSettingsRowToDto(fallback)
    }

    return {
      ...DEFAULT_PUBLIC_STORE_INFO,
      duplicateStampCooldownSeconds: 45,
      birthdayCampaignEnabled: true,
      birthdayTitle:
        targetBusinessId === ATTACH_BUSINESS_ID
          ? "Happy Birthday from ATTACH!"
          : "Happy Birthday from MANHAR!",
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

  async getPublicStoreInfo(
    dbOrTx?: DbOrTx,
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<PublicStoreInfoDto> {
    const settings = await storeSettingsService.getStoreSettings(
      dbOrTx,
      businessId
    )
    return toPublicStoreInfo(settings)
  },

  mapRowToDto: mapStoreSettingsRowToDto,
}
