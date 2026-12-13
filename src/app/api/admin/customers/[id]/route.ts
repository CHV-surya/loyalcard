import { NextResponse } from "next/server"
import { and, desc, eq, ne } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { normalizePhone } from "@/lib/server-auth-helpers"
import { mapCustomerToDto, uiGenderToDb } from "@/server/mappers"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const updateCustomerBodySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .min(10)
    .regex(/^\+?[0-9\s\-()]{10,20}$/, "Enter a valid phone number format"),
  email: z.string().trim().email("Enter a valid email address"),
  birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gender: z
    .enum(["Female", "Male", "Non-binary", "Prefer not to say", ""])
    .optional(),
  address: z.string().trim().max(300).optional(),
  status: z.enum(["active", "vip", "inactive"]),
})

async function findCustomerProfile(idOrCode: string) {
  const db = getDb()
  if (UUID_REGEX.test(idOrCode)) {
    return db.query.customerProfiles.findFirst({
      where: and(
        eq(customerProfiles.id, idOrCode),
        eq(customerProfiles.isArchived, false)
      ),
      with: { loyaltyMembership: true },
    })
  }
  const membership = await db.query.loyaltyMemberships.findFirst({
    where: eq(loyaltyMemberships.membershipCode, idOrCode.trim().toUpperCase()),
    with: { customer: true },
  })
  if (!membership?.customer || membership.customer.isArchived) return undefined
  return {
    ...membership.customer,
    loyaltyMembership: membership,
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const profile = await findCustomerProfile(id)
    if (!profile) {
      return NextResponse.json(
        { error: "Customer record not found." },
        { status: 404 }
      )
    }

    const db = getDb()
    const [stamps, vouchers, redemptions] = await Promise.all([
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, profile.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, profile.id)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, profile.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
    ])

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile,
        membership: profile.loyaltyMembership,
        stamps,
        vouchers,
        redemptions,
      }),
    })
  } catch (error) {
    console.error("[GET /api/admin/customers/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load customer profile." },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const existing = await findCustomerProfile(id)
    if (!existing) {
      return NextResponse.json(
        { error: "Customer record not found." },
        { status: 404 }
      )
    }

    const body = await request.json().catch(() => null)
    const parsed = updateCustomerBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid customer update payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const phoneNormalized = normalizePhone(input.phone)
    const db = getDb()

    const [phoneConflict] = await db
      .select({
        id: customerProfiles.id,
        fullName: customerProfiles.fullName,
      })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.phoneNormalized, phoneNormalized),
          ne(customerProfiles.id, existing.id)
        )
      )
      .limit(1)

    if (phoneConflict) {
      return NextResponse.json(
        {
          field: "phone",
          error: `Phone number already belongs to ${phoneConflict.fullName}.`,
        },
        { status: 409 }
      )
    }

    // Strictly preserve membershipCode and registrationDate
    const [updated] = await db
      .update(customerProfiles)
      .set({
        fullName: input.fullName,
        phone: input.phone,
        phoneNormalized,
        email: input.email.toLowerCase(),
        birthday: input.birthday,
        gender: uiGenderToDb(input.gender),
        address: input.address || null,
        status: input.status,
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, existing.id))
      .returning()

    const [stamps, vouchers, redemptions] = await Promise.all([
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, updated.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, updated.id)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, updated.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
    ])

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile: updated,
        membership: existing.loyaltyMembership,
        stamps,
        vouchers,
        redemptions,
      }),
    })
  } catch (error) {
    console.error("[PATCH /api/admin/customers/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update customer record." },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/admin/customers/[id] — Admin-only soft-archive (never hard-deletes
 * historical stamp or redemption audit trails).
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const existing = await findCustomerProfile(id)
    if (!existing) {
      return NextResponse.json(
        { error: "Customer record not found." },
        { status: 404 }
      )
    }

    const db = getDb()
    await db
      .update(customerProfiles)
      .set({
        isArchived: true,
        archivedAt: new Date(),
        status: "inactive",
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, existing.id))

    return NextResponse.json({ ok: true, archivedId: existing.id })
  } catch (error) {
    console.error("[DELETE /api/admin/customers/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to archive customer record." },
      { status: 500 }
    )
  }
}
