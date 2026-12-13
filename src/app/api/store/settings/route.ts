import { NextResponse } from "next/server"
import { z } from "zod"
import { storeRepository } from "@/server/repositories/store.repository"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"

const updateStoreSettingsSchema = z.object({
  storeTitle: z.string().trim().min(2).max(160).optional(),
  location: z.string().trim().min(2).max(255).optional(),
  hours: z.string().trim().min(2).max(160).optional(),
  supportPhone: z.string().trim().min(6).max(40).optional(),
  supportEmail: z.string().trim().email().max(160).optional(),
  stampsPerPurchase: z.number().int().min(1).max(4).optional(),
  stampsPerCard: z.number().int().min(2).max(20).optional(),
  completionRewardTitle: z.string().trim().min(2).max(160).optional(),
  duplicateStampCooldownSeconds: z.number().int().min(0).max(600).optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "staff", "customer"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    let settings = await storeRepository.getSettings()
    if (!settings) {
      settings = await storeRepository.upsertSettings({
        storeKey: "vastra_flagship",
      })
    }

    return NextResponse.json({
      settings: {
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
        birthdayCampaignEnabled: settings.birthdayCampaignEnabled,
        birthdayTitle: settings.birthdayTitle,
        birthdayMessage: settings.birthdayMessage,
        birthdayRewardHighlight: settings.birthdayRewardHighlight,
        birthdayGrantBonusStamp: settings.birthdayGrantBonusStamp,
        birthdayLookaheadDays: settings.birthdayLookaheadDays,
      },
    })
  } catch (error) {
    console.error("[GET /api/store/settings] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store configuration from database." },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `store-settings:${guard.context.user.id}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = updateStoreSettingsSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid store settings payload.",
        },
        { status: 400 }
      )
    }

    const updated = await storeRepository.upsertSettings({
      ...parsed.data,
      storeKey: "vastra_flagship",
      updatedByUserId: guard.context.user.id,
    })

    return NextResponse.json({
      settings: {
        storeName: updated.storeName,
        tagline: updated.tagline,
        storeTitle: updated.storeTitle,
        location: updated.location,
        hours: updated.hours,
        supportPhone: updated.supportPhone,
        supportEmail: updated.supportEmail,
        stampsPerPurchase: updated.stampsPerPurchase,
        stampsPerCard: updated.stampsPerCard,
        completionRewardTitle: updated.completionRewardTitle,
        duplicateStampCooldownSeconds: updated.duplicateStampCooldownSeconds,
      },
    })
  } catch (error) {
    console.error("[PATCH /api/store/settings] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update store settings." },
      { status: 500 }
    )
  }
}
