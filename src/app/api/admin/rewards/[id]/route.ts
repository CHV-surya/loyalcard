import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { rewardDefinitions } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { mapRewardDefinitionToDto, uiRewardCategoryToDb } from "@/server/mappers"
import { loyaltyTransactionService } from "@/server/services/loyalty-transaction.service"

const patchRewardSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  subtitle: z.string().trim().min(2).max(180).optional(),
  description: z.string().trim().min(4).max(1000).optional(),
  category: z
    .enum([
      "Signature Apparel",
      "Atelier Voucher",
      "Bespoke Service",
      "VIP Preview",
    ])
    .optional(),
  requiredStamps: z.number().int().min(1).max(30).optional(),
  validityDays: z.number().int().min(1).max(365).optional(),
  availability: z.enum(["always", "limited", "seasonal"]).optional(),
  resetsLoyaltyCycle: z.boolean().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  imagePreset: z.string().trim().min(1).max(40).optional(),
  customImageDataUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Reward image must be a cloud object storage URL."
    )
    .nullable()
    .optional(),
  terms: z.array(z.string().trim().min(1).max(240)).optional(),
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
    const parsed = patchRewardSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid reward update payload.",
        },
        { status: 400 }
      )
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(rewardDefinitions)
      .where(
        and(
          eq(rewardDefinitions.id, id),
          eq(rewardDefinitions.businessId, guard.context.business.id)
        )
      )
      .limit(1)

    if (!existing) {
      return NextResponse.json(
        { error: "Reward definition not found." },
        { status: 404 }
      )
    }

    const updates = parsed.data
    // Updating reward_definitions never mutates historical reward_vouchers or reward_redemptions snapshots.
    const [updated] = await db
      .update(rewardDefinitions)
      .set({
        ...(updates.name !== undefined ? { name: updates.name } : {}),
        ...(updates.subtitle !== undefined ? { subtitle: updates.subtitle } : {}),
        ...(updates.description !== undefined
          ? { description: updates.description }
          : {}),
        ...(updates.category !== undefined
          ? { category: uiRewardCategoryToDb(updates.category) }
          : {}),
        ...(updates.requiredStamps !== undefined
          ? { requiredStamps: updates.requiredStamps }
          : {}),
        ...(updates.validityDays !== undefined
          ? { validityDays: updates.validityDays }
          : {}),
        ...(updates.availability !== undefined
          ? { availability: updates.availability }
          : {}),
        ...(updates.resetsLoyaltyCycle !== undefined
          ? { resetsLoyaltyCycle: updates.resetsLoyaltyCycle }
          : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.imagePreset !== undefined
          ? { imagePreset: updates.imagePreset }
          : {}),
        ...(updates.customImageDataUrl !== undefined
          ? { imageUrl: updates.customImageDataUrl || null }
          : {}),
        ...(updates.terms !== undefined ? { terms: updates.terms } : {}),
        updatedAt: new Date(),
      })
      .where(eq(rewardDefinitions.id, id))
      .returning()

    if (updated.status === "active" && existing.status !== "active") {
      await loyaltyTransactionService.evaluateActiveRewardForAllPatrons(
        updated.id
      )
    }

    return NextResponse.json({
      reward: mapRewardDefinitionToDto(updated),
    })
  } catch (error) {
    console.error("[PATCH /api/admin/rewards/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update reward definition." },
      { status: 500 }
    )
  }
}
