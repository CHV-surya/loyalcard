import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  membershipTierAssignments,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { tierLabelToCode } from "@/lib/membership-rules"
import { mapCustomerToDto } from "@/server/mappers"
import { membershipService } from "@/server/services/membership.service"

const assignMembershipSchema = z.object({
  tier: z.enum(["Silver", "Gold", "Platinum", "silver", "gold", "platinum"]),
  notes: z.string().trim().max(300).optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `assign-membership:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const parsed = assignMembershipSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Select a valid membership category (Silver, Gold, or Platinum).",
        },
        { status: 400 }
      )
    }

    const newTierCode = tierLabelToCode(parsed.data.tier)
    const result = await membershipService.assignCustomerTier({
      businessId: guard.context.business.id,
      customerId: id,
      newTier: newTierCode,
      assignedByUserId: guard.context.user.id,
      assignedByName:
        guard.context.user.name || `${guard.context.business.name} Admin`,
      notes: parsed.data.notes,
    })

    const db = getDb()
    const [stamps, vouchers, redemptions, assignments] = await Promise.all([
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, result.profile.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, result.profile.id)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, result.profile.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      db
        .select()
        .from(membershipTierAssignments)
        .where(eq(membershipTierAssignments.customerId, result.profile.id))
        .orderBy(desc(membershipTierAssignments.assignedAt)),
    ])

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile: result.profile,
        membership: result.membership,
        stamps,
        vouchers,
        redemptions,
        tierConfig: result.tierConfig,
        tierAssignments: assignments,
      }),
      tierConfig: result.tierConfig,
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "CUSTOMER_NOT_FOUND" || code === "MEMBERSHIP_NOT_FOUND") {
      return NextResponse.json(
        { error: "Customer membership record not found." },
        { status: 404 }
      )
    }
    console.error("[PATCH /api/admin/customers/[id]/membership] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update customer membership category." },
      { status: 500 }
    )
  }
}
