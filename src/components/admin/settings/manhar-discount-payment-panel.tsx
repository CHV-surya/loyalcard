"use client"

import * as React from "react"
import {
  AlertCircle,
  Cake,
  Loader2,
  Percent,
  QrCode,
  Save,
  Trash2,
  Upload,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { FormInput } from "@/components/shared/form-input"
import { Button } from "@/components/ui/button"
import {
  calculateManharDiscount,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import { vastraToast } from "@/lib/toast"

export function ManharDiscountPaymentPanel() {
  const [manharDiscountPercent, setManharDiscountPercent] = React.useState(10)
  const [storeTimezone, setStoreTimezone] = React.useState("Asia/Kolkata")
  const [birthdayBenefitMode, setBirthdayBenefitMode] =
    React.useState<BirthdayBenefitMode>("capped_credit")
  const [phonepeQrImageUrl, setPhonepeQrImageUrl] = React.useState("")
  const [adminWhatsappNumber, setAdminWhatsappNumber] =
    React.useState("+918041289400")
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [uploadingQr, setUploadingQr] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const qrInputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/store/settings", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          settings?: {
            manharDiscountPercent?: number
            storeTimezone?: string
            birthdayBenefitMode?: BirthdayBenefitMode
            phonepeQrImageUrl?: string
            adminWhatsappNumber?: string
          }
          error?: string
        } | null
        if (!res.ok) throw new Error(data?.error || "Unable to load settings.")
        return data?.settings
      })
      .then((s) => {
        if (cancelled) return
        if (s) {
          setManharDiscountPercent(s.manharDiscountPercent ?? 10)
          setStoreTimezone(s.storeTimezone || "Asia/Kolkata")
          setBirthdayBenefitMode(
            s.birthdayBenefitMode === "discount" ? "discount" : "capped_credit"
          )
          setPhonepeQrImageUrl(s.phonepeQrImageUrl ?? "")
          setAdminWhatsappNumber(s.adminWhatsappNumber || "+918041289400")
        }
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : "Failed to load settings.")
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      vastraToast.error("Unsupported file", "Upload a JPG, PNG, or WEBP QR image.")
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      vastraToast.error("File too large", "QR image must be 3 MB or smaller.")
      return
    }

    setUploadingQr(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("entityType", "general")
      const res = await fetch("/api/media/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      })
      const data = (await res.json().catch(() => null)) as {
        asset?: { url: string }
        error?: string
      } | null
      if (!res.ok || !data?.asset?.url) {
        vastraToast.error(
          "Upload failed",
          data?.error || "Could not upload PhonePe QR image."
        )
        return
      }
      setPhonepeQrImageUrl(data.asset.url)
      vastraToast.success(
        "PhonePe QR uploaded",
        "Click Save Configuration to publish this QR to customers."
      )
    } finally {
      setUploadingQr(false)
      if (qrInputRef.current) qrInputRef.current.value = ""
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/store/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          manharDiscountPercent,
          storeTimezone,
          birthdayBenefitMode,
          phonepeQrImageUrl,
          adminWhatsappNumber,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      if (!res.ok) {
        const msg = data?.error || "Unable to save MANHAR discount & payment settings."
        setError(msg)
        vastraToast.error("Save failed", msg)
        return
      }
      vastraToast.success(
        "MANHAR Discount & Payment Settings Saved",
        "Applied to all future bills and upgrade requests without modifying historical records."
      )
    } catch {
      setError("Network error while saving settings.")
    } finally {
      setSaving(false)
    }
  }

  const sampleBill = 9999
  const silverSample = calculateManharDiscount({
    originalAmountInr: sampleBill,
    manharDiscountPercent,
    tier: "silver",
  })
  const goldSample = calculateManharDiscount({
    originalAmountInr: sampleBill,
    manharDiscountPercent,
    tier: "gold",
  })
  const platSample = calculateManharDiscount({
    originalAmountInr: sampleBill,
    manharDiscountPercent,
    tier: "platinum",
  })

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Percent className="size-4 text-[#063D2E]" />
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            MANHAR Discount, Birthday Benefit &amp; PhonePe Upgrade Settings
          </h2>
        </div>
        <p className="text-xs text-[#5B6662]">
          Configure the base MANHAR discount percentage (Silver gets 50% of base,
          Gold 80%, Platinum 100%), birthday benefit mode, and PhonePe QR /
          WhatsApp details for membership upgrade payments.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-[#5B6662]">
          <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
          <span>Loading MANHAR discount configuration…</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* Discount & Birthday Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormInput
              label="MANHAR Base Discount (%)"
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={manharDiscountPercent}
              onChange={(e) =>
                setManharDiscountPercent(
                  Math.min(100, Math.max(0, Number(e.target.value) || 0))
                )
              }
              required
            />

            <div className="space-y-1.5">
              <label className="text-xs font-semibold tracking-wide text-[#1C2321]">
                Birthday Benefit Mode
              </label>
              <select
                value={birthdayBenefitMode}
                onChange={(e) =>
                  setBirthdayBenefitMode(
                    e.target.value === "discount" ? "discount" : "capped_credit"
                  )
                }
                className="h-10 w-full rounded-xl border border-[#E5DFCF] bg-white px-3 text-sm text-[#1C2321] focus:border-[#063D2E] focus:outline-none"
              >
                <option value="capped_credit">
                  Capped Bill Credit (Default · Gold ₹500 / Platinum ₹700)
                </option>
                <option value="discount">
                  Direct Birthday Discount (Gold ₹500 / Platinum ₹700)
                </option>
              </select>
            </div>

            <FormInput
              label="Store Timezone (3-Day Birthday Window)"
              value={storeTimezone}
              onChange={(e) => setStoreTimezone(e.target.value)}
              placeholder="Asia/Kolkata"
              required
            />
          </div>

          {/* Live Calculation Preview on ₹9,999 */}
          <div className="rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4 text-xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#063D2E]">
                Live Preview on ₹9,999 Bill ({manharDiscountPercent}% Base = ₹
                {silverSample.baseDiscountInr.toFixed(2)})
              </p>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#5B6662]">
                <Cake className="size-3.5 text-[#B58A33]" />
                Birthday Window: Day Before · Birthday · Day After ({storeTimezone})
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E5DFCF] bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Silver (50% of base)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Discount: ₹{silverSample.customerDiscountInr.toFixed(2)} ·
                  Pay: ₹{silverSample.finalPayableInr.toFixed(2)}
                </p>
                <p className="mt-0.5 text-[10px] text-[#7A847F]">
                  No birthday benefit
                </p>
              </div>
              <div className="rounded-xl border border-[#D9AD52]/50 bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Gold (80% of base)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Discount: ₹{goldSample.customerDiscountInr.toFixed(2)} · Pay:
                  ₹{goldSample.finalPayableInr.toFixed(2)}
                </p>
                <p className="mt-0.5 text-[10px] text-[#8B6418]">
                  + ₹500 annual birthday benefit
                </p>
              </div>
              <div className="rounded-xl border border-[#063D2E]/40 bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Platinum (100% of base)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Discount: ₹{platSample.customerDiscountInr.toFixed(2)} · Pay:
                  ₹{platSample.finalPayableInr.toFixed(2)}
                </p>
                <p className="mt-0.5 text-[10px] text-[#063D2E]">
                  + ₹700 annual birthday benefit
                </p>
              </div>
            </div>
          </div>

          {/* PhonePe QR & WhatsApp Configuration */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#EFEADE] pt-4 md:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C2321]">
                  <QrCode className="size-3.5 text-[#063D2E]" />
                  <span>PhonePe / UPI Payment QR Image</span>
                </label>
                {phonepeQrImageUrl && (
                  <button
                    type="button"
                    onClick={() => setPhonepeQrImageUrl("")}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive hover:underline"
                  >
                    <Trash2 className="size-3" />
                    Remove QR
                  </button>
                )}
              </div>

              <input
                ref={qrInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadQr}
                className="hidden"
              />

              <div className="flex items-center gap-3">
                {phonepeQrImageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={phonepeQrImageUrl}
                    alt="MANHAR PhonePe Payment QR"
                    className="size-24 rounded-xl border border-[#E5DFCF] bg-white object-contain p-1"
                  />
                ) : (
                  <div className="flex size-24 items-center justify-center rounded-xl border border-dashed border-[#D8D0BE] bg-[#FDFBF7] text-[#8A928E]">
                    <QrCode className="size-7" />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingQr}
                    onClick={() => qrInputRef.current?.click()}
                  >
                    {uploadingQr ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        <span>Uploading…</span>
                      </>
                    ) : (
                      <>
                        <Upload className="size-3.5" />
                        <span>
                          {phonepeQrImageUrl
                            ? "Replace PhonePe QR"
                            : "Upload PhonePe QR"}
                        </span>
                      </>
                    )}
                  </Button>
                  <p className="text-[11px] text-[#7A847F]">
                    Displayed in the Customer Payment tab for membership upgrades.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <FormInput
                label="Admin WhatsApp Number (for Payment Screenshot Verification)"
                value={adminWhatsappNumber}
                onChange={(e) => setAdminWhatsappNumber(e.target.value)}
                placeholder="+91 98765 43210"
                required
              />
              <p className="text-[11px] leading-relaxed text-[#5B6662]">
                Include country code (e.g. <code>+919876543210</code>). Customers
                who click &ldquo;I Have Paid&rdquo; receive a WhatsApp button
                addressed to this number with prefilled upgrade details.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Save className="size-4 text-[#D9AD52]" />
                  <span>Save MANHAR Discount &amp; Payment Settings</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </SurfaceCard>
  )
}
