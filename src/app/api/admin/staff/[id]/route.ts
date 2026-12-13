import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { sessions, staffProfiles, users } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"

const patchStaffSchema = z.object({
  isActive: z.boolean().optional(),
  designation: z.string().trim().min(2).max(120).optional(),
})

/**
 * PATCH /api/admin/staff/[id] — Admin-only staff deactivation/reactivation and profile edit.
 * Deactivating a staff account immediately revokes all active PostgreSQL sessions.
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
            parsed.error.issues[0]?.message ?? "Invalid staff update payload.",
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
        { error: "Staff profile not found." },
        { status: 404 }
      )
    }

    // Prevent an Admin from deactivating their own active session
    if (
      parsed.data.isActive === false &&
      existing.userId === guard.context.user.id
    ) {
      return NextResponse.json(
        { error: "You cannot deactivate your own Admin account." },
        { status: 400 }
      )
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
          updatedAt: now,
        })
        .where(eq(staffProfiles.id, id))
        .returning()

      if (parsed.data.isActive !== undefined) {
        await tx
          .update(users)
          .set({ isActive: parsed.data.isActive, updatedAt: now })
          .where(eq(users.id, existing.userId))

        // Immediately revoke all active sessions when deactivating
        if (parsed.data.isActive === false) {
          await tx
            .delete(sessions)
            .where(eq(sessions.userId, existing.userId))
        }
      }

      return staffRow
    })

    return NextResponse.json({
      staffMember: {
        id: updated.id,
        userId: updated.userId,
        designation: updated.designation,
        isActive: updated.isActive,
      },
    })
  } catch (error) {
    console.error("[PATCH /api/admin/staff/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update staff account." },
      { status: 500 }
    )
  }
}
