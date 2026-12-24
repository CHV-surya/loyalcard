import "server-only"

import { and, desc, eq, ne, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  businessLocations,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  notificationPreferences,
  stampTransactions,
  storeBills,
} from "@/db/schema"
import {
  ATTACH_BUSINESS_ID,
  BUSINESS_PRESETS,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import {
  computeBadgeExpiryDateIso,
  evaluateBadgeExpiry,
  toStoreCalendarDateIso,
} from "@/lib/badge-expiry"
import { DEFAULT_MEMBERSHIP_TIER_CONFIGS } from "@/lib/membership-rules"
import { generateNextMembershipCode } from "@/lib/server-auth-helpers"
import { toTimeLabel } from "@/server/mappers"
import { buildTransactionCode } from "@/server/services/loyalty-transaction.service"
import { ensureMembershipTierDefaults } from "@/server/services/membership.service"
import { instagramService } from "@/server/services/instagram.service"
import { isCustomerNotificationsEnabled } from "@/server/services/notification-preferences.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import { storeSettingsService } from "@/server/services/store-settings.service"
import type {
  AdminRegistrationsPayload,
  CustomerRegistrationRequestDto,
  FirstPurchaseBillPreviewDto,
  RegistrationApprovalStatus,
} from "@/types/registration"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx =
  | DbInstance
  | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

export type RegistrationApprovalErrorCode =
  | "CUSTOMER_NOT_FOUND"
  | "ALREADY_REVIEWED"
  | "MISSING_MEMBERSHIP"
  | "INVALID_BILL_NUMBER"
  | "BILL_NOT_FOUND"
  | "BILL_ALREADY_LINKED"
  | "BILL_NOT_ELIGIBLE"

export class RegistrationApprovalError extends Error {
  constructor(
    public readonly code: RegistrationApprovalErrorCode,
    message: string
  ) {
    super(message)
    this.name = "RegistrationApprovalError"
  }
}

function mapBillToFirstPurchasePreview(
  bill: typeof storeBills.$inferSelect,
  timeZone: string
): FirstPurchaseBillPreviewDto {
  const originalAmount = Number(bill.originalAmountInr)
  const storedRegular = Number(bill.regularItemsAmountInr ?? 0)
  const storedOffer = Number(bill.offerItemsAmountInr ?? 0)
  const hasCategoryBreakdown = storedRegular > 0 || storedOffer > 0
  const billedAt = new Date(bill.billedAt)

  return {
    billId: bill.id,
    billCode: bill.billCode,
    manualBillNumber: bill.manualBillNumber ?? null,
    displayBillNumber: bill.manualBillNumber || bill.billCode,
    purchaseDate: toStoreCalendarDateIso(billedAt, timeZone),
    purchaseTime: toTimeLabel(billedAt),
    billedAtIso: billedAt.toISOString(),
    regularItemsAmountInr: hasCategoryBreakdown
      ? storedRegular
      : originalAmount,
    offerItemsAmountInr: hasCategoryBreakdown ? storedOffer : 0,
    manharOfferDiscountInr: Number(bill.manharOfferDiscountInr ?? 0),
    offerItemDiscountInr: Number(bill.offerItemDiscountInr ?? 0),
    membershipDiscountInr: Number(bill.manharMemberDiscountInr ?? 0),
    totalBillInr: originalAmount,
    totalSavedInr: Number(bill.discountAmountInr ?? 0),
    finalPayableAmountInr: Number(bill.finalPayableAmountInr),
    itemDescription: bill.itemDescription ?? null,
    staffName: bill.staffNameSnapshot,
  }
}

function mapProfileToDto(
  row: typeof customerProfiles.$inferSelect,
  membership?: typeof loyaltyMemberships.$inferSelect | null,
  linkedBill?: typeof storeBills.$inferSelect | null
): CustomerRegistrationRequestDto {
  return {
    id: row.id,
    userId: row.userId ?? null,
    fullName: row.fullName,
    phone: row.phone,
    phoneNormalized: row.phoneNormalized,
    birthday: String(row.birthday),
    approvalStatus: row.approvalStatus as RegistrationApprovalStatus,
    customerStatus: row.status,
    registrationDate: String(row.registrationDate),
    registrationRequestedAt:
      row.registrationRequestedAt?.toISOString() ?? row.createdAt.toISOString(),
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    approvedByName: row.approvedByNameSnapshot ?? null,
    rejectedAt: row.rejectedAt ? row.rejectedAt.toISOString() : null,
    rejectedByName: row.rejectedByNameSnapshot ?? null,
    rejectionReason: row.rejectionReason ?? null,
    firstPurchaseBillId: row.firstPurchaseBillId ?? null,
    firstPurchaseBillNumber:
      row.firstPurchaseBillNumber ??
      (linkedBill ? linkedBill.manualBillNumber || linkedBill.billCode : null),
    membershipCode: membership?.membershipCode ?? null,
    membershipTier: membership?.tier ?? null,
    currentStamps: membership?.currentStamps ?? 0,
  }
}

export const registrationApprovalService = {
  async getPendingRegistrationCount(scope?: {
    businessId?: string
    locationId?: string | null
  }): Promise<number> {
    const db = getDb()
    const businessId = scope?.businessId || MANHAR_BUSINESS_ID
    const locationId = scope?.locationId || null
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.businessId, businessId),
          locationId ? eq(customerProfiles.locationId, locationId) : undefined,
          eq(customerProfiles.approvalStatus, "PENDING_APPROVAL"),
          eq(customerProfiles.isArchived, false)
        )
      )
    return Number(row?.count ?? 0)
  },

  async listAdminRegistrations(scope?: {
    businessId?: string
    locationId?: string | null
  }): Promise<AdminRegistrationsPayload> {
    const db = getDb()
    const businessId = scope?.businessId || MANHAR_BUSINESS_ID
    const locationId = scope?.locationId || null
    const scopeFilter = and(
      eq(customerProfiles.businessId, businessId),
      locationId ? eq(customerProfiles.locationId, locationId) : undefined,
      eq(customerProfiles.isArchived, false)
    )

    const [pendingRows, reviewedRows, counts] = await Promise.all([
      db
        .select({
          customer: customerProfiles,
          membership: loyaltyMemberships,
          linkedBill: storeBills,
          location: businessLocations,
        })
        .from(customerProfiles)
        .leftJoin(
          loyaltyMemberships,
          eq(loyaltyMemberships.customerId, customerProfiles.id)
        )
        .leftJoin(
          storeBills,
          eq(storeBills.id, customerProfiles.firstPurchaseBillId)
        )
        .leftJoin(
          businessLocations,
          eq(businessLocations.id, customerProfiles.locationId)
        )
        .where(
          and(
            scopeFilter,
            eq(customerProfiles.approvalStatus, "PENDING_APPROVAL")
          )
        )
        .orderBy(desc(customerProfiles.registrationRequestedAt)),
      db
        .select({
          customer: customerProfiles,
          membership: loyaltyMemberships,
          linkedBill: storeBills,
          location: businessLocations,
        })
        .from(customerProfiles)
        .leftJoin(
          loyaltyMemberships,
          eq(loyaltyMemberships.customerId, customerProfiles.id)
        )
        .leftJoin(
          storeBills,
          eq(storeBills.id, customerProfiles.firstPurchaseBillId)
        )
        .leftJoin(
          businessLocations,
          eq(businessLocations.id, customerProfiles.locationId)
        )
        .where(
          and(
            scopeFilter,
            ne(customerProfiles.approvalStatus, "PENDING_APPROVAL")
          )
        )
        .orderBy(
          desc(
            sql`COALESCE(${customerProfiles.approvedAt}, ${customerProfiles.rejectedAt}, ${customerProfiles.createdAt})`
          )
        )
        .limit(40),
      db
        .select({
          approvalStatus: customerProfiles.approvalStatus,
          count: sql<number>`count(*)::int`,
        })
        .from(customerProfiles)
        .where(scopeFilter)
        .groupBy(customerProfiles.approvalStatus),
    ])

    let pendingCount = 0
    let approvedCount = 0
    let rejectedCount = 0
    for (const c of counts) {
      if (c.approvalStatus === "PENDING_APPROVAL") {
        pendingCount = Number(c.count ?? 0)
      } else if (c.approvalStatus === "APPROVED") {
        approvedCount = Number(c.count ?? 0)
      } else if (c.approvalStatus === "REJECTED") {
        rejectedCount = Number(c.count ?? 0)
      }
    }

    const requests = [...pendingRows, ...reviewedRows].map((row) => ({
      ...mapProfileToDto(row.customer, row.membership, row.linkedBill),
      locationId: row.customer.locationId ?? null,
      locationShortName: row.location?.shortName ?? null,
    }))

    return {
      pendingCount,
      approvedCount,
      rejectedCount,
      requests,
    }
  },

  /**
   * Validates an existing bill number in `store_bills` for first-purchase
   * association during Admin registration approval.
   *
   * Reuses the existing `manual_bill_number_normalized` / `bill_code` lookup.
   * Never accepts arbitrary bill numbers that do not exist in `store_bills`.
   */
  async validateFirstPurchaseBill(params: {
    billNumber: string
    customerId?: string
    dbOrTx?: DbOrTx
    lockRow?: boolean
  }): Promise<{
    billRow: typeof storeBills.$inferSelect
    preview: FirstPurchaseBillPreviewDto
  }> {
    const trimmed = (params.billNumber || "").trim()
    if (!trimmed || trimmed.length > 64) {
      throw new RegistrationApprovalError(
        "INVALID_BILL_NUMBER",
        "Please enter a valid bill number."
      )
    }

    const normalized = trimmed.toUpperCase()
    const db = params.dbOrTx ?? getDb()

    const queryByManual = db
      .select()
      .from(storeBills)
      .where(eq(storeBills.manualBillNumberNormalized, normalized))
      .limit(1)

    let [bill] = params.lockRow
      ? await queryByManual.for("update")
      : await queryByManual

    if (!bill) {
      const queryByCode = db
        .select()
        .from(storeBills)
        .where(eq(storeBills.billCode, normalized))
        .limit(1)
      ;[bill] = params.lockRow
        ? await queryByCode.for("update")
        : await queryByCode
    }

    if (!bill) {
      throw new RegistrationApprovalError(
        "BILL_NOT_FOUND",
        "Bill number not found."
      )
    }

    // Check if bill is already assigned to another customer
    if (bill.customerId && bill.customerId !== params.customerId) {
      throw new RegistrationApprovalError(
        "BILL_ALREADY_LINKED",
        "This bill is already linked to another customer."
      )
    }

    // Check if another customer profile already references this bill as their first purchase
    const [existingLinkedCustomer] = await db
      .select({ id: customerProfiles.id })
      .from(customerProfiles)
      .where(eq(customerProfiles.firstPurchaseBillId, bill.id))
      .limit(1)

    if (
      existingLinkedCustomer &&
      existingLinkedCustomer.id !== params.customerId
    ) {
      throw new RegistrationApprovalError(
        "BILL_ALREADY_LINKED",
        "This bill is already linked to another customer."
      )
    }

    // Check eligibility for first-purchase association
    const [tierMap, settings] = await Promise.all([
      ensureMembershipTierDefaults(db),
      storeSettingsService.getStoreSettings(db),
    ])
    const silverConfig =
      tierMap.get("silver") ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver
    const billAmount = Number(bill.originalAmountInr)
    const billedAtDate = bill.billedAt ? new Date(bill.billedAt) : null
    const hasValidPurchaseDate =
      billedAtDate !== null && !Number.isNaN(billedAtDate.getTime())

    if (
      bill.isExchangePurchase ||
      bill.stampTransactionId !== null ||
      bill.badgeEarned ||
      bill.rewardRedemptionId !== null ||
      !Number.isFinite(billAmount) ||
      billAmount < silverConfig.minQualifyingPurchaseInr ||
      !hasValidPurchaseDate
    ) {
      let reason = ""
      if (bill.isExchangePurchase) {
        reason = " Exchange purchases are not eligible for loyalty badges."
      } else if (bill.stampTransactionId !== null || bill.badgeEarned) {
        reason = " A loyalty badge has already been issued for this bill."
      } else if (bill.rewardRedemptionId !== null) {
        reason = " Reward redemption bills cannot be used as a first purchase."
      } else if (billAmount < silverConfig.minQualifyingPurchaseInr) {
        reason = ` Minimum qualifying purchase for Silver is ₹${silverConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}.`
      }
      throw new RegistrationApprovalError(
        "BILL_NOT_ELIGIBLE",
        `This bill is not eligible for first-purchase association.${reason}`
      )
    }

    return {
      billRow: bill,
      preview: mapBillToFirstPurchasePreview(bill, settings.storeTimezone),
    }
  },

  async reviewRegistrationAtomic(params: {
    businessId?: string
    customerId: string
    decision: "approve" | "reject"
    manualBillNumber?: string
    adminUserId: string
    adminName: string
    rejectionReason?: string
  }): Promise<CustomerRegistrationRequestDto> {
    if (params.decision === "approve") {
      const trimmedBill = (params.manualBillNumber || "").trim()
      if (!trimmedBill) {
        throw new RegistrationApprovalError(
          "INVALID_BILL_NUMBER",
          "Please enter a valid bill number."
        )
      }
    }

    const db = getDb()
    const createdNotificationIds: string[] = []

    try {
      const result = await db.transaction(async (tx) => {
        const [profile] = await tx
          .select()
          .from(customerProfiles)
          .where(
            params.businessId
              ? and(
                  eq(customerProfiles.id, params.customerId),
                  eq(customerProfiles.businessId, params.businessId)
                )
              : eq(customerProfiles.id, params.customerId)
          )
          .for("update")

        if (!profile) {
          throw new RegistrationApprovalError(
            "CUSTOMER_NOT_FOUND",
            "Customer registration request was not found."
          )
        }

        if (profile.approvalStatus !== "PENDING_APPROVAL") {
          const reviewedBy =
            profile.approvalStatus === "APPROVED"
              ? profile.approvedByNameSnapshot || "Admin"
              : profile.rejectedByNameSnapshot || "Admin"
          throw new RegistrationApprovalError(
            "ALREADY_REVIEWED",
            `Registration for ${profile.fullName} was already ${profile.approvalStatus.toLowerCase()} by ${reviewedBy}.`
          )
        }

        const now = new Date()

        if (params.decision === "approve") {
          const trimmedBillNumber = (params.manualBillNumber || "").trim()
          if (!trimmedBillNumber || trimmedBillNumber.length > 64) {
            throw new RegistrationApprovalError(
              "INVALID_BILL_NUMBER",
              "Please enter a valid bill number."
            )
          }
          const normalizedBillNumber = trimmedBillNumber.toUpperCase()

          // Ensure no other customer in the SAME business already holds this bill number
          const [existingOwnerByNum] = await tx
            .select({ id: customerProfiles.id })
            .from(customerProfiles)
            .where(
              and(
                eq(customerProfiles.businessId, profile.businessId),
                eq(
                  customerProfiles.firstPurchaseBillNumberNormalized,
                  normalizedBillNumber
                )
              )
            )
            .limit(1)

          if (existingOwnerByNum && existingOwnerByNum.id !== profile.id) {
            throw new RegistrationApprovalError(
              "BILL_ALREADY_LINKED",
              "This bill number is already assigned to another customer."
            )
          }

          // Check whether a matching bill already exists in `store_bills` for this business
          let [existingBillRow] = await tx
            .select()
            .from(storeBills)
            .where(
              and(
                eq(storeBills.businessId, profile.businessId),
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
                  eq(storeBills.businessId, profile.businessId),
                  eq(storeBills.billCode, normalizedBillNumber)
                )
              )
              .limit(1)
              .for("update")
          }

          const [tierMap, settings] = await Promise.all([
            ensureMembershipTierDefaults(tx, profile.businessId),
            storeSettingsService.getStoreSettings(tx, profile.businessId),
          ])
          const silverConfig =
            tierMap.get("silver") ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver
          const storeTimezone = settings.storeTimezone
          const effectiveStampsPerCard = settings.stampsPerCard

          // Scenario A: Bill already exists in `store_bills` -> validate ownership & eligibility
          if (existingBillRow) {
            if (
              existingBillRow.customerId &&
              existingBillRow.customerId !== profile.id
            ) {
              throw new RegistrationApprovalError(
                "BILL_ALREADY_LINKED",
                "This bill is already linked to another customer."
              )
            }

            const [existingLinkedById] = await tx
              .select({ id: customerProfiles.id })
              .from(customerProfiles)
              .where(
                eq(customerProfiles.firstPurchaseBillId, existingBillRow.id)
              )
              .limit(1)

            if (existingLinkedById && existingLinkedById.id !== profile.id) {
              throw new RegistrationApprovalError(
                "BILL_ALREADY_LINKED",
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
              billAmount < silverConfig.minQualifyingPurchaseInr ||
              !hasValidPurchaseDate
            ) {
              let reason = ""
              if (existingBillRow.isExchangePurchase) {
                reason =
                  " Exchange purchases are not eligible for loyalty badges."
              } else if (
                existingBillRow.stampTransactionId !== null ||
                existingBillRow.badgeEarned
              ) {
                reason = " A loyalty badge has already been issued for this bill."
              } else if (existingBillRow.rewardRedemptionId !== null) {
                reason =
                  " Reward redemption bills cannot be used as a first purchase."
              } else if (billAmount < silverConfig.minQualifyingPurchaseInr) {
                reason = ` Minimum qualifying purchase for Silver is ₹${silverConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}.`
              }
              throw new RegistrationApprovalError(
                "BILL_NOT_ELIGIBLE",
                `This bill is not eligible for first-purchase association.${reason}`
              )
            }
          }

          // Scenario A uses the existing bill's purchase date; Scenario B uses approval timestamp (no fake bill!)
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

          const [updatedProfile] = await tx
            .update(customerProfiles)
            .set({
              approvalStatus: "APPROVED",
              status: "active",
              approvedAt: now,
              approvedByUserId: params.adminUserId,
              approvedByNameSnapshot: params.adminName,
              firstPurchaseBillId: existingBillRow ? existingBillRow.id : null,
              firstPurchaseBillNumber: displayBillNumber,
              firstPurchaseBillNumberNormalized: storedNormalizedBillNumber,
              lastVisitDate: purchaseDateIso,
              totalVisits: Math.max(1, profile.totalVisits),
              rejectedAt: null,
              rejectedByUserId: null,
              rejectedByNameSnapshot: null,
              rejectionReason: null,
              updatedAt: now,
            })
            .where(eq(customerProfiles.id, profile.id))
            .returning()

          // Ensure notification preferences exist
          await tx
            .insert(notificationPreferences)
            .values({ customerId: profile.id })
            .onConflictDoNothing({ target: notificationPreferences.customerId })

          // Activate or create default Silver membership card
          const [existingMembership] = await tx
            .select()
            .from(loyaltyMemberships)
            .where(eq(loyaltyMemberships.customerId, profile.id))
            .for("update")

          let activeMembership: typeof loyaltyMemberships.$inferSelect
          if (existingMembership) {
            const [updatedMembership] = await tx
              .update(loyaltyMemberships)
              .set({
                tier: "silver",
                status: "active",
                stampsPerCard: effectiveStampsPerCard,
                membershipFeeInr: silverConfig.membershipFeeInr.toFixed(2),
                tierAssignedAt: now,
                tierAssignedByUserId: params.adminUserId,
                lastQualifyingActivityAt: purchaseDate,
                inactivatedAt: null,
                updatedAt: now,
              })
              .where(eq(loyaltyMemberships.id, existingMembership.id))
              .returning()
            activeMembership = updatedMembership
          } else {
            const membershipCode = await generateNextMembershipCode()
            const [createdMembership] = await tx
              .insert(loyaltyMemberships)
              .values({
                businessId: profile.businessId,
                locationId: profile.locationId,
                customerId: profile.id,
                membershipCode,
                qrPayload: `vastra:member:${membershipCode}`,
                tier: "silver",
                status: "active",
                currentCycleNumber: 1,
                currentStamps: 0,
                stampsPerCard: effectiveStampsPerCard,
                lifetimeStampsEarned: 0,
                lifetimeRewardsRedeemed: 0,
                membershipFeeInr: silverConfig.membershipFeeInr.toFixed(2),
                tierAssignedAt: now,
                tierAssignedByUserId: params.adminUserId,
                lastQualifyingActivityAt: purchaseDate,
              })
              .returning()
            activeMembership = createdMembership
          }

          await tx.insert(membershipTierAssignments).values({
            businessId: profile.businessId,
            locationId: profile.locationId,
            customerId: profile.id,
            membershipId: activeMembership.id,
            previousTier: null,
            newTier: "silver",
            membershipFeeSnapshotInr: silverConfig.membershipFeeInr.toFixed(2),
            minQualifyingPurchaseSnapshotInr:
              silverConfig.minQualifyingPurchaseInr.toFixed(2),
            assignedByUserId: params.adminUserId,
            assignedByNameSnapshot: params.adminName,
            notes: `Registration approved by Admin with First Purchase Bill ${displayBillNumber} — Silver membership activated`,
            assignedAt: now,
          })

          // Award the 1st loyalty badge linked to the manually entered bill number.
          // Scenario A: links to existing `store_bills` row.
          // Scenario B: stores `invoiceNumber` without creating any fake bill or payment record.
          const [insertedFirstBadge] = await tx
            .insert(stampTransactions)
            .values({
              businessId: profile.businessId,
              locationId: profile.locationId,
              transactionCode: buildTransactionCode(),
              customerId: profile.id,
              membershipId: activeMembership.id,
              membershipCodeSnapshot: activeMembership.membershipCode,
              customerNameSnapshot: updatedProfile.fullName,
              cycleNumber: activeMembership.currentCycleNumber,
              stampsIssued: 1,
              previousStamps: 0,
              newStamps: 1,
              stampsThresholdSnapshot: effectiveStampsPerCard,
              membershipTierSnapshot: "silver",
              qualifyingThresholdSnapshotInr:
                silverConfig.minQualifyingPurchaseInr.toFixed(2),
              source: "REGISTRATION_APPROVAL",
              status: "completed",
              staffUserId: params.adminUserId,
              staffNameSnapshot: params.adminName,
              staffRoleSnapshot: "admin",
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

          if (!insertedFirstBadge) {
            throw new RegistrationApprovalError(
              "ALREADY_REVIEWED",
              `First purchase badge was already issued for ${profile.fullName}.`
            )
          }

          // Scenario A only: associate existing `store_bills` row without modifying amounts/discounts/billedAt
          let linkedBillRow: typeof storeBills.$inferSelect | null = null
          if (existingBillRow) {
            const [updatedBill] = await tx
              .update(storeBills)
              .set({
                customerId: profile.id,
                membershipId: activeMembership.id,
                membershipCodeSnapshot: activeMembership.membershipCode,
                customerNameSnapshot: updatedProfile.fullName,
                membershipTierSnapshot: "silver",
                badgeEarned: true,
                stampTransactionId: insertedFirstBadge.id,
              })
              .where(eq(storeBills.id, existingBillRow.id))
              .returning()
            linkedBillRow = updatedBill ?? existingBillRow
          }

          const activeFirstBadgeCount = badgeExpiryEval.isExpired ? 0 : 1
          const [refreshedMembership] = await tx
            .update(loyaltyMemberships)
            .set({
              currentStamps: activeFirstBadgeCount,
              lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + 1`,
              lastQualifyingActivityAt: purchaseDate,
              updatedAt: now,
            })
            .where(eq(loyaltyMemberships.id, activeMembership.id))
            .returning()
          if (refreshedMembership) {
            activeMembership = refreshedMembership
          }

          const [prefs] = await tx
            .select()
            .from(notificationPreferences)
            .where(eq(notificationPreferences.customerId, profile.id))
            .limit(1)
          const allowNotif = isCustomerNotificationsEnabled(prefs)

          if (allowNotif) {
            const biz =
              profile.businessId === ATTACH_BUSINESS_ID
                ? BUSINESS_PRESETS.ATTACH
                : BUSINESS_PRESETS.MANHAR
            const inserted = await tx
              .insert(customerNotifications)
              .values({
                businessId: profile.businessId,
                customerId: profile.id,
                category: "loyalty_updates",
                categoryLabel: "Registration Approved",
                title: `Welcome to ${biz.displayName}!`,
                preview: `Your registration is approved, Silver Membership (${activeMembership.membershipCode}) is active, and your 1st loyalty badge (Bill ${displayBillNumber}) has been credited!`,
                details: `Your ${biz.displayName} customer registration has been approved. Your Silver Membership (${activeMembership.membershipCode}) is active and your 1st loyalty badge (${activeFirstBadgeCount}/${effectiveStampsPerCard}) has been linked to your first purchase bill ${displayBillNumber}. Earn your remaining badges on qualifying purchases of ₹${silverConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")} or more.`,
                actionLabel: "Open Loyalty Card",
                actionHref: "/customer/card",
                isRead: false,
                dedupeKey: `reg-approved:${profile.id}`,
              })
              .onConflictDoNothing({ target: customerNotifications.dedupeKey })
              .returning({ id: customerNotifications.id })
            if (inserted[0]?.id) {
              createdNotificationIds.push(inserted[0].id)
            }

            // Deliver all previously published Instagram Reels & Posts to the newly approved customer
            await instagramService.backfillPublishedUpdatesForCustomer(tx, {
              businessId: profile.businessId,
              customerId: profile.id,
            })
          }

          return mapProfileToDto(updatedProfile, activeMembership, linkedBillRow)
        }

        // Reject registration — keep membership absent/inactive and access blocked
        const reason = params.rejectionReason?.trim() || null
        const [rejectedProfile] = await tx
          .update(customerProfiles)
          .set({
            approvalStatus: "REJECTED",
            status: "inactive",
            rejectedAt: now,
            rejectedByUserId: params.adminUserId,
            rejectedByNameSnapshot: params.adminName,
            rejectionReason: reason,
            updatedAt: now,
          })
          .where(eq(customerProfiles.id, profile.id))
          .returning()

        // Ensure any stray membership row remains inactive
        await tx
          .update(loyaltyMemberships)
          .set({
            status: "inactive",
            inactivatedAt: now,
            updatedAt: now,
          })
          .where(eq(loyaltyMemberships.customerId, profile.id))

        const rejectBiz =
          profile.businessId === ATTACH_BUSINESS_ID
            ? BUSINESS_PRESETS.ATTACH
            : BUSINESS_PRESETS.MANHAR
        await tx
          .insert(customerNotifications)
          .values({
            businessId: profile.businessId,
            customerId: profile.id,
            category: "store_announcements",
            categoryLabel: "Registration Update",
            title: "Registration Status Update",
            preview: reason
              ? `Your registration was not approved: ${reason}`
              : `Your registration was not approved by ${rejectBiz.displayName} Admin.`,
            details: reason
              ? `Your ${rejectBiz.displayName} registration was not approved. Note from store team: ${reason}`
              : `Your ${rejectBiz.displayName} registration was not approved. Please visit our store desk or contact support for assistance.`,
            actionLabel: null,
            actionHref: null,
            isRead: false,
            dedupeKey: `reg-rejected:${profile.id}`,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })

        return mapProfileToDto(rejectedProfile, null, null)
      })

      if (createdNotificationIds.length > 0) {
        await pushNotificationService
          .dispatchForNotificationIds(createdNotificationIds)
          .catch((err) => {
            console.error(
              "[registrationApprovalService] Failed dispatching approval push:",
              err
            )
          })
      }

      return result
    } catch (error) {
      if (error instanceof RegistrationApprovalError) {
        throw error
      }
      // Handle PostgreSQL unique violation on first-purchase bill number / bill ID
      const pgErr = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } }
      const code = pgErr?.code || pgErr?.cause?.code
      const constraint = pgErr?.constraint || pgErr?.cause?.constraint
      if (
        code === "23505" &&
        (constraint === "customer_profiles_first_purchase_bill_uidx" ||
          constraint === "customer_profiles_first_purchase_bill_num_norm_uidx")
      ) {
        throw new RegistrationApprovalError(
          "BILL_ALREADY_LINKED",
          "This bill number is already assigned to another customer."
        )
      }
      throw error
    }
  },
}
