import { NextResponse } from "next/server"
import { desc, eq, or, sql } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { staffProfiles, users } from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import { resolveLocationForBusiness } from "@/lib/business-scope"
import { requireApiRoles } from "@/lib/server-auth"
import {
  normalizePhone,
  provisionStoreAccount,
} from "@/lib/server-auth-helpers"

const createStaffOrManagerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  username: z.string().trim().min(2).max(80).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address")
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password is too long"),
  role: z.enum(["manager", "staff", "admin"]).default("manager"),
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
  locationCode: z
    .enum(["VIZAG", "BOBBILI", "MANHAR", "VZM"])
    .optional()
    .or(z.literal("")),
  designation: z.string().trim().min(2).max(120).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid mobile number")
    .optional()
    .or(z.literal("")),
})

/**
 * GET /api/admin/staff — Super Admin-only directory of Super Admins, Location Managers, and Staff.
 */
export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const db = getDb()
  const records = await db.query.staffProfiles.findMany({
    with: {
      business: {
        columns: { id: true, code: true, name: true, displayName: true },
      },
      location: {
        columns: { id: true, code: true, name: true, shortName: true },
      },
      user: {
        columns: {
          id: true,
          email: true,
          name: true,
          fullName: true,
          role: true,
          avatarInitials: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
        },
      },
      createdBy: {
        columns: { id: true, fullName: true, name: true },
      },
      role: {
        columns: {
          code: true,
          name: true,
        },
      },
    },
    orderBy: [desc(staffProfiles.createdAt)],
  })

  return NextResponse.json({
    staff: records.map((r) => ({
      id: r.id,
      userId: r.user.id,
      businessId: r.businessId,
      businessCode: r.business?.code ?? (r.businessId === ATTACH_BUSINESS_ID ? "ATTACH" : "MANHAR"),
      businessName: r.business?.name ?? (r.businessId === ATTACH_BUSINESS_ID ? "ATTACH" : "MANHAR"),
      locationId: r.locationId ?? null,
      locationCode: r.location?.code ?? null,
      locationName: r.location?.name ?? null,
      locationShortName: r.location?.shortName ?? null,
      username: r.user.name,
      fullName: r.user.fullName || r.user.name,
      email: r.user.email,
      role: r.user.role,
      roleLabel: r.role.name,
      designation: r.designation,
      phone: r.phone,
      avatarInitials: r.user.avatarInitials,
      joinedAt: r.joinedAt,
      isActive: r.isActive && r.user.isActive,
      createdByUserId: r.createdByUserId ?? null,
      createdByName: r.createdBy
        ? r.createdBy.fullName || r.createdBy.name
        : null,
      createdAt: r.createdAt.toISOString(),
      lastLoginAt: r.user.lastLoginAt,
    })),
  })
}

/**
 * POST /api/admin/staff — Super Admin-only creation of Location Manager (or Staff/Admin) accounts.
 * Strictly blocked (403) for Managers, Staff, and Customers.
 */
