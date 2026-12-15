import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  loyaltyMemberships,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { parseVastraQrPayload } from "@/lib/qr-utils"
import { mapCustomerToDto } from "@/server/mappers"
import { membershipService } from "@/server/services/membership.service"

const validateQrSchema = z.object({
  payload: z.string().trim().min(1, "Enter or scan a MANHAR membership ID"),
  mode: z.enum(["qr", "manual"]).default("qr"),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = validateQrSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid QR payload." },
        { status: 400 }
      )
    }

    let membershipCode: string
    if (parsed.data.mode === "qr") {
      const qr = parseVastraQrPayload(parsed.data.payload)
      if (!qr.valid) {
        return NextResponse.json({ error: qr.error }, { status: 400 })
      }
      membershipCode = qr.membershipId
    } else {
      const cleaned = parsed.data.payload.trim().toUpperCase()
      const qr = parseVastraQrPayload(cleaned)
      membershipCode = qr.valid ? qr.membershipId : cleaned
    }

    const db = getDb()
    const membership = await db.query.loyaltyMemberships.findFirst({
      where: eq(loyaltyMemberships.membershipCode, membershipCode),
      with: { customer: true },
    })

    if (!membership?.customer || membership.customer.isArchived) {
      return NextResponse.json(
        {
          error: `No active MANHAR member found for "${membershipCode}".`,
        },
        { status: 404 }
      )
    }

    const [tierConfig, stamps, vouchers, redemptions] = await Promise.all([
      membershipService.getTierConfig(membership.tier),
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, membership.customer.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, membership.customer.id)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, membership.customer.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
    ])

    const latestStamp = stamps.find((s) => s.status !== "rejected")
    const secondsSinceLastStamp = latestStamp
      ? Math.max(
          0,
          Math.floor((Date.now() - new Date(latestStamp.issuedAt).getTime()) / 1000)
        )
      : null

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile: membership.customer,
        membership,
        stamps,
        vouchers,
        redemptions,
        tierConfig,
      }),
      tierConfig,
      secondsSinceLastStamp,
    })
  } catch (error) {
    console.error("[POST /api/admin/stamps/validate] Failed:", error)
    return NextResponse.json(
      { error: "Unable to verify membership QR code." },
      { status: 500 }
    )
  }
}
