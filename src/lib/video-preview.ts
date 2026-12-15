import "server-only"

import crypto from "node:crypto"
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { getStorageConfig } from "@/lib/object-storage"

export const ALLOWED_VIDEO_PREVIEW_MIME_TYPES = new Set([
  "video/webm",
  "video/mp4",
])

/**
 * Hard ceiling for a 2–3 second trimmed Reel preview (ensures untrimmed original
 * multi-megabyte videos can NEVER be silently stored in object storage).
 */
export const MAX_VIDEO_PREVIEW_SIZE_BYTES = 4 * 1024 * 1024 // 4 MB
export const MIN_VIDEO_PREVIEW_DURATION_MS = 500 // 0.5s
export const MAX_VIDEO_PREVIEW_DURATION_MS = 3_600 // 3.6s tolerance for 2–3s MediaRecorder clips

const VIDEO_MIME_TO_EXT: Record<string, string> = {
  "video/webm": "webm",
  "video/mp4": "mp4",
}

/**
 * Verifies container magic bytes for WebM (EBML header 0x1A45DFA3) or MP4 (`ftyp` box).
 */
export function verifyVideoMagicBytes(
  buffer: Buffer,
  mimeType: string
): boolean {
  if (buffer.length < 16) return false
  if (mimeType === "video/webm") {
    return (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    )
  }
  if (mimeType === "video/mp4") {
    // ISO BMFF starts with [size: 4 bytes]["ftyp": 4 bytes]
    return buffer.subarray(4, 8).toString("ascii") === "ftyp"
  }
  return false
}

/**
 * Parses actual MP4 container duration in milliseconds from `moov -> mvhd`.
 * Returns null if `mvhd` cannot be parsed.
 */
export function parseMp4DurationMs(buffer: Buffer): number | null {
  function findBox(
    start: number,
    end: number,
    targetType: string
  ): { dataStart: number; boxEnd: number } | null {
    let offset = start
    while (offset + 8 <= end) {
      let size = buffer.readUInt32BE(offset)
      const type = buffer.subarray(offset + 4, offset + 8).toString("ascii")
      let headerSize = 8
      if (size === 1 && offset + 16 <= end) {
        size = Number(buffer.readBigUInt64BE(offset + 8))
        headerSize = 16
      } else if (size === 0) {
        size = end - offset
      }
      if (size < headerSize || offset + size > end) break
      if (type === targetType) {
        return { dataStart: offset + headerSize, boxEnd: offset + size }
      }
      offset += size
    }
    return null
  }

  const moov = findBox(0, buffer.length, "moov")
  if (!moov) return null
  const mvhd = findBox(moov.dataStart, moov.boxEnd, "mvhd")
  if (!mvhd) return null

  const p = mvhd.dataStart
  if (p + 20 > mvhd.boxEnd) return null
  const version = buffer[p]
  if (version === 0) {
    if (p + 20 > mvhd.boxEnd) return null
    const timescale = buffer.readUInt32BE(p + 12)
    const duration = buffer.readUInt32BE(p + 16)
    if (timescale <= 0) return null
    return Math.round((duration / timescale) * 1000)
  }
  if (version === 1) {
    if (p + 32 > mvhd.boxEnd) return null
    const timescale = buffer.readUInt32BE(p + 20)
    const duration = Number(buffer.readBigUInt64BE(p + 24))
    if (timescale <= 0) return null
    return Math.round((duration / timescale) * 1000)
  }
  return null
}

/**
 * Parses WebM/EBML duration in milliseconds if the `Info` element includes `Duration` (0x4489).
 * Note: browser MediaRecorder sometimes omits `Duration` in live-streamed WebM headers,
 * in which case `null` is returned and the caller validates against reported duration + byte ceiling.
 */
