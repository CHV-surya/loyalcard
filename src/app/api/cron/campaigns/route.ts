import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { isAdminRole } from "@/lib/rbac"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"
import { campaignsService } from "@/server/services/campaigns.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"

const FORBIDDEN_QUERY_SECRET_KEYS = [
  "secret",
  "token",
  "cron_secret",
  "cronsecret",
  "key",
  "api_key",
  "apikey",
]

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
}

function hasSecretInQueryString(request: Request): boolean {
  try {
    const url = new URL(request.url)
    for (const key of FORBIDDEN_QUERY_SECRET_KEYS) {
      if (url.searchParams.has(key)) return true
    }
  } catch {
    // Ignore malformed URL parsing; auth checks still run
  }
  return false
}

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
  if (hasSecretInQueryString(request)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Do not pass secrets in URL query parameters. Send `Authorization: Bearer <CRON_SECRET>` in the request header.",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  let triggerType: "cron" | "manual" = "cron"

  if (isValidCronSecret(request)) {
    triggerType = "cron"
  } else {
    const ip = getClientIp(request)
    const unauthLimit = await checkApiRateLimit({
      key: `cron:campaigns:auth:${ip}`,
      limit: 20,
      windowMs: 5 * 60 * 1000,
    })
    if (!unauthLimit.ok) {
      return unauthLimit.response
    }

    const session = await getVerifiedServerSession(request.headers)
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized: valid CRON_SECRET or Admin session required." },
        { status: 401, headers: NO_STORE_HEADERS }
      )
    }
    if (!isAdminRole(session.user.role)) {
      return NextResponse.json(
        { error: "Forbidden: Store Administrator permissions required." },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }
    triggerType = "manual"
  }

  try {
    const [summary, inactivitySweep] = await Promise.all([
      campaignsService.executeScheduledCampaigns(triggerType),
      membershipInactivityService.sweepInactiveMemberships(),
    ])
    return NextResponse.json(
      {
        ok: true,
        triggerType,
        skipped: summary.skipped,
        summary,
        inactivitySweep,
      },
      { headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    console.error("[/api/cron/campaigns] Execution failed:", error)
    return NextResponse.json(
      { ok: false, error: "Scheduled campaign execution failed." },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}

/**
 * Triggered every 5 minutes by an external scheduler (e.g. cron-job.org) using
 * `Authorization: Bearer <CRON_SECRET>` (compatible with Vercel Hobby deployments).
 * Store Admins may also invoke POST /api/cron/campaigns manually from the Admin UI.
 */
export async function GET(request: Request) {
  return handleCronExecution(request)
}

export async function POST(request: Request) {
  return handleCronExecution(request)
}
