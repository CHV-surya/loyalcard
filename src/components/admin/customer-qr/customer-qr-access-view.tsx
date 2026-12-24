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
import type { AdminWorkspaceScope, BusinessCode } from "@/constants/businesses"
import type { AppRole } from "@/lib/rbac"
import { useStoreAuth } from "@/hooks/use-auth"
import { useMounted } from "@/hooks/use-mounted"
import {
  getCustomerEntryQrConfigs,
  resolveLiveAppOrigin,
  type CustomerEntryQrItem,
} from "@/lib/app-origin"
import { vastraToast } from "@/lib/toast"

/**
 * Renders a high-resolution, print-ready PNG from an existing rendered QRCodeSVG element
 * so staff can download the active business QR directly without duplicating QR generation logic.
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

interface CustomerQrAccessViewProps {
  initialRole?: AppRole
  initialBusinessCode?: BusinessCode
  initialActiveScope?: AdminWorkspaceScope
}

export function CustomerQrAccessView({
  initialRole,
  initialBusinessCode,
  initialActiveScope,
}: CustomerQrAccessViewProps = {}) {
  const mounted = useMounted()
  const { user, business, activeScope, isOverallOverview, isAuthenticated } =
    useStoreAuth()
  const origin = resolveLiveAppOrigin(mounted)
  const qrConfigs = React.useMemo(
    () => getCustomerEntryQrConfigs(origin),
    [origin]
  )

  const effectiveRole: AppRole = isAuthenticated
    ? user.role
    : (initialRole ?? user.role)
  const effectiveBusinessCode: BusinessCode = isAuthenticated
    ? business.code
    : (initialBusinessCode ?? business.code)
  const effectiveActiveScope: AdminWorkspaceScope = isAuthenticated
    ? activeScope
    : (initialActiveScope ?? activeScope)
  const effectiveIsOverall = isAuthenticated
    ? isOverallOverview
    : effectiveActiveScope === "OVERALL"

  // For Super Admin in OVERALL overview, default to MANHAR and allow switching
  // one business at a time without displaying both QR codes together.
  const [overallSelectedBiz, setOverallSelectedBiz] =
    React.useState<BusinessCode>("MANHAR")

  const targetBusinessCode: BusinessCode = React.useMemo(() => {
    if (effectiveRole !== "admin") {
      return effectiveBusinessCode
    }
    if (effectiveActiveScope === "MANHAR") return "MANHAR"
    if (
      effectiveActiveScope === "ATTACH_VIZAG" ||
      effectiveActiveScope === "ATTACH_BOBBILI"
    ) {
      return "ATTACH"
    }
    return overallSelectedBiz
  }, [
    effectiveRole,
    effectiveBusinessCode,
    effectiveActiveScope,
    overallSelectedBiz,
  ])

  const activeQr = React.useMemo(() => {
    return (
      qrConfigs.find((q) => q.businessCode === targetBusinessCode) ??
      qrConfigs[0]
    )
  }, [qrConfigs, targetBusinessCode])

  const [fullScreenOpen, setFullScreenOpen] = React.useState(false)
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null)
  const [downloadingCode, setDownloadingCode] = React.useState<string | null>(
    null
  )
  const svgRef = React.useRef<SVGSVGElement | null>(null)

  React.useEffect(() => {
    if (!fullScreenOpen) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFullScreenOpen(false)
      }
    }
    const onFsChange = () => {
      if (!document.fullscreenElement && fullScreenOpen) {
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
      const ok = await downloadQrSvgAsPng(svgRef.current, item)
      if (ok) {
        vastraToast.success(
          "QR downloaded",
          `Saved ${item.downloadFilename} ready for counter display or printing.`
        )
      } else {
        vastraToast.error(
          "Unable to download QR",
          "Please wait for the QR code to finish loading and try again."
        )
      }
    } catch {
      vastraToast.error("Unable to download QR", "Please try again.")
    } finally {
      setDownloadingCode(null)
    }
  }

  const isManhar = activeQr.businessCode === "MANHAR"
  const headerBg = isManhar ? "#063D2E" : "#142B4A"
  const deepBg = isManhar ? "#022B20" : "#0D1F36"
  const goldColor = isManhar ? "#D9AD52" : "#D6B15E"
  const cardBg = isManhar ? "#FDFBF7" : "#FFFFFF"
  const isCopied = copiedCode === activeQr.businessCode
  const isDownloading = downloadingCode === activeQr.businessCode

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Counter Display · Customer QR Access"
        title={isManhar ? "MANHAR Customer QR Access" : "ATTACH QR Access"}
        description={
          isManhar
            ? "Show customers the MANHAR Shopping Mall QR code to register or sign in."
            : "Show customers the ATTACH QR code to register or sign in."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {effectiveRole === "admin" && effectiveIsOverall && (
              <div
                role="tablist"
                aria-label="Select business QR"
                className="inline-flex items-center rounded-xl border border-[#E4E8ED] bg-white p-1 shadow-xs"
              >
                {(["MANHAR", "ATTACH"] as const).map((code) => {
                  const selected = targetBusinessCode === code
                  return (
                    <button
                      key={code}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      data-testid={`qr-scope-tab-${code.toLowerCase()}`}
                      onClick={() => setOverallSelectedBiz(code)}
                      className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
                      style={
                        selected
                          ? {
                              backgroundColor:
                                code === "MANHAR" ? "#063D2E" : "#142B4A",
                              color: "#FFFFFF",
                            }
                          : { color: "#687386" }
                      }
                    >
                      {code}
                    </button>
                  )
                })}
              </div>
            )}

            <Button
              type="button"
              size="lg"
              data-testid="show-qr-fullscreen-btn"
              onClick={() => void openFullScreen()}
              className="rounded-xl shadow-vastra-sm"
            >
              <Maximize2 className="size-4" />
              <span>Show QR Code Full Screen</span>
            </Button>
          </div>
        }
      />

      {/* Single Business-Specific QR Card */}
      <div className="mx-auto max-w-xl">
        <section
          key={activeQr.businessCode}
          data-testid={`admin-qr-card-${activeQr.businessCode.toLowerCase()}`}
          data-qr-destination={activeQr.url}
          className="flex flex-col overflow-hidden rounded-2xl border shadow-vastra-sm transition-shadow hover:shadow-vastra"
          style={{
            backgroundColor: cardBg,
            borderColor: `${goldColor}66`,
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
            <div className="flex min-w-0 items-center gap-3">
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
                  {activeQr.businessName}
                </h2>
                <p className="text-xs text-white/75">{activeQr.subtitle}</p>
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
              <span>{activeQr.businessCode}</span>
            </span>
          </div>

          {/* Large Scannable QR Centerpiece */}
          <div className="flex flex-1 flex-col items-center px-6 py-8 text-center">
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

            <div className="mt-5 flex size-[280px] items-center justify-center rounded-3xl border-2 border-[#E4E8ED] bg-white p-5 shadow-vastra-sm">
              {origin ? (
                <QRCodeSVG
                  ref={svgRef}
                  value={activeQr.url}
                  size={240}
                  bgColor="#FFFFFF"
                  fgColor="#000000"
                  level="M"
                  includeMargin
                  title={`${activeQr.businessName} Customer Registration & Login QR Code`}
                />
              ) : (
                <div
                  className="size-[240px] animate-pulse rounded-xl bg-[#F7F8FA]"
                  aria-hidden="true"
                />
              )}
            </div>

            <p className="mt-4 text-xs text-[#687386]">{activeQr.description}</p>

            <div className="mt-3 w-full rounded-xl border border-[#E4E8ED] bg-white px-3.5 py-2 font-mono text-xs break-all text-[#202833]">
              {activeQr.url}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                data-testid={`download-qr-${activeQr.businessCode.toLowerCase()}`}
                disabled={!origin || isDownloading}
                onClick={() => void handleDownloadQr(activeQr)}
                className="inline-flex h-10.5 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-vastra-sm transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ backgroundColor: headerBg }}
              >
                <Download className="size-4" />
                <span>{isDownloading ? "Processing..." : "Download QR"}</span>
              </button>

              <button
                type="button"
                data-testid={`copy-link-${activeQr.businessCode.toLowerCase()}`}
                disabled={!origin}
                onClick={() => void handleCopyLink(activeQr)}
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
      </div>

      {/* Full-Screen Billing Counter Display Mode (Selected Business Only) */}
      {fullScreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-Screen ${activeQr.businessName} QR Display`}
          data-testid="qr-fullscreen-overlay"
          className="fixed inset-0 z-[100] flex flex-col overflow-y-auto bg-[#FDFBF7] text-[#202833]"
        >
          {/* Minimal Full-Screen Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E8ED] bg-white px-5 py-4 sm:px-8">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-[#142B4A] uppercase">
                Counter Display · {activeQr.businessName}
              </p>
              <p className="font-serif text-lg font-semibold text-[#202833] sm:text-xl">
                Scan the QR code to register or access your loyalty account.
              </p>
            </div>

            <button
              type="button"
              data-testid="exit-qr-fullscreen-btn"
              onClick={() => void exitFullScreen()}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-vastra-sm transition-opacity hover:opacity-90"
              style={{ backgroundColor: headerBg }}
            >
              <Minimize2 className="size-4" />
              <span>Exit Full Screen</span>
            </button>
          </div>

          {/* Centered Large Business QR Card */}
          <div className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-5 py-8 sm:px-8">
            <div
              data-testid={`fullscreen-qr-${activeQr.businessCode.toLowerCase()}`}
              className="flex w-full flex-col items-center overflow-hidden rounded-3xl border-2 bg-white shadow-vastra-lg"
              style={{ borderColor: `${goldColor}99` }}
            >
              <div
                className="w-full px-6 py-6 text-center text-white"
                style={{
                  backgroundColor: headerBg,
                  borderBottom: `4px solid ${goldColor}`,
                }}
              >
                <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl">
                  {activeQr.businessName}
                </h2>
                <p
                  className="mt-1 text-xs font-semibold tracking-[0.2em] uppercase"
                  style={{ color: goldColor }}
                >
                  Scan to Register or Login
                </p>
              </div>

              <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-10">
                <div className="flex items-center justify-center rounded-3xl border-2 border-[#E4E8ED] bg-white p-6 shadow-xs">
                  {origin ? (
                    <QRCodeSVG
                      value={activeQr.url}
                      size={340}
                      className="h-auto w-full max-w-[340px]"
                      bgColor="#FFFFFF"
                      fgColor="#000000"
                      level="M"
                      includeMargin
                      title={`${activeQr.businessName} Full-Screen QR Code`}
                    />
                  ) : (
                    <div
                      className="size-[340px] animate-pulse rounded-xl bg-[#F7F8FA]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <p
                  className="mt-6 text-center text-sm font-semibold sm:text-base"
                  style={{ color: deepBg }}
                >
                  Scan the QR code to register or access your loyalty account.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
