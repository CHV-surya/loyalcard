/**
 * MANHAR Web Push Service Worker (v2)
 *
 * Scope: "/"
 * Responsibilities:
 *   1. Receive Web Push events and IMMEDIATELY display MANHAR-branded OS notifications
 *      (strictly compliant with Android Chrome, Desktop Chrome/Edge, and iOS 16.4+ Home Screen PWAs).
 *   2. Broadcast `MANHAR_PUSH_RECEIVED` to any open MANHAR window so in-app notifications refresh instantly.
 *   3. Handle notification clicks: mark notification read (best-effort) and focus/open the target page.
 *   4. Handle `pushsubscriptionchange` to preserve push delivery if the browser rotates endpoints.
 *
 * Security & Caching Policy:
 *   - Does NOT register a `fetch` handler and NEVER caches authenticated
 *     `/api/*`, `/admin/*`, or `/customer/*` responses.
 *   - Does not interfere with Next.js App Router navigation or Turbopack bundles.
 */

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("push", (event) => {
  let payload = {
    title: "MANHAR Shopping Mall",
    body: "You have a new update from MANHAR Shopping Mall.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-72.png",
    image: undefined,
    tag: "manhar-notification",
    data: {
      url: "/customer/notifications",
      notificationId: undefined,
    },
  }

  if (event.data) {
    try {
      const parsed = event.data.json()
      payload = {
        ...payload,
        ...parsed,
        data: {
          ...payload.data,
          ...(parsed.data || {}),
        },
      }
    } catch {
      try {
        const text = event.data.text()
        if (text) {
          payload.body = text
        }
      } catch {
        // Keep default fallback payload so showNotification ALWAYS executes (iOS requirement)
      }
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || "/icons/icon-192.png",
    badge: payload.badge || "/icons/badge-72.png",
    tag: payload.tag || payload.data?.notificationId || "manhar-notification",
    renotify: false,
    requireInteraction: false,
    data: payload.data,
  }

  if (payload.image) {
    options.image = payload.image
  }

  // Always call showNotification immediately inside waitUntil (critical for iOS 16.4+ Web Push)
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || "MANHAR Shopping Mall", options),
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) {
            try {
              client.postMessage({
                type: "MANHAR_PUSH_RECEIVED",
                notificationId: payload.data?.notificationId ?? null,
              })
            } catch {
              // Ignore disconnected window clients
            }
          }
        })
        .catch(() => {}),
    ])
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()

  const data = event.notification.data || {}
  const notificationId = data.notificationId
  let destinationPath =
    typeof data.url === "string" && data.url.startsWith("/")
      ? data.url
      : "/customer/notifications"

  if (
    notificationId &&
    destinationPath === "/customer/notifications" &&
    !destinationPath.includes("open=")
  ) {
    destinationPath = `/customer/notifications?open=${encodeURIComponent(notificationId)}`
  }

  const targetUrl = new URL(destinationPath, self.location.origin).href

  event.waitUntil(
    (async () => {
      // Best-effort server mark-as-read if the customer has an active session cookie
      if (notificationId) {
        try {
          await fetch("/api/customer/notifications", {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notificationId }),
          })
        } catch {
          // Ignore network/auth errors — the page will also mark read on load
        }
      }

      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      })

      for (const client of clientList) {
        try {
          const clientUrl = new URL(client.url)
          if (clientUrl.origin === self.location.origin && "focus" in client) {
            await client.focus()
            try {
              client.postMessage({ type: "MANHAR_NOTIFICATIONS_REFRESH" })
            } catch {
              // Ignore postMessage failure
            }
            if ("navigate" in client) {
              await client.navigate(targetUrl)
            }
            return
          }
        } catch {
          // Fallback to openWindow
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl)
      }
    })()
  )
})

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch("/api/customer/push/subscription", {
          credentials: "include",
          cache: "no-store",
        })
        if (!res.ok) return
        const config = await res.json()
        if (!config?.configured || !config?.vapidPublicKey) return

        const padding = "=".repeat((4 - (config.vapidPublicKey.length % 4)) % 4)
        const base64 = (config.vapidPublicKey + padding)
          .replace(/-/g, "+")
          .replace(/_/g, "/")
        const raw = atob(base64)
        const keyBytes = new Uint8Array(raw.length)
        for (let i = 0; i < raw.length; i += 1) {
          keyBytes[i] = raw.charCodeAt(i)
        }

        const nextSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes,
        })
        const json = nextSub.toJSON()
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return

        await fetch("/api/customer/push/subscription", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: {
              p256dh: json.keys.p256dh,
              auth: json.keys.auth,
            },
          }),
        })
      } catch {
        // Subscription will re-sync on next app open
      }
    })()
  )
})
