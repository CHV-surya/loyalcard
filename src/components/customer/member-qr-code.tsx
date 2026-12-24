"use client"

import * as React from "react"
import { QRCodeSVG } from "qrcode.react"
import { Check, Copy, Maximize2, ShieldCheck, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { vastraToast } from "@/lib/toast"

interface MemberQrCodeProps {
  membershipId: string
  qrPayload: string
  memberName: string
  fullScreenOpen: boolean
  onFullScreenOpenChange: (open: boolean) => void
}

export function MemberQrCode({
  membershipId,
  qrPayload,
  memberName,
  fullScreenOpen,
  onFullScreenOpenChange,
}: MemberQrCodeProps) {
  const { business } = useCustomerAuth()
  const [copied, setCopied] = React.useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(membershipId)
      setCopied(true)
      vastraToast.success("Membership ID copied", membershipId)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      vastraToast.info("Membership ID", membershipId)
    }
  }

  return (
    <>
      <section className="rounded-2xl border border-[#E5DFCF] bg-white p-5 text-center shadow-vastra-sm">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            Counter Check-In Pass
          </p>
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Show QR Code at Store Counter
          </h2>
          <p className="text-xs leading-relaxed text-[#5B6662]">
            Present this pass to your {business.name} associate during checkout to
            identify your membership and earn stamps.
          </p>
        </div>

        {/* Scannable QR Container */}
        <div className="my-4 inline-flex flex-col items-center rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
          <div className="rounded-xl bg-white p-3 shadow-xs">
            <QRCodeSVG
              value={qrPayload}
              size={168}
              bgColor="#FFFFFF"
              fgColor="#063D2E"
              level="M"
              title={`${business.name} Membership QR for ${memberName} (${membershipId})`}
            />
          </div>
          <p className="mt-2.5 text-[10px] font-medium text-[#5B6662]">
            Member Identity Pass · {business.name}
          </p>
        </div>

        {/* Membership ID + Copy + Full-Screen CTA */}
        <div className="flex flex-col items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] px-3.5 py-2">
            <span className="text-[11px] text-[#5B6662]">ID:</span>
            <span className="font-mono text-xs font-bold tracking-wider text-[#063D2E]">
              {membershipId}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label="Copy membership ID"
            >
              {copied ? (
                <Check className="size-3.5 text-[#063D2E]" />
              ) : (
                <Copy className="size-3.5 text-[#5B6662]" />
              )}
            </Button>
          </div>

          <Button
            type="button"
            variant="default"
            size="lg"
            className="h-11 w-full rounded-xl"
            onClick={() => onFullScreenOpenChange(true)}
          >
            <Maximize2 className="size-4 text-[#D9AD52]" />
            <span>Open Full-Screen QR Pass</span>
          </Button>

          <p className="inline-flex items-center gap-1.5 text-[11px] text-[#7A847F]">
            <ShieldCheck className="size-3.5 shrink-0 text-[#063D2E]" />
            <span>
              Encodes membership identity only. Stamps are verified securely at billing.
            </span>
          </p>
        </div>
      </section>

      {/* Full-Screen High-Contrast QR Pass Overlay */}
      {fullScreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-Screen ${business.name} Membership QR Code`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#063D2E] px-5 py-6 text-[#F8F5EC] animate-in fade-in duration-150"
        >
          <div className="flex w-full max-w-[390px] items-center justify-between">
            <VastraLogo
              variant="light"
              size="sm"
              brandName={business.name}
              brandSubtitle={business.subtitle}
            />
            <button
              type="button"
              onClick={() => onFullScreenOpenChange(false)}
              className="flex size-10 cursor-pointer items-center justify-center rounded-full border border-[#F8F5EC]/20 bg-[#022B20] text-[#F8F5EC] transition-colors hover:border-[#D9AD52]"
              aria-label="Close full-screen QR view"
            >
              <X className="size-5" />
            </button>
          </div>

          <div className="my-auto w-full max-w-[360px] rounded-[28px] border border-[#D9AD52]/50 bg-white p-6 text-center text-[#1C2321] shadow-vastra-lg">
            <p className="text-[11px] font-semibold tracking-[0.2em] text-[#063D2E] uppercase">
              {business.name} Member Pass
            </p>
            <h3 className="mt-1 font-serif text-2xl font-semibold text-[#1C2321]">
              {memberName}
            </h3>

            <div className="my-6 flex justify-center">
              <div className="rounded-2xl border border-[#E5DFCF] bg-white p-4 shadow-vastra-sm">
                <QRCodeSVG
                  value={qrPayload}
                  size={220}
                  bgColor="#FFFFFF"
                  fgColor="#022B20"
                  level="H"
                  title={`Full-screen QR code for ${membershipId}`}
                />
              </div>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] px-4 py-2">
              <span className="font-mono text-sm font-bold tracking-widest text-[#063D2E]">
                {membershipId}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="cursor-pointer rounded p-1 text-[#5B6662] hover:text-[#063D2E]"
                aria-label="Copy membership ID"
              >
                {copied ? (
                  <Check className="size-4 text-[#063D2E]" />
                ) : (
                  <Copy className="size-4" />
                )}
              </button>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[#5B6662]">
              Hold your phone toward the {business.name} billing counter scanner. Keep
              screen brightness high for faster scanning.
            </p>
          </div>

          <div className="w-full max-w-[360px]">
            <Button
              type="button"
              variant="gold"
              size="lg"
              className="h-12 w-full rounded-xl"
              onClick={() => onFullScreenOpenChange(false)}
            >
              Done
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