export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createStaffOrManagerSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please check the manager/team member details.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const isManager = input.role === "manager"

    // Resolve target business & assigned location for both MANHAR and ATTACH
    const targetBusinessCode = input.businessCode ?? guard.context.business.code
    const targetBusinessId =
      targetBusinessCode === "ATTACH" ? ATTACH_BUSINESS_ID : MANHAR_BUSINESS_ID

    let resolvedLocationId: string | null = null
    let resolvedLocationShort: string | null = null
    let resolvedLocationCode: string | null = null

    if (isManager && targetBusinessCode === "ATTACH") {
      if (
        !input.locationCode ||
        (input.locationCode !== "VIZAG" && input.locationCode !== "BOBBILI")
      ) {
        return NextResponse.json(
          {
            error:
              "Please assign an ATTACH location (Visakhapatnam / Vizag or Bobbili) for the Manager.",
          },
          { status: 400 }
        )
      }
      const loc = await resolveLocationForBusiness(
        targetBusinessId,
        input.locationCode
      )
      if (!loc) {
        return NextResponse.json(
          { error: "Selected ATTACH location was not found." },
          { status: 400 }
        )
      }
      resolvedLocationId = loc.id
      resolvedLocationShort = loc.shortName
      resolvedLocationCode = loc.code
    } else if (isManager && targetBusinessCode === "MANHAR") {
      resolvedLocationId = null
      resolvedLocationShort = "MANHAR"
      resolvedLocationCode = "MANHAR"
    } else if (
      input.locationCode &&
      targetBusinessCode === "ATTACH" &&
      (input.locationCode === "VIZAG" || input.locationCode === "BOBBILI")
    ) {
      const loc = await resolveLocationForBusiness(
        targetBusinessId,
        input.locationCode
      )
      resolvedLocationId = loc?.id ?? null
      resolvedLocationShort = loc?.shortName ?? null
      resolvedLocationCode = loc?.code ?? null
    }

    const cleanUsername = (input.username || "").trim().toLowerCase()
    const cleanPhone = (input.phone || "").trim()
    const normalizedPhone = cleanPhone ? normalizePhone(cleanPhone) : null

    if (!input.email && !cleanUsername && !normalizedPhone) {
      return NextResponse.json(
        { error: "Enter a username, mobile number, or work email for login." },
        { status: 400 }
      )
    }

    const derivedSlug = (
      cleanUsername ||
      normalizedPhone ||
      input.fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".")
    )
      .replace(/[^a-z0-9._-]/g, "")
      .slice(0, 48)

    const email = (
      input.email?.trim() ||
      `${derivedSlug}@${
        targetBusinessCode === "ATTACH"
          ? "manager.attach.local"
          : isManager
            ? "manager.manhar.local"
            : "staff.manhar.local"
      }`
    ).toLowerCase()

    const loginUsername = cleanUsername || normalizedPhone || input.fullName.trim()

    const db = getDb()
    const duplicateConditions = [eq(users.email, email)]
    if (cleanUsername) {
      duplicateConditions.push(sql`lower(${users.name}) = ${cleanUsername}`)
    }
    if (normalizedPhone) {
      duplicateConditions.push(eq(users.phoneNormalized, normalizedPhone))
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(or(...duplicateConditions))
      .limit(1)

    if (existing) {
      return NextResponse.json(
        {
          error:
            "An account with this username, mobile number, or email already exists.",
        },
        { status: 409 }
      )
    }

    const defaultDesignation = isManager
      ? targetBusinessCode === "MANHAR"
        ? "MANHAR Manager"
        : `ATTACH ${resolvedLocationShort ?? ""} Manager`.trim()
      : input.role === "admin"
        ? "Super Administrator"
        : "Store Associate"

    const created = await provisionStoreAccount({
      businessId: targetBusinessId,
      locationId: resolvedLocationId,
      createdByUserId: guard.context.user.id,
      fullName: input.fullName,
      username: loginUsername,
      email,
      password: input.password,
      role: input.role,
      designation: input.designation?.trim() || defaultDesignation,
      phone: cleanPhone || null,
    })

    return NextResponse.json(
      {
        staffMember: {
          id: created.staffProfile.id,
          userId: created.user.id,
          businessId: created.staffProfile.businessId,
          businessCode: targetBusinessCode,
          locationId: created.staffProfile.locationId,
          locationCode: resolvedLocationCode,
          locationShortName: resolvedLocationShort,
          username: created.user.name,
          fullName: created.user.fullName || created.user.name,
          email: created.user.email,
          role: created.user.role,
          designation: created.staffProfile.designation,
          phone: created.staffProfile.phone,
          avatarInitials: created.user.avatarInitials,
          joinedAt: created.staffProfile.joinedAt,
          isActive: created.staffProfile.isActive,
          createdByUserId: created.staffProfile.createdByUserId,
          createdAt: created.staffProfile.createdAt.toISOString(),
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/staff] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create account right now." },
      { status: 500 }
    )
  }
}
