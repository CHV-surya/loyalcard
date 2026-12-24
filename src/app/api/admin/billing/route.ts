import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveSessionLocationScope } from "@/lib/business-scope"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  BillingServiceError,
  billingService,
} from "@/server/services/billing.service"

const confirmBillSchema = z.object({
  customerId: z.string().trim().min(1, "Customer or membership ID is required"),
  manualBillNumber: z
    .string()
    .trim()
    .min(1, "Bill Number is required")
    .max(64, "Bill Number cannot exceed 64 characters"),
  regularItemsAmountInr: z
    .number()
    .min(0, "Regular items amount cannot be negative")
    .max(5_000_000, "Regular items amount exceeds limit")
    .optional(),
  offerItemsAmountInr: z
    .number()
    .min(0, "Offer items amount cannot be negative")
    .max(5_000_000, "Offer items amount exceeds limit")
    .optional(),
  originalAmountInr: z
    .number()
    .positive("Total bill must be greater than ₹0")
    .max(5_000_000, "Total bill exceeds limit")
    .optional(),
  manharOfferDiscountInr: z
    .number()
    .min(0, "MANHAR Discount cannot be negative")
    .max(5_000_000, "MANHAR Discount exceeds limit")
    .optional(),
  offerItemDiscountInr: z
    .number()
    .min(0, "Offer Discount cannot be negative")
    .max(5_000_000, "Offer Discount exceeds limit")
    .optional(),
  itemDescription: z.string().trim().max(255).optional(),
  applyVoucherCode: z.string().trim().max(48).optional(),
  applyNinthPurchaseReward: z.boolean().optional(),
  applyBirthdayBenefit: z.boolean().optional(),
  isExchangePurchase: z.boolean().optional(),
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
    const { locationId } = resolveSessionLocationScope(
      guard.context,
      request.url
    )
    const bills = await billingService.listRecentBills(150, {
      businessId: guard.context.business.id,
      locationId,
      overall: guard.context.isOverallOverview,
    })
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
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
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
      const firstIssue = parsed.error.issues[0]
      const isBillNumErr = firstIssue?.path?.[0] === "manualBillNumber"
      return NextResponse.json(
        {
          ok: false,
          code: isBillNumErr ? "MISSING_BILL_NUMBER" : "INVALID_AMOUNT",
          error:
            firstIssue?.message ??
            "Please enter a valid bill number and purchase amount.",
        },
        { status: 400 }
      )
    }

    const staffRole: "admin" | "manager" | "staff" =
      guard.context.user.role === "admin"
        ? "admin"
        : guard.context.user.role === "manager"
          ? "manager"
          : "staff"
    // Authoritative Transaction Location:
    // - Location Manager: strictly locked to their assigned location (ignores any client input).
    // - Super Admin on an ATTACH branch: uses their active branch selection.
    const authoritativeTransactionLocationId =
      guard.context.assignedLocation?.id ??
      guard.context.selectedLocation?.id ??
      undefined

    const result = await billingService.confirmBillAtomic({
      businessId: guard.context.isOverallOverview
        ? undefined
        : guard.context.business.id,
      transactionLocationId: authoritativeTransactionLocationId,
      customerOrMembershipId: parsed.data.customerId,
      manualBillNumber: parsed.data.manualBillNumber,
      regularItemsAmountInr: parsed.data.regularItemsAmountInr,
      offerItemsAmountInr: parsed.data.offerItemsAmountInr,
      originalAmountInr: parsed.data.originalAmountInr,
      manharOfferDiscountInr: parsed.data.manharOfferDiscountInr,
      offerItemDiscountInr: parsed.data.offerItemDiscountInr,
      itemDescription: parsed.data.itemDescription,
      applyVoucherCode: parsed.data.applyVoucherCode || undefined,
      applyNinthPurchaseReward: Boolean(parsed.data.applyNinthPurchaseReward),
      applyBirthdayBenefit: Boolean(parsed.data.applyBirthdayBenefit),
      isExchangePurchase: Boolean(parsed.data.isExchangePurchase),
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
        MISSING_BILL_NUMBER: 400,
        DUPLICATE_BILL_NUMBER: 409,
        INVALID_AMOUNT: 400,
        AMOUNT_MISMATCH: 400,
        INVALID_DISCOUNT: 400,
        DISCOUNT_EXCEEDS_BILL: 400,
        CANNOT_COMBINE_OFFER_DISCOUNT_AND_VOUCHER: 400,
        DUPLICATE_RECENT: 409,
        MEMBERSHIP_INACTIVE: 400,
        NINTH_REWARD_NOT_ELIGIBLE: 409,
        NINTH_REWARD_MIN_PURCHASE_NOT_MET: 400,
        NINTH_REWARD_ALREADY_REDEEMED: 409,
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
    const pgConstraint =
      (error as { constraint?: string; cause?: { constraint?: string } })
        ?.constraint ??
      (error as { cause?: { constraint?: string } })?.cause?.constraint
    if (pgCode === "23505") {
      if (pgConstraint === "store_bills_manual_bill_num_norm_uidx") {
        return NextResponse.json(
          {
            ok: false,
            code: "DUPLICATE_BILL_NUMBER",
            error:
              "This Bill Number has already been recorded. Enter a unique bill number.",
          },
          { status: 409 }
        )
      }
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
