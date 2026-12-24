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
import { useStoreAuth } from "@/hooks/use-auth"
import { useStoreSettings } from "@/hooks/use-store-settings"
import {
  calculateCategoryBill,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import { vastraToast } from "@/lib/toast"

export function ManharDiscountPaymentPanel() {
  const { business } = useStoreAuth()
  const { storeInfo } = useStoreSettings()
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
        const msg =
          data?.error || "Unable to save birthday & upgrade payment settings."
        setError(msg)
        vastraToast.error("Save failed", msg)
        return
      }
      vastraToast.success(
        "Billing, Birthday & Payment Settings Saved",
        "Applied to all future bills and upgrade requests without modifying historical records."
      )
    } catch {
      setError("Network error while saving settings.")
    } finally {
      setSaving(false)
    }
  }

  // Reference example: Regular ₹6,500 + Offer ₹3,000 = ₹9,500, manual MANHAR Discount ₹650
  const silverSample = calculateCategoryBill({
    regularItemsAmountInr: 6500,
    offerItemsAmountInr: 3000,
    manharOfferDiscountInr: 650,
    tier: "silver",
  })
  const goldSample = calculateCategoryBill({
    regularItemsAmountInr: 6500,
    offerItemsAmountInr: 3000,
    manharOfferDiscountInr: 650,
    tier: "gold",
  })
  const platSample = calculateCategoryBill({
    regularItemsAmountInr: 6500,
    offerItemsAmountInr: 3000,
    manharOfferDiscountInr: 650,
    tier: "platinum",
  })

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Percent className="size-4 text-[#063D2E]" />
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Billing Discount Rules, Birthday Benefits &amp; PhonePe Upgrade Settings
          </h2>
        </div>
        <p className="text-xs text-[#5B6662]">
          Counter staff enter the {business.name} Discount manually per bill (no fixed
          percentage). Membership discount is automatically calculated as Silver
          50%, Gold 80%, or Platinum 100% of the {business.name} Discount only (Offer
          Discount on offer products is excluded from membership discount
          calculation).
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
          <span>Loading billing &amp; payment configuration…</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* Birthday Mode & Timezone */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                  Capped Bill Credit (Default · Silver ₹
                  {storeInfo.silverBirthdayBenefitInr} / Gold ₹
                  {storeInfo.goldBirthdayBenefitInr} / Platinum ₹
                  {storeInfo.platinumBirthdayBenefitInr})
                </option>
                <option value="discount">
                  Direct Birthday Discount (Silver ₹
                  {storeInfo.silverBirthdayBenefitInr} / Gold ₹
                  {storeInfo.goldBirthdayBenefitInr} / Platinum ₹
                  {storeInfo.platinumBirthdayBenefitInr})
                </option>
              </select>
            </div>

            <FormInput
              label="Store Timezone (Calendar-Date Birthday Windows)"
              value={storeTimezone}
              onChange={(e) => setStoreTimezone(e.target.value)}
              placeholder="Asia/Kolkata"
              required
            />
          </div>

          {/* Reference Example on ₹9,500 Bill with ₹650 Manual MANHAR Discount */}
          <div className="rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4 text-xs">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#063D2E]">
                Example Counter Bill: ₹9,500 (Regular ₹6,500 + Offer ₹3,000) ·
                Manual {business.name} Discount ₹650
              </p>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#5B6662]">
                <Cake className="size-3.5 text-[#B58A33]" />
                Backward-Looking Birthday Windows ({storeTimezone})
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E5DFCF] bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Silver (50% of {business.name} Discount)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Member: ₹{silverSample.membershipDiscountInr} · Saved: ₹
                  {silverSample.totalSavedInr} · Pay: ₹
                  {silverSample.finalPayableInr.toLocaleString("en-IN")}
                </p>
                <p className="mt-0.5 text-[10px] text-[#063D2E]">
                  + ₹{storeInfo.silverBirthdayBenefitInr.toLocaleString("en-IN")}{" "}
                  birthday benefit (birthday &amp; prev 2 days)
                </p>
              </div>
              <div className="rounded-xl border border-[#D9AD52]/50 bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Gold (80% of {business.name} Discount)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Member: ₹{goldSample.membershipDiscountInr} · Saved: ₹
                  {goldSample.totalSavedInr} · Pay: ₹
                  {goldSample.finalPayableInr.toLocaleString("en-IN")}
                </p>
                <p className="mt-0.5 text-[10px] text-[#8B6418]">
                  + ₹{storeInfo.goldBirthdayBenefitInr.toLocaleString("en-IN")}{" "}
                  birthday benefit (birthday &amp; prev 6 days)
                </p>
              </div>
              <div className="rounded-xl border border-[#063D2E]/40 bg-white p-3">
                <p className="font-semibold text-[#1C2321]">
                  Platinum (100% of {business.name} Discount)
                </p>
                <p className="mt-0.5 text-[#063D2E] tabular-nums">
                  Member: ₹{platSample.membershipDiscountInr} · Saved: ₹
                  {platSample.totalSavedInr} · Pay: ₹
                  {platSample.finalPayableInr.toLocaleString("en-IN")}
                </p>
                <p className="mt-0.5 text-[10px] text-[#063D2E]">
                  + ₹
                  {storeInfo.platinumBirthdayBenefitInr.toLocaleString("en-IN")}{" "}
                  birthday benefit (1 month before through birthday)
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
                  <span>Save Billing &amp; Payment Settings</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </SurfaceCard>
  )
}
