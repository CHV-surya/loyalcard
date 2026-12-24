"use client"

import * as React from "react"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type { Customer } from "@/types/customer"
import type {
  CreateRewardInput,
  RedeemVoucherResult,
  RewardDefinition,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"

const REWARDS_SYNC_EVENT = "vastra:api-rewards-refresh"

export function notifyRewardsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(REWARDS_SYNC_EVENT))
  }
}

export function useRewards() {
  const [definitions, setDefinitions] = React.useState<RewardDefinition[]>([])
  const [vouchers, setVouchers] = React.useState<RewardVoucher[]>([])
  const [redemptions, setRedemptions] = React.useState<RewardRedemption[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchAll = React.useCallback(async () => {
    try {
      const res = await fetch(appendAdminLocationQuery("/api/admin/rewards"), {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        definitions?: RewardDefinition[]
        vouchers?: RewardVoucher[]
        redemptions?: RewardRedemption[]
        error?: string
      } | null

      if (!res.ok) {
        return {
          data: null,
          err: data?.error || "Unable to load rewards from database.",
        }
      }
      return {
        data: {
          definitions: data?.definitions ?? [],
          vouchers: data?.vouchers ?? [],
          redemptions: data?.redemptions ?? [],
        },
        err: null,
      }
    } catch {
      return {
        data: null,
        err: "Network error while loading rewards from database.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { data, err } = await fetchAll()
    if (err) setError(err)
    else if (data) {
      setDefinitions(data.definitions)
      setVouchers(data.vouchers)
      setRedemptions(data.redemptions)
    }
    setIsLoading(false)
  }, [fetchAll])

  React.useEffect(() => {
    let cancelled = false
    fetchAll().then(({ data, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (data) {
        setDefinitions(data.definitions)
        setVouchers(data.vouchers)
        setRedemptions(data.redemptions)
      }
      setIsLoading(false)
    })

    const onSync = () => {
      fetchAll().then(({ data, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (data) {
          setError(null)
          setDefinitions(data.definitions)
          setVouchers(data.vouchers)
          setRedemptions(data.redemptions)
        }
      })
    }

    window.addEventListener(REWARDS_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(REWARDS_SYNC_EVENT, onSync)
    }
  }, [fetchAll])

  const createReward = React.useCallback(
    async (
      input: CreateRewardInput
    ): Promise<{ ok: true; reward: RewardDefinition } | { ok: false; error: string }> => {
      try {
        const res = await fetch("/api/admin/rewards", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        })
        const data = (await res.json().catch(() => null)) as {
          reward?: RewardDefinition
          error?: string
        } | null
        if (!res.ok || !data?.reward) {
          return {
            ok: false,
            error: data?.error || "Unable to create reward.",
          }
        }
        notifyRewardsRefresh()
        return { ok: true, reward: data.reward }
      } catch {
        return { ok: false, error: "Network error while creating reward." }
      }
    },
    []
  )

  const updateReward = React.useCallback(
    async (
      id: string,
      input: CreateRewardInput
    ): Promise<{ ok: true; reward: RewardDefinition } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/admin/rewards/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        })
        const data = (await res.json().catch(() => null)) as {
          reward?: RewardDefinition
          error?: string
        } | null
        if (!res.ok || !data?.reward) {
          return {
            ok: false,
            error: data?.error || "Unable to update reward.",
          }
        }
        notifyRewardsRefresh()
        return { ok: true, reward: data.reward }
      } catch {
        return { ok: false, error: "Network error while updating reward." }
      }
    },
    []
  )

  const toggleRewardStatus = React.useCallback(
    async (
      id: string
    ): Promise<{ ok: true; reward: RewardDefinition } | { ok: false; error: string }> => {
      const existing = definitions.find((d) => d.id === id)
      if (!existing) {
        return { ok: false, error: "Reward not found." }
      }
      const nextStatus = existing.status === "active" ? "inactive" : "active"
      try {
        const res = await fetch(`/api/admin/rewards/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status: nextStatus }),
        })
        const data = (await res.json().catch(() => null)) as {
          reward?: RewardDefinition
          error?: string
        } | null
        if (!res.ok || !data?.reward) {
          return {
            ok: false,
            error: data?.error || "Unable to update reward status.",
          }
        }
        notifyRewardsRefresh()
        return { ok: true, reward: data.reward }
      } catch {
        return { ok: false, error: "Network error while toggling status." }
      }
    },
    [definitions]
  )

  const lookupVoucher = React.useCallback(
    async (
      rawCode: string
    ): Promise<{
      voucher: RewardVoucher | null
      customer: Customer | null
      definition: RewardDefinition | null
      isExpired: boolean
    }> => {
      const normalized = rawCode.trim().toUpperCase()
      if (!normalized) {
        return {
          voucher: null,
          customer: null,
          definition: null,
          isExpired: false,
        }
      }
      try {
        const res = await fetch("/api/admin/vouchers/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ voucherCode: normalized }),
        })
        const data = (await res.json().catch(() => null)) as {
          voucher?: RewardVoucher | null
          customer?: Customer | null
          definition?: RewardDefinition | null
          isExpired?: boolean
        } | null
        if (!res.ok || !data) {
          return {
            voucher: null,
            customer: null,
            definition: null,
            isExpired: false,
          }
        }
        return {
          voucher: data.voucher ?? null,
          customer: data.customer ?? null,
          definition: data.definition ?? null,
          isExpired: Boolean(data.isExpired),
        }
      } catch {
        return {
          voucher: null,
          customer: null,
          definition: null,
          isExpired: false,
        }
      }
    },
    []
  )

  const redeemVoucher = React.useCallback(
    async (params: {
      voucherCode: string
      staffName?: string
      staffRole?: "admin" | "manager" | "staff"
      originalPurchaseAmountInr?: number
      notes?: string
    }): Promise<RedeemVoucherResult> => {
      try {
        const res = await fetch("/api/admin/vouchers/redeem", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            voucherCode: params.voucherCode.trim().toUpperCase(),
            originalPurchaseAmountInr: params.originalPurchaseAmountInr,
            notes: params.notes,
          }),
        })
        const data = (await res.json().catch(() => null)) as RedeemVoucherResult | null
        if (!res.ok || !data?.ok) {
          return (
            data ?? {
              ok: false,
              code: "NOT_FOUND",
              error: "Unable to complete voucher redemption.",
            }
          )
        }
        notifyRewardsRefresh()
        notifyCustomersRefresh()
        return data
      } catch {
        return {
          ok: false,
          code: "NOT_FOUND",
          error: "Network error while redeeming voucher.",
        }
      }
    },
    []
  )

  return {
    definitions,
    vouchers,
    redemptions,
    isLoading,
    error,
    refresh,
    createReward,
    updateReward,
    toggleRewardStatus,
    lookupVoucher,
    redeemVoucher,
  }
}
