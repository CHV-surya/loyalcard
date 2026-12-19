"use client"

import * as React from "react"
import { AlertCircle, Award, Loader2, Save } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { FormInput } from "@/components/shared/form-input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  MEMBERSHIP_TIER_ORDER,
} from "@/lib/membership-rules"
import { vastraToast } from "@/lib/toast"
import type {
  MembershipRewardType,
  MembershipTierCode,
  MembershipTierConfig,
} from "@/types/membership"
import { cn } from "@/lib/utils"

export function MembershipTiersPanel() {
  const [tiers, setTiers] = React.useState<MembershipTierConfig[]>(() =>
    MEMBERSHIP_TIER_ORDER.map((c) => DEFAULT_MEMBERSHIP_TIER_CONFIGS[c])
  )
  const [loading, setLoading] = React.useState(true)
  const [savingCode, setSavingCode] =
    React.useState<MembershipTierCode | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let active = true
    fetch("/api/admin/membership-tiers", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          tiers?: MembershipTierConfig[]
          error?: string
        } | null
        if (!res.ok || !data?.tiers) {
          throw new Error(
            data?.error || "Unable to load membership tier configuration."
          )
        }
        return data.tiers
      })
      .then((loaded) => {
        if (!active) return
        setTiers(loaded)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load membership tiers."
        )
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const updateLocalTier = (
    tierCode: MembershipTierCode,
    patch: Partial<MembershipTierConfig>
  ) => {
    setTiers((prev) =>
      prev.map((t) => (t.tierCode === tierCode ? { ...t, ...patch } : t))
    )
  }

  const handleSaveTier = async (tier: MembershipTierConfig) => {
    setSavingCode(tier.tierCode)
    setError(null)
    try {
      const res = await fetch("/api/admin/membership-tiers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          tierCode: tier.tierCode,
          membershipFeeInr: Number(tier.membershipFeeInr),
          minQualifyingPurchaseInr: Number(tier.minQualifyingPurchaseInr),
          minNinthPurchaseInr: Number(tier.minNinthPurchaseInr),
          badgesRequired: Number(tier.badgesRequired),
          rewardType: tier.rewardType,
          rewardPercent:
            tier.rewardType === "percentage_discount"
              ? Number(tier.rewardPercent ?? 50)
              : null,
          rewardMaxValueInr:
            tier.rewardType === "free_purchase_cap"
              ? Number(tier.rewardMaxValueInr ?? 800)
              : null,
          rewardTitle: tier.rewardTitle.trim(),
          rewardValidityDays: Number(tier.rewardValidityDays || 90),
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        tiers?: MembershipTierConfig[]
        error?: string
      } | null
      if (!res.ok) {
        const msg =
          data?.error || `Unable to update ${tier.displayName} tier rules.`
        setError(msg)
        vastraToast.error("Tier update failed", msg)
        return
      }
      if (data?.tiers) setTiers(data.tiers)
      vastraToast.success(
        `${tier.displayName} membership updated`,
        "Future purchases and newly generated rewards will use these rules without altering historical records."
      )
    } catch {
      vastraToast.error("Save failed", "Network error while saving tier.")
    } finally {
      setSavingCode(null)
    }
  }

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Award className="size-4 text-[#D9AD52]" />
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Silver, Gold &amp; Platinum Membership Rules
          </h2>
        </div>
        <p className="text-xs text-[#5B6662]">
          Configure membership fees, minimum qualifying purchase thresholds (any
          bill at or above the threshold earns 1 badge), badge counts, and
          completion rewards. Existing vouchers and historical billing records
          remain unchanged.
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
          <span>Loading membership tiers…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {tiers.map((tier) => {
            const style = getTierBadgeStyle(tier.tierCode)
            const isSaving = savingCode === tier.tierCode
            return (
              <div
                key={tier.tierCode}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 border-b border-[#EFEADE] pb-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
                        style.badgeClass
                      )}
                    >
                      <Award className="size-3.5" />
                      <span>{tier.displayName}</span>
                    </span>
                    <span className="text-[11px] font-medium text-[#5B6662]">
                      Min ₹
                      {tier.minQualifyingPurchaseInr.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <FormInput
                      label="Membership Fee (₹)"
                      type="number"
                      min={0}
                      step={1}
                      value={tier.membershipFeeInr}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          membershipFeeInr: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                    />
                    <FormInput
                      label="Min Purchase (₹)"
                      type="number"
                      min={0}
                      step={1}
                      value={tier.minQualifyingPurchaseInr}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          minQualifyingPurchaseInr: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <FormInput
                      label="Min 9th-Purchase Bill (₹)"
                      type="number"
                      min={0}
                      step={1}
                      value={tier.minNinthPurchaseInr}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          minNinthPurchaseInr: Math.max(
                            0,
                            Number(e.target.value) || 0
                          ),
                        })
                      }
                    />
                    <FormInput
                      label="Badges Required"
                      type="number"
                      min={1}
                      max={30}
                      value={tier.badgesRequired}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          badgesRequired: Math.max(
                            1,
                            Number(e.target.value) || 8
                          ),
                        })
                      }
                    />
                    <FormInput
                      label="Voucher Validity (days)"
                      type="number"
                      min={1}
                      max={365}
                      value={tier.rewardValidityDays}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          rewardValidityDays: Math.max(
                            1,
                            Number(e.target.value) || 90
                          ),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#1C2321]">
                      Reward Type (After {tier.badgesRequired} Badges)
                    </Label>
                    <select
                      value={tier.rewardType}
                      onChange={(e) => {
                        const nextType = e.target.value as MembershipRewardType
                        updateLocalTier(tier.tierCode, {
                          rewardType: nextType,
                          rewardPercent:
                            nextType === "percentage_discount"
                              ? (tier.rewardPercent ?? 50)
                              : null,
                          rewardMaxValueInr:
                            nextType === "free_purchase_cap"
                              ? (tier.rewardMaxValueInr ?? 800)
                              : null,
                        })
                      }}
                      className="h-10 w-full rounded-lg border border-input bg-white px-3 text-xs text-foreground shadow-xs outline-none focus-visible:border-[#063D2E]"
                    >
                      <option value="percentage_discount">
                        Percentage Discount (%)
                      </option>
                      <option value="free_purchase_cap">
                        Free Purchase up to Max Value (₹)
                      </option>
                    </select>
                  </div>

                  {tier.rewardType === "percentage_discount" ? (
                    <FormInput
                      label="Discount Percentage (%)"
                      type="number"
                      min={1}
                      max={100}
                      value={tier.rewardPercent ?? 50}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          rewardPercent: Math.min(
                            100,
                            Math.max(1, Number(e.target.value) || 50)
                          ),
                        })
                      }
                    />
                  ) : (
                    <FormInput
                      label="Max Free Purchase Value (₹)"
                      type="number"
                      min={1}
                      value={tier.rewardMaxValueInr ?? 750}
                      onChange={(e) =>
                        updateLocalTier(tier.tierCode, {
                          rewardMaxValueInr: Math.max(
                            1,
                            Number(e.target.value) || 750
                          ),
                        })
                      }
                    />
                  )}

                  <FormInput
                    label="Reward Display Title"
                    value={tier.rewardTitle}
                    onChange={(e) =>
                      updateLocalTier(tier.tierCode, {
                        rewardTitle: e.target.value,
                      })
                    }
                  />
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={isSaving}
                  onClick={() => void handleSaveTier(tier)}
                  className="w-full"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Saving {tier.displayName}…</span>
                    </>
                  ) : (
                    <>
                      <Save className="size-3.5 text-[#D9AD52]" />
                      <span>Save {tier.displayName} Rules</span>
                    </>
                  )}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </SurfaceCard>
  )
}
