import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveSessionLocationScope } from "@/lib/business-scope"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { billingService } from "@/server/services/billing.service"

/**
 * GET /api/admin/billing/search?billNumber=...
 * Exact-match historical bill lookup for Store Admin & Staff.
 * Returns the original stored snapshot without recalculating historical values.
 */
export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `search-bill:${guard.context.user.id}`,
    limit: 120,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const url = new URL(request.url)
    const billNumber = (url.searchParams.get("billNumber") || "").trim()

    if (!billNumber) {
      return NextResponse.json(
        { error: "Please enter a Bill Number to search." },
        { status: 400 }
      )
    }

    if (billNumber.length > 64) {
      return NextResponse.json(
        { error: "Bill Number is too long." },
        { status: 400 }
      )
    }

    const { locationId } = resolveSessionLocationScope(
      guard.context,
      request.url
    )

    const bill = await billingService.searchBillByNumber(billNumber, {
      businessId: guard.context.business.id,
      locationId,
      overall: guard.context.isOverallOverview,
    })
    return NextResponse.json({
      found: Boolean(bill),
      bill,
    })
  } catch (error) {
    console.error("[GET /api/admin/billing/search] Failed:", error)
    return NextResponse.json(
      { error: "Unable to search bill records right now." },
      { status: 500 }
    )
  }
}
