import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  RegistrationApprovalError,
  registrationApprovalService,
  type RegistrationApprovalErrorCode,
} from "@/server/services/registration-approval.service"

/**
 * GET /api/admin/registrations/validate-bill?billNumber=...&customerId=...
 * Admin-only validation endpoint for linking an existing first-purchase bill
 * during pending customer registration approval.
 */
export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `admin-reg-validate-bill:${guard.context.user.id}`,
    limit: 120,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const url = new URL(request.url)
    const billNumber = (url.searchParams.get("billNumber") || "").trim()
    const customerId =
      (url.searchParams.get("customerId") || "").trim() || undefined

    const { preview } =
      await registrationApprovalService.validateFirstPurchaseBill({
        billNumber,
        customerId,
      })

    return NextResponse.json(
      { ok: true, valid: true, bill: preview },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    if (error instanceof RegistrationApprovalError) {
      const statusMap: Record<RegistrationApprovalErrorCode, number> = {
        INVALID_BILL_NUMBER: 400,
        BILL_NOT_FOUND: 404,
        BILL_ALREADY_LINKED: 409,
        BILL_NOT_ELIGIBLE: 400,
        CUSTOMER_NOT_FOUND: 404,
        ALREADY_REVIEWED: 409,
        MISSING_MEMBERSHIP: 400,
      }
      return NextResponse.json(
        {
          ok: false,
          valid: false,
          code: error.code,
          error: error.message,
        },
        {
          status: statusMap[error.code] ?? 400,
          headers: { "Cache-Control": "no-store, max-age=0" },
        }
      )
    }

    console.error("[GET /api/admin/registrations/validate-bill] Failed:", error)
    return NextResponse.json(
      { ok: false, valid: false, error: "Unable to validate bill number." },
      { status: 500 }
    )
  }
}
