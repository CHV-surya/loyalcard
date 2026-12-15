"use client"

/**
 * Browser-side 2.5-second muted Reel preview generator.
 *
 * Why client-side trimming + server-side validation?
 * - Works identically on Vercel Hobby Serverless (avoids 4.5 MB request body limits
 *   and 100 MB native ffmpeg bundles).
 * - The original full-length video NEVER leaves the admin's device and is never
 *   stored permanently; temporary ObjectURLs are revoked immediately after trimming.
 * - Throws explicitly if trimming fails so callers NEVER silently upload the original video.
 */

export const MAX_SOURCE_VIDEO_SIZE_BYTES = 50 * 1024 * 1024 // 50 MB source cap
export const TARGET_PREVIEW_DURATION_MS = 2_500 // 2.5 seconds (strictly inside 2-3s range)

export const ALLOWED_SOURCE_VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
])

export interface GeneratedReelPreview {
  videoBlob: Blob
  videoMimeType: "video/webm" | "video/mp4"
  durationMs: number
  posterBlob: Blob | null
}

function pickSupportedRecorderMime(): {
  recorderMime: string
  baseMime: "video/webm" | "video/mp4"
} | null {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return null
  }
  const candidates: {
    recorderMime: string
    baseMime: "video/webm" | "video/mp4"
  }[] = [
    { recorderMime: "video/webm;codecs=vp9", baseMime: "video/webm" },
    { recorderMime: "video/webm;codecs=vp8", baseMime: "video/webm" },
    { recorderMime: "video/webm", baseMime: "video/webm" },
    { recorderMime: "video/mp4;codecs=avc1", baseMime: "video/mp4" },
    { recorderMime: "video/mp4", baseMime: "video/mp4" },
  ]
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.recorderMime)) {
      return c
    }
  }
  return null
}

export async function generateReelPreviewClip(
  sourceFile: File
): Promise<GeneratedReelPreview> {
  if (
    !ALLOWED_SOURCE_VIDEO_MIME_TYPES.has(sourceFile.type) &&
    !/\.(mp4|webm|mov)$/i.test(sourceFile.name)
  ) {
    throw new Error("Only MP4, WebM, and MOV video files are supported.")
  }
  if (sourceFile.size === 0 || sourceFile.size > MAX_SOURCE_VIDEO_SIZE_BYTES) {
    throw new Error("Source video must be smaller than 50 MB.")
  }

  const mimeChoice = pickSupportedRecorderMime()
  if (!mimeChoice) {
    throw new Error(
      "This browser does not support video preview trimming (MediaRecorder unavailable). Original video was NOT uploaded."
    )
  }

  const objectUrl = URL.createObjectURL(sourceFile)
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.preload = "auto"
  video.src = objectUrl

  try {
    // 1. Load metadata
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("Timed out reading video metadata.")),
        12_000
      )
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      video.onerror = () => {
        window.clearTimeout(timeout)
        reject(
          new Error(
            "Unable to decode this video format in browser. Try MP4 (H.264) or WebM."
          )
        )
      }
    })

    const sourceDurationMs = Number.isFinite(video.duration)
      ? Math.round(video.duration * 1000)
      : TARGET_PREVIEW_DURATION_MS
    if (sourceDurationMs < 600) {
      throw new Error("Video is too short (must be at least 1 second).")
    }

    const clipDurationMs = Math.min(
      TARGET_PREVIEW_DURATION_MS,
      Math.max(1_000, sourceDurationMs)
    )

    // 2. Scale canvas cleanly to max 540x960 (or proportional) for crisp mobile playback & small size
    const srcW = video.videoWidth || 540
    const srcH = video.videoHeight || 960
    const maxDim = 720
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
    const outW = Math.max(240, Math.round((srcW * scale) / 2) * 2)
    const outH = Math.max(240, Math.round((srcH * scale) / 2) * 2)

    const canvas = document.createElement("canvas")
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new Error("Unable to initialize video frame processor.")
    }

    const stream = canvas.captureStream(24)
    const recorder = new MediaRecorder(stream, {
      mimeType: mimeChoice.recorderMime,
      videoBitsPerSecond: 1_200_000, // ~375 KB for a 2.5s crisp preview
    })

    const chunks: Blob[] = []
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data)
      }
    }

    const stoppedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeChoice.baseMime })
        if (blob.size === 0) {
          reject(new Error("Video preview recording produced an empty file."))
        } else {
          resolve(blob)
        }
      }
      recorder.onerror = () => {
        reject(new Error("Video preview encoding failed."))
      }
    })

    video.currentTime = 0
    await video.play()

    let posterBlob: Blob | null = null
    let rafId = 0
    const startTs = performance.now()
    let stopped = false

    const drawFrame = () => {
      if (stopped) return
      ctx.drawImage(video, 0, 0, outW, outH)
      if (!posterBlob && performance.now() - startTs >= 200) {
        canvas.toBlob(
          (b) => {
            if (b) posterBlob = b
          },
          "image/jpeg",
          0.82
        )
      }
      if (performance.now() - startTs >= clipDurationMs || video.ended) {
        stopped = true
        video.pause()
        if (recorder.state !== "inactive") {
          recorder.stop()
        }
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      rafId = window.requestAnimationFrame(drawFrame)
    }

    recorder.start(250)
    rafId = window.requestAnimationFrame(drawFrame)

    // Hard safety stopper so recording can never overrun 3.0s
    const hardStopTimer = window.setTimeout(() => {
      if (!stopped) {
        stopped = true
        window.cancelAnimationFrame(rafId)
        video.pause()
        if (recorder.state !== "inactive") {
          recorder.stop()
        }
        stream.getTracks().forEach((t) => t.stop())
      }
    }, clipDurationMs + 250)

    const videoBlob = await stoppedPromise
    window.clearTimeout(hardStopTimer)
    window.cancelAnimationFrame(rafId)

    // Fallback poster capture if loop finished quickly
    if (!posterBlob) {
      ctx.drawImage(video, 0, 0, outW, outH)
      posterBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82)
      )
    }

    const actualDurationMs = Math.min(
      3_000,
      Math.max(1_000, Math.round(performance.now() - startTs))
    )

    return {
      videoBlob,
      videoMimeType: mimeChoice.baseMime,
      durationMs: actualDurationMs,
      posterBlob,
    }
  } finally {
    video.pause()
    video.removeAttribute("src")
    video.load()
    URL.revokeObjectURL(objectUrl)
  }
}
