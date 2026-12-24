import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveAuthorizedLocationFilter } from "@/lib/business-scope"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  mapRedemptionToDto,
  mapRewardDefinitionToDto,
  mapVoucherToDto,
  uiRewardCategoryToDb,
} from "@/server/mappers"
import { loyaltyTransactionService } from "@/server/services/loyalty-transaction.service"

const rewardBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().min(2).max(180),
  description: z.string().trim().min(4).max(1000),
  category: z.enum([
    "Signature Apparel",
    "Atelier Voucher",
    "Bespoke Service",
    "VIP Preview",
  ]),
  requiredStamps: z.number().int().min(1).max(30),
  validityDays: z.number().int().min(1).max(365),
  availability: z.enum(["always", "limited", "seasonal"]),
  resetsLoyaltyCycle: z.boolean(),
  status: z.enum(["active", "inactive"]),
  imagePreset: z.string().trim().min(1).max(40),
  customImageDataUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Reward image must be a cloud object storage URL (base64 data URLs are not permitted)."
    )
    .optional(),
  terms: z.array(z.string().trim().min(1).max(240)).default([]),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const businessId = guard.context.business.id
    const { locationId } = resolveAuthorizedLocationFilter(
      guard.context.locations,
      request.url
    )
    const [defs, vouchers, redemptions] = await Promise.all([
      db
        .select()
        .from(rewardDefinitions)
        .where(eq(rewardDefinitions.businessId, businessId))
        .orderBy(desc(rewardDefinitions.createdAt)),
      db.query.rewardVouchers.findMany({
        where: and(
          eq(rewardVouchers.businessId, businessId),
          locationId ? eq(rewardVouchers.locationId, locationId) : undefined
        ),
        with: {
          customer: true,
          membership: true,
          redemption: true,
        },
        orderBy: [desc(rewardVouchers.createdAt)],
      }),
      db
        .select()
        .from(rewardRedemptions)
        .where(
          and(
            eq(rewardRedemptions.businessId, businessId),
            locationId ? eq(rewardRedemptions.locationId, locationId) : undefined
          )
        )
        .orderBy(desc(rewardRedemptions.redeemedAt))
        .limit(200),
    ])

    return NextResponse.json({
      definitions: defs.map(mapRewardDefinitionToDto),
      vouchers: vouchers.map((v) =>
        mapVoucherToDto({
          voucher: v,
          customerName: v.customer?.fullName ?? "MANHAR Member",
          membershipCode: v.membership?.membershipCode ?? "VST-0000",
          redemption: v.redemption,
        })
      ),
      redemptions: redemptions.map(mapRedemptionToDto),
    })
  } catch (error) {
    console.error("[GET /api/admin/rewards] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load rewards data from database." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `create-reward:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = rewardBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid reward definition payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const slugBase = input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50)
    const slug = `rew-${slugBase || "reward"}-${Date.now().toString(36)}`

    const db = getDb()
    const [created] = await db
      .insert(rewardDefinitions)
      .values({
        businessId: guard.context.business.id,
        slug,
        name: input.name,
        subtitle: input.subtitle,
        description: input.description,
        category: uiRewardCategoryToDb(input.category),
        requiredStamps: input.requiredStamps,
        validityDays: input.validityDays,
        availability: input.availability,
        resetsLoyaltyCycle: input.resetsLoyaltyCycle,
        status: input.status,
        imagePreset: input.imagePreset,
        imageUrl: input.customImageDataUrl || null,
        terms: input.terms,
        createdByUserId: guard.context.user.id,
      })
      .returning()

    let mintedCount = 0
    if (created.status === "active") {
      mintedCount =
        await loyaltyTransactionService.evaluateActiveRewardForAllPatrons(
          created.id
        )
    }

    return NextResponse.json(
      {
        reward: mapRewardDefinitionToDto(created),
        mintedVouchersCount: mintedCount,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/rewards] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create reward definition." },
      { status: 500 }
    )
  }
}
