import { after, NextResponse } from "next/server"
import { and, desc, eq, or, sql } from "drizzle-orm"
import { z } from "zod"
import { hashPassword } from "better-auth/crypto"
import { getDb } from "@/db"
import {
  accounts,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  notificationPreferences,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
  users,
} from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  BUSINESS_PRESETS,
  type BusinessLocationSummary,
} from "@/constants/businesses"
import { requireApiRoles } from "@/lib/server-auth"
import {
  resolveBusinessByCode,
  resolveLocationForBusiness,
  resolveSessionLocationScope,
} from "@/lib/business-scope"
import {
  computeInitials,
  normalizePhone,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import {
  computeBadgeExpiryDateIso,
  evaluateBadgeExpiry,
  toStoreCalendarDateIso,
} from "@/lib/badge-expiry"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierLabelToCode,
} from "@/lib/membership-rules"
import { birthdayIsoSchema } from "@/lib/validations/auth"
import { mapCustomerToDto, uiGenderToDb } from "@/server/mappers"
import { buildTransactionCode } from "@/server/services/loyalty-transaction.service"
import { ensureMembershipTierDefaults } from "@/server/services/membership.service"
import { instagramService } from "@/server/services/instagram.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import { storeSettingsService } from "@/server/services/store-settings.service"

