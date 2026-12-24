import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { mapRedemptionToDto, mapVoucherToDto } from "@/server/mappers"
import {
  LoyaltyServiceError,
  loyaltyTransactionService,
} from "@/server/services/loyalty-transaction.service"

const redeemVoucherBodySchema = z.object({
  voucherCode: z.string().trim().min(3, "Voucher code is required").max(48),
  originalPurchaseAmountInr: z.number().min(0).max(5_000_000).optional(),
  notes: z.string().trim().max(300).optional(),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `redeem-voucher:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = redeemVoucherBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "NOT_FOUND",
          error:
            parsed.error.issues[0]?.message ?? "Voucher code is required.",
        },
        { status: 400 }
      )
    }

    const staffRole = guard.context.user.role === "admin" ? "admin" : "staff"
    const result = await loyaltyTransactionService.redeemVoucherAtomic({
      businessId: guard.context.business.id,
      voucherCode: parsed.data.voucherCode,
      staffUserId: guard.context.user.id,
      staffName: guard.context.user.name,
      staffRole,
      originalPurchaseAmountInr: parsed.data.originalPurchaseAmountInr,
      notes: parsed.data.notes,
    })

    return NextResponse.json({
      ok: true,
      redemption: mapRedemptionToDto(result.redemption),
      voucher: mapVoucherToDto({
        voucher: result.voucher,
        customerName: result.customer.fullName,
        membershipCode: result.membership.membershipCode,
        redemption: result.redemption,
      }),
      cycleResetApplied: result.cycleResetApplied,
      calculation: result.calculation,
    })
  } catch (error) {
    if (error instanceof LoyaltyServiceError) {
      const codeMap: Record<
        string,
        { status: number; clientCode: string }
      > = {
        VOUCHER_NOT_FOUND: { status: 404, clientCode: "NOT_FOUND" },
        VOUCHER_ALREADY_REDEEMED: {
          status: 409,
          clientCode: "ALREADY_REDEEMED",
        },
        VOUCHER_EXPIRED: { status: 409, clientCode: "EXPIRED" },
        CUSTOMER_NOT_FOUND: { status: 404, clientCode: "CUSTOMER_NOT_FOUND" },
        INVALID_PURCHASE_AMOUNT: {
          status: 400,
          clientCode: "INVALID_PURCHASE_AMOUNT",
        },
      }
      const mapped = codeMap[error.code] ?? {
        status: 400,
        clientCode: error.code,
      }
      return NextResponse.json(
        { ok: false, code: mapped.clientCode, error: error.message },
        { status: mapped.status }
      )
    }

    // Handle PostgreSQL unique violation on reward_redemptions.voucher_id
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          ok: false,
          code: "ALREADY_REDEEMED",
          error: "This voucher has already been redeemed and cannot be reused.",
        },
        { status: 409 }
      )
    }

    console.error("[POST /api/admin/vouchers/redeem] Failed:", error)
    return NextResponse.json(
      { ok: false, error: "Unable to complete voucher redemption." },
      { status: 500 }
    )
  }
}
