import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { pushNotificationService } from "@/server/services/push-notification.service"

export async function POST(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  const rate = await checkApiRateLimit({
    key: `push-self-test:${guard.context.user.id}`,
    limit: 5,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const report = await pushNotificationService.sendSelfTestPush(profile.id)
    if (!report.configured) {
      return NextResponse.json(
        {
          ok: false,
          error: "Web Push VAPID keys are not configured on the server yet.",
          report,
        },
        { status: 503 }
      )
    }
    if (report.skippedByPreference > 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Notifications are currently turned off in your profile preferences. Turn on Allow Notifications to send a test alert.",
          report,
        },
        { status: 400 }
      )
    }
    if (report.attempted === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "No active push devices registered for your account yet.",
          report,
        },
        { status: 400 }
      )
    }

    return NextResponse.json({ ok: report.sent > 0, report })
  } catch (error) {
    console.error("[POST /api/customer/push/test] Failed:", error)
    return NextResponse.json(
      { error: "Unable to send test push notification." },
      { status: 500 }
    )
  }
}
