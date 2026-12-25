import "server-only"

import { cache } from "react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  staffProfiles,
  users,
} from "@/db/schema"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
  MANHAR_BUSINESS_ID,
  type AdminWorkspaceScope,
  type BusinessCode,
  type BusinessIdentity,
  type BusinessLocationSummary,
} from "@/constants/businesses"
import { parseAdminScopeCookie } from "@/lib/admin-business-cookie"
import { resolveBusinessById } from "@/lib/business-scope"
import {
  canAccessAdminPath,
  isAdminRole,
  isCustomerRole,
  isManagerRole,
  isStoreRole,
  type AppRole,
} from "@/lib/rbac"
import { ROUTES } from "@/constants/routes"

export interface VerifiedSessionContext {
  sessionId: string
  activeScope: AdminWorkspaceScope
  isOverallOverview: boolean
  business: BusinessIdentity
  locations: BusinessLocationSummary[]
  assignedLocation: BusinessLocationSummary | null
  selectedLocation: BusinessLocationSummary | null
  canSwitchBusiness: boolean
  allowedBusinesses: BusinessCode[]
  allowedScopes: AdminWorkspaceScope[]
  user: {
    id: string
    businessId: string
    email: string
    name: string
    role: AppRole
    avatarInitials: string
    isActive: boolean
  }
  staffProfile: {
    id: string
    businessId: string
    locationId: string | null
    locationCode: string | null
    locationName: string | null
    locationShortName: string | null
    designation: string
    phone: string | null
    joinedAt: string
    roleCode: "admin" | "manager" | "staff"
  } | null
  customerProfile: {
    id: string
    businessId: string
    locationId: string | null
    locationCode: string | null
    locationName: string | null
    locationShortName: string | null
    fullName: string
    phone: string
    email: string
    birthday: string
    address: string | null
    registrationDate: string
    registrationRequestedAt: string
    approvalStatus: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"
    approvedAt: string | null
    rejectedAt: string | null
    rejectionReason: string | null
    membershipActivated: boolean
    membershipCode: string | null
    qrPayload: string | null
    tier: "silver" | "gold" | "platinum" | "royal" | null
    currentStamps: number
    stampsPerCard: number
  } | null
}

export type SessionResolutionFailureReason =
  | "NO_SESSION"
  | "SESSION_EXPIRED"
  | "ACCOUNT_INACTIVE"
  | "STAFF_INACTIVE"
  | "TRANSIENT_ERROR"

export type SessionResolutionResult =
  | { ok: true; context: VerifiedSessionContext }
  | { ok: false; reason: SessionResolutionFailureReason }

