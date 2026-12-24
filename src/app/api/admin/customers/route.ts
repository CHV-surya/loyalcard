import { after, NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  notificationPreferences,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  resolveLocationForBusiness,
  resolveSessionLocationScope,
} from "@/lib/business-scope"
import {
  generateNextMembershipCode,
  normalizePhone,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierLabelToCode,
} from "@/lib/membership-rules"
import { mapCustomerToDto, uiGenderToDb } from "@/server/mappers"
import { ensureMembershipTierDefaults } from "@/server/services/membership.service"
import { instagramService } from "@/server/services/instagram.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import { storeSettingsService } from "@/server/services/store-settings.service"

const createCustomerBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid mobile number")
    .regex(/^\+?[0-9\s\-()]{10,20}$/, "Enter a valid phone number format"),
  email: z.string().trim().email("Enter a valid email address"),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Birthday must be YYYY-MM-DD"),
  gender: z
    .enum(["Female", "Male", "Non-binary", "Prefer not to say", ""])
    .optional(),
  address: z.string().trim().max(300).optional(),
  registrationDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tier: z
    .enum(["Silver", "Gold", "Platinum", "silver", "gold", "platinum"])
    .optional(),
  locationCode: z.string().trim().max(64).optional(),
  locationId: z.string().trim().max(64).optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    // Run throttled inactivity sweep non-blockingly after response so listing is instant
    after(() => {
      void membershipInactivityService
        .sweepInactiveMemberships()
        .catch(() => {})
    })
    const url = new URL(request.url)
    const search = (url.searchParams.get("search") || "").trim().toLowerCase()
    const statusFilter = (url.searchParams.get("status") || "").trim().toLowerCase()
    const isOverall = guard.context.isOverallOverview
    const businessId = guard.context.business.id
    const { locationId } = resolveSessionLocationScope(
      guard.context,
      request.url
    )

    const db = getDb()
    // Fetch approved customers within the business (or all businesses for Super Admin Overall).
    // For ATTACH locations:
    // - Active search queries across BOTH ATTACH locations so a Vizag Manager can find a visiting Bobbili customer (never MANHAR).
    // - Default view shows Home customers of this location PLUS cross-location ATTACH customers who transacted here.
    // - Every customer keeps their full continuous ATTACH stamp/bill history (with actual transaction location labels).
    const [
      tierMap,
      settings,
      allBusinessProfiles,
      allStamps,
      allVouchers,
      allRedemptions,
      allBills,
    ] = await Promise.all([
      ensureMembershipTierDefaults(db, businessId),
      storeSettingsService.getStoreSettings(db, businessId),
      db.query.customerProfiles.findMany({
        where: and(
          isOverall ? undefined : eq(customerProfiles.businessId, businessId),
          eq(customerProfiles.isArchived, false),
          eq(customerProfiles.approvalStatus, "APPROVED")
        ),
        with: { loyaltyMembership: true, location: true },
        orderBy: [desc(customerProfiles.createdAt)],
      }),
      db
        .select()
        .from(stampTransactions)
        .where(isOverall ? undefined : eq(stampTransactions.businessId, businessId))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(isOverall ? undefined : eq(rewardVouchers.businessId, businessId)),
      db
        .select()
        .from(rewardRedemptions)
        .where(isOverall ? undefined : eq(rewardRedemptions.businessId, businessId))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      db
        .select()
        .from(storeBills)
        .where(isOverall ? undefined : eq(storeBills.businessId, businessId))
        .orderBy(desc(storeBills.billedAt)),
    ])

    const transactedAtLocationCustomerIds = new Set<string>()
    if (locationId) {
      for (const b of allBills) {
        if (b.customerId && b.locationId === locationId) {
          transactedAtLocationCustomerIds.add(b.customerId)
        }
      }
      for (const s of allStamps) {
        if (s.locationId === locationId) {
          transactedAtLocationCustomerIds.add(s.customerId)
        }
      }
    }

    const profiles =
      !isOverall && locationId && !search
        ? allBusinessProfiles.filter(
            (p) =>
              p.locationId === locationId ||
              transactedAtLocationCustomerIds.has(p.id)
          )
        : allBusinessProfiles

    const stampsByCust = new Map<string, (typeof allStamps)[number][]>()
    for (const s of allStamps) {
      const list = stampsByCust.get(s.customerId) ?? []
      list.push(s)
      stampsByCust.set(s.customerId, list)
    }

    const vouchersByCust = new Map<string, (typeof allVouchers)[number][]>()
    for (const v of allVouchers) {
      const list = vouchersByCust.get(v.customerId) ?? []
      list.push(v)
      vouchersByCust.set(v.customerId, list)
    }

    const redemptionsByCust = new Map<string, (typeof allRedemptions)[number][]>()
    for (const r of allRedemptions) {
      if (!r.customerId) continue
      const list = redemptionsByCust.get(r.customerId) ?? []
      list.push(r)
      redemptionsByCust.set(r.customerId, list)
    }

    const billsByCust = new Map<string, (typeof allBills)[number][]>()
    for (const b of allBills) {
      if (!b.customerId) continue
      const list = billsByCust.get(b.customerId) ?? []
      list.push(b)
      billsByCust.set(b.customerId, list)
    }

    let customers = profiles.map((profile) => {
      const code = normalizeTierCode(profile.loyaltyMembership?.tier)
      const effectiveMembership = profile.loyaltyMembership
        ? {
            ...profile.loyaltyMembership,
            stampsPerCard: settings.stampsPerCard,
          }
        : profile.loyaltyMembership
      const dto = mapCustomerToDto({
        profile,
        membership: effectiveMembership,
        stamps: stampsByCust.get(profile.id) ?? [],
        vouchers: vouchersByCust.get(profile.id) ?? [],
        redemptions: redemptionsByCust.get(profile.id) ?? [],
        bills: billsByCust.get(profile.id) ?? [],
        tierConfig: tierMap.get(code) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[code],
      })
      return {
        ...dto,
        businessId: profile.businessId,
        locationId: profile.locationId ?? null,
        locationCode: profile.location?.code ?? null,
        locationName: profile.location?.name ?? null,
        locationShortName: profile.location?.shortName ?? null,
        isCrossLocationVisitor: Boolean(
          locationId && profile.locationId && profile.locationId !== locationId
        ),
      }
    })

    if (search) {
      customers = customers.filter((c) => {
        const homeLocationText =
          c.locationCode?.toUpperCase() === "VIZAG"
            ? "visakhapatnam vizag"
            : c.locationCode?.toUpperCase() === "BOBBILI"
              ? "bobbili"
              : "manhar"
        return (
          c.fullName.toLowerCase().includes(search) ||
          c.customerId.toLowerCase().includes(search) ||
          c.phone.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search) ||
          homeLocationText.includes(search)
        )
      })
    }

    if (statusFilter && statusFilter !== "all") {
      customers = customers.filter((c) => c.status === statusFilter)
    }

    return NextResponse.json({ customers })
  } catch (error) {
    console.error("[GET /api/admin/customers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load customers from database." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `create-customer:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createCustomerBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid customer registration payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const phoneNormalized = normalizePhone(input.phone)
    if (phoneNormalized.length < 10) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit mobile number.", field: "phone" },
        { status: 400 }
      )
    }

    const businessId = guard.context.business.id
    let resolvedLocation = null
    if (guard.context.locations.length > 0) {
      const requestedLoc = input.locationId || input.locationCode
      resolvedLocation =
        (requestedLoc
          ? await resolveLocationForBusiness(businessId, requestedLoc)
          : null) ?? guard.context.locations[0]
    }

    const db = getDb()
    const [existingPhone] = await db
      .select({
        id: customerProfiles.id,
        fullName: customerProfiles.fullName,
      })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.businessId, businessId),
          eq(customerProfiles.phoneNormalized, phoneNormalized)
        )
      )
      .limit(1)

    if (existingPhone) {
      return NextResponse.json(
        {
          field: "phone",
          error: `A customer with this phone number already exists (${existingPhone.fullName}).`,
        },
        { status: 409 }
      )
    }

    // Only Admin can assign non-default tiers (Gold/Platinum) during creation
    const requestedTierCode = input.tier ? tierLabelToCode(input.tier) : "silver"
    if (
      requestedTierCode !== "silver" &&
      guard.context.user.role !== "admin"
    ) {
      return NextResponse.json(
        {
          error:
            "Only Store Administrators can assign Gold or Platinum membership categories.",
        },
        { status: 403 }
      )
    }

    const [tierMap, settings] = await Promise.all([
      ensureMembershipTierDefaults(db, businessId),
      storeSettingsService.getStoreSettings(db, businessId),
    ])
    const tierConfig =
      tierMap.get(requestedTierCode) ??
      DEFAULT_MEMBERSHIP_TIER_CONFIGS[requestedTierCode]

    const membershipCode = await generateNextMembershipCode()
    const todayIso = input.registrationDate ?? new Date().toISOString().slice(0, 10)
    const stampsPerCard = settings.stampsPerCard
    const now = new Date()

    const created = await db.transaction(async (tx) => {
      const [profile] = await tx
        .insert(customerProfiles)
        .values({
          businessId,
          locationId: resolvedLocation?.id ?? null,
          fullName: input.fullName,
          phone: input.phone,
          phoneNormalized,
          email: input.email.toLowerCase(),
          birthday: input.birthday,
          gender: uiGenderToDb(input.gender),
          address: input.address || null,
          registrationDate: todayIso,
          lastVisitDate: todayIso,
          totalVisits: 1,
          status: "active",
          approvalStatus: "APPROVED",
          approvedAt: now,
          approvedByUserId: guard.context.user.id,
          approvedByNameSnapshot:
            guard.context.user.name || `${guard.context.business.name} Admin`,
        })
        .returning()

      const [membership] = await tx
        .insert(loyaltyMemberships)
        .values({
          businessId,
          locationId: resolvedLocation?.id ?? null,
          customerId: profile.id,
          membershipCode,
          qrPayload: `vastra:member:${membershipCode}`,
          tier: requestedTierCode,
          status: "active",
          currentCycleNumber: 1,
          currentStamps: 0,
          stampsPerCard,
          membershipFeeInr: tierConfig.membershipFeeInr.toFixed(2),
          tierAssignedAt: now,
          tierAssignedByUserId: guard.context.user.id,
        })
        .returning()

      const [assignment] = await tx
        .insert(membershipTierAssignments)
        .values({
          businessId,
          locationId: resolvedLocation?.id ?? null,
          customerId: profile.id,
          membershipId: membership.id,
          previousTier: null,
          newTier: requestedTierCode,
          membershipFeeSnapshotInr: tierConfig.membershipFeeInr.toFixed(2),
          minQualifyingPurchaseSnapshotInr:
            tierConfig.minQualifyingPurchaseInr.toFixed(2),
          assignedByUserId: guard.context.user.id,
          assignedByNameSnapshot:
            guard.context.user.name || `${guard.context.business.name} Admin`,
          notes: "Initial membership assignment at registration",
          assignedAt: now,
        })
        .returning()

      await tx.insert(notificationPreferences).values({
        customerId: profile.id,
      })

      // Deliver all previously published Instagram Reels & Posts to the newly created customer
      await instagramService.backfillPublishedUpdatesForCustomer(tx, {
        businessId,
        customerId: profile.id,
      })

      return { profile, membership, assignment }
    })

    return NextResponse.json(
      {
        customer: mapCustomerToDto({
          profile: created.profile,
          membership: created.membership,
          stamps: [],
          vouchers: [],
          redemptions: [],
          tierConfig,
          tierAssignments: [created.assignment],
        }),
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/customers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to register customer in database." },
      { status: 500 }
    )
  }
}
