import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  birthdayBenefitRedemptions,
  loyaltyMemberships,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  evaluateBirthdayBenefitWindow,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import { parseVastraQrPayload } from "@/lib/qr-utils"
import { mapCustomerToDto, mapEligibleVoucherSummary } from "@/server/mappers"
import { membershipService } from "@/server/services/membership.service"
import { badgeExpiryService } from "@/server/services/badge-expiry.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import {
  getBirthdayBenefitAmountsMap,
  storeSettingsService,
} from "@/server/services/store-settings.service"

const validateQrSchema = z.object({
  payload: z.string().trim().min(1, "Enter or scan a MANHAR membership ID"),
  mode: z.enum(["qr", "manual"]).default("qr"),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff"],
    request.headers
  )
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
    const isOverall = guard.context.isOverallOverview
    const businessId = guard.context.business.id
    const membership = await db.query.loyaltyMemberships.findFirst({
      where: isOverall
        ? eq(loyaltyMemberships.membershipCode, membershipCode)
        : and(
            eq(loyaltyMemberships.membershipCode, membershipCode),
            eq(loyaltyMemberships.businessId, businessId)
          ),
      with: { customer: { with: { location: true } } },
    })

    if (
      !membership?.customer ||
      membership.customer.isArchived ||
      (!isOverall && membership.customer.businessId !== businessId)
    ) {
      return NextResponse.json(
        {
          error: `No active ${isOverall ? "loyalty" : guard.context.business.displayName} member found for "${membershipCode}".`,
        },
        { status: 404 }
      )
    }

    const effectiveBizId = membership.customer.businessId

    // Automatically evaluate 6-month inactivity before returning counter billing details
    const activitySync =
      await membershipInactivityService.evaluateAndSyncForCustomer({
        customerId: membership.customer.id,
        dbOrTx: db,
      })
    const membershipStatus = activitySync?.membershipStatus ?? membership.status
    const isMembershipActive = membershipStatus === "active"
    const syncedMembership = {
      ...membership,
      status: membershipStatus,
      inactivatedAt: activitySync?.inactivatedAt ?? membership.inactivatedAt,
      lastQualifyingActivityAt:
        activitySync?.lastQualifyingActivityAt ??
        membership.lastQualifyingActivityAt,
    }
    const syncedProfile = {
      ...membership.customer,
      status: isMembershipActive ? membership.customer.status : ("inactive" as const),
    }

    const [
      tierConfig,
      stamps,
      vouchers,
      redemptions,
      bills,
      settings,
      bdayRedemptions,
    ] = await Promise.all([
      membershipService.getTierConfig(membership.tier, db, effectiveBizId),
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, membership.customer.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, membership.customer.id))
        .orderBy(desc(rewardVouchers.createdAt)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, membership.customer.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      db
        .select()
        .from(storeBills)
        .where(eq(storeBills.customerId, membership.customer.id))
        .orderBy(desc(storeBills.billedAt))
        .limit(50),
      storeSettingsService.getStoreSettings(db, businessId),
      db
        .select({ birthdayYear: birthdayBenefitRedemptions.birthdayYear })
        .from(birthdayBenefitRedemptions)
        .where(eq(birthdayBenefitRedemptions.customerId, membership.customer.id)),
    ])

    const manharDiscountPercent = settings.manharDiscountPercent
    const storeTimezone = settings.storeTimezone
    const birthdayBenefitMode: BirthdayBenefitMode =
      settings.birthdayBenefitMode === "discount"
        ? "discount"
        : "capped_credit"

    const rawBirthdayBenefit = evaluateBirthdayBenefitWindow({
      birthdayIso: membership.customer.birthday,
      tier: membership.tier,
      timeZone: storeTimezone,
      benefitMode: birthdayBenefitMode,
      birthdayBenefitAmounts: getBirthdayBenefitAmountsMap(settings),
      redeemedYears: bdayRedemptions.map((r) => r.birthdayYear),
    })
    const birthdayBenefit = isMembershipActive
      ? rawBirthdayBenefit
      : {
          ...rawBirthdayBenefit,
          isEligibleNow: false,
          statusMessage:
            "Membership is inactive (6+ months without qualifying activity). Active birthday benefits are disabled.",
        }

    const todayIso = new Date().toISOString().slice(0, 10)
    const eligibleVouchers = isMembershipActive
      ? vouchers
          .filter((v) => v.status === "eligible" && v.expiryDate >= todayIso)
          .map(mapEligibleVoucherSummary)
      : []

    const stampsPerCard = settings.stampsPerCard
    syncedMembership.stampsPerCard = stampsPerCard
    const badgeSync =
      await badgeExpiryService.computeAndSyncActiveStampsForCustomer({
        customerId: membership.customer.id,
        membership: {
          id: syncedMembership.id,
          currentStamps: syncedMembership.currentStamps,
          stampsPerCard,
          currentCycleNumber: syncedMembership.currentCycleNumber,
        },
        timeZone: storeTimezone,
        dbOrTx: db,
      })
    syncedMembership.currentStamps = badgeSync.activeStamps

    const isEligibleForNinthReward =
      isMembershipActive && badgeSync.activeStamps >= stampsPerCard

    const latestStamp = stamps.find((s) => s.status !== "rejected")
    const secondsSinceLastStamp = latestStamp
      ? Math.max(
          0,
          Math.floor((Date.now() - new Date(latestStamp.issuedAt).getTime()) / 1000)
        )
      : null

    return NextResponse.json(
      {
        customer: mapCustomerToDto({
          profile: syncedProfile,
          membership: syncedMembership,
          stamps,
          vouchers,
          redemptions,
          bills,
          tierConfig,
        }),
        tierConfig,
        storeSettings: {
          storeTitle: settings.storeTitle,
          stampsPerPurchase: settings.stampsPerPurchase,
          stampsPerCard: settings.stampsPerCard,
          completionRewardTitle: settings.completionRewardTitle,
          duplicateStampCooldownSeconds: settings.duplicateStampCooldownSeconds,
        },
        isMembershipActive,
        membershipStatus,
        inactivityReason: !isMembershipActive
          ? activitySync?.evaluation.reason ?? null
          : null,
        isEligibleForNinthReward,
        manharDiscountPercent,
        birthdayBenefit,
        eligibleVouchers,
        secondsSinceLastStamp,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[POST /api/admin/stamps/validate] Failed:", error)
    return NextResponse.json(
      { error: "Unable to verify membership QR code." },
      { status: 500 }
    )
  }
}
