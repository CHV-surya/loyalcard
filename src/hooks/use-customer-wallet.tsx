"use client"

import * as React from "react"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import {
  evaluateUpgradeUnlockEligibility,
  type BirthdayBenefitEligibility,
  type MemberPrivilegeCardData,
  type UpgradeUnlockEvaluation,
} from "@/lib/manhar-benefits"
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
const STORE_SETTINGS_SYNC_EVENT = "manhar:store-settings-refresh"
const STORE_SETTINGS_BROADCAST_CHANNEL = "manhar-store-settings"
const NOTIFICATION_POLL_INTERVAL_MS = 15_000
const WALLET_POLL_INTERVAL_MS = 30_000
const NOTIFICATION_MIN_GAP_MS = 1_500

export function notifyCustomerWalletRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WALLET_SYNC_EVENT))
    window.dispatchEvent(new Event(NOTIF_SYNC_EVENT))
  }
}

const DEFAULT_PREFS: NotificationPreferences = {
  notifications_enabled: true,
}

interface CustomerNotificationsContextValue {
  notifications: CustomerNotification[]
  customerNotifications: CustomerNotification[]
  unreadCount: number
  isLoading: boolean
  error: string | null
  lastSyncedAt: number | null
  refresh: () => Promise<void>
  markAsRead: (id: string) => Promise<void>
  markAllAsRead: () => Promise<void>
}

const CustomerNotificationsContext =
  React.createContext<CustomerNotificationsContextValue | null>(null)

function useCustomerNotificationsState(
  enabled = true
): CustomerNotificationsContextValue {
  const { isAuthenticated } = useCustomerAuth()
  const activeAuth = enabled && isAuthenticated
  const [customerNotifications, setCustomerNotifications] = React.useState<
    CustomerNotification[]
  >([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = React.useState<number | null>(null)

  const inFlightRef = React.useRef(false)
  const lastFetchAtRef = React.useRef(0)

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

  const syncSilent = React.useCallback(
    async (options?: { force?: boolean }) => {
      if (!activeAuth) return
      if (inFlightRef.current) return
      const now = Date.now()
      if (
        !options?.force &&
        now - lastFetchAtRef.current < NOTIFICATION_MIN_GAP_MS
      ) {
        return
      }
      inFlightRef.current = true
      lastFetchAtRef.current = now
      try {
        const { list, err } = await fetchNotifs()
        if (err) {
          setError(err)
        } else if (list) {
          setError(null)
          setCustomerNotifications(list)
          setLastSyncedAt(Date.now())
        }
      } finally {
        inFlightRef.current = false
        setIsLoading(false)
      }
    },
    [activeAuth, fetchNotifs]
  )

  const refresh = React.useCallback(async () => {
    if (!activeAuth) return
    setIsLoading(true)
    setError(null)
    await syncSilent({ force: true })
  }, [activeAuth, syncSilent])

  React.useEffect(() => {
    if (!activeAuth) {
      return
    }

    let cancelled = false

    const runSync = (force = false) => {
      if (cancelled) return
      void syncSilent({ force })
    }

    // 1. Immediate load on login / mount
    runSync(true)

    // 2. Poll every 15 seconds while logged in and app is visible
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        runSync(false)
      }
    }, NOTIFICATION_POLL_INTERVAL_MS)

    // 3. Refresh immediately when app becomes visible again (e.g. returning from lock screen)
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        runSync(false)
      }
    }

    // 4. Refresh when browser window regains focus or reconnects
    const handleFocus = () => {
      runSync(false)
    }

    // 5. Refresh immediately when same-tab actions or Service Worker push events fire
    const handleLocalSync = () => {
      runSync(true)
    }

    const handleSwMessage = (event: MessageEvent) => {
      const msgType = (event.data as { type?: string } | null)?.type
      if (
        msgType === "MANHAR_PUSH_RECEIVED" ||
        msgType === "MANHAR_NOTIFICATIONS_REFRESH"
      ) {
        runSync(true)
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("focus", handleFocus)
    window.addEventListener("online", handleFocus)
    window.addEventListener(NOTIF_SYNC_EVENT, handleLocalSync)
    const swContainer =
      typeof navigator !== "undefined" && "serviceWorker" in navigator
        ? navigator.serviceWorker
        : null
    swContainer?.addEventListener("message", handleSwMessage)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("focus", handleFocus)
      window.removeEventListener("online", handleFocus)
      window.removeEventListener(NOTIF_SYNC_EVENT, handleLocalSync)
      swContainer?.removeEventListener("message", handleSwMessage)
    }
  }, [activeAuth, syncSilent])

  const activeNotifications = React.useMemo(
    () => (activeAuth ? customerNotifications : []),
    [activeAuth, customerNotifications]
  )

  const unreadCount = React.useMemo(
    () => activeNotifications.filter((n) => !n.read).length,
    [activeNotifications]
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
    notifications: activeNotifications,
    customerNotifications: activeNotifications,
    unreadCount,
    isLoading: activeAuth ? isLoading : false,
    error: activeAuth ? error : null,
    lastSyncedAt: activeAuth ? lastSyncedAt : null,
    refresh,
    markAsRead,
    markAllAsRead,
  }
}

