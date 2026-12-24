import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveAuthorizedLocationFilter } from "@/lib/business-scope"
import { upgradeRequestsService } from "@/server/services/upgrade-requests.service"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { locationId } = resolveAuthorizedLocationFilter(
      guard.context.locations,
      request.url
    )
    const data = await upgradeRequestsService.listAdminUpgradeRequests({
      businessId: guard.context.business.id,
      locationId,
    })
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/admin/upgrades] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load membership upgrade requests." },
      { status: 500 }
    )
  }
}
