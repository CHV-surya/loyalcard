import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { upgradeRequestsService } from "@/server/services/upgrade-requests.service"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const data = await upgradeRequestsService.listAdminUpgradeRequests()
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/admin/upgrades] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load membership upgrade requests." },
      { status: 500 }
    )
  }
}
