import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  birthdayRewardGrants,
  campaigns,
  customerNotifications,
  storeSettings,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  mapBirthdayConfigFromSettings,
  mapBirthdayGrantToDto,
  mapCampaignToDto,
  mapNotificationToDto,
  parseLocalDateTimeToDate,
} from "@/server/mappers"
import { campaignsService } from "@/server/services/campaigns.service"

const createCampaignBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(5).max(2000),
  category: z.enum([
    "new_collections",
    "festival_offers",
    "birthday_rewards",
    "loyalty_updates",
    "special_invitations",
    "general_announcements",
  ]),
  audience: z.enum([
    "all",
    "new",
    "regular",
    "vip",
    "inactive",
    "nearing_reward",
    "available_vouchers",
    "upcoming_birthdays",
  ]),
  deliveryChannel: z
    .enum(["in_app", "in_app_email_future", "in_app_whatsapp_future"])
    .default("in_app"),
  schedule: z.object({
    startDateTime: z.string().min(10),
    endDateTime: z.string().min(10),
  }),
  status: z.enum(["draft", "scheduled", "active"]),
  bannerPreset: z.string().trim().min(1).max(40).default("winter-handloom"),
  customBannerDataUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Campaign banner must be a cloud object storage URL (base64 data URLs are not permitted)."
    )
    .optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const businessId = guard.context.business.id
    const [campaignRows, settingsRow, grantRows, notifRows] = await Promise.all([
      db.query.campaigns.findMany({
        where: eq(campaigns.businessId, businessId),
        with: { audiences: true },
        orderBy: [desc(campaigns.createdAt)],
      }),
      db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.businessId, businessId))
        .limit(1),
      db.query.birthdayRewardGrants.findMany({
        where: eq(birthdayRewardGrants.businessId, businessId),
        with: {
          customer: true,
          membership: true,
        },
        orderBy: [desc(birthdayRewardGrants.grantedAt)],
      }),
      db
        .select()
        .from(customerNotifications)
        .where(eq(customerNotifications.businessId, businessId))
        .orderBy(desc(customerNotifications.createdAt))
        .limit(300),
    ])

    return NextResponse.json({
      campaigns: campaignRows.map((c) =>
        mapCampaignToDto({ campaign: c, audiences: c.audiences })
      ),
      birthdayConfig: mapBirthdayConfigFromSettings(settingsRow[0]),
      birthdayGrants: grantRows.map((g) =>
        mapBirthdayGrantToDto({
          grant: g,
          customerName: g.customer?.fullName ?? "MANHAR Member",
          membershipCode: g.membership?.membershipCode ?? "VST-0000",
        })
      ),
      notifications: notifRows.map(mapNotificationToDto),
    })
  } catch (error) {
    console.error("[GET /api/admin/campaigns] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load campaigns from database." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `create-campaign:${guard.context.user.id}`,
    limit: 25,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createCampaignBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid campaign payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const startsAt = parseLocalDateTimeToDate(input.schedule.startDateTime)
    const endsAt = parseLocalDateTimeToDate(input.schedule.endDateTime)
    if (endsAt.getTime() <= startsAt.getTime()) {
      return NextResponse.json(
        { error: "Campaign end date must be after the start date." },
        { status: 400 }
      )
    }

    const db = getDb()
    const [created] = await db
      .insert(campaigns)
      .values({
        businessId: guard.context.business.id,
        name: input.name,
        title: input.title,
        message: input.message,
        category: input.category,
        audienceType: input.audience,
        deliveryChannel: input.deliveryChannel,
        status: input.status,
        bannerPreset: input.bannerPreset,
        bannerUrl: input.customBannerDataUrl || null,
        startsAt,
        endsAt,
        createdByUserId: guard.context.user.id,
        createdByNameSnapshot: guard.context.user.name,
      })
      .returning()

    const dispatch = await campaignsService.syncAndDispatchCampaign({
      campaignId: created.id,
      dispatchNow: input.status === "active",
    })

    const hydrated = await db.query.campaigns.findFirst({
      where: eq(campaigns.id, created.id),
      with: { audiences: true },
    })

    return NextResponse.json(
      {
        campaign: hydrated
          ? mapCampaignToDto({
              campaign: hydrated,
              audiences: hydrated.audiences,
            })
          : mapCampaignToDto({ campaign: created, audiences: [] }),
        notificationsCreated: dispatch.notificationsCreated,
        skippedByPreferences: dispatch.skippedByPreferences,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/campaigns] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create campaign." },
      { status: 500 }
    )
  }
}
