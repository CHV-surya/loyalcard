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
  stampTransactions,
  storeBills,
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
import { customerDeletionService } from "@/server/services/customer-deletion.service"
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

async function findCustomerProfile(
  idOrCode: string,
  businessId: string,
  allowAllBusinesses = false
) {
  const db = getDb()
  if (UUID_REGEX.test(idOrCode)) {
    return db.query.customerProfiles.findFirst({
      where: and(
        eq(customerProfiles.id, idOrCode),
        allowAllBusinesses ? undefined : eq(customerProfiles.businessId, businessId),
        eq(customerProfiles.isArchived, false)
      ),
      with: { loyaltyMembership: true, location: true },
    })
  }
  const membership = await db.query.loyaltyMemberships.findFirst({
    where: and(
      eq(loyaltyMemberships.membershipCode, idOrCode.trim().toUpperCase()),
      allowAllBusinesses
        ? undefined
        : eq(loyaltyMemberships.businessId, businessId)
    ),
    with: { customer: { with: { location: true } } },
  })
  if (
    !membership?.customer ||
    membership.customer.isArchived ||
    (!allowAllBusinesses && membership.customer.businessId !== businessId)
  ) {
    return undefined
  }
  return {
    ...membership.customer,
    loyaltyMembership: membership,
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const businessId = guard.context.business.id
    const profile = await findCustomerProfile(
      id,
      businessId,
      guard.context.isOverallOverview
    )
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
        ensureMembershipTierDefaults(db, businessId),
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
    const dto = mapCustomerToDto({
      profile,
      membership: syncedMembership,
      stamps,
      vouchers,
      redemptions,
      bills,
      tierConfig:
        tierMap.get(tierCode) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode],
      tierAssignments: assignments,
    })

    const homeLocId = profile.locationId ?? null
    const homeLocShort = profile.location?.shortName ?? null
    const enrichedBills = (dto.bills ?? []).map((b) => ({
      ...b,
      customerHomeLocationId: homeLocId,
      customerHomeLocationShortName: homeLocShort,
      isCrossLocation: Boolean(
        b.locationId && homeLocId && b.locationId !== homeLocId
      ),
    }))

    return NextResponse.json({
      customer: {
        ...dto,
        bills: enrichedBills,
        businessId: profile.businessId,
        locationId: homeLocId,
        locationCode: profile.location?.code ?? null,
        locationName: profile.location?.name ?? null,
        locationShortName: homeLocShort,
      },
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
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const businessId = guard.context.business.id
    const existing = await findCustomerProfile(
      id,
      businessId,
      guard.context.isOverallOverview
    )
    if (!existing) {
      return NextResponse.json(
        { error: "Customer record not found." },
        { status: 404 }
      )
    }

    // Location Managers can only edit customers within their assigned business & location
    if (
      guard.context.user.role === "manager" &&
      guard.context.assignedLocation &&
      existing.locationId &&
      existing.locationId !== guard.context.assignedLocation.id
    ) {
      return NextResponse.json(
        {
          error: `You can only edit customers registered under ${guard.context.assignedLocation.shortName}.`,
        },
        { status: 403 }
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
          eq(customerProfiles.businessId, businessId),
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
        businessId,
        customerId: existing.id,
        newTier: nextTierCode,
        assignedByUserId: guard.context.user.id,
        assignedByName:
          guard.context.user.name || `${guard.context.business.name} Admin`,
        notes: "Updated via Customer Profile edit",
      })
      updatedMembership = assigned.membership
    }

    const [tierMap, stamps, vouchers, redemptions, assignments, bills] =
      await Promise.all([
        ensureMembershipTierDefaults(db, businessId),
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
 * DELETE /api/admin/customers/[id] — Admin-only permanent customer account deletion.
 * Removes auth credentials, active sessions, profile, membership card, and pending requests
 * inside a single DB transaction while preserving anonymized financial billing snapshots.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const { id } = await context.params
    const result = await customerDeletionService.permanentlyDeleteCustomer(
      id,
      guard.context.isOverallOverview ? undefined : guard.context.business.id
    )

    if (result.alreadyDeleted || !result.deleted) {
      return NextResponse.json(
        {
          ok: false,
          alreadyDeleted: true,
          error: "This customer account has already been permanently deleted.",
        },
        { status: 404 }
      )
    }

    return NextResponse.json({
      ok: true,
      permanentlyDeleted: true,
      deletedId: result.deletedCustomerId,
      anonymizedBillsCount: result.anonymizedBillsCount,
      anonymizedRedemptionsCount: result.anonymizedRedemptionsCount,
    })
  } catch (error) {
    console.error("[DELETE /api/admin/customers/[id]] Failed:", error)
    return NextResponse.json(
      { error: "Unable to permanently delete customer account." },
      { status: 500 }
    )
  }
}
