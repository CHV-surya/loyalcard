import "server-only"

import { and, desc, eq, ne, sql } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  notificationPreferences,
  stampTransactions,
  storeSettings,
} from "@/db/schema"
import { computeBadgeExpiryDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import { DEFAULT_MEMBERSHIP_TIER_CONFIGS } from "@/lib/membership-rules"
import { generateNextMembershipCode } from "@/lib/server-auth-helpers"
import { buildTransactionCode } from "@/server/services/loyalty-transaction.service"
import { ensureMembershipTierDefaults } from "@/server/services/membership.service"
import { pushNotificationService } from "@/server/services/push-notification.service"
import type {
  AdminRegistrationsPayload,
  CustomerRegistrationRequestDto,
  RegistrationApprovalStatus,
} from "@/types/registration"

export class RegistrationApprovalError extends Error {
  constructor(
    public readonly code:
      | "CUSTOMER_NOT_FOUND"
      | "ALREADY_REVIEWED"
      | "MISSING_MEMBERSHIP",
    message: string
  ) {
    super(message)
    this.name = "RegistrationApprovalError"
  }
}

function mapProfileToDto(
  row: typeof customerProfiles.$inferSelect,
  membership?: typeof loyaltyMemberships.$inferSelect | null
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
    membershipCode: membership?.membershipCode ?? null,
    membershipTier: membership?.tier ?? null,
    currentStamps: membership?.currentStamps ?? 0,
  }
}

