import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { homeContentItems } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"

const patchHomeContentSchema = z.object({
  isActive: z.boolean().optional(),
  title: z.string().trim().min(2).max(160).optional(),
  summary: z.string().trim().min(4).max(800).optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const body = await request.json().catch(() => null)
    const parsed = patchHomeContentSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload." },
        { status: 400 }
      )
    }

    const db = getDb()
    const [updated] = await db
      .update(homeContentItems)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(homeContentItems.id, id),
          eq(homeContentItems.businessId, guard.context.business.id)
        )
      )
      .returning()

    if (!updated) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 })
    }

    return NextResponse.json({ item: updated })
  } catch (error) {
    console.error("[PATCH /api/admin/home-content/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update storefront highlight." },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const db = getDb()
    const deleted = await db
      .delete(homeContentItems)
      .where(
        and(
          eq(homeContentItems.id, id),
          eq(homeContentItems.businessId, guard.context.business.id)
        )
      )
      .returning({ id: homeContentItems.id })

    if (deleted.length === 0) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[DELETE /api/admin/home-content/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to delete storefront highlight." },
      { status: 500 }
    )
  }
}
