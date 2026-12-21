import { NextResponse } from "next/server"
import { and, desc, eq, ne } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  rewardRedemptions,
  rewardVouchers,
  sessions,
  stampTransactions,
  storeBills,
  users,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { normalizePhone } from "@/lib/server-auth-helpers"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierLabelToCode,
} from "@/lib/membership-rules"
import { mapCustomerToDto, uiGenderToDb } from "@/server/mappers"
import {
  ensureMembershipTierDefaults,
  membershipService,
} from "@/server/services/membership.service"
import { badgeExpiryService } from "@/server/services/badge-expiry.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"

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
  tier: z
    .enum(["Silver", "Gold", "Platinum", "silver", "gold", "platinum"])
    .optional(),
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
    const activitySync =
      await membershipInactivityService.evaluateAndSyncForCustomer({
        customerId: profile.id,
        dbOrTx: db,
      })

    const syncedMembership = profile.loyaltyMembership
      ? {
          ...profile.loyaltyMembership,
          status:
            activitySync?.membershipStatus ?? profile.loyaltyMembership.status,
          lastQualifyingActivityAt:
            activitySync?.lastQualifyingActivityAt ??
            profile.loyaltyMembership.lastQualifyingActivityAt,
          inactivatedAt:
            activitySync?.inactivatedAt ??
            profile.loyaltyMembership.inactivatedAt,
        }
      : profile.loyaltyMembership

    if (syncedMembership) {
      const badgeSync =
        await badgeExpiryService.computeAndSyncActiveStampsForCustomer({
          customerId: profile.id,
          membership: {
            id: syncedMembership.id,
            currentStamps: syncedMembership.currentStamps,
            stampsPerCard: syncedMembership.stampsPerCard,
            currentCycleNumber: syncedMembership.currentCycleNumber,
          },
          dbOrTx: db,
        })
      syncedMembership.currentStamps = badgeSync.activeStamps
    }

    const [tierMap, stamps, vouchers, redemptions, assignments, bills] =
      await Promise.all([
        ensureMembershipTierDefaults(db),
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
        db
          .select()
          .from(membershipTierAssignments)
          .where(eq(membershipTierAssignments.customerId, profile.id))
          .orderBy(desc(membershipTierAssignments.assignedAt)),
        db
          .select()
          .from(storeBills)
          .where(eq(storeBills.customerId, profile.id))
          .orderBy(desc(storeBills.billedAt)),
      ])

    const tierCode = normalizeTierCode(profile.loyaltyMembership?.tier)

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile,
        membership: syncedMembership,
        stamps,
        vouchers,
        redemptions,
        bills,
        tierConfig:
          tierMap.get(tierCode) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode],
        tierAssignments: assignments,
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

    // Check Admin-only tier reassignment if tier changed
    const currentTierCode = normalizeTierCode(existing.loyaltyMembership?.tier)
    const nextTierCode = input.tier
      ? tierLabelToCode(input.tier)
      : currentTierCode

    if (nextTierCode !== currentTierCode && guard.context.user.role !== "admin") {
      return NextResponse.json(
        {
          error:
            "Only Store Administrators can change a customer's membership category.",
        },
        { status: 403 }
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

    let updatedMembership = existing.loyaltyMembership
    if (nextTierCode !== currentTierCode) {
      const assigned = await membershipService.assignCustomerTier({
        customerId: existing.id,
        newTier: nextTierCode,
        assignedByUserId: guard.context.user.id,
        assignedByName: guard.context.user.name || "MANHAR Admin",
        notes: "Updated via Customer Profile edit",
      })
      updatedMembership = assigned.membership
    }

    const [tierMap, stamps, vouchers, redemptions, assignments, bills] =
      await Promise.all([
        ensureMembershipTierDefaults(db),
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
        db
          .select()
          .from(membershipTierAssignments)
          .where(eq(membershipTierAssignments.customerId, updated.id))
          .orderBy(desc(membershipTierAssignments.assignedAt)),
        db
          .select()
          .from(storeBills)
          .where(eq(storeBills.customerId, updated.id))
          .orderBy(desc(storeBills.billedAt)),
      ])

    const resolvedTierCode = normalizeTierCode(updatedMembership?.tier)

    return NextResponse.json({
      customer: mapCustomerToDto({
        profile: updated,
        membership: updatedMembership,
        stamps,
        vouchers,
        redemptions,
        bills,
        tierConfig:
          tierMap.get(resolvedTierCode) ??
          DEFAULT_MEMBERSHIP_TIER_CONFIGS[resolvedTierCode],
        tierAssignments: assignments,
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
    const now = new Date()
    await db.transaction(async (tx) => {
      await tx
        .update(customerProfiles)
        .set({
          isArchived: true,
          archivedAt: now,
          status: "inactive",
          updatedAt: now,
        })
        .where(eq(customerProfiles.id, existing.id))

      if (existing.userId) {
        await tx
          .update(users)
          .set({
            isActive: false,
            updatedAt: now,
          })
          .where(eq(users.id, existing.userId))

        await tx.delete(sessions).where(eq(sessions.userId, existing.userId))
      }
    })

    return NextResponse.json({ ok: true, archivedId: existing.id })
  } catch (error) {
    console.error("[DELETE /api/admin/customers/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to archive customer record." },
      { status: 500 }
    )
  }
}
