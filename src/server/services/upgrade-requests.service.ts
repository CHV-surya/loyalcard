import "server-only"

import crypto from "node:crypto"
import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  membershipUpgradeRequests,
  notificationPreferences,
  storeSettings,
} from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  BUSINESS_PRESETS,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import {
  buildMemberPrivilegesList,
  buildUpgradeWhatsAppUrl,
  calculateUpgradePricing,
  DEFAULT_MANHAR_DISCOUNT_PERCENT,
  DEFAULT_STORE_TIMEZONE,
  evaluateTargetUpgradeEligibility,
  evaluateUpgradeUnlockEligibility,
  getAvailableUpgradeTiers,
  isValidUpgradeTransition,
} from "@/lib/manhar-benefits"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierCodeToLabel,
} from "@/lib/membership-rules"
import { badgeExpiryService } from "@/server/services/badge-expiry.service"
import { ensureMembershipTierDefaults } from "@/server/services/membership.service"
import { getBirthdayBenefitAmountsMap } from "@/server/services/store-settings.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import { isCustomerNotificationsEnabled } from "@/server/services/notification-preferences.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import type { MembershipTierCode } from "@/types/membership"
import type { MembershipUpgradeRequestDto } from "@/types/upgrade"

function buildUpgradeRequestCode(): string {
  const year = new Date().getUTCFullYear()
  const num = crypto.randomInt(1000, 9999)
  const hex = crypto.randomBytes(1).toString("hex").toUpperCase()
  return `UPG-${year}-${num}${hex}`
}

