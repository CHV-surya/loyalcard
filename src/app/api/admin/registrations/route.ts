import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveAuthorizedLocationFilter } from "@/lib/business-scope"
import { registrationApprovalService } from "@/server/services/registration-approval.service"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { locationId } = resolveAuthorizedLocationFilter(
      guard.context.locations,
      request.url
    )
    const data = await registrationApprovalService.listAdminRegistrations({
      businessId: guard.context.business.id,
      locationId,
    })
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/admin/registrations] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load customer registration requests." },
      { status: 500 }
    )
  }
}
