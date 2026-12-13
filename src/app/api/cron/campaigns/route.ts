import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { isAdminRole } from "@/lib/rbac"
import { campaignsService } from "@/server/services/campaigns.service"

function isValidCronSecret(request: Request): boolean {
  const configured = process.env.CRON_SECRET?.trim()
  if (!configured || configured.length < 16) return false
  const authHeader = request.headers.get("authorization") || ""
  if (!authHeader.startsWith("Bearer ")) return false
  const provided = authHeader.slice(7).trim()
  if (provided.length !== configured.length) return false
  return crypto.timingSafeEqual(
    Buffer.from(provided, "utf8"),
    Buffer.from(configured, "utf8")
  )
}

async function handleCronExecution(request: Request) {
  let triggerType: "cron" | "manual" = "cron"

  if (isValidCronSecret(request)) {
    triggerType = "cron"
  } else {
    const session = await getVerifiedServerSession(request.headers)
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized: valid CRON_SECRET or Admin session required." },
        { status: 401 }
      )
    }
    if (!isAdminRole(session.user.role)) {
      return NextResponse.json(
        { error: "Forbidden: Store Administrator permissions required." },
        { status: 403 }
      )
    }
    triggerType = "manual"
  }

  try {
    const summary = await campaignsService.executeScheduledCampaigns(triggerType)
    return NextResponse.json({
      ok: true,
      triggerType,
      summary,
    })
  } catch (error) {
    console.error("[/api/cron/campaigns] Execution failed:", error)
    return NextResponse.json(
      { ok: false, error: "Scheduled campaign execution failed." },
      { status: 500 }
    )
  }
}

/**
 * Vercel Cron triggers GET /api/cron/campaigns with `Authorization: Bearer <CRON_SECRET>`.
 * Store Admins may also invoke POST /api/cron/campaigns manually.
 */
export async function GET(request: Request) {
  return handleCronExecution(request)
}

export async function POST(request: Request) {
  return handleCronExecution(request)
}
