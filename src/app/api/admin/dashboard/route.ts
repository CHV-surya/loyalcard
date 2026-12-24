import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveSessionLocationScope } from "@/lib/business-scope"
import { dashboardService } from "@/server/services/dashboard.service"
import type { DateRangePreset } from "@/types/dashboard"

const VALID_PRESETS = new Set<DateRangePreset>([
  "today",
  "7d",
  "30d",
  "90d",
  "custom",
])

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const url = new URL(request.url)
    const rawPreset = (url.searchParams.get("preset") || "30d") as DateRangePreset
    const preset: DateRangePreset = VALID_PRESETS.has(rawPreset)
      ? rawPreset
      : "30d"
    const from = url.searchParams.get("from") || undefined
    const to = url.searchParams.get("to") || undefined
    const { locationId } = resolveSessionLocationScope(
      guard.context,
      request.url
    )

    const dataset = await dashboardService.getLiveDashboardData(
      preset,
      from && to ? { from, to } : undefined,
      {
        businessId: guard.context.business.id,
        locationId,
        overall: guard.context.isOverallOverview,
      }
    )

    return NextResponse.json({ dataset })
  } catch (error) {
    console.error("[GET /api/admin/dashboard] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store analytics from database." },
      { status: 500 }
    )
  }
}
