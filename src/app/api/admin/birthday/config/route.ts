import { NextResponse } from "next/server"
import { z } from "zod"
import { storeRepository } from "@/server/repositories/store.repository"
import { storeSettingsService } from "@/server/services/store-settings.service"
import { requireApiRoles } from "@/lib/server-auth"
import { mapBirthdayConfigFromSettings } from "@/server/mappers"

const birthdayConfigSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(5).max(1000),
  rewardHighlight: z.string().trim().min(2).max(200),
  grantBonusStamp: z.boolean(),
  daysAheadWindow: z.number().int().min(1).max(180),
})

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = birthdayConfigSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid birthday settings.",
        },
        { status: 400 }
      )
    }

    const updated = await storeRepository.upsertSettings({
      businessId: guard.context.business.id,
      storeKey: guard.context.business.storeKey,
      birthdayCampaignEnabled: parsed.data.enabled,
      birthdayTitle: parsed.data.title,
      birthdayMessage: parsed.data.message,
      birthdayRewardHighlight: parsed.data.rewardHighlight,
      birthdayGrantBonusStamp: parsed.data.grantBonusStamp,
      birthdayLookaheadDays: parsed.data.daysAheadWindow,
      updatedByUserId: guard.context.user.id,
    })

    storeSettingsService.invalidateCache(guard.context.business.id)

    return NextResponse.json({
      birthdayConfig: mapBirthdayConfigFromSettings(updated),
    })
  } catch (error) {
    console.error("[PATCH /api/admin/birthday/config] Failed:", error)
    return NextResponse.json(
      { error: "Unable to save birthday campaign configuration." },
      { status: 500 }
    )
  }
}
