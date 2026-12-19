import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  RegistrationApprovalError,
  registrationApprovalService,
} from "@/server/services/registration-approval.service"

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  rejectionReason: z.string().trim().max(300).optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `admin-registration-review:${guard.context.user.id}`,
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

    const updated = await registrationApprovalService.reviewRegistrationAtomic({
      customerId: id,
      decision: parsed.data.decision,
      adminUserId: guard.context.user.id,
      adminName: guard.context.user.name || "MANHAR Admin",
      rejectionReason: parsed.data.rejectionReason,
    })

    return NextResponse.json({ ok: true, registration: updated })
  } catch (error) {
    if (error instanceof RegistrationApprovalError) {
      const statusMap: Record<RegistrationApprovalError["code"], number> = {
        CUSTOMER_NOT_FOUND: 404,
        ALREADY_REVIEWED: 409,
        MISSING_MEMBERSHIP: 400,
      }
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: statusMap[error.code] ?? 400 }
      )
    }
    console.error("[PATCH /api/admin/registrations/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to process registration request." },
      { status: 500 }
    )
  }
}
