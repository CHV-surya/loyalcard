import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { campaigns } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { mapCampaignToDto, parseLocalDateTimeToDate } from "@/server/mappers"
import { campaignsService } from "@/server/services/campaigns.service"

const patchCampaignSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  message: z.string().trim().min(5).max(2000).optional(),
  category: z
    .enum([
      "new_collections",
      "festival_offers",
      "birthday_rewards",
      "loyalty_updates",
      "special_invitations",
      "general_announcements",
    ])
    .optional(),
  audience: z
    .enum([
      "all",
      "new",
      "regular",
      "vip",
      "inactive",
      "nearing_reward",
      "available_vouchers",
      "upcoming_birthdays",
    ])
    .optional(),
  deliveryChannel: z
    .enum(["in_app", "in_app_email_future", "in_app_whatsapp_future"])
    .optional(),
  schedule: z
    .object({
      startDateTime: z.string().min(10),
      endDateTime: z.string().min(10),
    })
    .optional(),
  status: z
    .enum(["draft", "scheduled", "active", "paused", "completed", "cancelled"])
    .optional(),
  bannerPreset: z.string().trim().min(1).max(40).optional(),
  customBannerDataUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Campaign banner must be a cloud object storage URL."
    )
    .nullable()
    .optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const parsed = patchCampaignSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid campaign update payload.",
        },
        { status: 400 }
      )
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(campaigns)
      .where(
        and(
          eq(campaigns.id, id),
          eq(campaigns.businessId, guard.context.business.id)
        )
      )
      .limit(1)

    if (!existing) {
      return NextResponse.json(
        { error: "Campaign not found." },
        { status: 404 }
      )
    }

    const input = parsed.data
    const nextStart = input.schedule
      ? parseLocalDateTimeToDate(input.schedule.startDateTime)
      : existing.startsAt
    const nextEnd = input.schedule
      ? parseLocalDateTimeToDate(input.schedule.endDateTime)
      : existing.endsAt

    if (nextEnd.getTime() <= nextStart.getTime()) {
      return NextResponse.json(
        { error: "Campaign end date must be after the start date." },
        { status: 400 }
      )
    }

    await db
      .update(campaigns)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.message !== undefined ? { message: input.message } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.audience !== undefined
          ? { audienceType: input.audience }
          : {}),
        ...(input.deliveryChannel !== undefined
          ? { deliveryChannel: input.deliveryChannel }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.bannerPreset !== undefined
          ? { bannerPreset: input.bannerPreset }
          : {}),
        ...(input.customBannerDataUrl !== undefined
          ? { bannerUrl: input.customBannerDataUrl || null }
          : {}),
        startsAt: nextStart,
        endsAt: nextEnd,
        updatedAt: new Date(),
      })
      .where(eq(campaigns.id, id))

    const effectiveStatus = input.status ?? existing.status
    const dispatch = await campaignsService.syncAndDispatchCampaign({
      campaignId: id,
      dispatchNow: effectiveStatus === "active",
    })

    const hydrated = await db.query.campaigns.findFirst({
      where: eq(campaigns.id, id),
      with: { audiences: true },
    })

    return NextResponse.json({
      campaign: hydrated
        ? mapCampaignToDto({
            campaign: hydrated,
            audiences: hydrated.audiences,
          })
        : null,
      notificationsCreated: dispatch.notificationsCreated,
      skippedByPreferences: dispatch.skippedByPreferences,
    })
  } catch (error) {
    console.error("[PATCH /api/admin/campaigns/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update campaign." },
      { status: 500 }
    )
  }
}
