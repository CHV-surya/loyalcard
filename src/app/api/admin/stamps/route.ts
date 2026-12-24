import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { stampTransactions } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveSessionLocationScope } from "@/lib/business-scope"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { mapStampTransactionToDto } from "@/server/mappers"
import {
  LoyaltyServiceError,
  loyaltyTransactionService,
} from "@/server/services/loyalty-transaction.service"

const issueStampBodySchema = z.object({
  customerId: z.string().trim().min(1, "Customer or membership ID is required"),
  purchaseAmountInr: z.number().min(0).max(5_000_000).optional(),
  purchaseNote: z.string().trim().max(255).optional(),
  invoiceNumber: z.string().trim().max(64).optional(),
  source: z.enum(["qr_scan", "manual_lookup"]).optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  bypassDuplicateCooldown: z.boolean().optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const db = getDb()
    const { locationId } = resolveSessionLocationScope(
      guard.context,
      request.url
    )
    const rows = await db
      .select()
      .from(stampTransactions)
      .where(
        guard.context.isOverallOverview
          ? undefined
          : and(
              eq(stampTransactions.businessId, guard.context.business.id),
              locationId
                ? eq(stampTransactions.locationId, locationId)
                : undefined
            )
      )
      .orderBy(desc(stampTransactions.issuedAt))
      .limit(200)

    return NextResponse.json({
      transactions: rows.map(mapStampTransactionToDto),
    })
  } catch (error) {
    console.error("[GET /api/admin/stamps] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load stamp transaction ledger." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `issue-stamp:${guard.context.user.id}`,
    limit: 60,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = issueStampBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: "INVALID_AMOUNT",
          error:
            parsed.error.issues[0]?.message ?? "Invalid stamp issuance request.",
        },
        { status: 400 }
      )
    }

    const staffRole = guard.context.user.role === "admin" ? "admin" : "staff"
    const result = await loyaltyTransactionService.issueStampAtomic({
      businessId: guard.context.business.id,
      customerOrMembershipId: parsed.data.customerId,
      staffUserId: guard.context.user.id,
      staffName: guard.context.user.name,
      staffRole,
      purchaseAmountInr: parsed.data.purchaseAmountInr,
      purchaseNote: parsed.data.purchaseNote,
      invoiceNumber: parsed.data.invoiceNumber,
      source: parsed.data.source ?? "qr_scan",
      idempotencyKey: parsed.data.idempotencyKey,
      bypassDuplicateCooldown: parsed.data.bypassDuplicateCooldown,
    })

    return NextResponse.json(
      {
        ok: true,
        transaction: mapStampTransactionToDto(result.transaction),
        rewardJustCompleted: result.cardCompleted,
        mintedVoucherCodes: result.mintedVouchers.map((v) => v.voucherCode),
        idempotentReplay: result.idempotentReplay,
      },
      { status: result.idempotentReplay ? 200 : 201 }
    )
  } catch (error) {
    if (error instanceof LoyaltyServiceError) {
      const status =
        error.code === "MEMBERSHIP_NOT_FOUND" ||
        error.code === "CUSTOMER_NOT_FOUND"
          ? 404
          : error.code === "NON_QUALIFYING_PURCHASE"
            ? 400
            : 409
      const clientCode =
        error.code === "MEMBERSHIP_NOT_FOUND" ||
        error.code === "CUSTOMER_NOT_FOUND"
          ? "UNKNOWN_CUSTOMER"
          : error.code
      return NextResponse.json(
        { ok: false, code: clientCode, error: error.message },
        { status }
      )
    }
    console.error("[POST /api/admin/stamps] Failed:", error)
    return NextResponse.json(
      { ok: false, error: "Unable to issue stamp right now." },
      { status: 500 }
    )
  }
}
