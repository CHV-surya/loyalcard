import { NextResponse } from "next/server"
import { and, asc, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { homeContentItems } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"

/**
 * GET /api/customer/home-content — returns active, currently scheduled
 * storefront collections, festival announcements, and promotional banners from Neon.
 */
export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const now = Date.now()
    const rows = await db
      .select()
      .from(homeContentItems)
      .where(
        and(
          eq(homeContentItems.businessId, guard.context.business.id),
          eq(homeContentItems.isActive, true)
        )
      )
      .orderBy(asc(homeContentItems.sortOrder), desc(homeContentItems.createdAt))

    const activeNow = rows.filter((item) => {
      if (item.startsAt && item.startsAt.getTime() > now) return false
      if (item.endsAt && item.endsAt.getTime() < now) return false
      return true
    })

    return NextResponse.json({
      collections: activeNow.filter((i) => i.contentType === "collection"),
      announcements: activeNow.filter((i) => i.contentType === "announcement"),
      banners: activeNow.filter((i) => i.contentType === "banner"),
    })
  } catch (error) {
    console.error("[GET /api/customer/home-content] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load boutique highlights." },
      { status: 500 }
    )
  }
}
