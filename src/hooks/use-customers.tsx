"use client"

import * as React from "react"
import { normalizePhone } from "@/lib/validations/customer"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type {
  CreateCustomerInput,
  Customer,
  UpdateCustomerInput,
} from "@/types/customer"

const CUSTOMERS_SYNC_EVENT = "vastra:api-customers-refresh"

export function notifyCustomersRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CUSTOMERS_SYNC_EVENT))
  }
}

export type CustomerMutationResult =
  | { ok: true; customer: Customer }
  | {
      ok: false
      error: string
      field?: "phone" | "email" | "billNumber"
      authExpired?: boolean
    }

export function useCustomers() {
  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchCustomers = React.useCallback(async () => {
    try {
      const res = await fetch(appendAdminLocationQuery("/api/admin/customers"), {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        customers?: Customer[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          list: null,
          err: data?.error || "Unable to load customers from database.",
        }
      }
      return { list: data?.customers ?? [], err: null }
    } catch {
      return {
        list: null,
        err: "Network error while loading customers from database.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { list, err } = await fetchCustomers()
    if (err) {
      setError(err)
    } else if (list) {
      setCustomers(list)
    }
    setIsLoading(false)
  }, [fetchCustomers])

  React.useEffect(() => {
    let cancelled = false
    fetchCustomers().then(({ list, err }) => {
      if (cancelled) return
      if (err) {
        setError(err)
      } else if (list) {
        setCustomers(list)
      }
      setIsLoading(false)
    })

    const onSync = () => {
      fetchCustomers().then(({ list, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (list) {
          setError(null)
          setCustomers(list)
        }
      })
    }

    window.addEventListener(CUSTOMERS_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(CUSTOMERS_SYNC_EVENT, onSync)
    }
  }, [fetchCustomers])

  const getCustomerById = React.useCallback(
    (id: string) =>
      customers.find(
        (c) =>
          c.id === id || c.customerId.toUpperCase() === id.toUpperCase()
      ),
    [customers]
  )

  const isPhoneDuplicate = React.useCallback(
    (phone: string, excludeId?: string) => {
      const target = normalizePhone(phone)
      if (!target) return false
      return customers.some(
        (c) => c.id !== excludeId && normalizePhone(c.phone) === target
      )
    },
    [customers]
  )

  const addCustomer = React.useCallback(
    async (input: CreateCustomerInput): Promise<CustomerMutationResult> => {
      try {
        let res = await fetch("/api/admin/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          cache: "no-store",
          body: JSON.stringify(input),
        })

        // Retry once cleanly on transient 503 connection hiccup (never retries 400/401/403/409)
        if (res.status === 503) {
          await new Promise((r) => setTimeout(r, 250))
          res = await fetch("/api/admin/customers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            cache: "no-store",
            body: JSON.stringify(input),
          })
        }

        const data = (await res.json().catch(() => null)) as {
          customer?: Customer
          error?: string
          field?: "phone" | "email" | "billNumber"
          code?: string
        } | null

        if (res.status === 401) {
          return {
            ok: false,
            authExpired: true,
            error: data?.error || "Session expired. Please log in again.",
          }
        }

        if (!res.ok || !data?.customer) {
          return {
            ok: false,
            field: data?.field,
            error: data?.error || "Unable to register customer.",
          }
        }

        setCustomers((prev) => [data.customer!, ...prev])
        notifyCustomersRefresh()
        return { ok: true, customer: data.customer }
      } catch {
        return {
          ok: false,
          error: "Network error while creating customer record. Please try again.",
        }
      }
    },
    []
  )

  const updateCustomer = React.useCallback(
    async (
      id: string,
      input: UpdateCustomerInput
    ): Promise<CustomerMutationResult> => {
      try {
        const res = await fetch(`/api/admin/customers/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        })
        const data = (await res.json().catch(() => null)) as {
          customer?: Customer
          error?: string
          field?: "phone" | "email" | "billNumber"
        } | null

        if (!res.ok || !data?.customer) {
          return {
            ok: false,
            field: data?.field,
            error: data?.error || "Unable to update customer record.",
          }
        }

        setCustomers((prev) =>
          prev.map((c) => (c.id === data.customer!.id ? data.customer! : c))
        )
        notifyCustomersRefresh()
        return { ok: true, customer: data.customer }
      } catch {
        return {
          ok: false,
          error: "Network error while updating customer record.",
        }
      }
    },
    []
  )

  const deleteCustomer = React.useCallback(
    async (
      id: string
    ): Promise<{ ok: boolean; alreadyDeleted?: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/admin/customers/${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "include",
        })
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          alreadyDeleted?: boolean
          error?: string
        } | null
        if (!res.ok) {
          if (res.status === 404 || data?.alreadyDeleted) {
            setCustomers((prev) => prev.filter((c) => c.id !== id))
            notifyCustomersRefresh()
            return {
              ok: false,
              alreadyDeleted: true,
              error:
                data?.error ||
                "This customer account has already been permanently deleted.",
            }
          }
          return {
            ok: false,
            error: data?.error || "Unable to permanently delete customer.",
          }
        }
        setCustomers((prev) => prev.filter((c) => c.id !== id))
        notifyCustomersRefresh()
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("manhar:admin-registrations-refresh"))
          window.dispatchEvent(new Event("manhar:admin-upgrades-refresh"))
        }
        return { ok: true }
      } catch {
        return {
          ok: false,
          error: "Network error while permanently deleting customer.",
        }
      }
    },
    []
  )

  return {
    customers,
    isLoading,
    error,
    refresh,
    getCustomerById,
    isPhoneDuplicate,
    addCustomer,
    updateCustomer,
    deleteCustomer,
  }
}