function isTransientDbOrSocketError(err: unknown): boolean {
  if (!err) return false
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message} ${String((err as { cause?: unknown }).cause ?? "")}`
      : String(err)
  return /ECONNRESET|ETIMEDOUT|EPIPE|fetch failed|socket|websocket|ErrorEvent|Connection terminated|terminating connection|timeout|57P01|08006|08003/i.test(
    msg
  )
}

function hasBetterAuthSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false
  return /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=[^;\s]+/.test(
    cookieHeader
  )
}

async function getBetterAuthSessionWithRetry(
  reqHeaders: Headers,
  disableRefresh: boolean
) {
  let lastError: unknown = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await auth.api.getSession({
        headers: reqHeaders,
        ...(disableRefresh ? { query: { disableRefresh: true } } : {}),
      })
    } catch (err) {
      lastError = err
      if (attempt === 0 && isTransientDbOrSocketError(err)) {
        await new Promise((r) => setTimeout(r, 120))
        continue
      }
      throw err
    }
  }
  throw lastError
}

/**
 * Authoritative server-side session & role resolver backed by Neon PostgreSQL.
 * Never relies on client-provided role claims or unverified cookie presence.
 * Retries once on transient Neon idle WebSocket drops and distinguishes expired
 * sessions, inactive accounts, and transient DB connectivity issues.
 */
async function resolveVerifiedServerSessionDetailed(
  customHeaders?: Headers,
  options?: { disableRefresh?: boolean }
): Promise<SessionResolutionResult> {
  const reqHeaders = customHeaders ?? (await headers())
  const cookieHeader = reqHeaders.get("cookie")
  const hadSessionCookie = hasBetterAuthSessionCookie(cookieHeader)

  let session: Awaited<ReturnType<typeof auth.api.getSession>> | null = null
  try {
    session = await getBetterAuthSessionWithRetry(
      reqHeaders,
      Boolean(options?.disableRefresh)
    )
  } catch (err) {
    if (isTransientDbOrSocketError(err)) {
      console.warn(
        "[server-auth] Transient error validating session:",
        err instanceof Error ? err.message : String(err)
      )
      return { ok: false, reason: "TRANSIENT_ERROR" }
    }
    console.error("[server-auth] Unexpected session verification error:", err)
    return {
      ok: false,
      reason: hadSessionCookie ? "SESSION_EXPIRED" : "NO_SESSION",
    }
  }

  if (!session?.user?.id || !session.session?.id) {
    return {
      ok: false,
      reason: hadSessionCookie ? "SESSION_EXPIRED" : "NO_SESSION",
    }
  }

  const db = getDb()
  let dbUser:
    | {
        id: string
        businessId: string
        email: string
        name: string
        fullName: string
        role: string
        avatarInitials: string
        isActive: boolean
        deletedAt: Date | null
      }
    | undefined

  try {
    const rows = await db
      .select({
        id: users.id,
        businessId: users.businessId,
        email: users.email,
        name: users.name,
        fullName: users.fullName,
        role: users.role,
        avatarInitials: users.avatarInitials,
        isActive: users.isActive,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1)
    dbUser = rows[0]
  } catch (err) {
    if (isTransientDbOrSocketError(err)) {
      const retryRows = await db
        .select({
          id: users.id,
          businessId: users.businessId,
          email: users.email,
          name: users.name,
          fullName: users.fullName,
          role: users.role,
          avatarInitials: users.avatarInitials,
          isActive: users.isActive,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1)
        .catch(() => null)
      if (!retryRows) {
        return { ok: false, reason: "TRANSIENT_ERROR" }
      }
      dbUser = retryRows[0]
    } else {
      throw err
    }
  }

  if (!dbUser || dbUser.deletedAt) {
    return { ok: false, reason: "SESSION_EXPIRED" }
  }

  if (!dbUser.isActive) {
    return { ok: false, reason: "ACCOUNT_INACTIVE" }
  }

  const role = dbUser.role as AppRole
  let staffInfo: VerifiedSessionContext["staffProfile"] = null
  let customerInfo: VerifiedSessionContext["customerProfile"] = null
  let authoritativeBusinessId = dbUser.businessId

  let canSwitchBusiness = false
  let activeScope: AdminWorkspaceScope = "MANHAR"
  let isOverallOverview = false
  let assignedLocationId: string | null = null
  let selectedLocationId: string | null = null

  if (isStoreRole(role)) {
    const staff = await db.query.staffProfiles.findFirst({
      where: eq(staffProfiles.userId, dbUser.id),
      with: { role: true, location: true },
    })
    if (staff && !staff.isActive) {
      return { ok: false, reason: "STAFF_INACTIVE" }
    }
    if (staff && staff.isActive) {
      authoritativeBusinessId = staff.businessId || dbUser.businessId
      assignedLocationId = staff.locationId ?? null
      staffInfo = {
        id: staff.id,
        businessId: authoritativeBusinessId,
        locationId: staff.locationId ?? null,
        locationCode: staff.location?.code ?? null,
        locationName: staff.location?.name ?? null,
        locationShortName: staff.location?.shortName ?? null,
        designation: staff.designation,
        phone: staff.phone,
        joinedAt: staff.joinedAt,
        roleCode: staff.role.code,
      }
    }

    // Super Admin (`admin`): global multi-scope access across Overall Overview,
    // MANHAR, ATTACH Vizag, and ATTACH Bobbili via server-validated HTTP-only cookie.
    if (isAdminRole(role)) {
      canSwitchBusiness = true
      const requestedScope = parseAdminScopeCookie(reqHeaders.get("cookie"))
      if (requestedScope === "OVERALL") {
        activeScope = "OVERALL"
        isOverallOverview = true
        authoritativeBusinessId = MANHAR_BUSINESS_ID
        selectedLocationId = null
      } else if (requestedScope === "ATTACH_VIZAG") {
        activeScope = "ATTACH_VIZAG"
        authoritativeBusinessId = ATTACH_BUSINESS_ID
        selectedLocationId = ATTACH_VIZAG_LOCATION_ID
      } else if (requestedScope === "ATTACH_BOBBILI") {
        activeScope = "ATTACH_BOBBILI"
        authoritativeBusinessId = ATTACH_BUSINESS_ID
        selectedLocationId = ATTACH_BOBBILI_LOCATION_ID
      } else if (requestedScope === "MANHAR") {
        activeScope = "MANHAR"
        authoritativeBusinessId = MANHAR_BUSINESS_ID
        selectedLocationId = null
      } else if (authoritativeBusinessId === ATTACH_BUSINESS_ID) {
        activeScope = "ATTACH_VIZAG"
        selectedLocationId = ATTACH_VIZAG_LOCATION_ID
      } else {
        activeScope = "MANHAR"
        selectedLocationId = null
      }
    } else if (isManagerRole(role)) {
      // Location Manager (`manager`): strictly locked to their assigned business & location.
      // Any cookie or client scope param is ignored.
      canSwitchBusiness = false
      isOverallOverview = false
      selectedLocationId = assignedLocationId
      if (assignedLocationId === ATTACH_BOBBILI_LOCATION_ID) {
        activeScope = "ATTACH_BOBBILI"
      } else if (assignedLocationId === ATTACH_VIZAG_LOCATION_ID) {
        activeScope = "ATTACH_VIZAG"
      } else {
        activeScope =
          authoritativeBusinessId === ATTACH_BUSINESS_ID
            ? "ATTACH_VIZAG"
            : "MANHAR"
      }
    } else {
      // Store Staff (`staff`): strictly locked to their assigned business (and location if set).
      canSwitchBusiness = false
      isOverallOverview = false
      selectedLocationId = assignedLocationId
      activeScope =
        authoritativeBusinessId === ATTACH_BUSINESS_ID
          ? assignedLocationId === ATTACH_BOBBILI_LOCATION_ID
            ? "ATTACH_BOBBILI"
            : "ATTACH_VIZAG"
          : "MANHAR"
    }
  } else if (isCustomerRole(role)) {
    const profile = await db.query.customerProfiles.findFirst({
      where: eq(customerProfiles.userId, dbUser.id),
      with: { loyaltyMembership: true, location: true },
    })
    if (profile && !profile.isArchived) {
      authoritativeBusinessId = profile.businessId || dbUser.businessId
      const membership =
        profile.loyaltyMembership ??
        (
          await db
            .select()
            .from(loyaltyMemberships)
            .where(eq(loyaltyMemberships.customerId, profile.id))
            .limit(1)
        )[0]

      customerInfo = {
        id: profile.id,
        businessId: authoritativeBusinessId,
        locationId: profile.locationId ?? null,
        locationCode: profile.location?.code ?? null,
        locationName: profile.location?.name ?? null,
        locationShortName: profile.location?.shortName ?? null,
        fullName: profile.fullName,
        phone: profile.phone,
        email: profile.email,
        birthday: profile.birthday,
        address: profile.address,
        registrationDate: profile.registrationDate,
        registrationRequestedAt: profile.registrationRequestedAt.toISOString(),
        approvalStatus: profile.approvalStatus,
        approvedAt: profile.approvedAt ? profile.approvedAt.toISOString() : null,
        rejectedAt: profile.rejectedAt ? profile.rejectedAt.toISOString() : null,
        rejectionReason: profile.rejectionReason ?? null,
        membershipActivated: Boolean(
          membership && membership.status === "active"
        ),
        membershipCode: membership?.membershipCode ?? null,
        qrPayload: membership?.qrPayload ?? null,
        tier: membership?.tier ?? null,
        currentStamps: membership?.currentStamps ?? 0,
        stampsPerCard: membership?.stampsPerCard ?? 8,
      }
    }
  }

  const { business, locations } = await resolveBusinessById(
    authoritativeBusinessId
  )
  const assignedLocation =
    assignedLocationId
      ? (locations.find((l) => l.id === assignedLocationId) ?? null)
      : null
  const selectedLocation =
    selectedLocationId
      ? (locations.find((l) => l.id === selectedLocationId) ?? null)
      : assignedLocation

  const allowedBusinesses: BusinessCode[] = canSwitchBusiness
    ? ["MANHAR", "ATTACH"]
    : [business.code]
  const allowedScopes: AdminWorkspaceScope[] = canSwitchBusiness
    ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
    : [activeScope]

  return {
    ok: true,
    context: {
      sessionId: session.session.id,
      activeScope,
      isOverallOverview,
      business,
      locations,
      assignedLocation,
      selectedLocation,
      canSwitchBusiness,
      allowedBusinesses,
      allowedScopes,
      user: {
        id: dbUser.id,
        businessId: business.id,
        email: dbUser.email,
        name: dbUser.fullName || dbUser.name,
        role,
        avatarInitials: dbUser.avatarInitials || "VS",
        isActive: dbUser.isActive,
      },
      staffProfile: staffInfo,
      customerProfile: customerInfo,
    },
  }
}

async function resolveVerifiedServerSessionInternal(
  customHeaders?: Headers,
  options?: { disableRefresh?: boolean }
): Promise<VerifiedSessionContext | null> {
  const result = await resolveVerifiedServerSessionDetailed(
    customHeaders,
    options
  )
  return result.ok ? result.context : null
}

const getCachedRequestSession = cache(async () =>
  resolveVerifiedServerSessionInternal()
)

/**
 * Authoritative server-side session & role resolver backed by Neon PostgreSQL.
 * Deduplicates repeated calls within the same RSC render pass via React.cache().
 */
export async function getVerifiedServerSession(
  customHeaders?: Headers,
  options?: { disableRefresh?: boolean }
): Promise<VerifiedSessionContext | null> {
  if (!customHeaders && !options) {
    return getCachedRequestSession()
  }
  return resolveVerifiedServerSessionInternal(customHeaders, options)
}

/**
 * Page/Layout guard for `/admin/*` — requires verified `admin` or `staff` session.
 */
