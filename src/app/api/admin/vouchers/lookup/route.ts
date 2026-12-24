import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  mapCustomerToDto,
  mapRewardDefinitionToDto,
  mapVoucherToDto,
} from "@/server/mappers"
import { membershipService } from "@/server/services/membership.service"

const lookupSchema = z.object({
  voucherCode: z.string().trim().min(1, "Enter a voucher code"),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = lookupSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Voucher code required." },
        { status: 400 }
      )
    }

    const code = parsed.data.voucherCode.toUpperCase()
    const businessId = guard.context.business.id
    const db = getDb()
    const found = await db.query.rewardVouchers.findFirst({
      where: and(
        eq(rewardVouchers.voucherCode, code),
        eq(rewardVouchers.businessId, businessId)
      ),
      with: {
        customer: true,
        membership: true,
        reward: true,
        redemption: true,
      },
    })

    if (!found) {
      return NextResponse.json({
        voucher: null,
        customer: null,
        definition: null,
        isExpired: false,
      })
    }

    const todayIso = new Date().toISOString().slice(0, 10)
    const isExpired =
      found.status === "expired" ||
      (found.status === "eligible" && found.expiryDate < todayIso)

    let customerDto = null
    if (found.customer) {
      const [tierConfig, stamps, vouchers, redemptions] = await Promise.all([
        membershipService.getTierConfig(found.membership?.tier, db, businessId),
        db
          .select()
          .from(stampTransactions)
          .where(eq(stampTransactions.customerId, found.customer.id))
          .orderBy(desc(stampTransactions.issuedAt)),
        db
          .select()
          .from(rewardVouchers)
          .where(eq(rewardVouchers.customerId, found.customer.id)),
        db
          .select()
          .from(rewardRedemptions)
          .where(eq(rewardRedemptions.customerId, found.customer.id))
          .orderBy(desc(rewardRedemptions.redeemedAt)),
      ])

      customerDto = mapCustomerToDto({
        profile: found.customer,
        membership: found.membership,
        stamps,
        vouchers,
        redemptions,
        tierConfig,
      })
    }

    return NextResponse.json({
      voucher: mapVoucherToDto({
        voucher: found,
        customerName: found.customer?.fullName ?? "MANHAR Member",
        membershipCode: found.membership?.membershipCode ?? "VST-0000",
        redemption: found.redemption,
      }),
      customer: customerDto,
      definition: found.reward ? mapRewardDefinitionToDto(found.reward) : null,
      isExpired,
    })
  } catch (error) {
    console.error("[POST /api/admin/vouchers/lookup] Failed:", error)
    return NextResponse.json(
      { error: "Unable to validate voucher code." },
      { status: 500 }
    )
  }
}
