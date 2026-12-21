import { NextResponse } from "next/server"
import { storeSettingsService } from "@/server/services/store-settings.service"

/**
 * Public read-only endpoint exposing non-sensitive persisted store configuration
 * (`store_settings`) so unauthenticated and authenticated screens always render
 * the latest store title, hours, address, concierge contact, and card summary.
 */
export async function GET() {
  try {
    const storeInfo = await storeSettingsService.getPublicStoreInfo()
    return NextResponse.json(
      { storeInfo },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[GET /api/store/public-info] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store information." },
      { status: 500 }
    )
  }
}
