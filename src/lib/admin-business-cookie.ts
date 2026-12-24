import "server-only"

import {
  normalizeAdminWorkspaceScope,
  type AdminWorkspaceScope,
} from "@/constants/businesses"

export const ADMIN_BUSINESS_COOKIE_NAME = "vastra_admin_business"

export function parseAdminScopeCookie(
  cookieHeader?: string | null
): AdminWorkspaceScope | null {
  if (!cookieHeader) return null
  const pairs = cookieHeader.split(";")
  for (const raw of pairs) {
    const idx = raw.indexOf("=")
    if (idx === -1) continue
    const key = raw.slice(0, idx).trim()
    if (key !== ADMIN_BUSINESS_COOKIE_NAME) continue
    const val = decodeURIComponent(raw.slice(idx + 1).trim())
    return normalizeAdminWorkspaceScope(val)
  }
  return null
}

export function getAdminBusinessCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  }
}