export const registrationApprovalService = {
  async getPendingRegistrationCount(): Promise<number> {
    const db = getDb()
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.approvalStatus, "PENDING_APPROVAL"),
          eq(customerProfiles.isArchived, false)
        )
      )
    return Number(row?.count ?? 0)
  },

  async listAdminRegistrations(): Promise<AdminRegistrationsPayload> {
    const db = getDb()

    const [pendingRows, reviewedRows, counts] = await Promise.all([
      db
        .select({
          customer: customerProfiles,
          membership: loyaltyMemberships,
        })
        .from(customerProfiles)
        .leftJoin(
          loyaltyMemberships,
          eq(loyaltyMemberships.customerId, customerProfiles.id)
        )
        .where(
          and(
            eq(customerProfiles.approvalStatus, "PENDING_APPROVAL"),
            eq(customerProfiles.isArchived, false)
          )
        )
        .orderBy(desc(customerProfiles.registrationRequestedAt)),
      db
        .select({
          customer: customerProfiles,
          membership: loyaltyMemberships,
        })
        .from(customerProfiles)
        .leftJoin(
          loyaltyMemberships,
          eq(loyaltyMemberships.customerId, customerProfiles.id)
        )
        .where(
          and(
            ne(customerProfiles.approvalStatus, "PENDING_APPROVAL"),
            eq(customerProfiles.isArchived, false)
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
        .where(eq(customerProfiles.isArchived, false))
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

    const requests = [...pendingRows, ...reviewedRows].map((row) =>
      mapProfileToDto(row.customer, row.membership)
    )

    return {
      pendingCount,
      approvedCount,
      rejectedCount,
      requests,
    }
  },

  async reviewRegistrationAtomic(params: {
    customerId: string
    decision: "approve" | "reject"
    adminUserId: string
    adminName: string
    rejectionReason?: string
  }): Promise<CustomerRegistrationRequestDto> {
    const db = getDb()
    const createdNotificationIds: string[] = []

    const result = await db.transaction(async (tx) => {
      const [profile] = await tx
        .select()
        .from(customerProfiles)
        .where(eq(customerProfiles.id, params.customerId))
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
        const [tierMap, settingsRows] = await Promise.all([
          ensureMembershipTierDefaults(tx),
          tx
            .select({ storeTimezone: storeSettings.storeTimezone })
            .from(storeSettings)
            .where(eq(storeSettings.storeKey, "vastra_flagship"))
            .limit(1),
        ])
        const silverConfig =
          tierMap.get("silver") ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS.silver
        const storeTimezone =
          settingsRows[0]?.storeTimezone || DEFAULT_STORE_TIMEZONE
        const badgeExpiryDateIso = computeBadgeExpiryDateIso(now, storeTimezone)

        const [updatedProfile] = await tx
          .update(customerProfiles)
          .set({
            approvalStatus: "APPROVED",
            status: "active",
            approvedAt: now,
            approvedByUserId: params.adminUserId,
            approvedByNameSnapshot: params.adminName,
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
              stampsPerCard: silverConfig.badgesRequired,
              membershipFeeInr: silverConfig.membershipFeeInr.toFixed(2),
              tierAssignedAt: now,
              tierAssignedByUserId: params.adminUserId,
              lastQualifyingActivityAt: now,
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
              customerId: profile.id,
              membershipCode,
              qrPayload: `vastra:member:${membershipCode}`,
              tier: "silver",
              status: "active",
              currentCycleNumber: 1,
              currentStamps: 0,
              stampsPerCard: silverConfig.badgesRequired,
              lifetimeStampsEarned: 0,
              lifetimeRewardsRedeemed: 0,
              membershipFeeInr: silverConfig.membershipFeeInr.toFixed(2),
              tierAssignedAt: now,
              tierAssignedByUserId: params.adminUserId,
              lastQualifyingActivityAt: now,
            })
            .returning()
          activeMembership = createdMembership
        }

        await tx.insert(membershipTierAssignments).values({
          customerId: profile.id,
          membershipId: activeMembership.id,
          previousTier: null,
          newTier: "silver",
          membershipFeeSnapshotInr: silverConfig.membershipFeeInr.toFixed(2),
          minQualifyingPurchaseSnapshotInr:
            silverConfig.minQualifyingPurchaseInr.toFixed(2),
          assignedByUserId: params.adminUserId,
          assignedByNameSnapshot: params.adminName,
          notes: "Registration approved by Admin — Silver membership activated",
          assignedAt: now,
        })

        // Award the 1st loyalty badge automatically upon Admin approval
        // (idempotent via unique idempotencyKey + DB partial unique index on source='REGISTRATION_APPROVAL').
        // Does NOT create any fake bill, purchase transaction, or payment record.
        const [insertedFirstBadge] = await tx
          .insert(stampTransactions)
          .values({
            transactionCode: buildTransactionCode(),
            customerId: profile.id,
            membershipId: activeMembership.id,
            membershipCodeSnapshot: activeMembership.membershipCode,
            customerNameSnapshot: updatedProfile.fullName,
            cycleNumber: activeMembership.currentCycleNumber,
            stampsIssued: 1,
            previousStamps: 0,
            newStamps: 1,
            stampsThresholdSnapshot: silverConfig.badgesRequired,
            membershipTierSnapshot: "silver",
            qualifyingThresholdSnapshotInr:
              silverConfig.minQualifyingPurchaseInr.toFixed(2),
            source: "REGISTRATION_APPROVAL",
            status: "completed",
            staffUserId: params.adminUserId,
            staffNameSnapshot: params.adminName,
            staffRoleSnapshot: "admin",
            purchaseAmountInr: null,
            purchaseNote: "Welcome 1st Badge · Registration Approved",
            invoiceNumber: null,
            rewardUnlockedTitleSnapshot: null,
            idempotencyKey: `reg-approval-badge:${profile.id}`,
            issuedAt: now,
            expiryDate: badgeExpiryDateIso,
          })
          .onConflictDoNothing()
          .returning()

        if (insertedFirstBadge) {
          const [refreshedMembership] = await tx
            .update(loyaltyMemberships)
            .set({
              currentStamps: 1,
              lifetimeStampsEarned: sql`${loyaltyMemberships.lifetimeStampsEarned} + 1`,
              lastQualifyingActivityAt: now,
              updatedAt: now,
            })
            .where(eq(loyaltyMemberships.id, activeMembership.id))
            .returning()
          if (refreshedMembership) {
            activeMembership = refreshedMembership
          }
        }

        const [prefs] = await tx
          .select()
          .from(notificationPreferences)
          .where(eq(notificationPreferences.customerId, profile.id))
          .limit(1)
        const allowNotif = prefs?.loyaltyUpdates !== false

        if (allowNotif) {
          const inserted = await tx
            .insert(customerNotifications)
            .values({
              customerId: profile.id,
              category: "loyalty_updates",
              categoryLabel: "Registration Approved",
              title: "Welcome to MANHAR Shopping Mall!",
              preview: `Your customer registration is approved, Silver Membership (${activeMembership.membershipCode}) is active, and your 1st loyalty badge (1/${silverConfig.badgesRequired}) has been credited!`,
              details: `Your MANHAR Shopping Mall customer registration has been approved by our team. Your Silver Membership (${activeMembership.membershipCode}) is active and your 1st welcome loyalty badge (1/${silverConfig.badgesRequired}) is filled! Earn your remaining ${Math.max(0, silverConfig.badgesRequired - 1)} badges on qualifying purchases of ₹${silverConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")} or more.`,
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
        }

        return mapProfileToDto(updatedProfile, activeMembership)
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

      await tx
        .insert(customerNotifications)
        .values({
          customerId: profile.id,
          category: "store_announcements",
          categoryLabel: "Registration Update",
          title: "Registration Status Update",
          preview: reason
            ? `Your registration was not approved: ${reason}`
            : "Your registration was not approved by MANHAR Shopping Mall Admin.",
          details: reason
            ? `Your MANHAR Shopping Mall registration was not approved. Note from store team: ${reason}`
            : "Your MANHAR Shopping Mall registration was not approved. Please visit our store desk or contact support for assistance.",
          actionLabel: null,
          actionHref: null,
          isRead: false,
          dedupeKey: `reg-rejected:${profile.id}`,
        })
        .onConflictDoNothing({ target: customerNotifications.dedupeKey })

      return mapProfileToDto(rejectedProfile, null)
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
  },
}
