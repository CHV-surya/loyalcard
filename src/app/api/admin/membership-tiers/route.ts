import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { membershipService } from "@/server/services/membership.service"

const updateTierSchema = z
  .object({
    tierCode: z.enum(["silver", "gold", "platinum"]),
    membershipFeeInr: z.number().min(0).max(500_000),
    minQualifyingPurchaseInr: z.number().min(0).max(5_000_000),
    minNinthPurchaseInr: z.number().min(0).max(5_000_000).optional(),
    badgesRequired: z.number().int().min(1).max(30),
    rewardType: z.enum(["percentage_discount", "free_purchase_cap"]),
    rewardPercent: z.number().min(1).max(100).nullable().optional(),
    rewardMaxValueInr: z.number().min(1).max(500_000).nullable().optional(),
    rewardTitle: z.string().trim().min(2).max(160).optional(),
    rewardValidityDays: z.number().int().min(1).max(365).optional(),
  })
  .refine(
    (data) =>
      data.rewardType !== "percentage_discount" ||
      (typeof data.rewardPercent === "number" && data.rewardPercent > 0),
    {
      message: "Enter a reward discount percentage between 1% and 100%.",
      path: ["rewardPercent"],
    }
  )
  .refine(
    (data) =>
      data.rewardType !== "free_purchase_cap" ||
      (typeof data.rewardMaxValueInr === "number" &&
        data.rewardMaxValueInr > 0),
    {
      message: "Enter a maximum reward value in ₹ greater than 0.",
      path: ["rewardMaxValueInr"],
    }
  )

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const tiers = await membershipService.getAllTierConfigs(
      guard.context.business.id
    )
    return NextResponse.json({ tiers })
  } catch (error) {
    console.error("[GET /api/admin/membership-tiers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load membership tier configuration." },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `membership-tiers:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = updateTierSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Invalid membership tier configuration.",
        },
        { status: 400 }
      )
    }

    const updated = await membershipService.updateTierConfig({
      businessId: guard.context.business.id,
      tierCode: parsed.data.tierCode,
      membershipFeeInr: parsed.data.membershipFeeInr,
      minQualifyingPurchaseInr: parsed.data.minQualifyingPurchaseInr,
      minNinthPurchaseInr: parsed.data.minNinthPurchaseInr,
      badgesRequired: parsed.data.badgesRequired,
      rewardType: parsed.data.rewardType,
      rewardPercent:
        parsed.data.rewardType === "percentage_discount"
          ? (parsed.data.rewardPercent ?? 50)
          : null,
      rewardMaxValueInr:
        parsed.data.rewardType === "free_purchase_cap"
          ? (parsed.data.rewardMaxValueInr ?? 800)
          : null,
      rewardTitle: parsed.data.rewardTitle,
      rewardValidityDays: parsed.data.rewardValidityDays,
      updatedByUserId: guard.context.user.id,
    })

    const tiers = await membershipService.getAllTierConfigs(
      guard.context.business.id
    )
    return NextResponse.json({ tier: updated, tiers })
  } catch (error) {
    console.error("[PATCH /api/admin/membership-tiers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update membership tier configuration." },
      { status: 500 }
    )
  }
}
