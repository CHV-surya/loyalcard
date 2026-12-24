import { NextResponse } from "next/server"
import { and, desc, eq, isNull, or } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { customerNotifications } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { mapNotificationToDto } from "@/server/mappers"

const markReadSchema = z.union([
  z.object({ markAll: z.literal(true) }),
  z.object({ notificationId: z.string().uuid("Valid notification ID required") }),
])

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
    const db = getDb()
    const rows = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.businessId, profile.businessId),
          or(
            eq(customerNotifications.customerId, profile.id),
            isNull(customerNotifications.customerId)
          )
        )
      )
      .orderBy(desc(customerNotifications.createdAt))
      .limit(100)

    const notifications = rows.map(mapNotificationToDto)
    const unreadCount = notifications.filter((n) => !n.read).length

    return NextResponse.json({
      notifications,
      unreadCount,
    })
  } catch (error) {
    console.error("[GET /api/customer/notifications] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load notifications from database." },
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
    const parsed = markReadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide notificationId or markAll: true." },
        { status: 400 }
      )
    }

    const db = getDb()
    const now = new Date()

    if ("markAll" in parsed.data) {
      await db
        .update(customerNotifications)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(customerNotifications.isRead, false),
            or(
              eq(customerNotifications.customerId, profile.id),
              isNull(customerNotifications.customerId)
            )
          )
        )
    } else {
      await db
        .update(customerNotifications)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(customerNotifications.id, parsed.data.notificationId),
            or(
              eq(customerNotifications.customerId, profile.id),
              isNull(customerNotifications.customerId)
            )
          )
        )
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[PATCH /api/customer/notifications] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update notification status." },
      { status: 500 }
    )
  }
}
