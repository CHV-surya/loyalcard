import { NextResponse } from "next/server"
import { getDb } from "@/db"
import { mediaAssets } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  uploadImageToObjectStorage,
} from "@/lib/object-storage"

const ALLOWED_ENTITY_TYPES = new Set([
  "reward",
  "campaign",
  "instagram",
  "general",
])

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `media-upload:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const formData = await request.formData()
    const file = formData.get("file")
    const rawEntity = String(formData.get("entityType") || "general")
    const entityType = ALLOWED_ENTITY_TYPES.has(rawEntity)
      ? (rawEntity as "reward" | "campaign" | "instagram" | "general")
      : "general"

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach an image file to upload." },
        { status: 400 }
      )
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, and WEBP image files are supported." },
        { status: 400 }
      )
    }

    if (file.size === 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Image file size must be between 1 byte and 3 MB." },
        { status: 400 }
      )
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    const uploaded = await uploadImageToObjectStorage({
      buffer,
      mimeType: file.type,
      originalFileName: file.name || `${entityType}-image`,
      entityType,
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
        entityType,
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
          entityType: asset.entityType,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "UNSUPPORTED_FILE_TYPE") {
      return NextResponse.json(
        { error: "Only JPG, PNG, and WEBP image files are supported." },
        { status: 400 }
      )
    }
    if (code === "FILE_TOO_LARGE") {
      return NextResponse.json(
        { error: "Image must be 3 MB or smaller." },
        { status: 400 }
      )
    }
    if (code === "INVALID_IMAGE_SIGNATURE") {
      return NextResponse.json(
        { error: "Uploaded file contents do not match a valid image signature." },
        { status: 400 }
      )
    }
    console.error("[POST /api/media/upload] Failed:", error)
    return NextResponse.json(
      { error: "Failed to upload image to cloud object storage." },
      { status: 500 }
    )
  }
}
