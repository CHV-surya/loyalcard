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

    return NextResponse.json({
      authenticated: true,
      user: context.user,
      staffProfile: context.staffProfile,
      customerProfile: context.customerProfile,
    })
  } catch (error) {
    console.error("[GET /api/auth/session-profile] Failed:", error)
    return NextResponse.json(
      { error: "Unable to verify session." },
      { status: 500 }
    )
  }
}
