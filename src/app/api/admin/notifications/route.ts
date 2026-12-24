import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { customerNotifications } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { mapNotificationToDto } from "@/server/mappers"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const rows = await db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.businessId, guard.context.business.id))
      .orderBy(desc(customerNotifications.createdAt))
      .limit(300)

    return NextResponse.json({
      notifications: rows.map(mapNotificationToDto),
    })
  } catch (error) {
    console.error("[GET /api/admin/notifications] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store notification feed." },
      { status: 500 }
    )
  }
}
