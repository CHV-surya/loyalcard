"use client"

import * as React from "react"
import { useStoreAuth } from "@/hooks/use-auth"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type { MembershipUpgradeRequestDto } from "@/types/upgrade"

const UPGRADES_SYNC_EVENT = "manhar:admin-upgrades-refresh"
const SEEN_POPUP_STORAGE_KEY = "manhar:admin-seen-upgrade-popups-v1"
const READ_IDS_STORAGE_KEY = "manhar:admin-read-upgrade-ids-v1"
const POLL_INTERVAL_MS = 30_000

export function notifyAdminUpgradesRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(UPGRADES_SYNC_EVENT))
  }
}

function readStoredIdSet(key: string): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const raw = window.sessionStorage.getItem(key)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === "string"))
    }
  } catch {
    // ignore storage errors
  }
  return new Set()
}

function writeStoredIdSet(key: string, ids: Set<string>) {
  if (typeof window === "undefined") return
  try {
    // Keep bounded to last 200 IDs
    const list = Array.from(ids).slice(-200)
    window.sessionStorage.setItem(key, JSON.stringify(list))
  } catch {
    // ignore storage errors
  }
}

interface AdminUpgradeNotificationsContextValue {
  pendingRequests: MembershipUpgradeRequestDto[]
  pendingCount: number
  unreadCount: number
  unreadIds: Set<string>
  activePopups: MembershipUpgradeRequestDto[]
  dismissPopup: (requestId: string) => void
  markAsRead: (requestId: string) => void
  markAllAsRead: () => void
  refresh: () => Promise<void>
}

const AdminUpgradeNotificationsContext =
  React.createContext<AdminUpgradeNotificationsContextValue | null>(null)

export function AdminUpgradeNotificationsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, business, isAuthenticated } = useStoreAuth()
  const isAdmin = isAuthenticated && user.role === "admin"
  const activeBusinessId = business.id

  const [pendingState, setPendingState] = React.useState<{
    businessId: string
    items: MembershipUpgradeRequestDto[]
  }>({ businessId: activeBusinessId, items: [] })
  const [popupsState, setPopupsState] = React.useState<{
    businessId: string
    items: MembershipUpgradeRequestDto[]
  }>({ businessId: activeBusinessId, items: [] })
  const pendingRequests = React.useMemo(
    () => (pendingState.businessId === activeBusinessId ? pendingState.items : []),
    [pendingState, activeBusinessId]
  )
  const activePopups = React.useMemo(
    () => (popupsState.businessId === activeBusinessId ? popupsState.items : []),
    [popupsState, activeBusinessId]
  )
  const [readIds, setReadIds] = React.useState<Set<string>>(() =>
    readStoredIdSet(READ_IDS_STORAGE_KEY)
  )
  const seenPopupIdsRef = React.useRef<Set<string>>(
    readStoredIdSet(SEEN_POPUP_STORAGE_KEY)
  )

  const syncUpgrades = React.useCallback(async () => {
    if (!isAdmin) return
    const targetBizId = activeBusinessId
    try {
      const res = await fetch(appendAdminLocationQuery("/api/admin/upgrades"), {
        credentials: "include",
        cache: "no-store",
      })
      if (!res.ok) return
      const data = (await res.json().catch(() => null)) as {
        requests?: MembershipUpgradeRequestDto[]
      } | null
      const all = data?.requests ?? []
      const pending = all.filter((r) => r.status === "pending")
      setPendingState({ businessId: targetBizId, items: pending })

      const pendingIdSet = new Set(pending.map((r) => r.id))

      // Detect newly arrived pending requests not yet popped up in this session
      const unseenNew = pending.filter(
        (r) => !seenPopupIdsRef.current.has(r.id)
      )

      if (unseenNew.length > 0) {
        for (const req of unseenNew) {
          seenPopupIdsRef.current.add(req.id)
        }
        writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
        setPopupsState((prev) => {
          const base = prev.businessId === targetBizId ? prev.items : []
          const existingMap = new Map(
            base
              .filter((item) => pendingIdSet.has(item.id))
              .map((item) => [item.id, item])
          )
          for (const req of unseenNew) {
            existingMap.set(req.id, req)
          }
          return {
            businessId: targetBizId,
            items: Array.from(existingMap.values()).sort(
              (a, b) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            ),
          }
        })
      } else {
        // Remove popups for requests that were approved/rejected
        setPopupsState((prev) => ({
          businessId: targetBizId,
          items: (prev.businessId === targetBizId ? prev.items : []).filter(
            (item) => pendingIdSet.has(item.id)
          ),
        }))
      }
    } catch {
      // keep previous state on transient network errors
    }
  }, [isAdmin, activeBusinessId])

  React.useEffect(() => {
    if (!isAdmin) return

    let cancelled = false
    const run = () => {
      if (!cancelled) void syncUpgrades()
    }

    run()

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        run()
      }
    }, POLL_INTERVAL_MS)

    const onVisibility = () => {
      if (document.visibilityState === "visible") run()
    }
    const onFocus = () => run()
    const onCustomSync = () => run()

    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("focus", onFocus)
    window.addEventListener(UPGRADES_SYNC_EVENT, onCustomSync)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener(UPGRADES_SYNC_EVENT, onCustomSync)
    }
  }, [isAdmin, syncUpgrades])

  const dismissPopup = React.useCallback((requestId: string) => {
    seenPopupIdsRef.current.add(requestId)
    writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
    setPopupsState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== requestId),
    }))
  }, [])

  const markAsRead = React.useCallback((requestId: string) => {
    seenPopupIdsRef.current.add(requestId)
    writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
    setPopupsState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== requestId),
    }))
    setReadIds((prev) => {
      const next = new Set(prev)
      next.add(requestId)
      writeStoredIdSet(READ_IDS_STORAGE_KEY, next)
      return next
    })
  }, [])

  const markAllAsRead = React.useCallback(() => {
    setPopupsState((prev) => ({ ...prev, items: [] }))
    setReadIds((prev) => {
      const next = new Set(prev)
      for (const req of pendingRequests) {
        next.add(req.id)
        seenPopupIdsRef.current.add(req.id)
      }
      writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
      writeStoredIdSet(READ_IDS_STORAGE_KEY, next)
      return next
    })
  }, [pendingRequests])

  const effectivePendingRequests = React.useMemo(
    () => (isAdmin ? pendingRequests : []),
    [isAdmin, pendingRequests]
  )
  const effectiveActivePopups = React.useMemo(
    () => (isAdmin ? activePopups : []),
    [isAdmin, activePopups]
  )

  const unreadIds = React.useMemo(() => {
    const set = new Set<string>()
    for (const req of effectivePendingRequests) {
      if (!readIds.has(req.id)) set.add(req.id)
    }
    return set
  }, [effectivePendingRequests, readIds])

  const value = React.useMemo<AdminUpgradeNotificationsContextValue>(
    () => ({
      pendingRequests: effectivePendingRequests,
      pendingCount: effectivePendingRequests.length,
      unreadCount: unreadIds.size,
      unreadIds,
      activePopups: effectiveActivePopups,
      dismissPopup,
      markAsRead,
      markAllAsRead,
      refresh: syncUpgrades,
    }),
    [
      effectivePendingRequests,
      unreadIds,
      effectiveActivePopups,
      dismissPopup,
      markAsRead,
      markAllAsRead,
      syncUpgrades,
    ]
  )

  return (
    <AdminUpgradeNotificationsContext.Provider value={value}>
      {children}
    </AdminUpgradeNotificationsContext.Provider>
  )
}

export function useAdminUpgradeNotifications() {
  const ctx = React.useContext(AdminUpgradeNotificationsContext)
  if (!ctx) {
    return {
      pendingRequests: [] as MembershipUpgradeRequestDto[],
      pendingCount: 0,
      unreadCount: 0,
      unreadIds: new Set<string>(),
      activePopups: [] as MembershipUpgradeRequestDto[],
      dismissPopup: () => {},
      markAsRead: () => {},
      markAllAsRead: () => {},
      refresh: async () => {},
    }
  }
  return ctx
}
