"use client"

import * as React from "react"
import { AlertCircle, Loader2, Save, Settings } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { FormInput } from "@/components/shared/form-input"
import { Button } from "@/components/ui/button"
import { notifyStoreSettingsRefresh } from "@/hooks/use-store-settings"
import { notifyCustomerWalletRefresh } from "@/hooks/use-customer-wallet"
import { vastraToast } from "@/lib/toast"

interface StoreSettingsFormState {
  storeTitle: string
  location: string
  hours: string
  supportPhone: string
  supportEmail: string
  stampsPerPurchase: number
  stampsPerCard: number
  completionRewardTitle: string
  duplicateStampCooldownSeconds: number
}

const EMPTY_STATE: StoreSettingsFormState = {
  storeTitle: "MANHAR Atelier & Flagship",
  location: "Flagship Boutique, Indiranagar, Bengaluru",
  hours: "10:30 AM – 8:30 PM · Open All Days",
  supportPhone: "+91 80 4128 9400",
  supportEmail: "concierge@manharatelier.in",
  stampsPerPurchase: 1,
  stampsPerCard: 8,
  completionRewardTitle: "1 Free Signature Linen Shirt",
  duplicateStampCooldownSeconds: 45,
}

export function StoreSettingsPanel() {
  const [form, setForm] = React.useState<StoreSettingsFormState>(EMPTY_STATE)
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/store/settings", { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          settings?: Partial<StoreSettingsFormState>
          error?: string
        } | null
        if (!res.ok) throw new Error(data?.error || "Unable to load store settings.")
        return data?.settings
      })
      .then((s) => {
        if (cancelled) return
        if (s) {
          setForm((prev) => ({
            ...prev,
            storeTitle: s.storeTitle ?? prev.storeTitle,
            location: s.location ?? prev.location,
            hours: s.hours ?? prev.hours,
            supportPhone: s.supportPhone ?? prev.supportPhone,
            supportEmail: s.supportEmail ?? prev.supportEmail,
            stampsPerPurchase: s.stampsPerPurchase ?? prev.stampsPerPurchase,
            stampsPerCard: s.stampsPerCard ?? prev.stampsPerCard,
            completionRewardTitle:
              s.completionRewardTitle ?? prev.completionRewardTitle,
            duplicateStampCooldownSeconds:
              s.duplicateStampCooldownSeconds ??
              prev.duplicateStampCooldownSeconds,
          }))
        }
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof Error ? err.message : "Unable to load store settings."
        )
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/store/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      })
      const data = (await res.json().catch(() => null)) as {
        settings?: Partial<StoreSettingsFormState>
        error?: string
      } | null
      if (!res.ok) {
        const msg = data?.error || "Unable to save store settings."
        setError(msg)
        vastraToast.error("Save failed", msg)
        return
      }
      if (data?.settings) {
        const saved = data.settings
        setForm((prev) => ({
          ...prev,
          storeTitle: saved.storeTitle ?? prev.storeTitle,
          location: saved.location ?? prev.location,
          hours: saved.hours ?? prev.hours,
          supportPhone: saved.supportPhone ?? prev.supportPhone,
          supportEmail: saved.supportEmail ?? prev.supportEmail,
          stampsPerPurchase: saved.stampsPerPurchase ?? prev.stampsPerPurchase,
          stampsPerCard: saved.stampsPerCard ?? prev.stampsPerCard,
          completionRewardTitle:
            saved.completionRewardTitle ?? prev.completionRewardTitle,
          duplicateStampCooldownSeconds:
            saved.duplicateStampCooldownSeconds ??
            prev.duplicateStampCooldownSeconds,
        }))
      }
      notifyStoreSettingsRefresh()
      notifyCustomerWalletRefresh()
      vastraToast.success(
        "Store settings saved",
        "Updated in Neon PostgreSQL and synchronized across Admin & Customer screens."
      )
    } catch {
      setError("Network error while saving settings.")
      vastraToast.error("Save failed", "Network error while saving settings.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Settings className="size-4 text-[#063D2E]" />
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Boutique &amp; Loyalty Configuration
          </h2>
        </div>
        <p className="text-xs text-[#5B6662]">
          Persisted in Neon PostgreSQL (`store_settings`). Updating stamp rules
          applies to future transactions while preserving historical snapshots.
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
          <span>Loading store settings…</span>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInput
              label="Flagship Store Title"
              value={form.storeTitle}
              onChange={(e) =>
                setForm((p) => ({ ...p, storeTitle: e.target.value }))
              }
              required
            />
            <FormInput
              label="Boutique Hours"
              value={form.hours}
              onChange={(e) => setForm((p) => ({ ...p, hours: e.target.value }))}
              required
            />
            <FormInput
              label="Boutique Address"
              value={form.location}
              onChange={(e) =>
                setForm((p) => ({ ...p, location: e.target.value }))
              }
              required
            />
            <FormInput
              label="Concierge Phone"
              value={form.supportPhone}
              onChange={(e) =>
                setForm((p) => ({ ...p, supportPhone: e.target.value }))
              }
              required
            />
            <FormInput
              label="Concierge Email"
              type="email"
              value={form.supportEmail}
              onChange={(e) =>
                setForm((p) => ({ ...p, supportEmail: e.target.value }))
              }
              required
            />
            <FormInput
              label="Card Completion Reward Title"
              value={form.completionRewardTitle}
              onChange={(e) =>
                setForm((p) => ({ ...p, completionRewardTitle: e.target.value }))
              }
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormInput
              label="Stamps per Purchase"
              type="number"
              min={1}
              max={4}
              value={form.stampsPerPurchase}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  stampsPerPurchase: Number(e.target.value) || 1,
                }))
              }
              required
            />
            <FormInput
              label="Stamps per Card"
              type="number"
              min={2}
              max={20}
              value={form.stampsPerCard}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  stampsPerCard: Number(e.target.value) || 8,
                }))
              }
              required
            />
            <FormInput
              label="Duplicate Stamp Cooldown (sec)"
              type="number"
              min={0}
              max={600}
              value={form.duplicateStampCooldownSeconds}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  duplicateStampCooldownSeconds: Math.max(
                    0,
                    Number(e.target.value) || 0
                  ),
                }))
              }
              required
            />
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
                  <span>Save Store Configuration</span>
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </SurfaceCard>
  )
}
