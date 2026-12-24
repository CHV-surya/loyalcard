import { NextResponse } from "next/server"
import { getVerifiedServerSession } from "@/lib/server-auth"

export async function GET(request: Request) {
  const reqHeaders = request.headers
  try {
    const context = await getVerifiedServerSession(reqHeaders)
    if (!context) {
      return NextResponse.json(
        { authenticated: false, user: null },
        { status: 401 }
      )
    }

    return NextResponse.json(
      {
        authenticated: true,
        activeScope: context.activeScope,
        isOverallOverview: context.isOverallOverview,
        business: context.business,
        locations: context.locations,
        assignedLocation: context.assignedLocation,
        selectedLocation: context.selectedLocation,
        canSwitchBusiness: context.canSwitchBusiness,
        allowedBusinesses: context.allowedBusinesses,
        allowedScopes: context.allowedScopes,
        user: context.user,
        staffProfile: context.staffProfile,
        customerProfile: context.customerProfile,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[GET /api/auth/session-profile] Failed:", error)
    return NextResponse.json(
      { error: "Unable to verify session." },
      { status: 500 }
    )
  }
}
