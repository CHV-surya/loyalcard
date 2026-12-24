"use client"

import * as React from "react"
import { QRCodeSVG } from "qrcode.react"
import {
  Check,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  QrCode,
  Sparkles,
} from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { useMounted } from "@/hooks/use-mounted"
import {
  getCustomerEntryQrConfigs,
  resolveLiveAppOrigin,
  type CustomerEntryQrItem,
} from "@/lib/app-origin"
import { vastraToast } from "@/lib/toast"

/**
 * Renders a high-resolution, print-ready PNG from an existing rendered QRCodeSVG element
 * so staff can download either business QR directly without duplicating QR generation logic.
 */
async function downloadQrSvgAsPng(
  svgElement: SVGSVGElement | null,
  item: CustomerEntryQrItem
): Promise<boolean> {
  if (!svgElement) return false

  const isManhar = item.businessCode === "MANHAR"
  const brandPrimary = isManhar ? "#063D2E" : "#142B4A"
  const brandGold = isManhar ? "#D9AD52" : "#D6B15E"

  const serializer = new XMLSerializer()
  const svgString = serializer.serializeToString(svgElement)
  const svgBlob = new Blob([svgString], {
    type: "image/svg+xml;charset=utf-8",
  })
  const objectUrl = URL.createObjectURL(svgBlob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error("Failed to render QR SVG"))
      image.src = objectUrl
    })

    const width = 960
    const height = 1140
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return false

    // Outer white print card
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, width, height)

    // Top brand header band
    ctx.fillStyle = brandPrimary
    ctx.fillRect(0, 0, width, 180)
    ctx.fillStyle = brandGold
    ctx.fillRect(0, 174, width, 6)

    ctx.fillStyle = "#FFFFFF"
    ctx.font = "bold 46px Georgia, serif"
    ctx.textAlign = "center"
    ctx.fillText(item.businessName, width / 2, 92)

    ctx.fillStyle = brandGold
    ctx.font = "600 22px system-ui, sans-serif"
    ctx.fillText("SCAN TO REGISTER OR LOGIN", width / 2, 140)

    // Large crisp QR centered with quiet zone
    const qrSize = 680
    const qrX = (width - qrSize) / 2
    const qrY = 230
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48)
    ctx.strokeStyle = "#E4E8ED"
    ctx.lineWidth = 3
    ctx.strokeRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48)
    ctx.drawImage(img, qrX, qrY, qrSize, qrSize)

    // Bottom caption & URL
    ctx.fillStyle = "#202833"
    ctx.font = "600 26px system-ui, sans-serif"
    ctx.fillText(
      "Scan the QR code to register or access your loyalty account.",
      width / 2,
      995
    )

    ctx.fillStyle = "#687386"
    ctx.font = "500 22px monospace"
    ctx.fillText(item.url, width / 2, 1055)

    const pngUrl = canvas.toDataURL("image/png")
    const link = document.createElement("a")
    link.href = pngUrl
    link.download = item.downloadFilename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    return true
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function CustomerQrAccessView() {
  const mounted = useMounted()
  const origin = resolveLiveAppOrigin(mounted)
  const qrConfigs = React.useMemo(
    () => getCustomerEntryQrConfigs(origin),
    [origin]
  )

  const [fullScreenOpen, setFullScreenOpen] = React.useState(false)
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null)
  const [downloadingCode, setDownloadingCode] = React.useState<string | null>(
    null
  )
  const svgRefs = React.useRef<Record<string, SVGSVGElement | null>>({})

  // Sync Escape key & browser native fullscreen exit cleanly
  React.useEffect(() => {
    if (!fullScreenOpen) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFullScreenOpen(false)
      }
    }
    const onFsChange = () => {
      if (!document.fullscreenElement && fullScreenOpen) {
        // Keep overlay responsive even if browser fullscreen was exited via Esc
        setFullScreenOpen(false)
      }
    }

    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("fullscreenchange", onFsChange)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("fullscreenchange", onFsChange)
    }
  }, [fullScreenOpen])

  const openFullScreen = async () => {
    setFullScreenOpen(true)
    try {
      if (
        typeof document !== "undefined" &&
        document.documentElement.requestFullscreen &&
        !document.fullscreenElement
      ) {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      // Full-viewport overlay still displays cleanly if browser blocks native fullscreen
    }
  }

  const exitFullScreen = async () => {
    setFullScreenOpen(false)
    try {
      if (
        typeof document !== "undefined" &&
        document.fullscreenElement &&
        document.exitFullscreen
      ) {
        await document.exitFullscreen()
      }
    } catch {
      // ignore
    }
  }

  const handleCopyLink = async (item: CustomerEntryQrItem) => {
    try {
      await navigator.clipboard.writeText(item.url)
      setCopiedCode(item.businessCode)
      vastraToast.success(`${item.businessName} link copied`, item.url)
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === item.businessCode ? null : prev))
      }, 2000)
    } catch {
      vastraToast.error(
        "Unable to copy link",
        "Please copy the URL displayed on the card."
      )
    }
  }

  const handleDownloadQr = async (item: CustomerEntryQrItem) => {
    setDownloadingCode(item.businessCode)
    try {
      const ok = await downloadQrSvgAsPng(
        svgRefs.current[item.businessCode] ?? null,
        item
      )
      if (ok) {
        vastraToast.success(
          "QR downloaded",
          `Saved ${item.downloadFilename} ready for counter display or printing.`
        )
      } else {
        vastraToast.error(
          "Unable to download QR",
          "Wait a moment for the QR code to finish rendering and try again."
        )
      }
    } catch {
      vastraToast.error("Unable to download QR", "Please try again.")
    } finally {
      setDownloadingCode(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Counter Display · Read-Only Customer Access"
        title="Customer QR Access"
        description="Show customers the right QR code to register or sign in to MANHAR Shopping Mall or ATTACH Loyalty Club."
        actions={
          <Button
            type="button"
            size="lg"
            data-testid="show-qr-fullscreen-btn"
            onClick={() => void openFullScreen()}
            className="rounded-xl shadow-vastra-sm"
          >
            <Maximize2 className="size-4" />
            <span>Show QR Codes Full Screen</span>
          </Button>
        }
      />

      {/* Two Large Business QR Cards Side by Side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {qrConfigs.map((item) => {
          const isManhar = item.businessCode === "MANHAR"
          // Explicit brand hexes via inline styles so MANHAR always renders Forest Green + Gold
          // and ATTACH always renders Midnight Navy + Gold regardless of active Admin workspace theme.
          const headerBg = isManhar ? "#063D2E" : "#142B4A"
          const deepBg = isManhar ? "#022B20" : "#0D1F36"
          const goldColor = isManhar ? "#D9AD52" : "#D6B15E"
          const cardBg = isManhar ? "#FDFBF7" : "#FFFFFF"
          const borderHex = isManhar ? "#D9AD52" : "#D6B15E"
          const isCopied = copiedCode === item.businessCode
          const isDownloading = downloadingCode === item.businessCode

          return (
            <section
              key={item.businessCode}
              data-testid={`admin-qr-card-${item.businessCode.toLowerCase()}`}
              data-qr-destination={item.url}
              className="flex flex-col overflow-hidden rounded-2xl border shadow-vastra-sm transition-shadow hover:shadow-vastra"
              style={{
                backgroundColor: cardBg,
                borderColor: `${borderHex}66`,
              }}
            >
              {/* Branded Card Header */}
              <div
                className="flex items-center justify-between gap-3 px-6 py-5 text-white"
                style={{
                  backgroundColor: headerBg,
                  borderBottom: `3px solid ${goldColor}`,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="flex size-11 shrink-0 items-center justify-center rounded-xl border"
                    style={{
                      backgroundColor: deepBg,
                      borderColor: `${goldColor}55`,
                      color: goldColor,
                    }}
                  >
                    <QrCode className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate font-serif text-xl font-semibold text-white">
                      {item.businessName}
                    </h2>
                    <p className="text-xs text-white/75">{item.subtitle}</p>
                  </div>
                </div>

                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide uppercase"
                  style={{
                    backgroundColor: goldColor,
                    color: deepBg,
                  }}
                >
                  <Sparkles className="size-3" />
                  <span>{item.businessCode}</span>
                </span>
              </div>

              {/* Large Scannable QR Centerpiece */}
              <div className="flex flex-1 flex-col items-center px-6 py-7 text-center">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-semibold tracking-wide uppercase"
                  style={{
                    backgroundColor: "#FFFFFF",
                    borderColor: `${goldColor}88`,
                    color: deepBg,
                  }}
                >
                  Scan to Register or Login
                </span>

                <div className="mt-5 flex size-[268px] items-center justify-center rounded-3xl border-2 border-[#E4E8ED] bg-white p-5 shadow-vastra-sm">
                  {origin ? (
                    <QRCodeSVG
                      ref={(node) => {
                        svgRefs.current[item.businessCode] = node
                      }}
                      value={item.url}
                      size={228}
                      bgColor="#FFFFFF"
                      fgColor="#000000"
                      level="M"
                      includeMargin
                      title={`${item.businessName} Customer Registration & Login QR Code`}
                    />
                  ) : (
                    <div
                      className="size-[228px] animate-pulse rounded-xl bg-[#F7F8FA]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <p className="mt-4 text-xs text-[#687386]">{item.description}</p>

                <div className="mt-3 w-full rounded-xl border border-[#E4E8ED] bg-white px-3.5 py-2 font-mono text-xs break-all text-[#202833]">
                  {item.url}
                </div>

                {/* Action Buttons */}
                <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid={`download-qr-${item.businessCode.toLowerCase()}`}
                    disabled={!origin || isDownloading}
                    onClick={() => void handleDownloadQr(item)}
                    className="inline-flex h-10.5 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-vastra-sm transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ backgroundColor: headerBg }}
                  >
                    <Download className="size-4" />
                    <span>{isDownloading ? "Preparing..." : "Download QR"}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`copy-link-${item.businessCode.toLowerCase()}`}
                    disabled={!origin}
                    onClick={() => void handleCopyLink(item)}
                    className="inline-flex h-10.5 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-semibold shadow-xs transition-colors hover:bg-[#F7F8FA] disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      borderColor: `${headerBg}45`,
                      color: headerBg,
                    }}
                  >
                    {isCopied ? (
                      <>
                        <Check className="size-4" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-4" />
                        <span>Copy Customer Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>
          )
        })}
      </div>

      {/* Full-Screen Billing Counter Display Mode */}
      {fullScreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-Screen Customer QR Counter Display"
          data-testid="qr-fullscreen-overlay"
          className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-[#FDFBF7] text-[#202833]"
        >
          {/* Minimal Full-Screen Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E8ED] bg-white px-5 py-4 sm:px-8">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#142B4A] uppercase">
                Counter Display · Customer QR Access
              </p>
              <p className="font-serif text-lg font-semibold text-[#202833] sm:text-xl">
                Scan the QR code to register or access your loyalty account.
              </p>
            </div>

            <button
              type="button"
              data-testid="exit-qr-fullscreen-btn"
              onClick={() => void exitFullScreen()}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#142B4A]/25 bg-[#142B4A] px-4 text-sm font-semibold text-white shadow-vastra-sm transition-opacity hover:opacity-90"
            >
              <Minimize2 className="size-4" />
              <span>Exit Full Screen</span>
            </button>
          </div>

          {/* Large Side-by-Side Counter QR Cards */}
          <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-5 py-8 sm:px-8">
            <div className="grid w-full grid-cols-1 gap-8 md:grid-cols-2">
              {qrConfigs.map((item) => {
                const isManhar = item.businessCode === "MANHAR"
                const headerBg = isManhar ? "#063D2E" : "#142B4A"
                const deepBg = isManhar ? "#022B20" : "#0D1F36"
                const goldColor = isManhar ? "#D9AD52" : "#D6B15E"

                return (
                  <div
                    key={`fs-${item.businessCode}`}
                    data-testid={`fullscreen-qr-${item.businessCode.toLowerCase()}`}
                    className="flex flex-col items-center overflow-hidden rounded-3xl border-2 bg-white shadow-vastra-lg"
                    style={{ borderColor: `${goldColor}99` }}
                  >
                    <div
                      className="w-full px-6 py-5 text-center text-white"
                      style={{
                        backgroundColor: headerBg,
                        borderBottom: `4px solid ${goldColor}`,
                      }}
                    >
                      <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl">
                        {item.businessName}
                      </h2>
                      <p
                        className="mt-1 text-xs font-semibold tracking-[0.2em] uppercase"
                        style={{ color: goldColor }}
                      >
                        Scan to Register or Login
                      </p>
                    </div>

                    <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-8">
                      <div className="flex items-center justify-center rounded-3xl border-2 border-[#E4E8ED] bg-white p-5 shadow-xs">
                        {origin ? (
                          <QRCodeSVG
                            value={item.url}
                            size={300}
                            className="h-auto w-full max-w-[300px]"
                            bgColor="#FFFFFF"
                            fgColor="#000000"
                            level="M"
                            includeMargin
                            title={`${item.businessName} Full-Screen QR Code`}
                          />
                        ) : (
                          <div
                            className="size-[300px] animate-pulse rounded-xl bg-[#F7F8FA]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <p
                        className="mt-5 text-center text-sm font-semibold"
                        style={{ color: deepBg }}
                      >
                        Scan the QR code to register or access your loyalty
                        account.
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
