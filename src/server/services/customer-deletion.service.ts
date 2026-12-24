import "server-only"

import { and, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  accounts,
  authIdentities,
  birthdayBenefitRedemptions,
  birthdayRewardGrants,
  campaignAudiences,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  membershipUpgradeRequests,
  notificationPreferences,
  pushDeliveryLogs,
  pushSubscriptions,
  rewardRedemptions,
  rewardVouchers,
  sessions,
  stampTransactions,
  storeBills,
  users,
} from "@/db/schema"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface PermanentDeleteResult {
  deleted: boolean
  alreadyDeleted: boolean
  deletedCustomerId: string | null
  deletedUserId: string | null
  anonymizedBillsCount: number
  anonymizedRedemptionsCount: number
}

export const customerDeletionService = {
  /**
   * Permanently deletes a customer account inside a single ACID transaction:
   * - Preserves & anonymizes immutable financial records (`store_bills`, `reward_redemptions`)
   *   by nulling personal FKs and setting `customer_name_snapshot = 'Deleted Customer'`.
   * - Permanently removes all customer-specific operational records (push subscriptions/logs,
   *   upgrade requests, notifications, preferences, campaign audience rows, birthday grants/redemptions,
   *   tier assignments, vouchers, stamp transactions, active loyalty membership, customer profile).
   * - Permanently deletes customer auth credentials (`sessions`, `accounts`, `auth_identities`, `users`)
   *   after verifying `role === 'customer'`, invalidating all active sessions immediately and freeing
   *   the mobile number for fresh registration.
   */
  async permanentlyDeleteCustomer(
    idOrCode: string,
    businessId?: string
  ): Promise<PermanentDeleteResult> {
    const db = getDb()

    return db.transaction(async (tx) => {
      // 1. Resolve & row-lock target customer profile
      let targetCustomerId: string | null = null
      if (UUID_REGEX.test(idOrCode)) {
        targetCustomerId = idOrCode
      } else {
        const [mem] = await tx
          .select({ customerId: loyaltyMemberships.customerId })
          .from(loyaltyMemberships)
          .where(
            businessId
              ? and(
                  eq(
                    loyaltyMemberships.membershipCode,
                    idOrCode.trim().toUpperCase()
                  ),
                  eq(loyaltyMemberships.businessId, businessId)
                )
              : eq(
                  loyaltyMemberships.membershipCode,
                  idOrCode.trim().toUpperCase()
                )
          )
          .limit(1)
        targetCustomerId = mem?.customerId ?? null
      }

      if (!targetCustomerId) {
        return {
          deleted: false,
          alreadyDeleted: true,
          deletedCustomerId: null,
          deletedUserId: null,
          anonymizedBillsCount: 0,
          anonymizedRedemptionsCount: 0,
        }
      }

      const [profile] = await tx
        .select()
        .from(customerProfiles)
        .where(
          businessId
            ? and(
                eq(customerProfiles.id, targetCustomerId),
                eq(customerProfiles.businessId, businessId)
              )
            : eq(customerProfiles.id, targetCustomerId)
        )
        .for("update")

      if (!profile) {
        return {
          deleted: false,
          alreadyDeleted: true,
          deletedCustomerId: null,
          deletedUserId: null,
          anonymizedBillsCount: 0,
          anonymizedRedemptionsCount: 0,
        }
      }

      const customerId = profile.id
      const userId = profile.userId

      // 2. Preserve & anonymize immutable financial billing snapshots
      const anonymizedBills = await tx
        .update(storeBills)
        .set({
          customerId: null,
          membershipId: null,
          customerNameSnapshot: "Deleted Customer",
          stampTransactionId: null,
          appliedVoucherId: null,
        })
        .where(eq(storeBills.customerId, customerId))
        .returning({ id: storeBills.id })

      // 3. Preserve & anonymize historical reward redemption financial records
      const anonymizedRedemptions = await tx
        .update(rewardRedemptions)
        .set({
          customerId: null,
          membershipId: null,
          voucherId: null,
          customerNameSnapshot: "Deleted Customer",
        })
        .where(eq(rewardRedemptions.customerId, customerId))
        .returning({ id: rewardRedemptions.id })

      // 4. Permanently remove all customer-specific non-financial & pending records (zero orphans)
      await tx
        .delete(pushDeliveryLogs)
        .where(eq(pushDeliveryLogs.customerId, customerId))
      await tx
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.customerId, customerId))
      await tx
        .delete(membershipUpgradeRequests)
        .where(eq(membershipUpgradeRequests.customerId, customerId))
      await tx
        .delete(birthdayBenefitRedemptions)
        .where(eq(birthdayBenefitRedemptions.customerId, customerId))
      await tx
        .delete(birthdayRewardGrants)
        .where(eq(birthdayRewardGrants.customerId, customerId))
      await tx
        .delete(customerNotifications)
        .where(eq(customerNotifications.customerId, customerId))
      await tx
        .delete(campaignAudiences)
        .where(eq(campaignAudiences.customerId, customerId))
      await tx
        .delete(notificationPreferences)
        .where(eq(notificationPreferences.customerId, customerId))
      await tx
        .delete(membershipTierAssignments)
        .where(eq(membershipTierAssignments.customerId, customerId))
      await tx
        .delete(rewardVouchers)
        .where(eq(rewardVouchers.customerId, customerId))
      await tx
        .delete(stampTransactions)
        .where(eq(stampTransactions.customerId, customerId))
      await tx
        .delete(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, customerId))

      // 5. Permanently delete customer profile (frees phoneNormalized & first-purchase bill number)
      await tx
        .delete(customerProfiles)
        .where(eq(customerProfiles.id, customerId))

      // 6. Permanently delete customer auth credentials & invalidate all active sessions
      let deletedUserId: string | null = null
      if (userId) {
        const [authUserRow] = await tx
          .select({ id: users.id, role: users.role })
          .from(users)
          .where(and(eq(users.id, userId), eq(users.role, "customer")))
          .limit(1)

        if (authUserRow) {
          await tx.delete(sessions).where(eq(sessions.userId, authUserRow.id))
          await tx.delete(accounts).where(eq(accounts.userId, authUserRow.id))
          await tx
            .delete(authIdentities)
            .where(eq(authIdentities.userId, authUserRow.id))
          await tx.delete(users).where(eq(users.id, authUserRow.id))
          deletedUserId = authUserRow.id
        }
      }

      return {
        deleted: true,
        alreadyDeleted: false,
        deletedCustomerId: customerId,
        deletedUserId,
        anonymizedBillsCount: anonymizedBills.length,
        anonymizedRedemptionsCount: anonymizedRedemptions.length,
      }
    })
  },
}
