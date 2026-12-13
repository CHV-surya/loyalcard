"use client"

import * as React from "react"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import type {
  CustomerLoyaltyCard,
  CustomerNotification,
  CustomerReward,
  CustomerVisit,
  NotificationPreferences,
} from "@/types/loyalty"
import type { RewardRedemption } from "@/types/reward"

const WALLET_SYNC_EVENT = "vastra:api-wallet-refresh"
const NOTIF_SYNC_EVENT = "vastra:api-customer-notifs-refresh"

export function notifyCustomerWalletRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WALLET_SYNC_EVENT))
    window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
  }
}

const DEFAULT_PREFS: NotificationPreferences = {
  new_collections: true,
  store_announcements: true,
  birthday_gifts: true,
  loyalty_updates: true,
  special_invitations: true,
  proximity_offers: false,
}

export function useCustomerNotifications() {
  const { isAuthenticated } = useCustomerAuth()
  const [customerNotifications, setCustomerNotifications] = React.useState<
    CustomerNotification[]
  >([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchNotifs = React.useCallback(async () => {
    try {
      const res = await fetch("/api/customer/notifications", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        notifications?: CustomerNotification[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          list: null,
          err: data?.error || "Unable to load notifications.",
        }
      }
      return { list: data?.notifications ?? [], err: null }
    } catch {
      return { list: null, err: "Network error while loading notifications." }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { list, err } = await fetchNotifs()
    if (err) setError(err)
    else if (list) setCustomerNotifications(list)
    setIsLoading(false)
  }, [fetchNotifs])

  React.useEffect(() => {
    if (!isAuthenticated) {
      return
    }
    let cancelled = false
    fetchNotifs().then(({ list, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (list) setCustomerNotifications(list)
      setIsLoading(false)
    })

    const onSync = () => {
      fetchNotifs().then(({ list, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (list) {
          setError(null)
          setCustomerNotifications(list)
        }
      })
    }

    window.addEventListener(NOTIF_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(NOTIF_SYNC_EVENT, onSync)
    }
  }, [isAuthenticated, fetchNotifs])

  const unreadCount = React.useMemo(
    () => customerNotifications.filter((n) => !n.read).length,
    [customerNotifications]
  )

  const markAsRead = React.useCallback(async (id: string) => {
    setCustomerNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item))
    )
    try {
      await fetch("/api/customer/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ notificationId: id }),
      })
      window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
    } catch {
      // Refresh on failure
      window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
    }
  }, [])

  const markAllAsRead = React.useCallback(async () => {
    setCustomerNotifications((prev) =>
      prev.map((item) => ({ ...item, read: true }))
    )
    try {
      await fetch("/api/customer/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ markAll: true }),
      })
      window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
    } catch {
      window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
    }
  }, [])

  return {
    notifications: customerNotifications,
    customerNotifications,
    unreadCount,
    isLoading,
    error,
    refresh,
    markAsRead,
    markAllAsRead,
  }
}

/**
 * Admin-only store notification ledger hook (backed by GET /api/admin/notifications).
 */
