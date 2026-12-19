import "server-only"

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
  canAccessAdminPath,
  isAdminRole,
  isCustomerRole,
  isStoreRole,
  type AppRole,
} from "@/lib/rbac"
import { ROUTES } from "@/constants/routes"

export interface VerifiedSessionContext {
  sessionId: string
  user: {
    id: string
    email: string
    name: string
    role: AppRole
    avatarInitials: string
    isActive: boolean
  }
  staffProfile: {
    id: string
    designation: string
    phone: string | null
    joinedAt: string
    roleCode: "admin" | "staff"
  } | null
  customerProfile: {
    id: string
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

/**
 * Authoritative server-side session & role resolver backed by Neon PostgreSQL.
 * Never relies on client-provided role claims or unverified cookie presence.
 */
export async function getVerifiedServerSession(
  customHeaders?: Headers
): Promise<VerifiedSessionContext | null> {
  const reqHeaders = customHeaders ?? (await headers())
  const session = await auth.api.getSession({
    headers: reqHeaders,
  })

  if (!session?.user?.id || !session.session?.id) {
    return null
  }

  const db = getDb()
  const [dbUser] = await db
    .select({
      id: users.id,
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

  if (!dbUser || !dbUser.isActive || dbUser.deletedAt) {
    return null
  }

  const role = dbUser.role as AppRole
  let staffInfo: VerifiedSessionContext["staffProfile"] = null
  let customerInfo: VerifiedSessionContext["customerProfile"] = null

  if (isStoreRole(role)) {
    const staff = await db.query.staffProfiles.findFirst({
      where: eq(staffProfiles.userId, dbUser.id),
      with: { role: true },
    })
    if (staff && staff.isActive) {
      staffInfo = {
        id: staff.id,
        designation: staff.designation,
        phone: staff.phone,
        joinedAt: staff.joinedAt,
        roleCode: staff.role.code,
      }
    }
  } else if (isCustomerRole(role)) {
    const profile = await db.query.customerProfiles.findFirst({
      where: eq(customerProfiles.userId, dbUser.id),
      with: { loyaltyMembership: true },
    })
    if (profile && !profile.isArchived) {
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

  return {
    sessionId: session.session.id,
    user: {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.fullName || dbUser.name,
      role,
      avatarInitials: dbUser.avatarInitials || "VS",
      isActive: dbUser.isActive,
    },
    staffProfile: staffInfo,
    customerProfile: customerInfo,
  }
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
 * API route authorization helper — returns strict 401/403 JSON responses.
 */
export async function requireApiRoles(
  allowedRoles: readonly AppRole[],
  customHeaders?: Headers
): Promise<
  | { ok: true; context: VerifiedSessionContext }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getVerifiedServerSession(customHeaders)
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    }
  }
  if (!allowedRoles.includes(ctx.user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Insufficient permissions for this resource" },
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
              ? "Your registration was not approved by MANHAR Shopping Mall Admin."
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