export async function requireStoreSession(
  pathname?: string
): Promise<VerifiedSessionContext> {
  const ctx = await getVerifiedServerSession()
  if (!ctx) {
    redirect(ROUTES.auth.login)
  }
  if (!isStoreRole(ctx.user.role)) {
    redirect(ROUTES.customer.home)
  }
  if (pathname && !canAccessAdminPath(ctx.user.role, pathname)) {
    redirect(`${ROUTES.admin.dashboard}?restricted=1`)
  }
  return ctx
}

/**
 * Page guard for Admin-only routes (`/admin/campaigns`, `/admin/notifications`,
 * `/admin/reports`, `/admin/settings`).
 */
export async function requireAdminSession(): Promise<VerifiedSessionContext> {
  const ctx = await requireStoreSession()
  if (!isAdminRole(ctx.user.role)) {
    redirect(`${ROUTES.admin.dashboard}?restricted=1`)
  }
  return ctx
}

/**
 * Page/Layout guard for `/customer/(app)/*` — requires verified `customer` session.
 */
export async function requireCustomerSession(): Promise<VerifiedSessionContext> {
  const ctx = await getVerifiedServerSession()
  if (!ctx) {
    redirect(ROUTES.customer.login)
  }
  if (!isCustomerRole(ctx.user.role)) {
    redirect(ROUTES.admin.dashboard)
  }
  if (!ctx.customerProfile || ctx.customerProfile.approvalStatus !== "APPROVED") {
    redirect(ROUTES.customer.pendingApproval)
  }
  return ctx
}