export function useAdminNotifications() {
  const [notifications, setNotifications] = React.useState<
    CustomerNotification[]
  >([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchAdminNotifs = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/notifications", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        notifications?: CustomerNotification[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          list: null,
          err: data?.error || "Unable to load store notifications.",
        }
      }
      return { list: data?.notifications ?? [], err: null }
    } catch {
      return { list: null, err: "Network error while loading notifications." }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { list, err } = await fetchAdminNotifs()
    if (err) setError(err)
    else if (list) setNotifications(list)
    setIsLoading(false)
  }, [fetchAdminNotifs])

  React.useEffect(() => {
    let cancelled = false
    fetchAdminNotifs().then(({ list, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (list) setNotifications(list)
      setIsLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [fetchAdminNotifs])

  return { notifications, isLoading, error, refresh }
}

export function useCustomerPreferences() {
  const { isAuthenticated } = useCustomerAuth()
  const [preferences, setPreferences] =
    React.useState<NotificationPreferences>(DEFAULT_PREFS)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetch("/api/customer/preferences", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          preferences?: NotificationPreferences
          error?: string
        } | null
        if (!res.ok) throw new Error(data?.error || "Unable to load preferences.")
        return data?.preferences ?? DEFAULT_PREFS
      })
      .then((prefs) => {
        if (!cancelled) {
          setPreferences(prefs)
          setIsLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load preferences."
          )
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const updatePreference = React.useCallback(
    async (
      key: keyof NotificationPreferences,
      value: boolean
    ): Promise<{ ok: boolean; error?: string }> => {
      const previous = preferences
      setPreferences((prev) => ({ ...prev, [key]: value }))
      try {
        const res = await fetch("/api/customer/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ [key]: value }),
        })
        const data = (await res.json().catch(() => null)) as {
          preferences?: NotificationPreferences
          error?: string
        } | null
        if (!res.ok || !data?.preferences) {
          setPreferences(previous)
          return {
            ok: false,
            error: data?.error || "Unable to save preference.",
          }
        }
        setPreferences(data.preferences)
        return { ok: true }
      } catch {
        setPreferences(previous)
        return { ok: false, error: "Network error while saving preference." }
      }
    },
    [preferences]
  )

  return { preferences, isLoading, error, updatePreference }
}

interface WalletStoreInfo {
  storeTitle: string
  location: string
  hours: string
  supportPhone: string
  supportEmail: string
}

export function useCustomerWallet() {
  const { customer, isAuthenticated } = useCustomerAuth()
  const [walletData, setWalletData] = React.useState<{
    loyaltyCard: CustomerLoyaltyCard
    rewards: CustomerReward[]
    visits: CustomerVisit[]
    customerRedemptions: RewardRedemption[]
    storeInfo?: WalletStoreInfo
  } | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchWallet = React.useCallback(async () => {
    try {
      const res = await fetch("/api/customer/wallet", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        loyaltyCard?: CustomerLoyaltyCard
        rewards?: CustomerReward[]
        visits?: CustomerVisit[]
        customerRedemptions?: RewardRedemption[]
        storeInfo?: WalletStoreInfo
        error?: string
      } | null
      if (!res.ok || !data?.loyaltyCard) {
        return {
          wallet: null,
          err: data?.error || "Unable to load loyalty wallet from database.",
        }
      }
      return {
        wallet: {
          loyaltyCard: data.loyaltyCard,
          rewards: data.rewards ?? [],
          visits: data.visits ?? [],
          customerRedemptions: data.customerRedemptions ?? [],
          storeInfo: data.storeInfo,
        },
        err: null,
      }
    } catch {
      return {
        wallet: null,
        err: "Network error while loading your loyalty wallet.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { wallet, err } = await fetchWallet()
    if (err) setError(err)
    else if (wallet) setWalletData(wallet)
    setIsLoading(false)
  }, [fetchWallet])

  React.useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetchWallet().then(({ wallet, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (wallet) setWalletData(wallet)
      setIsLoading(false)
    })

    const onSync = () => {
      fetchWallet().then(({ wallet, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (wallet) {
          setError(null)
          setWalletData(wallet)
        }
      })
    }

    window.addEventListener(WALLET_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(WALLET_SYNC_EVENT, onSync)
    }
  }, [isAuthenticated, fetchWallet])

  // Empty-shell loyalty card only while initial fetch is in flight (never mock stamps!)
  const fallbackCard: CustomerLoyaltyCard = React.useMemo(
    () => ({
      membershipId: customer.memberCode,
      qrPayload: `vastra:member:${customer.memberCode}`,
      programName: "VASTRA Atelier Circle",
      customerName: customer.name,
      tier: customer.tier,
      stampsCollected: 0,
      stampsRequired: 8,
      remainingStamps: 8,
      progressPercent: 0,
      rewardGoalTitle: "1 Free Signature Linen Shirt",
      rewardGoalSummary: "Collect 8 stamps to unlock 1 Free Signature Linen Shirt.",
      isCompleted: false,
      memberSince: customer.memberSince,
      stamps: Array.from({ length: 8 }, (_, idx) => ({
        position: idx + 1,
        earned: false,
      })),
    }),
    [customer]
  )

  return {
    loyaltyCard: walletData?.loyaltyCard ?? fallbackCard,
    rewards: walletData?.rewards ?? [],
    visits: walletData?.visits ?? [],
    customerRedemptions: walletData?.customerRedemptions ?? [],
    storeInfo: walletData?.storeInfo,
    isLoading,
    error,
    refresh,
  }
}
