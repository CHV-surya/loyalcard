"use client"

import * as React from "react"
import jsQR from "jsqr"
import {
  AlertCircle,
  Camera,
  CameraOff,
  Loader2,
  QrCode,
  RefreshCw,
  Sparkles,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"

type CameraStatus =
  | "idle"
  | "requesting"
  | "scanning"
  | "denied"
  | "unavailable"
  | "error"

interface QrCameraScannerProps {
  onQrDecoded: (rawPayload: string) => void
  scanError: string | null
  onClearError: () => void
}

const DEMO_QR_PAYLOADS = [
  { label: "Ananya (VST-1042)", payload: "vastra:member:VST-1042" },
  { label: "Priya 7/8 (VST-1185)", payload: "vastra:member:VST-1185" },
  { label: "Unknown ID", payload: "vastra:member:VST-9999" },
  { label: "Invalid QR", payload: "https://example.com/promo" },
]

export function QrCameraScanner({
  onQrDecoded,
  scanError,
  onClearError,
}: QrCameraScannerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const rafRef = React.useRef<number | null>(null)
  const lastDecodeAtRef = React.useRef<number>(0)

  const [status, setStatus] = React.useState<CameraStatus>("idle")
  const [facingMode, setFacingMode] = React.useState<"environment" | "user">(
    "environment"
  )
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  const stopCamera = React.useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setStatus("idle")
  }, [])

  const startCamera = React.useCallback(
    async (requestedFacing: "environment" | "user" = facingMode) => {
      onClearError()
      setErrorMessage(null)

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setStatus("unavailable")
        setErrorMessage(
          "Camera access is unavailable in this browser or context. Use Manual Membership ID entry below."
        )
        return
      }

      // Stop any existing tracks first
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop()
        }
        streamRef.current = null
      }

      setStatus("requesting")

      try {
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          })
        } catch {
          // Fallback to any available desktop/mobile webcam
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          })
        }

        streamRef.current = stream
        setStatus("scanning")
      } catch (err) {
        const name = err instanceof DOMException ? err.name : ""
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setStatus("denied")
          setErrorMessage(
            "Camera permission was denied. Allow camera access in your browser bar or use Manual Membership ID entry."
          )
        } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
          setStatus("unavailable")
          setErrorMessage(
            "No camera was detected on this device. Use Manual Membership ID entry or Demo Quick Scan."
          )
        } else {
          setStatus("error")
          setErrorMessage(
            "Could not initialize camera stream. Please check if another app is using the camera."
          )
        }
      }
    },
    [facingMode, onClearError]
  )

  // Attach MediaStream to <video> and run jsQR frame decoding loop when scanning
  React.useEffect(() => {
    if (status !== "scanning") return
    const video = videoRef.current
    const stream = streamRef.current
    if (!video || !stream) return

    let active = true
    video.srcObject = stream
    void video.play().catch(() => {
      // Autoplay handled by muted + playsInline
    })

    const scanFrame = (timestamp: number) => {
      if (!active) return

      // Throttle decoding to ~140ms intervals for smooth CPU usage
      if (
        timestamp - lastDecodeAtRef.current >= 140 &&
        video.readyState === video.HAVE_ENOUGH_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        lastDecodeAtRef.current = timestamp
        const canvas = canvasRef.current
        if (canvas) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          const ctx = canvas.getContext("2d", { willReadFrequently: true })
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "dontInvert",
            })

            if (code?.data) {
              stopCamera()
              onQrDecoded(code.data)
              return
            }
          }
        }
      }

      rafRef.current = requestAnimationFrame(scanFrame)
    }

    rafRef.current = requestAnimationFrame(scanFrame)

    return () => {
      active = false
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [status, onQrDecoded, stopCamera])

  // Always release webcam tracks on unmount
  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop()
        }
      }
    }
  }, [])

  const handleSwitchCamera = () => {
    const next = facingMode === "environment" ? "user" : "environment"
    setFacingMode(next)
    if (status === "scanning") {
      void startCamera(next)
    }
  }

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Live Counter Scanner
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Scan Customer QR Pass
          </h2>
        </div>

        <StatusBadge tone={status === "scanning" ? "success" : "gold"}>
          {status === "scanning" ? "Camera Live" : "Ready"}
        </StatusBadge>
      </div>

      {/* Camera Viewport */}
      <div className="relative flex aspect-[4/3] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#022B20] bg-[#022B20] text-[#F8F5EC]">
        {status === "scanning" ? (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="size-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

            {/* Scanning Reticle Overlay */}
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#022B20]/25"
              aria-hidden="true"
            >
              <div className="relative size-48 rounded-2xl border border-[#D9AD52]/35 sm:size-56">
                <span className="absolute -top-0.5 -left-0.5 size-6 rounded-tl-xl border-t-3 border-l-3 border-[#D9AD52]" />
                <span className="absolute -top-0.5 -right-0.5 size-6 rounded-tr-xl border-t-3 border-r-3 border-[#D9AD52]" />
                <span className="absolute -bottom-0.5 -left-0.5 size-6 rounded-bl-xl border-b-3 border-l-3 border-[#D9AD52]" />
                <span className="absolute -bottom-0.5 -right-0.5 size-6 rounded-br-xl border-b-3 border-r-3 border-[#D9AD52]" />
                <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse bg-[#D9AD52]/90" />
              </div>
            </div>

            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[#022B20]/85 px-3.5 py-1 text-[11px] font-medium text-[#F8F5EC] backdrop-blur-xs">
              Align MANHAR member QR inside frame
            </div>
          </>
        ) : status === "requesting" ? (
          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <Loader2 className="size-8 animate-spin text-[#D9AD52]" />
            <p className="font-serif text-base font-medium">
              Requesting camera permission...
            </p>
            <p className="text-xs text-[#F8F5EC]/70">
              Approve the browser camera prompt to begin scanning customer passes.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl border border-[#D9AD52]/35 bg-[#063D2E] text-[#D9AD52]">
              {status === "denied" || status === "unavailable" || status === "error" ? (
                <CameraOff className="size-6" />
              ) : (
                <QrCode className="size-6" />
              )}
            </span>

            <div className="max-w-xs space-y-1">
              <p className="font-serif text-base font-semibold text-[#F8F5EC]">
                {status === "denied"
                  ? "Camera Permission Blocked"
                  : status === "unavailable"
                    ? "Camera Not Available"
                    : status === "error"
                      ? "Camera Initialization Error"
                      : "Counter Camera Standby"}
              </p>
              <p className="text-xs leading-relaxed text-[#F8F5EC]/75">
                {errorMessage ??
                  "Launch your device camera to scan a patron's MANHAR QR pass (vastra:member:VST-XXXX)."}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Camera Action Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        {status === "scanning" ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={handleSwitchCamera}
              className="flex-1 rounded-xl"
            >
              <RefreshCw className="size-4 text-[#063D2E]" />
              <span>Switch Camera</span>
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="default"
              onClick={stopCamera}
              className="flex-1 rounded-xl"
            >
              <CameraOff className="size-4" />
              <span>Stop Camera</span>
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="default"
            size="lg"
            onClick={() => void startCamera()}
            disabled={status === "requesting"}
            className="w-full rounded-xl"
          >
            <Camera className="size-4 text-[#D9AD52]" />
            <span>
              {status === "denied" || status === "error"
                ? "Retry Camera Access"
                : "Start Camera Scanner"}
            </span>
          </Button>
        )}
      </div>

      {/* Scan Validation Error Banner */}
      {scanError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p className="leading-relaxed font-medium">{scanError}</p>
        </div>
      )}

      {/* Convenient Prototype Quick-Scan Simulator (for desktops without webcam) */}
      <div className="space-y-2 rounded-xl border border-dashed border-[#D8D0BE] bg-[#FDFBF7] p-3.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#063D2E]">
          <Sparkles className="size-3.5 text-[#D9AD52]" />
          <span>Demo QR Simulation (No Webcam Needed)</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DEMO_QR_PAYLOADS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                if (status === "scanning") stopCamera()
                onQrDecoded(sample.payload)
              }}
              className="cursor-pointer rounded-lg border border-[#E5DFCF] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1C2321] transition-colors hover:border-[#063D2E]/40 hover:bg-[#F8F5EC]"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>
    </SurfaceCard>
  )
}
