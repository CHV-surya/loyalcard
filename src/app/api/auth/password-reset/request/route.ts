import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import { users } from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import { isEmailDeliveryConfigured } from "@/lib/email"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"

const requestResetSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
})

export async function POST(request: Request) {
  const ip = getClientIp(request)
  const rate = await checkApiRateLimit({
    key: `password-reset:${ip}`,
    limit: 5,
    windowMs: 300_000,
  })
  if (!rate.ok) return rate.response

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

    const businessLabel = parsed.data.businessCode ?? "MANHAR"

    // Never pretend password reset emails were sent when no email provider is configured.
    if (!isEmailDeliveryConfigured()) {
      return NextResponse.json(
        {
          configured: false,
          error: `Password reset email delivery is not configured yet. Configure RESEND_API_KEY and EMAIL_FROM in your deployment environment, or ask your ${businessLabel} Store Administrator for assistance.`,
        },
        { status: 503 }
      )
    }

    const normalizedEmail = parsed.data.email.toLowerCase()

    // Respect selected business boundary when specified (avoid cross-business reset emails)
    if (parsed.data.businessCode) {
      const targetBusinessId =
        parsed.data.businessCode === "ATTACH"
          ? ATTACH_BUSINESS_ID
          : MANHAR_BUSINESS_ID
      const db = getDb()
      const [match] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.email, normalizedEmail),
            eq(users.businessId, targetBusinessId)
          )
        )
        .limit(1)

      if (!match) {
        return NextResponse.json({
          ok: true,
          message:
            "If an account exists for that email address, a password reset link has been sent.",
        })
      }
    }

    const origin = new URL(request.url).origin
    await auth.api.requestPasswordReset({
      body: {
        email: normalizedEmail,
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
