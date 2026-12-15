import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { pushNotificationService } from "@/server/services/push-notification.service"

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Valid push endpoint URL is required")
    .refine((val) => {
      try {
        const parsed = new URL(val)
        return parsed.protocol === "https:"
      } catch {
        return false
      }
    }, "Push endpoint must use HTTPS"),
  keys: z.object({
    p256dh: z.string().trim().min(16, "Invalid p256dh encryption key").max(512),
    auth: z.string().trim().min(8, "Invalid auth encryption key").max(256),
  }),
  deviceLabel: z.string().trim().max(120).optional(),
  platform: z.enum(["android", "ios", "desktop", "unknown"]).optional(),
})

const togglePushSchema = z.object({
  pushEnabled: z.boolean(),
})

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(1).optional(),
  subscriptionId: z.string().uuid().optional(),
  removeAll: z.boolean().optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const status = await pushNotificationService.getCustomerPushStatus(
      profile.id
    )
    return NextResponse.json(status)
  } catch (error) {
    console.error("[GET /api/customer/push/subscription] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load push notification status." },
      { status: 500 }
    )
  }
}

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
    key: `push-subscribe:${guard.context.user.id}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = subscribeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid push subscription payload.",
        },
        { status: 400 }
      )
    }

    const userAgent = request.headers.get("user-agent")
    const device = await pushNotificationService.upsertSubscription({
      customerId: profile.id,
      userId: guard.context.user.id,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent,
      deviceLabel: parsed.data.deviceLabel,
      platform: parsed.data.platform,
    })

    const status = await pushNotificationService.getCustomerPushStatus(
      profile.id
    )
    return NextResponse.json({ ok: true, device, ...status }, { status: 201 })
  } catch (error) {
    console.error("[POST /api/customer/push/subscription] Failed:", error)
    return NextResponse.json(
      { error: "Unable to save push subscription." },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const body = await request.json().catch(() => null)
    const parsed = togglePushSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide pushEnabled boolean." },
        { status: 400 }
      )
    }

    await pushNotificationService.setGlobalPushEnabled(
      profile.id,
      parsed.data.pushEnabled
    )
    const status = await pushNotificationService.getCustomerPushStatus(
      profile.id
    )
    return NextResponse.json({ ok: true, ...status })
  } catch (error) {
    console.error("[PATCH /api/customer/push/subscription] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update push setting." },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const body = await request.json().catch(() => ({}))
    const parsed = unsubscribeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid unsubscribe payload." },
        { status: 400 }
      )
    }

    const removedCount = await pushNotificationService.removeSubscription({
      customerId: profile.id,
      endpoint: parsed.data.endpoint,
      subscriptionId: parsed.data.subscriptionId,
      removeAllForCustomer: parsed.data.removeAll,
    })

    const status = await pushNotificationService.getCustomerPushStatus(
      profile.id
    )
    return NextResponse.json({ ok: true, removedCount, ...status })
  } catch (error) {
    console.error("[DELETE /api/customer/push/subscription] Failed:", error)
    return NextResponse.json(
      { error: "Unable to remove push subscription." },
      { status: 500 }
    )
  }
}
