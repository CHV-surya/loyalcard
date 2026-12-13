import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { isEmailDeliveryConfigured } from "@/lib/email"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"

const requestResetSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rate = await checkApiRateLimit({
    key: `password-reset:${ip}`,
    limit: 5,
    windowMs: 300_000,
  })
  if (!rate.ok) return rate.response

  // Never pretend password reset emails were sent when no email provider is configured.
  if (!isEmailDeliveryConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Password reset email delivery is not configured yet. Configure RESEND_API_KEY and EMAIL_FROM in your deployment environment, or ask a MANHAR Store Administrator for assistance.",
      },
      { status: 503 }
    )
  }

  try {
    const body = await request.json().catch(() => null)
    const parsed = requestResetSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Please enter a valid email.",
        },
        { status: 400 }
      )
    }

    const origin = new URL(request.url).origin
    await auth.api.requestPasswordReset({
      body: {
        email: parsed.data.email.toLowerCase(),
        redirectTo: `${origin}/reset-password`,
      },
      headers: request.headers,
    })

    // Generic response to avoid disclosing whether an email exists
    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email address, a password reset link has been sent.",
    })
  } catch (error) {
    console.error("[POST /api/auth/password-reset/request] Failed:", error)
    return NextResponse.json(
      { error: "Unable to send password reset instructions right now." },
      { status: 500 }
    )
  }
}
