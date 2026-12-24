import { ROUTES } from "@/constants/routes"
import type { BusinessCode } from "@/constants/businesses"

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

export interface CustomerEntryQrItem {
  businessCode: BusinessCode
  businessName: string
  subtitle: string
  description: string
  entryPath: string
  url: string
  downloadFilename: string
}

/**
 * Single source of truth for the two canonical customer entry QR codes
 * (MANHAR Shopping Mall -> /customer, ATTACH Loyalty Club -> /login/attach).
 */
export function getCustomerEntryQrConfigs(
  origin: string
): readonly [CustomerEntryQrItem, CustomerEntryQrItem] {
  const cleanOrigin = origin.replace(/\/+$/, "")
  return [
    {
      businessCode: "MANHAR",
      businessName: "MANHAR Shopping Mall",
      subtitle: "Shopping Mall",
      description: "Scan to access MANHAR Customer App.",
      entryPath: ROUTES.customer.welcome,
      url: cleanOrigin
        ? `${cleanOrigin}${ROUTES.customer.welcome}`
        : ROUTES.customer.welcome,
      downloadFilename: "manhar-shopping-mall-qr.png",
    },
    {
      businessCode: "ATTACH",
      businessName: "ATTACH Loyalty Club",
      subtitle: "Vizag & Bobbili",
      description: "Scan to access ATTACH Customer App.",
      entryPath: "/login/attach",
      url: cleanOrigin ? `${cleanOrigin}/login/attach` : "/login/attach",
      downloadFilename: "attach-loyalty-club-qr.png",
    },
  ] as const
}
