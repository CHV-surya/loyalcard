import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { resolveBusinessByCode } from "@/lib/business-scope"
import { storeSettingsService } from "@/server/services/store-settings.service"

/**
 * Public read-only endpoint exposing non-sensitive persisted store configuration
 * (`store_settings`). Automatically resolves the authenticated session's business
 * or an explicit `?business=ATTACH|MANHAR` query parameter.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const explicitBiz = url.searchParams.get("business")

    let businessId: string
    if (explicitBiz) {
      const resolved = await resolveBusinessByCode(explicitBiz)
      businessId = resolved.business.id
    } else {
      const session = await getVerifiedServerSession(request.headers)
      businessId =
        session?.business.id ?? (await resolveBusinessByCode("MANHAR")).business.id
    }

    const storeInfo = await storeSettingsService.getPublicStoreInfo(
      undefined,
      businessId
    )
    return NextResponse.json(
      { storeInfo },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    unstable_rethrow(error)
    console.error("[GET /api/store/public-info] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store information." },
      { status: 500 }
    )
  }
}