class DirectRegistrationError extends Error {
  constructor(
    public readonly status: number,
    public readonly field: "phone" | "billNumber" | undefined,
    message: string
  ) {
    super(message)
    this.name = "DirectRegistrationError"
  }
}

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
  birthday: birthdayIsoSchema,
  billNumber: z
    .string()
    .trim()
    .min(1, "Bill number is required")
    .max(64, "Bill number cannot exceed 64 characters")
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9\-/._\s]{0,63}$/,
      "Enter a valid bill number"
    ),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password cannot exceed 128 characters")
    .default("1111"),
  email: z.string().trim().email("Enter a valid email address").optional().or(z.literal("")),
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
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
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
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers,
    { forbiddenMessage: "You do not have permission to create customers." }
  )
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `create-customer:${guard.context.user.id}`,
    limit: 60,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createCustomerBodySchema.safeParse(body)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]
      const issueField = firstIssue?.path[0]
      return NextResponse.json(
        {
          error:
            firstIssue?.message ?? "Invalid customer registration payload.",
          ...(issueField === "phone" || issueField === "billNumber"
            ? { field: issueField }
            : {}),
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

    const trimmedBillNumber = input.billNumber.trim()
    const normalizedBillNumber = trimmedBillNumber.toUpperCase()
    const isSuperAdmin = guard.context.user.role === "admin"

    // Resolve authoritative business & home location:
    // - Managers & Staff are ALWAYS locked to their server-verified assigned business & location.
    //   Any businessCode/locationCode submitted by the client is ignored.
    // - Super Admin can create MANHAR, ATTACH Vizag, or ATTACH Bobbili customers.
    let targetBusiness = guard.context.business
    let targetLocations: BusinessLocationSummary[] = guard.context.locations
    let resolvedLocation: BusinessLocationSummary | null = null

    if (isSuperAdmin) {
      if (input.businessCode) {
        const resolvedBiz = await resolveBusinessByCode(input.businessCode)
        targetBusiness = resolvedBiz.business
        targetLocations = resolvedBiz.locations
      }
      if (targetBusiness.code === "ATTACH") {
        const requestedLoc = input.locationId || input.locationCode
        if (requestedLoc) {
          resolvedLocation = await resolveLocationForBusiness(
            targetBusiness.id,
            requestedLoc
          )
          if (!resolvedLocation) {
            return NextResponse.json(
              { error: "Invalid business or location assignment." },
              { status: 400 }
            )
          }
        } else {
          resolvedLocation =
            guard.context.selectedLocation ?? targetLocations[0] ?? null
        }
        if (!resolvedLocation) {
          return NextResponse.json(
            { error: "Invalid business or location assignment." },
            { status: 400 }
          )
        }
      } else {
        resolvedLocation = null
      }
    } else {
      // Manager or Staff: strictly bound to active staff profile's assigned business & location
      if (!guard.context.staffProfile) {
        return NextResponse.json(
          { error: "Invalid business or location assignment." },
          { status: 403 }
        )
      }
      targetBusiness = guard.context.business
      if (targetBusiness.code === "ATTACH") {
        resolvedLocation = guard.context.assignedLocation ?? null
        if (!resolvedLocation) {
          return NextResponse.json(
            { error: "Invalid business or location assignment." },
            { status: 403 }
          )
        }
      } else {
        resolvedLocation = null
      }
    }

    const businessId = targetBusiness.id

    // Only Super Admin can assign non-default tiers (Gold/Platinum) during creation
    const requestedTierCode = input.tier ? tierLabelToCode(input.tier) : "silver"
    if (requestedTierCode !== "silver" && !isSuperAdmin) {
      return NextResponse.json(
        {
          error:
            "Only Store Administrators can assign Gold or Platinum membership categories.",
        },
        { status: 403 }
      )
    }

    // Deterministic business-scoped internal email when email is omitted from simplified form
    const cleanEmail =
      input.email && input.email.trim().length > 0
        ? input.email.trim().toLowerCase()
        : targetBusiness.code === "ATTACH"
          ? `member.${phoneNormalized}@mobile.attach.local`
          : `member.${phoneNormalized}@mobile.manhar.local`

    const db = getDb()
    const [tierMap, settings, passwordHash] = await Promise.all([
      ensureMembershipTierDefaults(db, businessId),
      storeSettingsService.getStoreSettings(db, businessId),
      hashPassword(input.password || "1111"),
    ])
    const tierConfig =
      tierMap.get(requestedTierCode) ??
      DEFAULT_MEMBERSHIP_TIER_CONFIGS[requestedTierCode]

    const storeTimezone = settings.storeTimezone
    const stampsPerCard = settings.stampsPerCard
    const now = new Date()
    const todayIso =
      input.registrationDate ?? toStoreCalendarDateIso(now, storeTimezone)
    const creatorName = guard.context.user.name || `${targetBusiness.name} Admin`
    const creatorRole: "admin" | "staff" =
      guard.context.user.role === "admin" ? "admin" : "staff"

    const created = await db.transaction(async (tx) => {
      // 0. Atomic duplicate customer check inside transaction (prevents race conditions on retries)
      const [existingPhone] = await tx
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
        throw new DirectRegistrationError(
          409,
          "phone",
          `Customer already exists (${existingPhone.fullName}).`
        )
      }

      const [existingAuthUser] = await tx
        .select({
          id: users.id,
          fullName: users.fullName,
        })
        .from(users)
        .where(
          and(
            eq(users.businessId, businessId),
            or(
              eq(users.phoneNormalized, phoneNormalized),
              eq(users.email, cleanEmail)
            )
          )
        )
        .limit(1)

      if (existingAuthUser) {
        throw new DirectRegistrationError(
          409,
          "phone",
          `Customer already exists (${existingAuthUser.fullName}).`
        )
      }

      // Generate unique sequential membership code safely under transaction advisory lock
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext('vastra_membership_code_seq'))`
      )
      const recentCodes = await tx
        .select({ code: loyaltyMemberships.membershipCode })
        .from(loyaltyMemberships)
        .orderBy(desc(loyaltyMemberships.createdAt))
        .limit(100)
      let maxNum = 1099
      for (const row of recentCodes) {
        const match = /^VST-(\d+)$/i.exec(row.code.trim())
        if (match) {
          const parsedNum = Number.parseInt(match[1], 10)
          if (Number.isFinite(parsedNum) && parsedNum > maxNum) {
            maxNum = parsedNum
          }
        }
      }
      let membershipCode = `VST-${maxNum + 1}`
      for (let offset = 1; offset <= 25; offset += 1) {
        const candidate = `VST-${maxNum + offset}`
        const [collision] = await tx
          .select({ id: loyaltyMemberships.id })
          .from(loyaltyMemberships)
          .where(eq(loyaltyMemberships.membershipCode, candidate))
          .limit(1)
        if (!collision) {
          membershipCode = candidate
          break
        }
      }

      // 1. Validate bill number uniqueness across existing customers & badges in this business
      const [existingOwnerByNum] = await tx
        .select({ id: customerProfiles.id })
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.businessId, businessId),
            eq(
              customerProfiles.firstPurchaseBillNumberNormalized,
              normalizedBillNumber
            )
          )
        )
        .limit(1)

      if (existingOwnerByNum) {
        throw new DirectRegistrationError(
          409,
          "billNumber",
          "Bill number is already assigned."
        )
      }

      const [existingStampByBill] = await tx
        .select({ id: stampTransactions.id })
        .from(stampTransactions)
        .where(
          and(
            eq(stampTransactions.businessId, businessId),
            sql`upper(${stampTransactions.invoiceNumber}) = ${normalizedBillNumber}`
          )
        )
        .limit(1)

      if (existingStampByBill) {
        throw new DirectRegistrationError(
          409,
          "billNumber",
          "Bill number is already assigned."
        )
      }

      // 2. Check whether a matching bill already exists in `store_bills` (Scenario A vs Scenario B)
      let [existingBillRow] = await tx
        .select()
        .from(storeBills)
        .where(
          and(
            eq(storeBills.businessId, businessId),
            eq(storeBills.manualBillNumberNormalized, normalizedBillNumber)
          )
        )
        .limit(1)
        .for("update")

      if (!existingBillRow) {
        ;[existingBillRow] = await tx
          .select()
          .from(storeBills)
          .where(
            and(
              eq(storeBills.businessId, businessId),
              eq(storeBills.billCode, normalizedBillNumber)
            )
          )
          .limit(1)
          .for("update")
      }

      // Scenario A: existing bill found -> verify ownership & first-purchase eligibility
      if (existingBillRow) {
        if (existingBillRow.customerId) {
          throw new DirectRegistrationError(
            409,
            "billNumber",
            "This bill is already linked to another customer."
          )
        }

        const [existingLinkedById] = await tx
          .select({ id: customerProfiles.id })
          .from(customerProfiles)
          .where(eq(customerProfiles.firstPurchaseBillId, existingBillRow.id))
          .limit(1)

        if (existingLinkedById) {
          throw new DirectRegistrationError(
            409,
            "billNumber",
            "This bill is already linked to another customer."
          )
        }

        const billAmount = Number(existingBillRow.originalAmountInr)
        const billedAtDate = existingBillRow.billedAt
          ? new Date(existingBillRow.billedAt)
          : null
        const hasValidPurchaseDate =
          billedAtDate !== null && !Number.isNaN(billedAtDate.getTime())

        if (
          existingBillRow.isExchangePurchase ||
          existingBillRow.stampTransactionId !== null ||
          existingBillRow.badgeEarned ||
          existingBillRow.rewardRedemptionId !== null ||
          !Number.isFinite(billAmount) ||
          billAmount < tierConfig.minQualifyingPurchaseInr ||
          !hasValidPurchaseDate
        ) {
          let reason = ""
          if (existingBillRow.isExchangePurchase) {
            reason = " Exchange purchases are not eligible for loyalty badges."
          } else if (
            existingBillRow.stampTransactionId !== null ||
            existingBillRow.badgeEarned
          ) {
            reason = " A loyalty badge has already been issued for this bill."
          } else if (existingBillRow.rewardRedemptionId !== null) {
            reason = " Reward redemption bills cannot be used as a first purchase."
          } else if (billAmount < tierConfig.minQualifyingPurchaseInr) {
            reason = ` Minimum qualifying purchase for ${tierConfig.displayName} is ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}.`
          }
          throw new DirectRegistrationError(
            400,
            "billNumber",
            `This bill is not eligible for first-purchase association.${reason}`
          )
        }
      }

      // Scenario A uses existing bill timestamp; Scenario B uses registration timestamp (NO fake bill!)
      const purchaseDate = existingBillRow
        ? new Date(existingBillRow.billedAt)
        : now
      const purchaseDateIso = toStoreCalendarDateIso(
        purchaseDate,
        storeTimezone
      )
      const badgeExpiryDateIso = computeBadgeExpiryDateIso(
        purchaseDate,
        storeTimezone
      )
      const badgeExpiryEval = evaluateBadgeExpiry({
        issuedAt: purchaseDate,
        storedExpiryDateIso: badgeExpiryDateIso,
        now,
        timeZone: storeTimezone,
      })
      const displayBillNumber = existingBillRow
        ? existingBillRow.manualBillNumber || existingBillRow.billCode
        : trimmedBillNumber
      const storedNormalizedBillNumber = displayBillNumber.toUpperCase()
      const activeFirstBadgeCount = badgeExpiryEval.isExpired ? 0 : 1

      // 3. Create Better Auth customer user + hashed credential account (no plaintext password stored)
      const [createdAuthUser] = await tx
        .insert(users)
        .values({
          businessId,
          name: input.fullName,
          fullName: input.fullName,
          email: cleanEmail,
          emailVerified: true,
          role: "customer",
          accountType: "customer",
          phoneNormalized,
          avatarInitials: computeInitials(input.fullName),
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: users.id })

      await tx.insert(accounts).values({
        userId: createdAuthUser.id,
        accountId: createdAuthUser.id,
        providerId: "credential",
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      })

      // 4. Create immediately APPROVED customer profile linked to auth user (no pending approval)
      const [profile] = await tx
        .insert(customerProfiles)
        .values({
          businessId,
          locationId: resolvedLocation?.id ?? null,
          userId: createdAuthUser.id,
          fullName: input.fullName,
          phone: input.phone,
          phoneNormalized,
          email: cleanEmail,
          birthday: input.birthday,
          gender: uiGenderToDb(input.gender),
          address: input.address || null,
          registrationDate: todayIso,
          registrationRequestedAt: now,
          lastVisitDate: purchaseDateIso,
          totalVisits: 1,
          status: "active",
          approvalStatus: "APPROVED",
          approvedAt: now,
          approvedByUserId: guard.context.user.id,
          approvedByNameSnapshot: creatorName,
          firstPurchaseBillId: existingBillRow ? existingBillRow.id : null,
          firstPurchaseBillNumber: displayBillNumber,
          firstPurchaseBillNumberNormalized: storedNormalizedBillNumber,
        })
        .returning()

      // 4. Activate membership immediately with 1/8 first badge credited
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
          currentStamps: activeFirstBadgeCount,
          stampsPerCard,
          lifetimeStampsEarned: 1,
          lifetimeRewardsRedeemed: 0,
          membershipFeeInr: tierConfig.membershipFeeInr.toFixed(2),
          tierAssignedAt: now,
          tierAssignedByUserId: guard.context.user.id,
          lastQualifyingActivityAt: purchaseDate,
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
          assignedByNameSnapshot: creatorName,
          notes: `Direct registration with First Purchase Bill ${displayBillNumber}`,
          assignedAt: now,
        })
        .returning()

      // 5. Award exactly ONE first badge linked to the entered bill number (idempotent key)
      const [firstBadge] = await tx
        .insert(stampTransactions)
        .values({
          businessId,
          locationId: resolvedLocation?.id ?? null,
          transactionCode: buildTransactionCode(),
          customerId: profile.id,
          membershipId: membership.id,
          membershipCodeSnapshot: membership.membershipCode,
          customerNameSnapshot: profile.fullName,
          cycleNumber: 1,
          stampsIssued: 1,
          previousStamps: 0,
          newStamps: 1,
          stampsThresholdSnapshot: stampsPerCard,
          membershipTierSnapshot: requestedTierCode,
          qualifyingThresholdSnapshotInr:
            tierConfig.minQualifyingPurchaseInr.toFixed(2),
          source: "REGISTRATION_APPROVAL",
          status: "completed",
          staffUserId: guard.context.user.id,
          staffNameSnapshot: creatorName,
          staffRoleSnapshot: creatorRole,
          purchaseAmountInr: existingBillRow
            ? existingBillRow.originalAmountInr
            : null,
          purchaseNote: existingBillRow?.itemDescription
            ? existingBillRow.itemDescription
            : `First Purchase · Bill ${displayBillNumber}`,
          invoiceNumber: displayBillNumber,
          rewardUnlockedTitleSnapshot: null,
          idempotencyKey: `reg-approval-badge:${profile.id}`,
          issuedAt: purchaseDate,
          expiryDate: badgeExpiryDateIso,
        })
        .onConflictDoNothing()
        .returning()

      // 6. Scenario A only: associate existing `store_bills` row without altering amounts/discounts/date
      let linkedBillRow: typeof storeBills.$inferSelect | null = null
      if (existingBillRow && firstBadge) {
        const [updatedBill] = await tx
          .update(storeBills)
          .set({
            customerId: profile.id,
            membershipId: membership.id,
            membershipCodeSnapshot: membership.membershipCode,
            customerNameSnapshot: profile.fullName,
            membershipTierSnapshot: requestedTierCode,
            badgeEarned: true,
            stampTransactionId: firstBadge.id,
          })
          .where(eq(storeBills.id, existingBillRow.id))
          .returning()
        linkedBillRow = updatedBill ?? existingBillRow
      }

      await tx.insert(notificationPreferences).values({
        customerId: profile.id,
      })

      // 7. Create welcome notification + backfill previously posted Instagram Reels & Posts
      const bizPreset =
        businessId === ATTACH_BUSINESS_ID
          ? BUSINESS_PRESETS.ATTACH
          : BUSINESS_PRESETS.MANHAR
      await tx
        .insert(customerNotifications)
        .values({
          businessId,
          customerId: profile.id,
          category: "loyalty_updates",
          categoryLabel: "Registration Approved",
          title: `Welcome to ${bizPreset.displayName}!`,
          preview: `Your membership (${membership.membershipCode}) is active and your 1st loyalty badge (Bill ${displayBillNumber}) has been credited!`,
          details: `Your ${bizPreset.displayName} membership (${membership.membershipCode}) is active and your 1st loyalty badge (${activeFirstBadgeCount}/${stampsPerCard}) has been linked to Bill ${displayBillNumber}.`,
          actionLabel: "Open Loyalty Card",
          actionHref: "/customer/card",
          isRead: false,
          dedupeKey: `reg-approved:${profile.id}`,
        })
        .onConflictDoNothing({ target: customerNotifications.dedupeKey })

      await instagramService.backfillPublishedUpdatesForCustomer(tx, {
        businessId,
        customerId: profile.id,
      })

      return {
        profile,
        membership,
        assignment,
        firstBadge,
        linkedBillRow,
      }
    })

    const dto = mapCustomerToDto({
      profile: created.profile,
      membership: created.membership,
      stamps: created.firstBadge ? [created.firstBadge] : [],
      vouchers: [],
      redemptions: [],
      bills: created.linkedBillRow ? [created.linkedBillRow] : [],
      tierConfig,
      tierAssignments: [created.assignment],
    })

    return NextResponse.json(
      {
        customer: {
          ...dto,
          businessId: created.profile.businessId,
          locationId: created.profile.locationId ?? null,
          locationCode: resolvedLocation?.code ?? null,
          locationName: resolvedLocation?.name ?? null,
          locationShortName: resolvedLocation?.shortName ?? null,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof DirectRegistrationError) {
      return NextResponse.json(
        {
          error: error.message,
          ...(error.field ? { field: error.field } : {}),
        },
        { status: error.status }
      )
    }
    // Map concurrent PostgreSQL unique constraint violations (23505) to clear 409 responses
    const pgCode =
      (error as { code?: string; cause?: { code?: string; constraint?: string } })?.code ??
      (error as { cause?: { code?: string; constraint?: string } })?.cause?.code
    const pgConstraint =
      (error as { constraint?: string; cause?: { constraint?: string } })?.constraint ??
      (error as { cause?: { constraint?: string } })?.cause?.constraint ??
      ""
    if (pgCode === "23505") {
      if (pgConstraint.includes("bill")) {
        return NextResponse.json(
          { field: "billNumber", error: "Bill number is already assigned." },
          { status: 409 }
        )
      }
      return NextResponse.json(
        { field: "phone", error: "Customer already exists." },
        { status: 409 }
      )
    }
    console.error("[POST /api/admin/customers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to register customer right now. Please try again." },
      { status: 500 }
    )
  }
}
