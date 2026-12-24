"use client"

import * as React from "react"
import {
  DEFAULT_PUBLIC_STORE_INFO,
  type PublicStoreInfoDto,
} from "@/types/store-settings"

const STORE_SETTINGS_SYNC_EVENT = "manhar:store-settings-refresh"
const STORE_SETTINGS_CHANNEL = "manhar-store-settings"
const CLIENT_CACHE_TTL_MS = 15_000

let cachedStoreInfo: PublicStoreInfoDto | null = null
let cachedStoreInfoAt = 0
let inFlightStoreInfoPromise: Promise<PublicStoreInfoDto | null> | null = null

async function fetchPublicStoreInfoDeduped(
  force = false
): Promise<PublicStoreInfoDto | null> {
  const now = Date.now()
  if (
    !force &&
    cachedStoreInfo &&
    now - cachedStoreInfoAt < CLIENT_CACHE_TTL_MS
  ) {
    return cachedStoreInfo
  }

  if (inFlightStoreInfoPromise) {
    return inFlightStoreInfoPromise
  }

  inFlightStoreInfoPromise = fetch("/api/store/public-info", {
    cache: "no-store",
    credentials: "include",
  })
    .then(async (res) => {
      if (!res.ok) return null
      const data = (await res.json().catch(() => null)) as {
        storeInfo?: PublicStoreInfoDto
      } | null
      if (data?.storeInfo) {
        cachedStoreInfo = data.storeInfo
        cachedStoreInfoAt = Date.now()
        return data.storeInfo
      }
      return null
    })
    .catch(() => null)
    .finally(() => {
      inFlightStoreInfoPromise = null
    })

  return inFlightStoreInfoPromise
}

export function notifyStoreSettingsRefresh() {
  cachedStoreInfoAt = 0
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
    () => cachedStoreInfo ?? DEFAULT_PUBLIC_STORE_INFO
  )
  const [isLoading, setIsLoading] = React.useState(() => !cachedStoreInfo)

  const fetchStoreInfo = React.useCallback(async (force = false) => {
    try {
      const next = await fetchPublicStoreInfoDeduped(force)
      if (next) {
        setStoreInfo(next)
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const run = (force = false) => {
      if (!cancelled) void fetchStoreInfo(force)
    }

    run(false)

    const onRefreshEvent = () => run(true)
    const onVisibility = () => {
      if (document.visibilityState === "visible") run(false)
    }

    window.addEventListener(STORE_SETTINGS_SYNC_EVENT, onRefreshEvent)
    document.addEventListener("visibilitychange", onVisibility)

    let channel: BroadcastChannel | null = null
    try {
      if ("BroadcastChannel" in window) {
        channel = new BroadcastChannel(STORE_SETTINGS_CHANNEL)
        channel.onmessage = () => run(true)
      }
    } catch {
      channel = null
    }

    return () => {
      cancelled = true
      window.removeEventListener(STORE_SETTINGS_SYNC_EVENT, onRefreshEvent)
      document.removeEventListener("visibilitychange", onVisibility)
      channel?.close()
    }
  }, [fetchStoreInfo])

  return {
    storeInfo,
    isLoading,
    refresh: () => fetchStoreInfo(true),
  }
}
