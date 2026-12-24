import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveAuthorizedLocationFilter } from "@/lib/business-scope"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  reportsService,
  type ReportCsvDataset,
  type ReportDatePreset,
} from "@/server/services/reports.service"

const VALID_PRESETS = new Set<ReportDatePreset>([
  "7d",
  "30d",
  "90d",
  "all",
  "custom",
])
const VALID_DATASETS = new Set<ReportCsvDataset>([
  "summary",
  "customers",
  "stamps",
  "redemptions",
  "campaigns",
])

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `reports:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const url = new URL(request.url)
    const rawPreset = (url.searchParams.get("preset") || "30d") as ReportDatePreset
    const preset: ReportDatePreset = VALID_PRESETS.has(rawPreset)
      ? rawPreset
      : "30d"
    const from = url.searchParams.get("from") || undefined
    const to = url.searchParams.get("to") || undefined
    const format = url.searchParams.get("format") || "json"

    const { locationId } = resolveAuthorizedLocationFilter(
      guard.context.locations,
      request.url
    )

    if (format === "csv") {
      const rawDataset = (url.searchParams.get("dataset") ||
        "summary") as ReportCsvDataset
      const dataset: ReportCsvDataset = VALID_DATASETS.has(rawDataset)
        ? rawDataset
        : "summary"

      const { filename, csv } = await reportsService.generateCsv({
        businessId: guard.context.business.id,
        locationId,
        dataset,
        preset,
        from,
        to,
      })

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      })
    }

    const report = await reportsService.generateReport({
      businessId: guard.context.business.id,
      locationId,
      preset,
      from,
      to,
    })
    return NextResponse.json({ report })
  } catch (error) {
    console.error("[GET /api/admin/reports] Failed:", error)
    return NextResponse.json(
      { error: "Unable to generate store report from database." },
      { status: 500 }
    )
  }
}
