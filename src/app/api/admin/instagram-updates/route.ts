import { NextResponse } from "next/server"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { createInstagramUpdateApiSchema } from "@/lib/validations/instagram"
import { instagramService } from "@/server/services/instagram.service"

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const data = await instagramService.listUpdatesWithSummary(
      guard.context.business.id
    )
    return NextResponse.json(data)
  } catch (error) {
    console.error("[GET /api/admin/instagram-updates] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load Instagram updates from database." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `instagram-create:${guard.context.user.id}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createInstagramUpdateApiSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Please review the Instagram update fields.",
        },
        { status: 400 }
      )
    }

    const result = await instagramService.createUpdate({
      businessId: guard.context.business.id,
      title: parsed.data.title,
      caption: parsed.data.caption,
      instagramUrl: parsed.data.instagramUrl,
      contentType: parsed.data.contentType,
      thumbnailUrl: parsed.data.thumbnailUrl || undefined,
      videoPreviewUrl: parsed.data.videoPreviewUrl || undefined,
      videoPreviewObjectKey: parsed.data.videoPreviewObjectKey || undefined,
      videoPreviewDurationMs: parsed.data.videoPreviewDurationMs,
      videoPreviewMimeType: parsed.data.videoPreviewMimeType || undefined,
      videoPreviewSizeBytes: parsed.data.videoPreviewSizeBytes,
      action: parsed.data.action,
      adminUserId: guard.context.user.id,
      adminName:
        guard.context.user.name || `${guard.context.business.name} Admin`,
    })

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error("[POST /api/admin/instagram-updates] Failed:", error)
    return NextResponse.json(
      { error: "Unable to save Instagram update." },
      { status: 500 }
    )
  }
}
