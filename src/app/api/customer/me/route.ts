import { NextResponse } from "next/server"
import { and, eq, ne } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { customerProfiles, users } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { computeInitials, normalizePhone } from "@/lib/server-auth-helpers"

const updateMeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid mobile number")
    .optional(),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format")
    .optional(),
  address: z.string().trim().max(300).nullable().optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  return NextResponse.json({
    user: guard.context.user,
    customerProfile: guard.context.customerProfile,
  })
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const customerProfile = guard.context.customerProfile
  if (!customerProfile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  const body = await request.json().catch(() => null)
  const parsed = updateMeSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid profile update payload.",
      },
      { status: 400 }
    )
  }

  const db = getDb()
  const updates = parsed.data
  const nextPhoneNormalized = updates.phone
    ? normalizePhone(updates.phone)
    : undefined

  if (nextPhoneNormalized) {
    const [phoneConflict] = await db
      .select({ id: customerProfiles.id })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.businessId, guard.context.business.id),
          eq(customerProfiles.phoneNormalized, nextPhoneNormalized),
          ne(customerProfiles.id, customerProfile.id)
        )
      )
      .limit(1)

    if (phoneConflict) {
      return NextResponse.json(
        { error: "That mobile number is already registered to another member." },
        { status: 409 }
      )
    }
  }

  const updated = await db.transaction(async (tx) => {
    const [updatedProfile] = await tx
      .update(customerProfiles)
      .set({
        ...(updates.fullName ? { fullName: updates.fullName } : {}),
        ...(updates.phone
          ? { phone: updates.phone, phoneNormalized: nextPhoneNormalized }
          : {}),
        ...(updates.birthday ? { birthday: updates.birthday } : {}),
        ...(updates.address !== undefined ? { address: updates.address } : {}),
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, customerProfile.id))
      .returning()

    await tx
      .update(users)
      .set({
        ...(updates.fullName
          ? {
              name: updates.fullName,
              fullName: updates.fullName,
              avatarInitials: computeInitials(updates.fullName),
            }
          : {}),
        ...(nextPhoneNormalized
          ? { phoneNormalized: nextPhoneNormalized }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, guard.context.user.id))

    return updatedProfile
  })

  return NextResponse.json({
    customerProfile: {
      ...customerProfile,
      fullName: updated.fullName,
      phone: updated.phone,
      birthday: updated.birthday,
      address: updated.address,
    },
  })
}
