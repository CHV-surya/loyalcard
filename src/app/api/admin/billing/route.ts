import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  BillingServiceError,
  billingService,
} from "@/server/services/billing.service"

const confirmBillSchema = z.object({
  customerId: z.string().trim().min(1, "Customer or membership ID is required"),
  originalAmountInr: z
    .number()
    .positive("Purchase amount must be greater than ₹0")
    .max(5_000_000, "Purchase amount exceeds limit"),
  itemDescription: z.string().trim().max(255).optional(),
  applyVoucherCode: z.string().trim().max(48).optional(),
  applyBirthdayBenefit: z.boolean().optional(),
  source: z.enum(["qr_scan", "manual_lookup"]).optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  bypassDuplicateCooldown: z.boolean().optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const bills = await billingService.listRecentBills(150)
    return NextResponse.json({ bills })
  } catch (error) {
    console.error("[GET /api/admin/billing] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load billing history." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `confirm-bill:${guard.context.user.id}`,
    limit: 60,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = confirmBillSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_AMOUNT",
          error:
            parsed.error.issues[0]?.message ??
            "Please enter a valid purchase amount.",
        },
        { status: 400 }
      )
    }

    const staffRole = guard.context.user.role === "admin" ? "admin" : "staff"
    const result = await billingService.confirmBillAtomic({
      customerOrMembershipId: parsed.data.customerId,
      originalAmountInr: parsed.data.originalAmountInr,
      itemDescription: parsed.data.itemDescription,
      applyVoucherCode: parsed.data.applyVoucherCode || undefined,
      applyBirthdayBenefit: Boolean(parsed.data.applyBirthdayBenefit),
      staffUserId: guard.context.user.id,
      staffName: guard.context.user.name,
      staffRole,
      source: parsed.data.source ?? "qr_scan",
      idempotencyKey: parsed.data.idempotencyKey,
      bypassDuplicateCooldown: parsed.data.bypassDuplicateCooldown,
    })

    return NextResponse.json(
      { ok: true, ...result },
      { status: result.idempotentReplay ? 200 : 201 }
    )
  } catch (error) {
    if (error instanceof BillingServiceError) {
      const statusMap: Record<BillingServiceError["code"], number> = {
        UNKNOWN_CUSTOMER: 404,
        INVALID_AMOUNT: 400,
        DUPLICATE_RECENT: 409,
        VOUCHER_NOT_FOUND: 404,
        VOUCHER_ALREADY_REDEEMED: 409,
        VOUCHER_EXPIRED: 409,
        VOUCHER_CUSTOMER_MISMATCH: 403,
        BIRTHDAY_NOT_ELIGIBLE: 400,
        BIRTHDAY_ALREADY_REDEEMED: 409,
        CANNOT_COMBINE_BIRTHDAY_AND_VOUCHER: 400,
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
          code: "VOUCHER_ALREADY_REDEEMED",
          error:
            "Duplicate bill or voucher redemption detected and safely blocked.",
        },
        { status: 409 }
      )
    }

    console.error("[POST /api/admin/billing] Failed:", error)
    return NextResponse.json(
      { ok: false, error: "Unable to confirm bill right now." },
      { status: 500 }
    )
  }
}
