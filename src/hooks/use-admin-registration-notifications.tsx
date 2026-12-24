"use client"

import * as React from "react"
import { useStoreAuth } from "@/hooks/use-auth"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type {
  AdminRegistrationsPayload,
  CustomerRegistrationRequestDto,
} from "@/types/registration"

const REGISTRATIONS_SYNC_EVENT = "manhar:admin-registrations-refresh"
const SEEN_POPUP_STORAGE_KEY = "manhar:admin-seen-reg-popups-v1"
const READ_IDS_STORAGE_KEY = "manhar:admin-read-reg-ids-v1"
const POLL_INTERVAL_MS = 12_000

export function notifyAdminRegistrationsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(REGISTRATIONS_SYNC_EVENT))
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
    const list = Array.from(ids).slice(-200)
    window.sessionStorage.setItem(key, JSON.stringify(list))
  } catch {
    // ignore storage errors
  }
}

interface AdminRegistrationNotificationsContextValue {
  pendingRegistrations: CustomerRegistrationRequestDto[]
  pendingCount: number
  unreadCount: number
  unreadIds: Set<string>
  activePopups: CustomerRegistrationRequestDto[]
  dismissPopup: (customerId: string) => void
  markAsRead: (customerId: string) => void
  markAllAsRead: () => void
  refresh: () => Promise<void>
}

const AdminRegistrationNotificationsContext =
  React.createContext<AdminRegistrationNotificationsContextValue | null>(null)

export function AdminRegistrationNotificationsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const { user, business, isAuthenticated } = useStoreAuth()
  const isAdmin = isAuthenticated && user.role === "admin"
  const activeBusinessId = business.id

  const [pendingState, setPendingState] = React.useState<{
    businessId: string
    items: CustomerRegistrationRequestDto[]
  }>({ businessId: activeBusinessId, items: [] })
  const [popupsState, setPopupsState] = React.useState<{
    businessId: string
    items: CustomerRegistrationRequestDto[]
  }>({ businessId: activeBusinessId, items: [] })
  const pendingRegistrations = React.useMemo(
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

  const syncRegistrations = React.useCallback(async () => {
    if (!isAdmin) return
    const targetBizId = activeBusinessId
    try {
      const res = await fetch(
        appendAdminLocationQuery("/api/admin/registrations"),
        {
          credentials: "include",
          cache: "no-store",
        }
      )
      if (!res.ok) return
      const data = (await res.json().catch(() => null)) as
        | AdminRegistrationsPayload
        | null
      const pending = (data?.requests ?? []).filter(
        (r) => r.approvalStatus === "PENDING_APPROVAL"
      )
      setPendingState({ businessId: targetBizId, items: pending })

      const pendingIdSet = new Set(pending.map((r) => r.id))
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
                new Date(b.registrationRequestedAt).getTime() -
                new Date(a.registrationRequestedAt).getTime()
            ),
          }
        })
      } else {
        setPopupsState((prev) => ({
          businessId: targetBizId,
          items: (prev.businessId === targetBizId ? prev.items : []).filter(
            (item) => pendingIdSet.has(item.id)
          ),
        }))
      }
    } catch {
      // ignore transient errors
    }
  }, [isAdmin, activeBusinessId])

  React.useEffect(() => {
    if (!isAdmin) return

    let cancelled = false
    const run = () => {
      if (!cancelled) void syncRegistrations()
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
    window.addEventListener(REGISTRATIONS_SYNC_EVENT, onCustomSync)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener(REGISTRATIONS_SYNC_EVENT, onCustomSync)
    }
  }, [isAdmin, syncRegistrations])

  const dismissPopup = React.useCallback((customerId: string) => {
    seenPopupIdsRef.current.add(customerId)
    writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
    setPopupsState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== customerId),
    }))
  }, [])

  const markAsRead = React.useCallback((customerId: string) => {
    seenPopupIdsRef.current.add(customerId)
    writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
    setPopupsState((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== customerId),
    }))
    setReadIds((prev) => {
      const next = new Set(prev)
      next.add(customerId)
      writeStoredIdSet(READ_IDS_STORAGE_KEY, next)
      return next
    })
  }, [])

  const markAllAsRead = React.useCallback(() => {
    setPopupsState((prev) => ({ ...prev, items: [] }))
    setReadIds((prev) => {
      const next = new Set(prev)
      for (const req of pendingRegistrations) {
        next.add(req.id)
        seenPopupIdsRef.current.add(req.id)
      }
      writeStoredIdSet(SEEN_POPUP_STORAGE_KEY, seenPopupIdsRef.current)
      writeStoredIdSet(READ_IDS_STORAGE_KEY, next)
      return next
    })
  }, [pendingRegistrations])

  const effectivePending = React.useMemo(
    () => (isAdmin ? pendingRegistrations : []),
    [isAdmin, pendingRegistrations]
  )
  const effectivePopups = React.useMemo(
    () => (isAdmin ? activePopups : []),
    [isAdmin, activePopups]
  )

  const unreadIds = React.useMemo(() => {
    const set = new Set<string>()
    for (const req of effectivePending) {
      if (!readIds.has(req.id)) set.add(req.id)
    }
    return set
  }, [effectivePending, readIds])

  const value = React.useMemo<AdminRegistrationNotificationsContextValue>(
    () => ({
      pendingRegistrations: effectivePending,
      pendingCount: effectivePending.length,
      unreadCount: unreadIds.size,
      unreadIds,
      activePopups: effectivePopups,
      dismissPopup,
      markAsRead,
      markAllAsRead,
      refresh: syncRegistrations,
    }),
    [
      effectivePending,
      unreadIds,
      effectivePopups,
      dismissPopup,
      markAsRead,
      markAllAsRead,
      syncRegistrations,
    ]
  )

  return (
    <AdminRegistrationNotificationsContext.Provider value={value}>
      {children}
    </AdminRegistrationNotificationsContext.Provider>
  )
}

export function useAdminRegistrationNotifications() {
  const ctx = React.useContext(AdminRegistrationNotificationsContext)
  if (!ctx) {
    return {
      pendingRegistrations: [] as CustomerRegistrationRequestDto[],
      pendingCount: 0,
      unreadCount: 0,
      unreadIds: new Set<string>(),
      activePopups: [] as CustomerRegistrationRequestDto[],
      dismissPopup: () => {},
      markAsRead: () => {},
      markAllAsRead: () => {},
      refresh: async () => {},
    }
  }
  return ctx
}
