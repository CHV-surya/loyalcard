"use client"

import * as React from "react"
import Link from "next/link"
import { QRCodeSVG } from "qrcode.react"
import { Copy, ExternalLink, MapPin, QrCode } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { Button } from "@/components/ui/button"
import { useStoreAuth } from "@/hooks/use-auth"
import { useMounted } from "@/hooks/use-mounted"
import { resolveLiveAppOrigin } from "@/lib/app-origin"
import { vastraToast } from "@/lib/toast"

/**
 * Generates the live, scannable Customer Entry QR Code for the authenticated business.
 * Always encodes the exact live URL origin the application is currently served from.
 * - ATTACH -> opens `${origin}/login/attach` (Vizag & Bobbili location selection + login/register)
 * - MANHAR -> opens `${origin}/customer` (existing MANHAR customer entry point)
 */
export function CustomerEntryQrPanel() {
  const { business, locations } = useStoreAuth()
  const mounted = useMounted()
  const origin = resolveLiveAppOrigin(mounted)

  const entryPath = business.code === "ATTACH" ? "/login/attach" : "/customer"
  const fullUrl = origin ? `${origin}${entryPath}` : entryPath

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl)
      vastraToast.success("Entry link copied", fullUrl)
    } catch {
      vastraToast.error("Unable to copy link", "Copy the URL shown below manually.")
    }
  }

  return (
    <SurfaceCard padding="md" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            <QrCode className="size-3.5 text-[#D9AD52]" />
            <span>{business.name} Customer Entry QR</span>
          </p>
          <h3 className="font-serif text-lg font-semibold text-[#1C2321]">
            Store Counter QR Code
          </h3>
          <p className="text-xs text-[#5B6662]">
            {business.code === "ATTACH"
              ? "Customers scanning this QR code go directly to ATTACH login & registration with Vizag and Bobbili location selection."
              : "Customers scanning this QR code go directly to the MANHAR Shopping Mall customer loyalty portal."}
          </p>
        </div>

        {locations.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {locations.map((loc) => (
              <span
                key={loc.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#D9AD52]/45 bg-[#F3E8CE]/70 px-2.5 py-0.5 text-[11px] font-semibold text-[#022B20]"
              >
                <MapPin className="size-3 text-[#063D2E]" />
                {loc.shortName}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-5 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-5 sm:flex-row sm:items-center">
        <div className="flex size-[184px] items-center justify-center rounded-2xl border-2 border-[#063D2E]/15 bg-white p-3.5 shadow-vastra-sm">
          {origin ? (
            <QRCodeSVG
              value={fullUrl}
              size={156}
              bgColor="#FFFFFF"
              fgColor={business.code === "ATTACH" ? "#0D1F36" : "#063D2E"}
              level="M"
              includeMargin
            />
          ) : (
            <div
              className="size-[156px] animate-pulse rounded-lg bg-[#F7F8FA]"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
              Direct Entry URL
            </p>
            <p className="mt-1 break-all rounded-xl border border-[#E5DFCF] bg-white px-3 py-2 font-mono text-xs text-[#063D2E]">
              {fullUrl}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopy()}
              className="rounded-xl"
            >
              <Copy className="size-3.5 text-[#063D2E]" />
              <span>Copy URL</span>
            </Button>
            <Link
              href={entryPath}
              target="_blank"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#063D2E] px-3 text-xs font-semibold text-[#F8F5EC] transition-colors hover:bg-[#0B4F3C]"
            >
              <ExternalLink className="size-3.5 text-[#D9AD52]" />
              <span>Open {business.name} Entry Page</span>
            </Link>
          </div>
        </div>
      </div>
    </SurfaceCard>
  )
}
