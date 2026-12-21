"use client"

import * as React from "react"
import { AlertCircle, Cake, Loader2, Save } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { FormInput } from "@/components/shared/form-input"
import { Button } from "@/components/ui/button"
import { notifyStoreSettingsRefresh } from "@/hooks/use-store-settings"
import { notifyCustomerWalletRefresh } from "@/hooks/use-customer-wallet"
import { vastraToast } from "@/lib/toast"

interface BirthdayBenefitsFormState {
  silverBirthdayBenefitInr: string
  goldBirthdayBenefitInr: string
  platinumBirthdayBenefitInr: string
}

const DEFAULT_FORM: BirthdayBenefitsFormState = {
  silverBirthdayBenefitInr: "500",
  goldBirthdayBenefitInr: "500",
  platinumBirthdayBenefitInr: "700",
}

function parseWholeRupee(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const val = Number.parseInt(trimmed, 10)
  if (!Number.isSafeInteger(val) || val < 0 || val > 100000) return null
  return val
}

export function BirthdayBenefitConfigPanel() {
  const [form, setForm] =
    React.useState<BirthdayBenefitsFormState>(DEFAULT_FORM)
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/store/settings", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          settings?: {
            silverBirthdayBenefitInr?: number
            goldBirthdayBenefitInr?: number
            platinumBirthdayBenefitInr?: number
          }
          error?: string
        } | null
        if (!res.ok) {
          throw new Error(
            data?.error || "Unable to load birthday benefit settings."
          )
        }
        return data?.settings
      })
      .then((s) => {
        if (cancelled) return
        if (s) {
          setForm({
            silverBirthdayBenefitInr: String(
              s.silverBirthdayBenefitInr ?? 500
            ),
            goldBirthdayBenefitInr: String(s.goldBirthdayBenefitInr ?? 500),
            platinumBirthdayBenefitInr: String(
              s.platinumBirthdayBenefitInr ?? 700
            ),
          })
        }
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load birthday benefit settings."
        )
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const silverVal = parseWholeRupee(form.silverBirthdayBenefitInr)
    const goldVal = parseWholeRupee(form.goldBirthdayBenefitInr)
    const platinumVal = parseWholeRupee(form.platinumBirthdayBenefitInr)

    if (silverVal === null || goldVal === null || platinumVal === null) {
      const msg =
        "All birthday benefit amounts must be non-negative whole rupee values (₹0 – ₹1,00,000)."
      setError(msg)
      vastraToast.error("Invalid amount", msg)
      return
    }

    setSaving(true)
    try {
      const res = await fetch("/api/store/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          silverBirthdayBenefitInr: silverVal,
          goldBirthdayBenefitInr: goldVal,
          platinumBirthdayBenefitInr: platinumVal,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        settings?: {
          silverBirthdayBenefitInr: number
          goldBirthdayBenefitInr: number
          platinumBirthdayBenefitInr: number
        }
        error?: string
      } | null
      if (!res.ok || !data?.settings) {
        const msg = data?.error || "Unable to save birthday benefit amounts."
        setError(msg)
        vastraToast.error("Save failed", msg)
        return
      }

      setForm({
        silverBirthdayBenefitInr: String(
          data.settings.silverBirthdayBenefitInr
        ),
        goldBirthdayBenefitInr: String(data.settings.goldBirthdayBenefitInr),
        platinumBirthdayBenefitInr: String(
          data.settings.platinumBirthdayBenefitInr
        ),
      })
      notifyStoreSettingsRefresh()
      notifyCustomerWalletRefresh()
      vastraToast.success(
        "Birthday benefits saved",
        `Updated Silver (₹${data.settings.silverBirthdayBenefitInr}), Gold (₹${data.settings.goldBirthdayBenefitInr}), and Platinum (₹${data.settings.platinumBirthdayBenefitInr}) in Neon PostgreSQL.`
      )
    } catch {
      const msg = "Network error while saving birthday benefit settings."
      setError(msg)
      vastraToast.error("Save failed", msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Cake className="size-4 text-[#063D2E]" />
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Birthday Benefit Configuration
          </h2>
        </div>
        <p className="text-xs text-[#5B6662]">
          Configure annual birthday benefit amounts per membership tier. Changes
          apply immediately to customer screens and future eligible redemptions
          without altering past redemptions.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-[#5B6662]">
          <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
          <span>Loading birthday benefit configuration…</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <FormInput
                label="Silver Birthday Benefit (₹)"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={1}
                value={form.silverBirthdayBenefitInr}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    silverBirthdayBenefitInr: e.target.value,
                  }))
                }
                required
              />
              <p className="text-[11px] text-[#5B6662]">
                Window: Birthday &amp; previous 2 calendar days
              </p>
            </div>

            <div className="space-y-1">
              <FormInput
                label="Gold Birthday Benefit (₹)"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={1}
                value={form.goldBirthdayBenefitInr}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    goldBirthdayBenefitInr: e.target.value,
                  }))
                }
                required
              />
              <p className="text-[11px] text-[#5B6662]">
                Window: Birthday &amp; previous 6 calendar days
              </p>
            </div>

            <div className="space-y-1">
              <FormInput
                label="Platinum Birthday Benefit (₹)"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={1}
                value={form.platinumBirthdayBenefitInr}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    platinumBirthdayBenefitInr: e.target.value,
                  }))
                }
                required
              />
              <p className="text-[11px] text-[#5B6662]">
                Window: 1 calendar month before birthday through birthday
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
                  <span>Save Birthday Benefits</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </SurfaceCard>
  )
}
