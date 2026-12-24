import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  UpgradeRequestError,
  upgradeRequestsService,
} from "@/server/services/upgrade-requests.service"

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reviewNote: z.string().trim().max(300).optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `admin-upgrade-review:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const parsed = reviewSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Specify decision: 'approve' or 'reject'." },
        { status: 400 }
      )
    }

    const updated = await upgradeRequestsService.reviewUpgradeRequestAtomic({
      businessId: guard.context.business.id,
      requestId: id,
      decision: parsed.data.decision,
      adminUserId: guard.context.user.id,
      adminName:
        guard.context.user.name || `${guard.context.business.name} Admin`,
      reviewNote: parsed.data.reviewNote,
    })

    return NextResponse.json({ ok: true, request: updated })
  } catch (error) {
    if (error instanceof UpgradeRequestError) {
      const statusMap: Record<UpgradeRequestError["code"], number> = {
        CUSTOMER_NOT_FOUND: 404,
        MEMBERSHIP_INACTIVE: 400,
        INSUFFICIENT_BADGES_FOR_UPGRADE: 403,
        INVALID_UPGRADE_TIER: 400,
        DUPLICATE_PENDING_REQUEST: 409,
        REQUEST_NOT_FOUND: 404,
        ALREADY_REVIEWED: 409,
      }
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: statusMap[error.code] ?? 400 }
      )
    }
    console.error("[PATCH /api/admin/upgrades/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to process upgrade request." },
      { status: 500 }
    )
  }
}
