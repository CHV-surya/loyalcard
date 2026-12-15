"use client"

import * as React from "react"
import type {
  PushDispatchSummary,
  PushPlatform,
  PushStatusResponse,
} from "@/types/push"

const PUSH_DISMISSED_KEY = "manhar_push_prompt_dismissed_v1"

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function detectClientPlatform(): {
  platform: PushPlatform
  isIos: boolean
  isStandalone: boolean
} {
  if (typeof window === "undefined") {
    return { platform: "unknown", isIos: false, isStandalone: false }
  }
  const ua = navigator.userAgent || ""
  const lower = ua.toLowerCase()
  const isIos =
    /iphone|ipad|ipod/.test(lower) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((navigator as { standalone?: boolean }).standalone)

  const platform: PushPlatform = isIos
    ? "ios"
    : /android/.test(lower)
      ? "android"
      : /windows|macintosh|linux|cros/.test(lower)
        ? "desktop"
        : "unknown"

  return { platform, isIos, isStandalone }
}

export function usePushNotifications() {
  const [status, setStatus] = React.useState<PushStatusResponse | null>(null)
  const [permission, setPermission] = React.useState<
    NotificationPermission | "unsupported"
  >("default")
  const [supported, setSupported] = React.useState(false)
  const [isIos, setIsIos] = React.useState(false)
  const [isStandalone, setIsStandalone] = React.useState(false)
  const [currentEndpoint, setCurrentEndpoint] = React.useState<string | null>(
    null
  )
  const [isDismissed, setIsDismissed] = React.useState(true)
  const [isLoading, setIsLoading] = React.useState(true)
  const [isBusy, setIsBusy] = React.useState(false)

  const fetchServerStatus = React.useCallback(async () => {
    try {
      const res = await fetch("/api/customer/push/subscription", {
        credentials: "include",
        cache: "no-store",
      })
      if (!res.ok) return null
      return (await res.json().catch(() => null)) as PushStatusResponse | null
    } catch {
      return null
    }
  }, [])

  const refreshServerStatus = React.useCallback(async () => {
    const data = await fetchServerStatus()
    if (data) setStatus(data)
    return data
  }, [fetchServerStatus])

  const readBrowserSubscription = React.useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      return null
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration("/")
      if (!reg) return null
      return await reg.pushManager.getSubscription()
    } catch {
      return null
    }
  }, [])

  const inspectBrowserSubscription = React.useCallback(async () => {
    const sub = await readBrowserSubscription()
    setCurrentEndpoint(sub?.endpoint ?? null)
    return sub
  }, [readBrowserSubscription])

  React.useEffect(() => {
    let cancelled = false

    const { isIos: iosFlag, isStandalone: standaloneFlag } =
      detectClientPlatform()
    const hasSupport =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window

    const perm: NotificationPermission | "unsupported" = hasSupport
      ? Notification.permission
      : "unsupported"

    let dismissed = false
    try {
      dismissed = window.localStorage.getItem(PUSH_DISMISSED_KEY) === "1"
    } catch {
      dismissed = false
    }

    Promise.all([fetchServerStatus(), readBrowserSubscription()]).then(
      ([serverData, browserSub]) => {
        if (cancelled) return
        if (serverData) setStatus(serverData)
        setCurrentEndpoint(browserSub?.endpoint ?? null)
        setIsIos(iosFlag)
        setIsStandalone(standaloneFlag)
        setSupported(hasSupport)
        setPermission(perm)
        setIsDismissed(dismissed)
        setIsLoading(false)
      }
    )

    return () => {
      cancelled = true
    }
  }, [fetchServerStatus, readBrowserSubscription])

  const dismissPrompt = React.useCallback(() => {
    setIsDismissed(true)
    try {
      window.localStorage.setItem(PUSH_DISMISSED_KEY, "1")
    } catch {
      // Ignore storage failures
    }
  }, [])

  const enablePushNotifications = React.useCallback(async (): Promise<{
    ok: boolean
    message: string
  }> => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      return {
        ok: false,
        message: isIos && !isStandalone
          ? "On iPhone/iPad, tap Share → Add to Home Screen first, then open MANHAR from your Home Screen."
          : "Web Push notifications are not supported on this browser.",
      }
    }

    setIsBusy(true)
    try {
      const serverConfig = status ?? (await refreshServerStatus())
      const vapidKey =
        serverConfig?.vapidPublicKey ||
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
        ""

      if (!vapidKey) {
        return {
          ok: false,
          message:
            "Push notifications are not configured on the server yet (missing VAPID public key).",
        }
      }

      // 1. Request browser notification permission
      const perm = await Notification.requestPermission()
      setPermission(perm)
      if (perm !== "granted") {
        return {
          ok: false,
          message:
            perm === "denied"
              ? "Notifications were blocked in browser settings. You can re-enable them anytime in site permissions."
              : "Notification permission was not granted.",
        }
      }

      // 2. Register MANHAR Web Push service worker
      await navigator.serviceWorker.register("/sw.js", { scope: "/" })
      const registration = await navigator.serviceWorker.ready

      // 3. Subscribe using PushManager
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        })
      }

      const json = subscription.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        return {
          ok: false,
          message: "Browser returned an incomplete push subscription.",
        }
      }

      // 4. Send push subscription to backend (associated with authenticated customer)
      const { platform } = detectClientPlatform()
      const res = await fetch("/api/customer/push/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
          platform,
        }),
      })

      const data = (await res.json().catch(() => null)) as
        | (PushStatusResponse & { ok?: boolean; error?: string })
        | null

      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          message:
            data?.error || "Could not save your device subscription right now.",
        }
      }

      setCurrentEndpoint(json.endpoint)
      setStatus({
        configured: data.configured,
        vapidPublicKey: data.vapidPublicKey,
        pushEnabled: data.pushEnabled,
        activeDeviceCount: data.activeDeviceCount,
        devices: data.devices,
      })
      return {
        ok: true,
        message: "Device notifications enabled for MANHAR.",
      }
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : "Unable to enable push notifications on this device.",
      }
    } finally {
      setIsBusy(false)
    }
  }, [status, refreshServerStatus, isIos, isStandalone])

  const disableCurrentDevicePush = React.useCallback(async (): Promise<{
    ok: boolean
    message: string
  }> => {
    setIsBusy(true)
    try {
      const sub = await inspectBrowserSubscription()
      const endpoint = sub?.endpoint ?? currentEndpoint

      if (sub) {
        await sub.unsubscribe().catch(() => false)
      }

      if (endpoint) {
        const res = await fetch("/api/customer/push/subscription", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ endpoint }),
        })
        const data = (await res.json().catch(() => null)) as
          | (PushStatusResponse & { ok?: boolean })
          | null
        if (res.ok && data?.ok) {
          setStatus({
            configured: data.configured,
            vapidPublicKey: data.vapidPublicKey,
            pushEnabled: data.pushEnabled,
            activeDeviceCount: data.activeDeviceCount,
            devices: data.devices,
          })
        }
      } else {
        await refreshServerStatus()
      }

      setCurrentEndpoint(null)
      return {
        ok: true,
        message: "Push notifications disabled on this device.",
      }
    } finally {
      setIsBusy(false)
    }
  }, [currentEndpoint, inspectBrowserSubscription, refreshServerStatus])

  const toggleGlobalPush = React.useCallback(
    async (enabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      setIsBusy(true)
      try {
        const res = await fetch("/api/customer/push/subscription", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ pushEnabled: enabled }),
        })
        const data = (await res.json().catch(() => null)) as
          | (PushStatusResponse & { ok?: boolean; error?: string })
          | null
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error || "Unable to update setting." }
        }
        setStatus({
          configured: data.configured,
          vapidPublicKey: data.vapidPublicKey,
          pushEnabled: data.pushEnabled,
          activeDeviceCount: data.activeDeviceCount,
          devices: data.devices,
        })
        return { ok: true }
      } finally {
        setIsBusy(false)
      }
    },
    []
  )

  const removeDevice = React.useCallback(
    async (subscriptionId: string): Promise<boolean> => {
      setIsBusy(true)
      try {
        const res = await fetch("/api/customer/push/subscription", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ subscriptionId }),
        })
        const data = (await res.json().catch(() => null)) as
          | (PushStatusResponse & { ok?: boolean })
          | null
        if (res.ok && data?.ok) {
          setStatus({
            configured: data.configured,
            vapidPublicKey: data.vapidPublicKey,
            pushEnabled: data.pushEnabled,
            activeDeviceCount: data.activeDeviceCount,
            devices: data.devices,
          })
          return true
        }
        return false
      } finally {
        setIsBusy(false)
      }
    },
    []
  )

  const sendTestPush = React.useCallback(async (): Promise<{
    ok: boolean
    message: string
    report?: PushDispatchSummary
  }> => {
    setIsBusy(true)
    try {
      const res = await fetch("/api/customer/push/test", {
        method: "POST",
        credentials: "include",
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        report?: PushDispatchSummary
      } | null
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          message:
            data?.error ||
            "Push provider did not accept the test notification.",
          report: data?.report,
        }
      }
      return {
        ok: true,
        message: `Test push sent to ${data.report?.sent ?? 1} subscribed device(s).`,
        report: data.report,
      }
    } finally {
      setIsBusy(false)
    }
  }, [])

  const isCurrentDeviceSubscribed = Boolean(
    currentEndpoint && permission === "granted" && (status?.activeDeviceCount ?? 0) > 0
  )
  const needsIosInstall = isIos && !isStandalone

  // Show non-intrusive prompt ONLY when user has not granted, denied, or dismissed
  const shouldShowPrompt =
    !isLoading &&
    !isDismissed &&
    !isCurrentDeviceSubscribed &&
    Boolean(status?.configured) &&
    ((supported && permission === "default") || needsIosInstall)

  return {
    status,
    permission,
    supported,
    isIos,
    isStandalone,
    needsIosInstall,
    isCurrentDeviceSubscribed,
    shouldShowPrompt,
    isLoading,
    isBusy,
    dismissPrompt,
    enablePushNotifications,
    disableCurrentDevicePush,
    toggleGlobalPush,
    removeDevice,
    sendTestPush,
    refreshServerStatus,
  }
}
