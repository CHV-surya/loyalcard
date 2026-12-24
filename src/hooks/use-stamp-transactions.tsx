"use client"

import * as React from "react"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import { notifyRewardsRefresh } from "@/hooks/use-rewards"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type { Customer } from "@/types/customer"
import type {
  IssueStampInput,
  IssueStampResult,
  StampTransactionRecord,
} from "@/types/stamp"

const STAMPS_SYNC_EVENT = "vastra:api-stamps-refresh"

export function notifyStampsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STAMPS_SYNC_EVENT))
  }
}

export function useStampTransactions() {
  const [transactions, setTransactions] = React.useState<
    StampTransactionRecord[]
  >([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchTransactions = React.useCallback(async () => {
    try {
      const res = await fetch(appendAdminLocationQuery("/api/admin/stamps"), {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        transactions?: StampTransactionRecord[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          list: null,
          err: data?.error || "Unable to load stamp transactions.",
        }
      }
      return { list: data?.transactions ?? [], err: null }
    } catch {
      return {
        list: null,
        err: "Network error while loading stamp transactions.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { list, err } = await fetchTransactions()
    if (err) setError(err)
    else if (list) setTransactions(list)
    setIsLoading(false)
  }, [fetchTransactions])

  React.useEffect(() => {
    let cancelled = false
    fetchTransactions().then(({ list, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (list) setTransactions(list)
      setIsLoading(false)
    })

    const onSync = () => {
      fetchTransactions().then(({ list, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (list) {
          setError(null)
          setTransactions(list)
        }
      })
    }

    window.addEventListener(STAMPS_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(STAMPS_SYNC_EVENT, onSync)
    }
  }, [fetchTransactions])

  const getSecondsSinceLastStamp = React.useCallback(
    (customerId: string): number | null => {
      const latest = transactions.find(
        (t) =>
          (t.customerId === customerId || t.membershipId === customerId) &&
          t.status !== "rejected"
      )
      if (!latest) return null
      const elapsedMs = Date.now() - new Date(latest.timestampIso).getTime()
      if (Number.isNaN(elapsedMs) || elapsedMs < 0) return null
      return Math.floor(elapsedMs / 1000)
    },
    [transactions]
  )

  const validateQrOrMemberId = React.useCallback(
    async (
      payload: string,
      mode: "qr" | "manual" = "qr"
    ): Promise<
      | { ok: true; customer: Customer; secondsSinceLastStamp: number | null }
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

  const issueStamp = React.useCallback(
    async (
      input: IssueStampInput & {
        source?: "qr_scan" | "manual_lookup"
        idempotencyKey?: string
      }
    ): Promise<IssueStampResult> => {
      try {
        const idempotencyKey =
          input.idempotencyKey ??
          `stamp-${input.customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

        const res = await fetch("/api/admin/stamps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            customerId: input.customerId,
            purchaseAmountInr: input.purchaseAmountInr,
            purchaseNote: input.purchaseNote,
            source: input.source ?? "qr_scan",
            bypassDuplicateCooldown: input.bypassDuplicateCooldown,
            idempotencyKey,
          }),
        })

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          transaction?: StampTransactionRecord
          rewardJustCompleted?: boolean
          code?:
            | "UNKNOWN_CUSTOMER"
            | "CARD_ALREADY_FULL"
            | "DUPLICATE_RECENT"
            | "INVALID_AMOUNT"
          error?: string
        } | null

        if (!res.ok || !data?.ok || !data.transaction) {
          return {
            ok: false,
            code: data?.code ?? "UNKNOWN_CUSTOMER",
            error: data?.error || "Unable to issue stamp.",
          }
        }

        setTransactions((prev) => [data.transaction!, ...prev])
        notifyStampsRefresh()
        notifyCustomersRefresh()
        notifyRewardsRefresh()

        return {
          ok: true,
          transaction: data.transaction,
          rewardJustCompleted: Boolean(data.rewardJustCompleted),
        }
      } catch {
        return {
          ok: false,
          code: "UNKNOWN_CUSTOMER",
          error: "Network error while issuing stamp.",
        }
      }
    },
    []
  )

  return {
    transactions,
    isLoading,
    error,
    refresh,
    issueStamp,
    validateQrOrMemberId,
    getSecondsSinceLastStamp,
  }
}
