import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { sessions, staffProfiles, users } from "@/db/schema"
import { ATTACH_BUSINESS_ID } from "@/constants/businesses"
import { resolveLocationForBusiness } from "@/lib/business-scope"
import { requireApiRoles } from "@/lib/server-auth"
import { resetUserCredentialPassword } from "@/lib/server-auth-helpers"
import { checkApiRateLimit } from "@/lib/api-rate-limit"

const patchStaffSchema = z.object({
  isActive: z.boolean().optional(),
  designation: z.string().trim().min(2).max(120).optional(),
  locationCode: z.enum(["VIZAG", "BOBBILI"]).optional(),
  newPassword: z.string().min(4).max(128).optional(),
})

/**
 * PATCH /api/admin/staff/[id] — Super Admin-only account activation/deactivation,
 * location reassignment, and password reset.
 * Deactivating or resetting password immediately revokes active PostgreSQL sessions.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `staff-manage:${guard.context.user.id}`,
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const parsed = patchStaffSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid account update payload.",
        },
        { status: 400 }
      )
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(staffProfiles)
      .where(eq(staffProfiles.id, id))
      .limit(1)

    if (!existing) {
      return NextResponse.json(
        { error: "Manager or staff profile not found." },
        { status: 404 }
      )
    }

    if (
      parsed.data.isActive === false &&
      existing.userId === guard.context.user.id
    ) {
      return NextResponse.json(
        { error: "You cannot deactivate your own Super Admin account." },
        { status: 400 }
      )
    }

    let nextLocationId: string | undefined
    if (
      parsed.data.locationCode &&
      existing.businessId === ATTACH_BUSINESS_ID
    ) {
      const loc = await resolveLocationForBusiness(
        ATTACH_BUSINESS_ID,
        parsed.data.locationCode
      )
      if (!loc) {
        return NextResponse.json(
          { error: "Selected ATTACH location was not found." },
          { status: 400 }
        )
      }
      nextLocationId = loc.id
    }

    const now = new Date()
    const updated = await db.transaction(async (tx) => {
      const [staffRow] = await tx
        .update(staffProfiles)
        .set({
          ...(parsed.data.isActive !== undefined
            ? { isActive: parsed.data.isActive }
            : {}),
          ...(parsed.data.designation !== undefined
            ? { designation: parsed.data.designation }
            : {}),
          ...(nextLocationId !== undefined
            ? { locationId: nextLocationId }
            : {}),
          updatedAt: now,
        })
        .where(eq(staffProfiles.id, id))
        .returning()

      if (parsed.data.isActive !== undefined) {
        await tx
          .update(users)
          .set({ isActive: parsed.data.isActive, updatedAt: now })
          .where(eq(users.id, existing.userId))

        if (parsed.data.isActive === false) {
          await tx
            .delete(sessions)
            .where(eq(sessions.userId, existing.userId))
        }
      }

      return staffRow
    })

    if (parsed.data.newPassword) {
      await resetUserCredentialPassword(existing.userId, parsed.data.newPassword)
      await db.delete(sessions).where(eq(sessions.userId, existing.userId))
    }

    return NextResponse.json({
      staffMember: {
        id: updated.id,
        userId: updated.userId,
        locationId: updated.locationId,
        designation: updated.designation,
        isActive: updated.isActive,
        passwordReset: Boolean(parsed.data.newPassword),
      },
    })
  } catch (error) {
    console.error("[PATCH /api/admin/staff/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update manager account." },
      { status: 500 }
    )
  }
}
