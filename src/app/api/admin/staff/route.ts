import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { staffProfiles, users } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { provisionStoreAccount } from "@/lib/server-auth-helpers"

const createStaffSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  email: z.string().trim().email("Please enter a valid work email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long")
    .regex(/[A-Z]/, "Password must include at least one uppercase letter")
    .regex(/[0-9]/, "Password must include at least one number"),
  role: z.enum(["staff", "admin"]).default("staff"),
  designation: z
    .string()
    .trim()
    .min(2, "Designation is required")
    .max(120, "Designation is too long"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
})

/**
 * GET /api/admin/staff — Admin-only listing of Store Admin & Staff accounts.
 */
export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const db = getDb()
  const records = await db.query.staffProfiles.findMany({
    with: {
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
      fullName: r.user.fullName || r.user.name,
      email: r.user.email,
      role: r.user.role,
      roleLabel: r.role.name,
      designation: r.designation,
      phone: r.phone,
      avatarInitials: r.user.avatarInitials,
      joinedAt: r.joinedAt,
      isActive: r.isActive && r.user.isActive,
      lastLoginAt: r.user.lastLoginAt,
    })),
  })
}

/**
 * POST /api/admin/staff — Admin-only creation of Staff (or additional Admin) accounts.
 * Never accessible publicly or to Staff/Customer roles.
 */
export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createStaffSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please check the team member details.",
        },
        { status: 400 }
      )
    }

    const email = parsed.data.email.toLowerCase()
    const db = getDb()
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)

    if (existing) {
      return NextResponse.json(
        { error: "An account with this work email already exists." },
        { status: 409 }
      )
    }

    const created = await provisionStoreAccount({
      fullName: parsed.data.fullName,
      email,
      password: parsed.data.password,
      role: parsed.data.role,
      designation: parsed.data.designation,
      phone: parsed.data.phone || null,
    })

    return NextResponse.json(
      {
        staffMember: {
          id: created.staffProfile.id,
          userId: created.user.id,
          fullName: created.user.fullName || created.user.name,
          email: created.user.email,
          role: created.user.role,
          designation: created.staffProfile.designation,
          phone: created.staffProfile.phone,
          avatarInitials: created.user.avatarInitials,
          joinedAt: created.staffProfile.joinedAt,
          isActive: created.staffProfile.isActive,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/staff] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create staff account right now." },
      { status: 500 }
    )
  }
}
