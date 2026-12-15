import { NextResponse } from "next/server"
import { getDb } from "@/db"
import { mediaAssets } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  ALLOWED_VIDEO_PREVIEW_MIME_TYPES,
  MAX_VIDEO_PREVIEW_SIZE_BYTES,
  uploadReelPreviewToObjectStorage,
} from "@/lib/video-preview"

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `video-preview-upload:${guard.context.user.id}`,
    limit: 15,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const formData = await request.formData()
    const file = formData.get("file")
    const rawDuration = formData.get("durationMs")
    const reportedDurationMs =
      typeof rawDuration === "string" && rawDuration.trim() !== ""
        ? Number(rawDuration)
        : undefined

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Attach a trimmed 2–3 second Reel preview video." },
        { status: 400 }
      )
    }

    const normalizedMime = file.type.split(";")[0]?.trim().toLowerCase() || ""
    if (!ALLOWED_VIDEO_PREVIEW_MIME_TYPES.has(normalizedMime)) {
      return NextResponse.json(
        { error: "Only WebM or MP4 trimmed Reel preview clips are accepted." },
        { status: 400 }
      )
    }

    if (file.size === 0 || file.size > MAX_VIDEO_PREVIEW_SIZE_BYTES) {
      return NextResponse.json(
        {
          error:
            "Reel preview exceeds 4 MB limit. Only trimmed 2–3 second previews may be stored (original videos are rejected).",
        },
        { status: 400 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const uploaded = await uploadReelPreviewToObjectStorage({
      buffer,
      mimeType: normalizedMime,
      originalFileName: file.name || "reel-preview.webm",
      reportedDurationMs,
    })

    const db = getDb()
    const [asset] = await db
      .insert(mediaAssets)
      .values({
        bucket: uploaded.bucket,
        objectKey: uploaded.objectKey,
        publicUrl: uploaded.publicUrl,
        fileName: uploaded.fileName,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        entityType: "instagram_reel_preview",
        uploadedByUserId: guard.context.user.id,
      })
      .returning()

    return NextResponse.json(
      {
        asset: {
          id: asset.id,
          url: asset.publicUrl,
          objectKey: asset.objectKey,
          fileName: asset.fileName,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          durationMs: uploaded.durationMs,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "UNSUPPORTED_VIDEO_TYPE") {
      return NextResponse.json(
        { error: "Only WebM or MP4 video previews are supported." },
        { status: 400 }
      )
    }
    if (code === "PREVIEW_FILE_TOO_LARGE") {
      return NextResponse.json(
        { error: "Trimmed preview must be 4 MB or smaller." },
        { status: 400 }
      )
    }
    if (code === "INVALID_VIDEO_SIGNATURE") {
      return NextResponse.json(
        {
          error:
            "Uploaded file does not match a valid WebM or MP4 binary signature.",
        },
        { status: 400 }
      )
    }
    if (code === "PREVIEW_TOO_LONG") {
      return NextResponse.json(
        {
          error:
            "Video exceeds the 3-second preview limit. Original full-length videos are never stored.",
        },
        { status: 400 }
      )
    }
    if (code === "PREVIEW_DURATION_INVALID") {
      return NextResponse.json(
        { error: "Unable to verify a valid 2–3 second preview duration." },
        { status: 400 }
      )
    }
    console.error("[POST /api/media/video-preview] Failed:", error)
    return NextResponse.json(
      { error: "Failed to store Reel video preview." },
      { status: 500 }
    )
  }
}