export function CustomerNotificationsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const value = useCustomerNotificationsState(true)
  return (
    <CustomerNotificationsContext.Provider value={value}>
      {children}
    </CustomerNotificationsContext.Provider>
  )
}

export function useCustomerNotifications(): CustomerNotificationsContextValue {
  const ctx = React.useContext(CustomerNotificationsContext)
  const fallback = useCustomerNotificationsState(!ctx)
  return ctx ?? fallback
}

export function useCustomerPreferences() {
  const { isAuthenticated } = useCustomerAuth()
  const [preferences, setPreferences] =
    React.useState<NotificationPreferences>(DEFAULT_PREFS)
  const [isLoading, setIsLoading] = React.useState(true)
  const [isSaving, setIsSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const refresh = React.useCallback(async () => {
    if (!isAuthenticated) return
    try {
      const res = await fetch("/api/customer/preferences", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        preferences?: NotificationPreferences
        error?: string
      } | null
      if (!res.ok) throw new Error(data?.error || "Unable to load preferences.")
      setPreferences(data?.preferences ?? DEFAULT_PREFS)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load preferences."
      )
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated])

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
          setError(null)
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

  const setNotificationsEnabled = React.useCallback(
    async (enabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      const previous = preferences
      setIsSaving(true)
      setPreferences({ notifications_enabled: enabled })
      try {
        const res = await fetch("/api/customer/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ notifications_enabled: enabled }),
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
      } finally {
        setIsSaving(false)
      }
    },
    [preferences]
  )

  return {
    preferences,
    notificationsEnabled: preferences.notifications_enabled,
    isLoading,
    isSaving,
    error,
    refresh,
    setNotificationsEnabled,
  }
}

export interface WalletStoreInfo {
  storeTitle: string
  location: string
  hours: string
  supportPhone: string
  supportEmail: string
  completionRewardTitle?: string
  stampsPerPurchase?: number
  stampsPerCard?: number
  duplicateStampCooldownSeconds?: number
  phonepeQrImageUrl?: string | null
  adminWhatsappNumber?: string
}

export function useCustomerWallet() {
  const { customer, isAuthenticated } = useCustomerAuth()
  const [walletData, setWalletData] = React.useState<{
    loyaltyCard: CustomerLoyaltyCard
    rewards: CustomerReward[]
    visits: CustomerVisit[]
    customerRedemptions: RewardRedemption[]
    manharDiscountPercent: number
    birthdayBenefit?: BirthdayBenefitEligibility
    memberPrivileges: MemberPrivilegeCardData[]
    upgradeEligibility?: UpgradeUnlockEvaluation
    storeInfo?: WalletStoreInfo
  } | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const walletInFlightRef = React.useRef(false)
  const walletLastFetchAtRef = React.useRef(0)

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
        manharDiscountPercent?: number
        birthdayBenefit?: BirthdayBenefitEligibility
        memberPrivileges?: MemberPrivilegeCardData[]
        upgradeEligibility?: UpgradeUnlockEvaluation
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
          manharDiscountPercent: data.manharDiscountPercent ?? 10,
          birthdayBenefit: data.birthdayBenefit,
          memberPrivileges: data.memberPrivileges ?? [],
          upgradeEligibility: data.upgradeEligibility,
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

    const syncWallet = (force = false) => {
      if (cancelled || walletInFlightRef.current) return
      const now = Date.now()
      if (!force && now - walletLastFetchAtRef.current < NOTIFICATION_MIN_GAP_MS) {
        return
      }
      walletInFlightRef.current = true
      walletLastFetchAtRef.current = now
      fetchWallet()
        .then(({ wallet, err }) => {
          if (cancelled) return
          if (err) setError(err)
          else if (wallet) {
            setError(null)
            setWalletData(wallet)
          }
        })
        .finally(() => {
          walletInFlightRef.current = false
          if (!cancelled) setIsLoading(false)
        })
    }

    syncWallet(true)

    const onForceSync = () => syncWallet(true)
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncWallet(false)
    }
    const onFocus = () => syncWallet(false)
    const onSwMessage = (event: MessageEvent) => {
      const msgType = (event.data as { type?: string } | null)?.type
      if (
        msgType === "MANHAR_PUSH_RECEIVED" ||
        msgType === "MANHAR_NOTIFICATIONS_REFRESH"
      ) {
        syncWallet(true)
      }
    }

    window.addEventListener(WALLET_SYNC_EVENT, onForceSync)
    window.addEventListener(NOTIF_SYNC_EVENT, onForceSync)
    window.addEventListener(STORE_SETTINGS_SYNC_EVENT, onForceSync)
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("focus", onFocus)
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        syncWallet(false)
      }
    }, WALLET_POLL_INTERVAL_MS)
    let bc: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(STORE_SETTINGS_BROADCAST_CHANNEL)
        bc.onmessage = () => syncWallet(true)
      } catch {
        bc = null
      }
    }
    const swContainer =
      typeof navigator !== "undefined" && "serviceWorker" in navigator
        ? navigator.serviceWorker
        : null
    swContainer?.addEventListener("message", onSwMessage)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      window.removeEventListener(WALLET_SYNC_EVENT, onForceSync)
      window.removeEventListener(NOTIF_SYNC_EVENT, onForceSync)
      window.removeEventListener(STORE_SETTINGS_SYNC_EVENT, onForceSync)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", onFocus)
      bc?.close()
      swContainer?.removeEventListener("message", onSwMessage)
    }
  }, [isAuthenticated, fetchWallet])

  // Empty-shell loyalty card only while initial fetch is in flight (never mock stamps!)
  const fallbackCard: CustomerLoyaltyCard = React.useMemo(
    () => ({
      membershipId: customer.memberCode,
      qrPayload: `vastra:member:${customer.memberCode}`,
      programName: "MANHAR Shopping Mall",
      customerName: customer.name,
      tier: customer.tier,
      membershipStatus: "active",
      isMembershipActive: true,
      stampsCollected: 0,
      stampsRequired: 8,
      remainingStamps: 8,
      progressPercent: 0,
      rewardGoalTitle: "₹500 Free Purchase Credit",
      rewardGoalSummary:
        "Complete 8 qualifying purchases to unlock your ₹500 9th-purchase credit (min ₹1,500 bill).",
      rewardCreditAmountInr: 500,
      isCompleted: false,
      isEligibleForNinthReward: false,
      memberSince: customer.memberSince,
      stamps: Array.from({ length: 8 }, (_, idx) => ({
        position: idx + 1,
        earned: false,
      })),
    }),
    [customer]
  )

  const fallbackUpgradeEligibility = React.useMemo(
    () =>
      evaluateUpgradeUnlockEligibility({
        currentTier: customer.tier,
        activeQualifyingBadges: 0,
        isMembershipActive: true,
      }),
    [customer.tier]
  )

  return {
    loyaltyCard: walletData?.loyaltyCard ?? fallbackCard,
    rewards: walletData?.rewards ?? [],
    visits: walletData?.visits ?? [],
    customerRedemptions: walletData?.customerRedemptions ?? [],
    manharDiscountPercent: walletData?.manharDiscountPercent ?? 10,
    birthdayBenefit: walletData?.birthdayBenefit,
    memberPrivileges: walletData?.memberPrivileges ?? [],
    upgradeEligibility:
      walletData?.upgradeEligibility ?? fallbackUpgradeEligibility,
    storeInfo: walletData?.storeInfo,
    isLoading,
    error,
    refresh,
  }
}