function formatPaymentDateIst(date: Date): string {
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function getBusinessPresetById(businessId?: string | null) {
  return businessId === ATTACH_BUSINESS_ID
    ? BUSINESS_PRESETS.ATTACH
    : BUSINESS_PRESETS.MANHAR
}

function mapUpgradeRequestRow(
  row: typeof membershipUpgradeRequests.$inferSelect,
  adminWhatsappNumber: string
): MembershipUpgradeRequestDto {
  const business = getBusinessPresetById(row.businessId)
  const currentTier = normalizeTierCode(row.currentTier)
  const requestedTier = normalizeTierCode(row.requestedTier)
  const amountInr = Number(row.amountInr)
  const storedNewFee = Number(row.newMembershipFeeInr ?? 0)
  const storedExistingPaid = Number(row.existingFeePaidInr ?? 0)
  const newMembershipFeeInr =
    storedNewFee > 0
      ? storedNewFee
      : DEFAULT_MEMBERSHIP_TIER_CONFIGS[requestedTier].membershipFeeInr
  const existingFeePaidInr =
    storedNewFee > 0
      ? storedExistingPaid
      : Math.max(0, newMembershipFeeInr - amountInr)

  return {
    id: row.id,
    requestCode: row.requestCode,
    customerId: row.customerId,
    membershipId: row.membershipId,
    customerName: row.customerNameSnapshot,
    membershipCode: row.membershipCodeSnapshot,
    customerPhone: row.customerPhoneSnapshot,
    currentTier,
    currentTierLabel: tierCodeToLabel(currentTier),
    requestedTier,
    requestedTierLabel: tierCodeToLabel(requestedTier),
    newMembershipFeeInr,
    existingFeePaidInr,
    amountInr,
    status: row.status as "pending" | "approved" | "rejected",
    paymentMethod: row.paymentMethod,
    customerNote: row.customerNote ?? undefined,
    reviewedByName: row.reviewedByNameSnapshot ?? undefined,
    reviewNote: row.reviewNote ?? undefined,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
    whatsappUrl: buildUpgradeWhatsAppUrl({
      adminWhatsappNumber,
      customerName: row.customerNameSnapshot,
      membershipId: row.membershipCodeSnapshot,
      currentTier,
      requestedTier,
      amountInr,
      newMembershipFeeInr,
      existingFeePaidInr,
      paymentDateFormatted: formatPaymentDateIst(row.createdAt),
      requestCode: row.requestCode,
      businessName: business.name,
    }),
  }
}

export class UpgradeRequestError extends Error {
  constructor(
    public readonly code:
      | "CUSTOMER_NOT_FOUND"
      | "MEMBERSHIP_INACTIVE"
      | "INSUFFICIENT_BADGES_FOR_UPGRADE"
      | "INVALID_UPGRADE_TIER"
      | "DUPLICATE_PENDING_REQUEST"
      | "REQUEST_NOT_FOUND"
      | "ALREADY_REVIEWED",
    message: string
  ) {
    super(message)
  }
}

export const upgradeRequestsService = {
  async getCustomerUpgradeContext(customerId: string) {
    const db = getDb()
    const profile = await db.query.customerProfiles.findFirst({
      where: eq(customerProfiles.id, customerId),
    })

    if (!profile || profile.isArchived) {
      throw new UpgradeRequestError(
        "CUSTOMER_NOT_FOUND",
        "Active customer membership not found."
      )
    }

    const [membershipRows, tierMap, settingsRows, requestRows] =
      await Promise.all([
        db
          .select()
          .from(loyaltyMemberships)
          .where(eq(loyaltyMemberships.customerId, customerId))
          .limit(1),
        ensureMembershipTierDefaults(db, profile.businessId),
        db
          .select()
          .from(storeSettings)
          .where(eq(storeSettings.businessId, profile.businessId))
          .limit(1),
        db
          .select()
          .from(membershipUpgradeRequests)
          .where(eq(membershipUpgradeRequests.customerId, customerId))
          .orderBy(desc(membershipUpgradeRequests.createdAt))
          .limit(30),
      ])

    if (!membershipRows[0]) {
      throw new UpgradeRequestError(
        "CUSTOMER_NOT_FOUND",
        "Active customer membership not found."
      )
    }

    // Automatically evaluate 6-month inactivity before returning upgrade options
    const activitySync =
      await membershipInactivityService.evaluateAndSyncForCustomer({
        customerId,
        dbOrTx: db,
      })

    const membership = membershipRows[0]
    const settings = settingsRows[0]
    const currentTier = normalizeTierCode(membership.tier)
    const membershipStatus = activitySync?.membershipStatus ?? membership.status
    const isMembershipActive = membershipStatus === "active"
    const manharDiscountPercent = settings
      ? Number(settings.manharDiscountPercent)
      : DEFAULT_MANHAR_DISCOUNT_PERCENT
    const storeTimezone = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE
    const adminWhatsappNumber =
      settings?.adminWhatsappNumber || settings?.supportPhone || "+918041289400"
    const phonepeQrImageUrl = settings?.phonepeQrImageUrl ?? null

    // Authoritative server-side active (non-expired) qualifying regular badge progress
    const activeQualifyingBadges =
      await badgeExpiryService.computeActiveQualifyingRegularBadgesForUpgrade({
        customerId,
        membership: {
          id: membership.id,
          currentStamps: membership.currentStamps,
          stampsPerCard: membership.stampsPerCard,
          currentCycleNumber: membership.currentCycleNumber,
        },
        timeZone: storeTimezone,
        dbOrTx: db,
      })

    const tierConfigs = Array.from(tierMap.values())
    const currentConfig =
      tierMap.get(currentTier) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[currentTier]
    const existingFeePaidInr =
      membership.membershipFeeInr !== null &&
      membership.membershipFeeInr !== undefined
        ? Number(membership.membershipFeeInr)
        : currentConfig.membershipFeeInr

    const allPrivileges = buildMemberPrivilegesList(
      tierConfigs,
      manharDiscountPercent,
      getBirthdayBenefitAmountsMap(settings ?? {})
    )
    const upgradeEligibility = evaluateUpgradeUnlockEligibility({
      currentTier,
      activeQualifyingBadges,
      isMembershipActive,
    })
    // Keep Gold & Platinum upgrade options VISIBLE for active Silver members
    // (enforce 5 / 7 badge thresholds on selection & payment submission).
    const availableUpgradeCodes = isMembershipActive
      ? getAvailableUpgradeTiers(currentTier)
      : []
    const availableUpgrades = allPrivileges
      .filter((p) => availableUpgradeCodes.includes(p.tierCode))
      .map((plan) => {
        const pricing = calculateUpgradePricing({
          currentTier,
          requestedTier: plan.tierCode,
          existingFeePaidInr,
          newMembershipFeeInr: plan.membershipFeeInr,
        })
        const tierEligibility = evaluateTargetUpgradeEligibility({
          currentTier,
          requestedTier: plan.tierCode,
          activeQualifyingBadges,
          isMembershipActive,
        })
        return {
          ...plan,
          existingFeePaidInr: pricing.existingFeePaidInr,
          existingPaymentAdjustmentInr: pricing.existingPaymentAdjustmentInr,
          upgradePayableInr: pricing.finalUpgradeAmountPayableInr,
          requiredBadges: tierEligibility.requiredBadges,
          remainingBadges: tierEligibility.remainingBadges,
          isEligible: tierEligibility.isEligible,
          ineligibilityMessage: tierEligibility.ineligibilityMessage,
        }
      })

    return {
      customerName: profile.fullName,
      membershipCode: membership.membershipCode,
      currentTier,
      currentTierLabel: tierCodeToLabel(currentTier),
      membershipStatus,
      isMembershipActive,
      inactivityReason: activitySync?.evaluation.reason ?? null,
      existingFeePaidInr,
      manharDiscountPercent,
      phonepeQrImageUrl,
      adminWhatsappNumber,
      activeQualifyingBadges: upgradeEligibility.activeQualifyingBadges,
      badgesPerCard: membership.stampsPerCard || currentConfig.badgesRequired || 8,
      upgradeMinBadgesRequired: upgradeEligibility.requiredBadges,
      remainingBadgesForUpgrade: upgradeEligibility.remainingBadgesToUnlock,
      isUpgradeUnlocked: upgradeEligibility.isUpgradeUnlocked,
      upgradeEligibility,
      allPrivileges,
      availableUpgrades,
      requests: requestRows.map((r) =>
        mapUpgradeRequestRow(r, adminWhatsappNumber)
      ),
    }
  },

  async createUpgradeRequest(params: {
    customerId: string
    requestedTier: MembershipTierCode
    customerNote?: string
  }): Promise<MembershipUpgradeRequestDto> {
    const db = getDb()

    return db.transaction(async (tx) => {
      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, params.customerId))
        .for("update")

      if (!membership) {
        throw new UpgradeRequestError(
          "CUSTOMER_NOT_FOUND",
          "Customer membership not found."
        )
      }

      const [customer] = await tx
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, params.customerId))
        .limit(1)

      if (!customer || customer.isArchived) {
        throw new UpgradeRequestError(
          "CUSTOMER_NOT_FOUND",
          "Customer account is not active."
        )
      }

      const business = getBusinessPresetById(customer.businessId)

      const activitySync =
        await membershipInactivityService.evaluateAndSyncForCustomer({
          customerId: customer.id,
          dbOrTx: tx,
        })

      if (activitySync && !activitySync.isMembershipActive) {
        throw new UpgradeRequestError(
          "MEMBERSHIP_INACTIVE",
          `Your membership is currently inactive due to more than 6 months without qualifying activity. Please contact ${business.name} Store Admin for reactivation assistance.`
        )
      }

      const currentTier = normalizeTierCode(membership.tier)
      const requestedTier = normalizeTierCode(params.requestedTier)

      if (!isValidUpgradeTransition(currentTier, requestedTier)) {
        throw new UpgradeRequestError(
          "INVALID_UPGRADE_TIER",
          `Cannot upgrade from ${tierCodeToLabel(currentTier)} to ${tierCodeToLabel(requestedTier)}. Only upgrades to a higher membership tier are permitted.`
        )
      }

      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.businessId, customer.businessId))
        .limit(1)
      const storeTimezone = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE

      // Revalidate authoritative server-side badge eligibility inside transaction
      // before accepting the payment request (ignores any client-submitted badge count).
      const activeQualifyingBadges =
        await badgeExpiryService.computeActiveQualifyingRegularBadgesForUpgrade({
          customerId: customer.id,
          membership: {
            id: membership.id,
            currentStamps: membership.currentStamps,
            stampsPerCard: membership.stampsPerCard,
            currentCycleNumber: membership.currentCycleNumber,
          },
          timeZone: storeTimezone,
          dbOrTx: tx,
        })

      const targetEligibility = evaluateTargetUpgradeEligibility({
        currentTier,
        requestedTier,
        activeQualifyingBadges,
        isMembershipActive: true,
      })

      if (!targetEligibility.isEligible) {
        throw new UpgradeRequestError(
          "INSUFFICIENT_BADGES_FOR_UPGRADE",
          targetEligibility.ineligibilityMessage ??
            `You need to complete ${targetEligibility.requiredBadges} badges to upgrade to ${tierCodeToLabel(requestedTier)}.`
        )
      }

      // Check duplicate pending request for this customer (any pending request for same or higher plan)
      const existingPending = await tx
        .select()
        .from(membershipUpgradeRequests)
        .where(
          and(
            eq(membershipUpgradeRequests.customerId, customer.id),
            eq(membershipUpgradeRequests.status, "pending")
          )
        )
        .limit(1)

      if (existingPending.length > 0) {
        throw new UpgradeRequestError(
          "DUPLICATE_PENDING_REQUEST",
          `You already have a pending upgrade request (${existingPending[0].requestCode} for ${tierCodeToLabel(existingPending[0].requestedTier)}). Please wait for ${business.name} Admin verification.`
        )
      }

      const tierMap = await ensureMembershipTierDefaults(tx, customer.businessId)
      const currentConfig =
        tierMap.get(currentTier) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[currentTier]
      const targetConfig =
        tierMap.get(requestedTier) ??
        DEFAULT_MEMBERSHIP_TIER_CONFIGS[requestedTier]

      // Authoritative server-side upgrade difference:
      // Upgrade Amount = New Membership Fee - Actual Recorded Existing Fee Paid
      const existingFeePaidInr =
        membership.membershipFeeInr !== null &&
        membership.membershipFeeInr !== undefined
          ? Number(membership.membershipFeeInr)
          : currentConfig.membershipFeeInr

      const pricing = calculateUpgradePricing({
        currentTier,
        requestedTier,
        existingFeePaidInr,
        newMembershipFeeInr: targetConfig.membershipFeeInr,
      })

      if (pricing.finalUpgradeAmountPayableInr <= 0) {
        throw new UpgradeRequestError(
          "INVALID_UPGRADE_TIER",
          `Recorded membership fee paid (₹${pricing.existingFeePaidInr}) already covers ${targetConfig.displayName} (₹${pricing.newMembershipFeeInr}). Please contact ${business.name} Store Admin.`
        )
      }

      const adminWhatsappNumber =
        settings?.adminWhatsappNumber || settings?.supportPhone || "+918041289400"

      const [created] = await tx
        .insert(membershipUpgradeRequests)
        .values({
          businessId: customer.businessId,
          locationId: customer.locationId,
          requestCode: buildUpgradeRequestCode(),
          customerId: customer.id,
          membershipId: membership.id,
          customerNameSnapshot: customer.fullName,
          membershipCodeSnapshot: membership.membershipCode,
          customerPhoneSnapshot: customer.phone,
          currentTier,
          requestedTier,
          newMembershipFeeInr: pricing.newMembershipFeeInr.toFixed(2),
          existingFeePaidInr: pricing.existingFeePaidInr.toFixed(2),
          amountInr: pricing.finalUpgradeAmountPayableInr.toFixed(2),
          status: "pending",
          paymentMethod: "phonepe_upi_qr",
          customerNote: params.customerNote?.trim() || null,
        })
        .returning()

      return mapUpgradeRequestRow(created, adminWhatsappNumber)
    })
  },

  async listAdminUpgradeRequests(scope?: {
    businessId?: string
    locationId?: string | null
  }) {
    const db = getDb()
    const businessId = scope?.businessId || MANHAR_BUSINESS_ID
    const locationId = scope?.locationId || null
    const [rows, settingsRows] = await Promise.all([
      db
        .select()
        .from(membershipUpgradeRequests)
        .where(
          and(
            eq(membershipUpgradeRequests.businessId, businessId),
            locationId
              ? eq(membershipUpgradeRequests.locationId, locationId)
              : undefined
          )
        )
        .orderBy(desc(membershipUpgradeRequests.createdAt))
        .limit(200),
      db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.businessId, businessId))
        .limit(1),
    ])

    const adminWhatsappNumber =
      settingsRows[0]?.adminWhatsappNumber ||
      settingsRows[0]?.supportPhone ||
      "+918041289400"

    const requests = rows.map((r) =>
      mapUpgradeRequestRow(r, adminWhatsappNumber)
    )
    const pendingCount = requests.filter((r) => r.status === "pending").length

    return { requests, pendingCount }
  },

  async reviewUpgradeRequestAtomic(params: {
    businessId?: string
    requestId: string
    decision: "approve" | "reject"
    adminUserId: string
    adminName: string
    reviewNote?: string
  }): Promise<MembershipUpgradeRequestDto> {
    const db = getDb()
    const createdNotificationIds: string[] = []

    const resultDto = await db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(membershipUpgradeRequests)
        .where(
          params.businessId
            ? and(
                eq(membershipUpgradeRequests.id, params.requestId),
                eq(membershipUpgradeRequests.businessId, params.businessId)
              )
            : eq(membershipUpgradeRequests.id, params.requestId)
        )
        .for("update")

      if (!reqRow) {
        throw new UpgradeRequestError(
          "REQUEST_NOT_FOUND",
          "Membership upgrade request not found."
        )
      }

      if (reqRow.status !== "pending") {
        throw new UpgradeRequestError(
          "ALREADY_REVIEWED",
          `Upgrade request ${reqRow.requestCode} was already ${reqRow.status} by ${reqRow.reviewedByNameSnapshot || "Admin"} and cannot be processed twice.`
        )
      }

      const business = getBusinessPresetById(reqRow.businessId)
      const [settings] = await tx
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.businessId, reqRow.businessId))
        .limit(1)
      const adminWhatsappNumber =
        settings?.adminWhatsappNumber || settings?.supportPhone || "+918041289400"

      const now = new Date()
      const requestedTier = normalizeTierCode(reqRow.requestedTier)
      const requestedLabel = tierCodeToLabel(requestedTier)

      const [prefs] = await tx
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, reqRow.customerId))
        .limit(1)
      const allowNotif = isCustomerNotificationsEnabled(prefs)

      if (params.decision === "approve") {
        const [membership] = await tx
          .select()
          .from(loyaltyMemberships)
          .where(eq(loyaltyMemberships.id, reqRow.membershipId))
          .for("update")

        if (!membership) {
          throw new UpgradeRequestError(
            "CUSTOMER_NOT_FOUND",
            "Customer loyalty membership not found."
          )
        }

        const currentTier = normalizeTierCode(membership.tier)
        if (!isValidUpgradeTransition(currentTier, requestedTier)) {
          throw new UpgradeRequestError(
            "INVALID_UPGRADE_TIER",
            `Customer is already on ${tierCodeToLabel(currentTier)} and cannot be downgraded or re-upgraded to ${requestedLabel}.`
          )
        }

        const tierMap = await ensureMembershipTierDefaults(tx, reqRow.businessId)
        const targetConfig =
          tierMap.get(requestedTier) ??
          DEFAULT_MEMBERSHIP_TIER_CONFIGS[requestedTier]

        await tx
          .update(loyaltyMemberships)
          .set({
            tier: requestedTier,
            membershipFeeInr: targetConfig.membershipFeeInr.toFixed(2),
            stampsPerCard: targetConfig.badgesRequired,
            tierAssignedAt: now,
            lastQualifyingActivityAt: now,
            tierAssignedByUserId: params.adminUserId,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.id, membership.id))

        await tx.insert(membershipTierAssignments).values({
          customerId: reqRow.customerId,
          membershipId: membership.id,
          previousTier: currentTier,
          newTier: requestedTier,
          membershipFeeSnapshotInr: targetConfig.membershipFeeInr.toFixed(2),
          minQualifyingPurchaseSnapshotInr:
            targetConfig.minQualifyingPurchaseInr.toFixed(2),
          assignedByUserId: params.adminUserId,
          assignedByNameSnapshot: params.adminName,
          notes:
            params.reviewNote?.trim() ||
            `Approved PhonePe UPI upgrade request ${reqRow.requestCode} (₹${Number(reqRow.amountInr).toLocaleString("en-IN")})`,
          assignedAt: now,
        })

        const [updatedReq] = await tx
          .update(membershipUpgradeRequests)
          .set({
            status: "approved",
            reviewedByUserId: params.adminUserId,
            reviewedByNameSnapshot: params.adminName,
            reviewNote: params.reviewNote?.trim() || null,
            reviewedAt: now,
            updatedAt: now,
          })
          .where(eq(membershipUpgradeRequests.id, reqRow.id))
          .returning()

        if (allowNotif) {
          const inserted = await tx
            .insert(customerNotifications)
            .values({
              businessId: reqRow.businessId,
              customerId: reqRow.customerId,
              category: "loyalty_updates",
              categoryLabel: "Membership Upgraded",
              title: `Welcome to ${requestedLabel} Membership!`,
              preview: `Your upgrade request ${reqRow.requestCode} was verified and approved. Your ${requestedLabel} privileges are now active.`,
              details: `${business.displayName} Admin verified your ₹${Number(reqRow.amountInr).toLocaleString("en-IN")} payment (${reqRow.requestCode}) and upgraded your membership from ${tierCodeToLabel(currentTier)} to ${requestedLabel}. Open your loyalty card to view your updated benefits.`,
              actionLabel: "Open Loyalty Card",
              actionHref: "/customer/card",
              isRead: false,
              dedupeKey: `upgrade-approved:${reqRow.id}`,
            })
            .onConflictDoNothing({ target: customerNotifications.dedupeKey })
            .returning({ id: customerNotifications.id })
          if (inserted[0]?.id) {
            createdNotificationIds.push(inserted[0].id)
          }
        }

        return mapUpgradeRequestRow(updatedReq, adminWhatsappNumber)
      }

      // Reject flow — customer's tier remains strictly unchanged
      const [rejectedReq] = await tx
        .update(membershipUpgradeRequests)
        .set({
          status: "rejected",
          reviewedByUserId: params.adminUserId,
          reviewedByNameSnapshot: params.adminName,
          reviewNote: params.reviewNote?.trim() || null,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(membershipUpgradeRequests.id, reqRow.id))
        .returning()

      if (allowNotif) {
        const reason = params.reviewNote?.trim()
          ? ` Note: ${params.reviewNote.trim()}`
          : ""
        const inserted = await tx
          .insert(customerNotifications)
          .values({
            businessId: reqRow.businessId,
            customerId: reqRow.customerId,
            category: "loyalty_updates",
            categoryLabel: "Upgrade Update",
            title: `Upgrade Request ${reqRow.requestCode} Not Approved`,
            preview: `Your ${requestedLabel} upgrade request could not be verified.${reason}`,
            details: `Your payment verification for ${requestedLabel} membership (${reqRow.requestCode}) was not approved by ${business.displayName} Admin.${reason} Please contact our store WhatsApp support or retry from the Payment tab.`,
            actionLabel: "Open Payment Tab",
            actionHref: "/customer/payment",
            isRead: false,
            dedupeKey: `upgrade-rejected:${reqRow.id}`,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
          .returning({ id: customerNotifications.id })
        if (inserted[0]?.id) {
          createdNotificationIds.push(inserted[0].id)
        }
      }

      return mapUpgradeRequestRow(rejectedReq, adminWhatsappNumber)
    })

    if (createdNotificationIds.length > 0) {
      await pushNotificationService.dispatchForNotificationIds(
        createdNotificationIds
      )
    }

    return resultDto
  },
}
