import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  UpgradeRequestError,
  upgradeRequestsService,
} from "@/server/services/upgrade-requests.service"

const createUpgradeSchema = z.object({
  requestedTier: z.enum(["gold", "platinum", "Gold", "Platinum"]),
  customerNote: z.string().trim().max(300).optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const context = await upgradeRequestsService.getCustomerUpgradeContext(
      profile.id
    )
    return NextResponse.json(context)
  } catch (error) {
    if (error instanceof UpgradeRequestError) {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    console.error("[GET /api/customer/upgrades] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load upgrade options." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  const rate = await checkApiRateLimit({
    key: `cust-upgrade:${guard.context.user.id}`,
    limit: 10,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createUpgradeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Select a valid higher membership tier.",
        },
        { status: 400 }
      )
    }

    const requestedTier = parsed.data.requestedTier.toLowerCase() as
      | "gold"
      | "platinum"

    const created = await upgradeRequestsService.createUpgradeRequest({
      customerId: profile.id,
      requestedTier,
      customerNote: parsed.data.customerNote,
    })

    return NextResponse.json({ ok: true, request: created }, { status: 201 })
  } catch (error) {
    if (error instanceof UpgradeRequestError) {
      const statusMap: Record<UpgradeRequestError["code"], number> = {
        CUSTOMER_NOT_FOUND: 404,
        MEMBERSHIP_INACTIVE: 400,
        INSUFFICIENT_BADGES_FOR_UPGRADE: 403,
        INVALID_UPGRADE_TIER: 400,
        DUPLICATE_PENDING_REQUEST: 409,
        REQUEST_NOT_FOUND: 404,
        ALREADY_REVIEWED: 409,
      }
      return NextResponse.json(
        { ok: false, code: error.code, error: error.message },
        { status: statusMap[error.code] ?? 400 }
      )
    }
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          ok: false,
          code: "DUPLICATE_PENDING_REQUEST",
          error: "A pending upgrade request already exists for your account.",
        },
        { status: 409 }
      )
    }
    console.error("[POST /api/customer/upgrades] Failed:", error)
    return NextResponse.json(
      { error: "Unable to submit membership upgrade request." },
      { status: 500 }
    )
  }
}
