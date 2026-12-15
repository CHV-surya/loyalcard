/**
 * MANHAR Web Push Service Worker
 *
 * Scope: "/"
 * Responsibilities:
 *   1. Receive Web Push events and display MANHAR-branded OS notifications.
 *   2. Handle notification clicks: mark notification read (best-effort) and open
 *      the relevant MANHAR page or focus an existing app window.
 *
 * Security & Caching Policy:
 *   - Does NOT register a `fetch` handler and NEVER caches authenticated
 *     `/api/*`, `/admin/*`, or `/customer/*` responses.
 *   - Does not conflict with Next.js App Router navigation or Turbopack bundles.
 */

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("push", (event) => {
  let payload = {
    title: "MANHAR",
    body: "You have a new update from MANHAR.",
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
      const text = event.data.text()
      if (text) {
        payload.body = text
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

  event.waitUntil(self.registration.showNotification(payload.title || "MANHAR", options))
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
