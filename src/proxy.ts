import { NextResponse, type NextRequest } from "next/server"
import { getSessionCookie } from "better-auth/cookies"
import { getVerifiedServerSession } from "@/lib/server-auth"
import {
  canAccessAdminPath,
  isCustomerRole,
  isStoreRole,
} from "@/lib/rbac"

const PROTECTED_CUSTOMER_PATHS = [
  "/customer/home",
  "/customer/card",
  "/customer/payment",
  "/customer/rewards",
  "/customer/notifications",
  "/customer/profile",
]

const PENDING_APPROVAL_PATH = "/customer/pending-approval"

function isProtectedCustomerPath(pathname: string): boolean {
  return PROTECTED_CUSTOMER_PATHS.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  )
}

function isPendingApprovalPath(pathname: string): boolean {
  return (
    pathname === PENDING_APPROVAL_PATH ||
    pathname.startsWith(`${PENDING_APPROVAL_PATH}/`)
  )
}

/**
 * Next.js 16 Proxy (`src/proxy.ts`, Node.js runtime).
 *
 * 1. Fast optimistic check: if no Better Auth session cookie is present, redirect immediately.
 * 2. Authoritative verification: validates the session token and user role against
 *    Neon PostgreSQL via `getVerifiedServerSession(request.headers)` so unauthorized
 *    roles receive an immediate HTTP 307 redirect before any page shell streams.
 *
 * Protected Server Components (`RequireStoreGuard`, `RequireAdminGuard`,
 * `RequireCustomerGuard`) and API route handlers (`requireApiRoles`) also enforce
 * authoritative server-side verification as defense-in-depth.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const sessionCookie = getSessionCookie(request)

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (!sessionCookie) {
      const loginUrl = new URL("/login", request.url)
      loginUrl.searchParams.set("next", `${pathname}${search}`)
      return NextResponse.redirect(loginUrl)
    }

    const verified = await getVerifiedServerSession(request.headers, {
      disableRefresh: true,
    })
    if (!verified) {
      const loginUrl = new URL("/login", request.url)
      loginUrl.searchParams.set("next", `${pathname}${search}`)
      return NextResponse.redirect(loginUrl)
    }

    if (!isStoreRole(verified.user.role)) {
      return NextResponse.redirect(new URL("/customer/home", request.url))
    }

    if (!canAccessAdminPath(verified.user.role, pathname)) {
      return NextResponse.redirect(
        new URL("/admin?restricted=1", request.url)
      )
    }

    return NextResponse.next()
  }

  if (isPendingApprovalPath(pathname)) {
    if (!sessionCookie) {
      return NextResponse.redirect(new URL("/customer/login", request.url))
    }

    const verified = await getVerifiedServerSession(request.headers, {
      disableRefresh: true,
    })
    if (!verified) {
      return NextResponse.redirect(new URL("/customer/login", request.url))
    }

    if (!isCustomerRole(verified.user.role)) {
      return NextResponse.redirect(new URL("/admin", request.url))
    }

    if (verified.customerProfile?.approvalStatus === "APPROVED") {
      return NextResponse.redirect(new URL("/customer/home", request.url))
    }

    return NextResponse.next()
  }

  if (isProtectedCustomerPath(pathname)) {
    if (!sessionCookie) {
      const customerLoginUrl = new URL("/customer/login", request.url)
      customerLoginUrl.searchParams.set("next", `${pathname}${search}`)
      return NextResponse.redirect(customerLoginUrl)
    }

    const verified = await getVerifiedServerSession(request.headers, {
      disableRefresh: true,
    })
    if (!verified) {
      const customerLoginUrl = new URL("/customer/login", request.url)
      customerLoginUrl.searchParams.set("next", `${pathname}${search}`)
      return NextResponse.redirect(customerLoginUrl)
    }

    if (!isCustomerRole(verified.user.role)) {
      return NextResponse.redirect(new URL("/admin", request.url))
    }

    if (
      !verified.customerProfile ||
      verified.customerProfile.approvalStatus !== "APPROVED"
    ) {
      return NextResponse.redirect(
        new URL("/customer/pending-approval", request.url)
      )
    }

    return NextResponse.next()
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/customer/pending-approval/:path*",
    "/customer/home/:path*",
    "/customer/card/:path*",
    "/customer/payment/:path*",
    "/customer/rewards/:path*",
    "/customer/notifications/:path*",
    "/customer/profile/:path*",
  ],
}
