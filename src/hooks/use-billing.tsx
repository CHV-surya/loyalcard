"use client"

import * as React from "react"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import { notifyRewardsRefresh } from "@/hooks/use-rewards"
import { notifyStampsRefresh } from "@/hooks/use-stamp-transactions"
import type { BirthdayBenefitEligibility } from "@/lib/manhar-benefits"
import type {
  ConfirmBillInput,
  ConfirmBillResult,
  EligibleVoucherSummary,
  StoreBillRecord,
} from "@/types/billing"
import type { Customer } from "@/types/customer"

const BILLS_SYNC_EVENT = "vastra:api-bills-refresh"

export function notifyBillsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BILLS_SYNC_EVENT))
  }
}

export function useBilling() {
  const [bills, setBills] = React.useState<StoreBillRecord[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchBills = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/billing", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        bills?: StoreBillRecord[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          list: null,
          err: data?.error || "Unable to load billing history.",
        }
      }
      return { list: data?.bills ?? [], err: null }
    } catch {
      return {
        list: null,
        err: "Network error while loading billing history.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { list, err } = await fetchBills()
    if (err) setError(err)
    else if (list) setBills(list)
    setIsLoading(false)
  }, [fetchBills])

  React.useEffect(() => {
    let cancelled = false
    fetchBills().then(({ list, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (list) setBills(list)
      setIsLoading(false)
    })

    const onSync = () => {
      fetchBills().then(({ list, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (list) {
          setError(null)
          setBills(list)
        }
      })
    }

    window.addEventListener(BILLS_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(BILLS_SYNC_EVENT, onSync)
    }
  }, [fetchBills])

  const validateQrOrMemberId = React.useCallback(
    async (
      payload: string,
      mode: "qr" | "manual" = "qr"
    ): Promise<
      | {
          ok: true
          customer: Customer
          eligibleVouchers: EligibleVoucherSummary[]
          isMembershipActive: boolean
          isEligibleForNinthReward: boolean
          isFirstSilverPurchaseDiscountExcluded: boolean
          inactivityReason: string | null
          manharDiscountPercent: number
          birthdayBenefit?: BirthdayBenefitEligibility
          secondsSinceLastStamp: number | null
        }
      | { ok: false; error: string }
    > => {
      try {
        const res = await fetch("/api/admin/stamps/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ payload, mode }),
        })
        const data = (await res.json().catch(() => null)) as {
          customer?: Customer
          eligibleVouchers?: EligibleVoucherSummary[]
          isMembershipActive?: boolean
          isEligibleForNinthReward?: boolean
          isFirstSilverPurchaseDiscountExcluded?: boolean
          inactivityReason?: string | null
          manharDiscountPercent?: number
          birthdayBenefit?: BirthdayBenefitEligibility
          secondsSinceLastStamp?: number | null
          error?: string
        } | null

        if (!res.ok || !data?.customer) {
          return {
            ok: false,
            error: data?.error || "Customer membership could not be verified.",
          }
        }
        return {
          ok: true,
          customer: data.customer,
          eligibleVouchers: data.eligibleVouchers ?? [],
          isMembershipActive: data.isMembershipActive !== false,
          isEligibleForNinthReward: Boolean(data.isEligibleForNinthReward),
          isFirstSilverPurchaseDiscountExcluded: Boolean(
            data.isFirstSilverPurchaseDiscountExcluded
          ),
          inactivityReason: data.inactivityReason ?? null,
          manharDiscountPercent: data.manharDiscountPercent ?? 10,
          birthdayBenefit: data.birthdayBenefit,
          secondsSinceLastStamp: data.secondsSinceLastStamp ?? null,
        }
      } catch {
        return {
          ok: false,
          error: "Network error while verifying membership ID.",
        }
      }
    },
    []
  )

  const confirmBill = React.useCallback(
    async (input: ConfirmBillInput): Promise<ConfirmBillResult> => {
      try {
        const idempotencyKey =
          input.idempotencyKey ??
          `bill-${input.customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

        const res = await fetch("/api/admin/billing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            customerId: input.customerId,
            manualBillNumber: input.manualBillNumber,
            regularItemsAmountInr: input.regularItemsAmountInr,
            offerItemsAmountInr: input.offerItemsAmountInr,
            originalAmountInr: input.originalAmountInr,
            manharOfferDiscountInr: input.manharOfferDiscountInr,
            offerItemDiscountInr: input.offerItemDiscountInr,
            itemDescription: input.itemDescription,
            applyVoucherCode: input.applyVoucherCode,
            applyNinthPurchaseReward: input.applyNinthPurchaseReward,
            applyBirthdayBenefit: input.applyBirthdayBenefit,
            isExchangePurchase: input.isExchangePurchase,
            source: input.source ?? "qr_scan",
            bypassDuplicateCooldown: input.bypassDuplicateCooldown,
            idempotencyKey,
          }),
        })

        const data = (await res.json().catch(() => null)) as
          | (Extract<ConfirmBillResult, { ok: true }> & { error?: string })
          | {
              ok?: false
              code?: Extract<ConfirmBillResult, { ok: false }>["code"]
              error?: string
            }
          | null

        if (!res.ok || !data || !("ok" in data) || !data.ok) {
          const errObj = data as {
            code?: Extract<ConfirmBillResult, { ok: false }>["code"]
            error?: string
          } | null
          return {
            ok: false,
            code: errObj?.code ?? "UNKNOWN_CUSTOMER",
            error: errObj?.error || "Unable to confirm bill.",
          }
        }

        const okData = data as Extract<ConfirmBillResult, { ok: true }>
        setBills((prev) => {
          const exists = prev.some((b) => b.id === okData.bill.id)
          return exists ? prev : [okData.bill, ...prev]
        })
        notifyBillsRefresh()
        notifyStampsRefresh()
        notifyCustomersRefresh()
        notifyRewardsRefresh()

        return okData
      } catch {
        return {
          ok: false,
          code: "UNKNOWN_CUSTOMER",
          error: "Network error while confirming bill.",
        }
      }
    },
    []
  )

  return {
    bills,
    isLoading,
    error,
    refresh,
    validateQrOrMemberId,
    confirmBill,
  }
}
