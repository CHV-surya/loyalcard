import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  RegistrationApprovalError,
  registrationApprovalService,
  type RegistrationApprovalErrorCode,
} from "@/server/services/registration-approval.service"

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  manualBillNumber: z.string().trim().max(64).optional(),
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
      businessId: guard.context.business.id,
      customerId: id,
      decision: parsed.data.decision,
      manualBillNumber: parsed.data.manualBillNumber,
      adminUserId: guard.context.user.id,
      adminName:
        guard.context.user.name || `${guard.context.business.name} Admin`,
      rejectionReason: parsed.data.rejectionReason,
    })

    return NextResponse.json({ ok: true, registration: updated })
  } catch (error) {
    if (error instanceof RegistrationApprovalError) {
      const statusMap: Record<RegistrationApprovalErrorCode, number> = {
        CUSTOMER_NOT_FOUND: 404,
        ALREADY_REVIEWED: 409,
        MISSING_MEMBERSHIP: 400,
        INVALID_BILL_NUMBER: 400,
        BILL_NOT_FOUND: 404,
        BILL_ALREADY_LINKED: 409,
        BILL_NOT_ELIGIBLE: 400,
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