export function parseWebmDurationMs(buffer: Buffer): number | null {
  // Scan for Info->TimestampScale (0x2AD7B1) and Info->Duration (0x4489) in the first 8KB
  const limit = Math.min(buffer.length, 8192)
  let timestampScale = 1_000_000 // default 1ms per EBML spec
  let durationTicks: number | null = null

  for (let i = 0; i + 6 < limit; i += 1) {
    if (
      buffer[i] === 0x2a &&
      buffer[i + 1] === 0xd7 &&
      buffer[i + 2] === 0xb1
    ) {
      const sizeByte = buffer[i + 3]
      const len = sizeByte & 0x7f
      if (len >= 1 && len <= 4 && i + 4 + len <= limit) {
        let val = 0
        for (let k = 0; k < len; k += 1) {
          val = (val << 8) | buffer[i + 4 + k]
        }
        if (val > 0) timestampScale = val
      }
    }
    if (buffer[i] === 0x44 && buffer[i + 1] === 0x89) {
      const sizeByte = buffer[i + 2]
      const len = sizeByte & 0x7f
      if (len === 4 && i + 7 <= limit) {
        durationTicks = buffer.readFloatBE(i + 3)
      } else if (len === 8 && i + 11 <= limit) {
        durationTicks = buffer.readDoubleBE(i + 3)
      }
    }
  }

  if (durationTicks === null || !Number.isFinite(durationTicks) || durationTicks <= 0) {
    return null
  }
  return Math.round((durationTicks * timestampScale) / 1_000_000)
}

export interface UploadVideoPreviewResult {
  bucket: string
  objectKey: string
  publicUrl: string
  mimeType: string
  sizeBytes: number
  durationMs: number
  fileName: string
}

let cachedVideoS3Client: S3Client | null = null

function getVideoS3Client(): S3Client {
  if (cachedVideoS3Client) return cachedVideoS3Client
  const cfg = getStorageConfig()
  cachedVideoS3Client = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  })
  return cachedVideoS3Client
}

export async function uploadReelPreviewToObjectStorage(params: {
  buffer: Buffer
  mimeType: string
  originalFileName: string
  reportedDurationMs?: number
}): Promise<UploadVideoPreviewResult> {
  const normalizedMime = params.mimeType.split(";")[0]?.trim().toLowerCase() || ""
  if (!ALLOWED_VIDEO_PREVIEW_MIME_TYPES.has(normalizedMime)) {
    throw new Error("UNSUPPORTED_VIDEO_TYPE")
  }
  if (
    params.buffer.length === 0 ||
    params.buffer.length > MAX_VIDEO_PREVIEW_SIZE_BYTES
  ) {
    throw new Error("PREVIEW_FILE_TOO_LARGE")
  }
  if (!verifyVideoMagicBytes(params.buffer, normalizedMime)) {
    throw new Error("INVALID_VIDEO_SIGNATURE")
  }

  const parsedDuration =
    normalizedMime === "video/mp4"
      ? parseMp4DurationMs(params.buffer)
      : parseWebmDurationMs(params.buffer)

  const resolvedDurationMs =
    parsedDuration !== null
      ? parsedDuration
      : typeof params.reportedDurationMs === "number" &&
          Number.isFinite(params.reportedDurationMs)
        ? Math.round(params.reportedDurationMs)
        : null

  if (
    resolvedDurationMs === null ||
    resolvedDurationMs < MIN_VIDEO_PREVIEW_DURATION_MS
  ) {
    throw new Error("PREVIEW_DURATION_INVALID")
  }
  if (resolvedDurationMs > MAX_VIDEO_PREVIEW_DURATION_MS) {
    throw new Error("PREVIEW_TOO_LONG")
  }

  const cfg = getStorageConfig()
  const ext = VIDEO_MIME_TO_EXT[normalizedMime] ?? "webm"
  const safeBase =
    params.originalFileName
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "reel-preview"
  const uniqueId = crypto.randomBytes(8).toString("hex")
  const objectKey = `instagram-reel-previews/${Date.now()}-${safeBase}-${uniqueId}.${ext}`

  const client = getVideoS3Client()
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: objectKey,
      Body: params.buffer,
      ContentType: normalizedMime,
      CacheControl: "public, max-age=31536000, immutable",
    })
  )

  const publicUrl = `${cfg.endpoint}/${cfg.bucket}/${objectKey}`

  return {
    bucket: cfg.bucket,
    objectKey,
    publicUrl,
    mimeType: normalizedMime,
    sizeBytes: params.buffer.length,
    durationMs: resolvedDurationMs,
    fileName: params.originalFileName.slice(0, 255),
  }
}
