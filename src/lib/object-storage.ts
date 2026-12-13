import "server-only"

import crypto from "node:crypto"
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3"

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
])

export const MAX_IMAGE_SIZE_BYTES = 3 * 1024 * 1024 // 3 MB

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

/**
 * Verifies file magic bytes so spoofing a Content-Type header cannot bypass validation.
 */
export function verifyImageMagicBytes(
  buffer: Buffer,
  mimeType: string
): boolean {
  if (buffer.length < 12) return false
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    )
  }
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    )
  }
  return false
}

export function getStorageConfig() {
  const endpoint = process.env.STORAGE_S3_ENDPOINT?.replace(/\/+$/, "")
  const region = process.env.STORAGE_S3_REGION || "ap-southeast-1"
  const bucket = process.env.STORAGE_S3_BUCKET || "vastra-media"
  const accessKeyId = process.env.STORAGE_S3_ACCESS_KEY_ID
  const secretAccessKey = process.env.STORAGE_S3_SECRET_ACCESS_KEY
  const forcePathStyle = process.env.STORAGE_S3_FORCE_PATH_STYLE !== "false"

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Object storage credentials are not configured on the server."
    )
  }

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
  }
}

let cachedClient: S3Client | null = null

function getS3Client(): S3Client {
  if (cachedClient) return cachedClient
  const cfg = getStorageConfig()
  cachedClient = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  })
  return cachedClient
}

export interface UploadImageResult {
  bucket: string
  objectKey: string
  publicUrl: string
  mimeType: string
  sizeBytes: number
  fileName: string
}

export async function uploadImageToObjectStorage(params: {
  buffer: Buffer
  mimeType: string
  originalFileName: string
  entityType: "reward" | "campaign" | "instagram" | "general"
}): Promise<UploadImageResult> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(params.mimeType)) {
    throw new Error("UNSUPPORTED_FILE_TYPE")
  }
  if (params.buffer.length === 0 || params.buffer.length > MAX_IMAGE_SIZE_BYTES) {
    throw new Error("FILE_TOO_LARGE")
  }
  if (!verifyImageMagicBytes(params.buffer, params.mimeType)) {
    throw new Error("INVALID_IMAGE_SIGNATURE")
  }

  const cfg = getStorageConfig()
  const ext = MIME_TO_EXT[params.mimeType] ?? "bin"
  const safeBase = params.originalFileName
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "asset"
  const uniqueId = crypto.randomBytes(8).toString("hex")
  const objectKey = `${params.entityType}/${Date.now()}-${safeBase}-${uniqueId}.${ext}`

  const client = getS3Client()
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: objectKey,
      Body: params.buffer,
      ContentType: params.mimeType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  )

  const publicUrl = `${cfg.endpoint}/${cfg.bucket}/${objectKey}`

  return {
    bucket: cfg.bucket,
    objectKey,
    publicUrl,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    fileName: params.originalFileName.slice(0, 255),
  }
}
