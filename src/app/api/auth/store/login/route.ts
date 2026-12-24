import { NextResponse } from "next/server"
import { eq, or, sql } from "drizzle-orm"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import { staffProfiles, users } from "@/db/schema"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  type AdminWorkspaceScope,
} from "@/constants/businesses"
import {
  ADMIN_BUSINESS_COOKIE_NAME,
  getAdminBusinessCookieOptions,
} from "@/lib/admin-business-cookie"
import { resolveBusinessById } from "@/lib/business-scope"
import { isAdminRole, isManagerRole, isStoreRole } from "@/lib/rbac"
import {
  copySetCookieHeaders,
  normalizePhone,
  verifyUserCredentialPassword,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"

const storeLoginBodySchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Please enter your username, mobile number, or work email"),
  password: z.string().min(1, "Password is required"),
})

export async function POST(request: Request) {
  const rate = await checkApiRateLimit({
    key: `store-login:${getClientIp(request)}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = storeLoginBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please provide valid login credentials.",
        },
        { status: 400 }
      )
    }

    const identifier = parsed.data.email.trim().toLowerCase()
    const maybeDigits = parsed.data.email.replace(/\D/g, "")
    const normalizedMobile =
      maybeDigits.length >= 10 ? normalizePhone(maybeDigits) : null
    const password = parsed.data.password

    const db = getDb()
    const [dbUser] = await db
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
      .where(
        normalizedMobile
          ? or(
              eq(users.email, identifier),
              sql`lower(${users.name}) = ${identifier}`,
              sql`lower(${users.fullName}) = ${identifier}`,
              eq(users.phoneNormalized, normalizedMobile)
            )
          : or(
              eq(users.email, identifier),
              sql`lower(${users.name}) = ${identifier}`,
              sql`lower(${users.fullName}) = ${identifier}`
            )
      )
      .limit(1)

    if (!dbUser || dbUser.deletedAt) {
      return NextResponse.json(
        { error: "Invalid username/email or password." },
        { status: 401 }
      )
    }

    const email = dbUser.email

    if (!dbUser.isActive) {
      return NextResponse.json(
        {
          error:
            "This account has been deactivated. Contact your Super Administrator.",
        },
        { status: 403 }
      )
    }

    // Verify password before disclosing role boundary to avoid account enumeration.
    if (!isStoreRole(dbUser.role)) {
      const passwordMatches = await verifyUserCredentialPassword(
        dbUser.id,
        password
      )
      if (!passwordMatches) {
        return NextResponse.json(
          { error: "Invalid username/email or password." },
          { status: 401 }
        )
      }
      return NextResponse.json(
        {
          error:
            "Store Admin, Manager, or Staff access required. Customers should sign in via the Customer Portal.",
        },
        { status: 403 }
      )
    }

    const staff = await db.query.staffProfiles.findFirst({
      where: eq(staffProfiles.userId, dbUser.id),
      with: { role: true, location: true },
    })

    if (staff && !staff.isActive) {
      return NextResponse.json(
        {
          error:
            "This store account has been deactivated. Contact your Super Administrator.",
        },
        { status: 403 }
      )
    }

    // Authenticate through Better Auth (enforces DB rate limiting & creates DB session)
    const authResponse = await auth.api.signInEmail({
      body: { email, password },
      headers: request.headers,
      asResponse: true,
    })

    if (!authResponse.ok) {
      const errData = (await authResponse.json().catch(() => null)) as {
        message?: string
      } | null
      const status = authResponse.status === 429 ? 429 : 401
      return NextResponse.json(
        {
          error:
            status === 429
              ? "Too many login attempts. Please wait a minute and try again."
              : errData?.message || "Invalid username/email or password.",
        },
        { status }
      )
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, dbUser.id))

    const resolvedBiz = await resolveBusinessById(
      staff?.businessId || dbUser.businessId
    )
    const canSwitchBusiness = isAdminRole(dbUser.role)
    const assignedLocation = staff?.locationId
      ? (resolvedBiz.locations.find((l) => l.id === staff.locationId) ?? null)
      : null

    let activeScope: AdminWorkspaceScope = "MANHAR"
    if (canSwitchBusiness) {
      activeScope = "OVERALL"
    } else if (isManagerRole(dbUser.role) && assignedLocation) {
      activeScope =
        assignedLocation.id === ATTACH_BOBBILI_LOCATION_ID
          ? "ATTACH_BOBBILI"
          : "ATTACH_VIZAG"
    } else if (resolvedBiz.business.id === ATTACH_BUSINESS_ID) {
      activeScope =
        staff?.locationId === ATTACH_BOBBILI_LOCATION_ID
          ? "ATTACH_BOBBILI"
          : "ATTACH_VIZAG"
    }

    const selectedLocation = assignedLocation
    const allowedBusinesses = canSwitchBusiness
      ? (["MANHAR", "ATTACH"] as const)
      : ([resolvedBiz.business.code] as const)
    const allowedScopes: AdminWorkspaceScope[] = canSwitchBusiness
      ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
      : [activeScope]

    const response = NextResponse.json({
      authenticated: true,
      activeScope,
      isOverallOverview: activeScope === "OVERALL",
      business: resolvedBiz.business,
      locations: resolvedBiz.locations,
      assignedLocation,
      selectedLocation,
      canSwitchBusiness,
      allowedBusinesses,
      allowedScopes,
      user: {
        id: dbUser.id,
        businessId: resolvedBiz.business.id,
        email: dbUser.email,
        name: dbUser.fullName || dbUser.name,
        role: dbUser.role,
        avatarInitials: dbUser.avatarInitials || "VS",
      },
      staffProfile: staff
        ? {
            id: staff.id,
            businessId: resolvedBiz.business.id,
            locationId: staff.locationId ?? null,
            locationCode: staff.location?.code ?? null,
            locationName: staff.location?.name ?? null,
            locationShortName: staff.location?.shortName ?? null,
            designation: staff.designation,
            phone: staff.phone,
            joinedAt: staff.joinedAt,
            roleCode: staff.role.code,
          }
        : null,
    })

    copySetCookieHeaders(authResponse, response)

    // Initialize Super Admin cookie to OVERALL; clear for Managers & Staff
    if (canSwitchBusiness) {
      response.cookies.set(
        ADMIN_BUSINESS_COOKIE_NAME,
        activeScope,
        getAdminBusinessCookieOptions()
      )
    } else {
      response.cookies.delete(ADMIN_BUSINESS_COOKIE_NAME)
    }

    return response
  } catch (error) {
    console.error("[POST /api/auth/store/login] Failed:", error)
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    )
  }
}
