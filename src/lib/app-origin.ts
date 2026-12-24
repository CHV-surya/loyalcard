/**
 * Resolves the exact live origin for QR codes so every generated QR always
 * points to the real URL the application is currently served from
 * (localhost, Vercel preview URL, Vercel production URL, or custom domain).
 */
export function resolveLiveAppOrigin(mounted: boolean): string {
  if (mounted && typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "")
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")
  if (appUrl) return appUrl

  const vercelProd =
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?.trim()
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
  }

  const vercelUrl = process.env.NEXT_PUBLIC_VERCEL_URL?.trim()
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
  }

  return ""
}
