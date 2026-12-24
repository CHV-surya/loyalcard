import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { instagramService } from "@/server/services/instagram.service"

const uuidParamSchema = z.string().uuid()

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `instagram-publish:${guard.context.user.id}`,
    limit: 15,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  const { id } = await context.params
  if (!uuidParamSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: "Invalid Instagram update ID." },
      { status: 400 }
    )
  }

  try {
    const result = await instagramService.publishDraftUpdate({
      businessId: guard.context.business.id,
      id,
      adminUserId: guard.context.user.id,
      adminName:
        guard.context.user.name || `${guard.context.business.name} Admin`,
    })

    return NextResponse.json(result)
  } catch (error) {
    const code = error instanceof Error ? error.message : ""
    if (code === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Instagram update not found." },
        { status: 404 }
      )
    }
    console.error(
      "[POST /api/admin/instagram-updates/[id]/publish] Failed:",
      error
    )
    return NextResponse.json(
      { error: "Unable to publish Instagram update." },
      { status: 500 }
    )
  }
}