/**
 * Page guard for `/customer/pending-approval` — requires verified `customer`
 * session and automatically redirects approved customers to `/customer/home`.
 */
export async function requireCustomerPendingSession(): Promise<VerifiedSessionContext> {
  const ctx = await getVerifiedServerSession()
  if (!ctx) {
    redirect(ROUTES.customer.login)
  }
  if (!isCustomerRole(ctx.user.role)) {
    redirect(ROUTES.admin.dashboard)
  }
  if (ctx.customerProfile?.approvalStatus === "APPROVED") {
    redirect(ROUTES.customer.home)
  }
  return ctx
}

/**
 * API route authorization helper — returns strict 401/403/503 JSON responses
 * with meaningful, non-sensitive error messages.
 */
export async function requireApiRoles(
  allowedRoles: readonly AppRole[],
  customHeaders?: Headers,
  options?: { forbiddenMessage?: string }
): Promise<
  | { ok: true; context: VerifiedSessionContext }
  | { ok: false; response: NextResponse }
> {
  const resolved = await resolveVerifiedServerSessionDetailed(customHeaders)
  if (!resolved.ok) {
    if (resolved.reason === "ACCOUNT_INACTIVE" || resolved.reason === "STAFF_INACTIVE") {
      return {
        ok: false,
        response: NextResponse.json(
          {
            code: "ACCOUNT_INACTIVE",
            error: "Your account is inactive.",
          },
          { status: 403 }
        ),
      }
    }
    if (resolved.reason === "TRANSIENT_ERROR") {
      return {
        ok: false,
        response: NextResponse.json(
          {
            code: "TRANSIENT_ERROR",
            error:
              "Temporary connection issue while verifying your session. Please try again.",
          },
          { status: 503 }
        ),
      }
    }
    return {
      ok: false,
      response: NextResponse.json(
        {
          code: resolved.reason,
          error: "Session expired. Please log in again.",
        },
        { status: 401 }
      ),
    }
  }

  const ctx = resolved.context
  if (!allowedRoles.includes(ctx.user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          code: "FORBIDDEN",
          error:
            options?.forbiddenMessage ??
            "Insufficient permissions for this resource",
        },
        { status: 403 }
      ),
    }
  }
  if (ctx.user.role === "customer") {
    const approval = ctx.customerProfile?.approvalStatus
    if (!ctx.customerProfile || approval !== "APPROVED") {
      const isRejected = approval === "REJECTED"
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: isRejected
              ? `Your registration was not approved by ${ctx.business.displayName} Admin.`
              : "Your registration is currently pending Admin approval.",
            code: isRejected
              ? "REGISTRATION_REJECTED"
              : "REGISTRATION_PENDING_APPROVAL",
            approvalStatus: approval ?? "PENDING_APPROVAL",
          },
          { status: 403 }
        ),
      }
    }
  }
  return { ok: true, context: ctx }
}
