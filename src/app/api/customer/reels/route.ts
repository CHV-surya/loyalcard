import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { instagramUpdates } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const rows = await db
      .select()
      .from(instagramUpdates)
      .where(
        and(
          eq(instagramUpdates.businessId, guard.context.business.id),
          eq(instagramUpdates.status, "published"),
          eq(instagramUpdates.contentType, "reel")
        )
      )
      .orderBy(desc(instagramUpdates.publishedAt), desc(instagramUpdates.createdAt))
      .limit(50)

    return NextResponse.json({
      reels: rows.map((row) => ({
        id: row.id,
        title: row.title,
        caption: row.caption,
        instagramUrl: row.instagramUrl,
        thumbnailUrl: row.thumbnailUrl ?? undefined,
        videoPreviewUrl: row.videoPreviewUrl ?? undefined,
        videoPreviewDurationMs: row.videoPreviewDurationMs ?? undefined,
        videoPreviewMimeType: row.videoPreviewMimeType ?? undefined,
        publishedAt: row.publishedAt?.toISOString() ?? row.createdAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error("[GET /api/customer/reels] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load Instagram Reels." },
      { status: 500 }
    )
  }
}
