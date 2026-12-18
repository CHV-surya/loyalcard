import { ROUTES } from "@/constants/routes"

export type AppRole = "admin" | "staff" | "customer"

export const STAFF_PERMITTED_ADMIN_ROUTES: readonly string[] = [
  ROUTES.admin.dashboard,
  ROUTES.admin.customers,
  ROUTES.admin.scanStamp,
  ROUTES.admin.searchBill,
  ROUTES.admin.rewards,
]

export const ADMIN_ONLY_ROUTES: readonly string[] = [
  ROUTES.admin.campaigns,
  ROUTES.admin.instagramUpdates,
  ROUTES.admin.settings,
]

export const ROLE_PERMISSIONS: Record<AppRole, readonly string[]> = {
  admin: [
    "admin:dashboard",
    "customers:read",
    "customers:write",
    "customers:delete",
    "stamps:issue",
    "rewards:manage",
    "rewards:redeem",
    "campaigns:manage",
    "instagram:manage",
    "notifications:manage",
    "reports:view",
    "settings:manage",
    "staff:manage",
  ],
  staff: [
    "admin:dashboard",
    "customers:read",
    "stamps:issue",
    "rewards:redeem",
  ],
  customer: [
    "self:profile:read",
    "self:profile:update",
    "self:loyalty:read",
    "self:notifications:read",
  ],
}

export function isStoreRole(role: string | undefined | null): role is "admin" | "staff" {
  return role === "admin" || role === "staff"
}

export function isAdminRole(role: string | undefined | null): role is "admin" {
  return role === "admin"
}

export function isCustomerRole(role: string | undefined | null): role is "customer" {
  return role === "customer"
}

export function hasPermission(role: AppRole, permission: string): boolean {
  return ROLE_PERMISSIONS[role].includes(permission)
}

/**
 * Checks whether an authenticated store user (`admin` or `staff`) may access
 * a given `/admin/*` pathname.
 */
export function canAccessAdminPath(role: AppRole, pathname: string): boolean {
  if (role === "admin") return true
  if (role !== "staff") return false

  if (pathname === ROUTES.admin.dashboard) return true
  if (
    pathname === ROUTES.admin.customers ||
    pathname.startsWith(`${ROUTES.admin.customers}/`)
  ) {
    return true
  }
  if (
    pathname === ROUTES.admin.scanStamp ||
    pathname.startsWith(`${ROUTES.admin.scanStamp}/`)
  ) {
    return true
  }
  if (
    pathname === ROUTES.admin.searchBill ||
    pathname.startsWith(`${ROUTES.admin.searchBill}/`)
  ) {
    return true
  }
  if (
    pathname === ROUTES.admin.rewards ||
    pathname.startsWith(`${ROUTES.admin.rewards}/`)
  ) {
    return true
  }

  return false
}
