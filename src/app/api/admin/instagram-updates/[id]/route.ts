import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { updateInstagramUpdateApiSchema } from "@/lib/validations/instagram"
import { instagramService } from "@/server/services/instagram.service"

const uuidParamSchema = z.string().uuid()

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const { id } = await context.params
  if (!uuidParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid Instagram update ID." },
      { status: 400 }
    )
  }

  try {
    const update = await instagramService.getUpdateById(
      id,
      guard.context.business.id
    )
    if (!update) {
      return NextResponse.json(
        { error: "Instagram update not found." },
        { status: 404 }
      )
    }
    return NextResponse.json({ update })
  } catch (error) {
    console.error("[GET /api/admin/instagram-updates/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load Instagram update." },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `instagram-edit:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  const { id } = await context.params
  if (!uuidParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid Instagram update ID." },
      { status: 400 }
    )
  }

  try {
    const body = await request.json().catch(() => null)
    const parsed = updateInstagramUpdateApiSchema.safeParse(body)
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

    const update = await instagramService.editUpdate({
      businessId: guard.context.business.id,
      id,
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
    })

    return NextResponse.json({
      update,
      notificationsCreated: 0,
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Instagram update not found." },
        { status: 404 }
      )
    }
    console.error("[PATCH /api/admin/instagram-updates/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update Instagram post." },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `instagram-delete:${guard.context.user.id}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  const { id } = await context.params
  if (!uuidParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid Instagram update ID." },
      { status: 400 }
    )
  }

  try {
    await instagramService.deleteDraft(id, guard.context.business.id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Instagram update not found." },
        { status: 404 }
      )
    }
    if (code === "CANNOT_DELETE_PUBLISHED") {
      return NextResponse.json(
        {
          error:
            "Published Instagram updates cannot be deleted to preserve notification history.",
        },
        { status: 400 }
      )
    }
    console.error("[DELETE /api/admin/instagram-updates/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to delete Instagram draft." },
      { status: 500 }
    )
  }
}
