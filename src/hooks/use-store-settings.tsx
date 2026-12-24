"use client"

import * as React from "react"
import {
  DEFAULT_PUBLIC_STORE_INFO,
  type PublicStoreInfoDto,
} from "@/types/store-settings"

const STORE_SETTINGS_SYNC_EVENT = "manhar:store-settings-refresh"
const STORE_SETTINGS_CHANNEL = "manhar-store-settings"

export function notifyStoreSettingsRefresh() {
  if (typeof window === "undefined") return
  window.dispatchEvent(new Event(STORE_SETTINGS_SYNC_EVENT))
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(STORE_SETTINGS_CHANNEL)
      ch.postMessage({ type: "STORE_SETTINGS_UPDATED", at: Date.now() })
      ch.close()
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted browsers
  }
}

export function useStoreSettings() {
  const [storeInfo, setStoreInfo] = React.useState<PublicStoreInfoDto>(
    DEFAULT_PUBLIC_STORE_INFO
  )
  const [isLoading, setIsLoading] = React.useState(true)

  const fetchStoreInfo = React.useCallback(async () => {
    try {
      const res = await fetch("/api/store/public-info", {
        cache: "no-store",
        credentials: "include",
      })
      if (!res.ok) return
      const data = (await res.json().catch(() => null)) as {
        storeInfo?: PublicStoreInfoDto
      } | null
      if (data?.storeInfo) {
        setStoreInfo(data.storeInfo)
      }
    } catch {
      // Keep current storeInfo on transient error
    } finally {
      setIsLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const run = () => {
      if (!cancelled) void fetchStoreInfo()
    }

    run()

    const onRefreshEvent = () => run()
    const onFocus = () => run()
    const onVisibility = () => {
      if (document.visibilityState === "visible") run()
    }

    window.addEventListener(STORE_SETTINGS_SYNC_EVENT, onRefreshEvent)
    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibility)

    let channel: BroadcastChannel | null = null
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel(STORE_SETTINGS_CHANNEL)
        channel.onmessage = () => run()
      }
    } catch {
      channel = null
    }

    return () => {
      cancelled = true
      window.removeEventListener(STORE_SETTINGS_SYNC_EVENT, onRefreshEvent)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibility)
      channel?.close()
    }
  }, [fetchStoreInfo])

  return {
    storeInfo,
    isLoading,
    refresh: fetchStoreInfo,
  }
}
