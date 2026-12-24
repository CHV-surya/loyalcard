import { relations } from "drizzle-orm"
import {
  accounts,
  authIdentities,
  roles,
  sessions,
  staffProfiles,
  users,
} from "./auth"
import { businesses, businessLocations } from "./businesses"
import { customerProfiles, loyaltyMemberships } from "./customers"
import { stampTransactions } from "./stamps"
import { rewardDefinitions, rewardRedemptions, rewardVouchers } from "./rewards"
import {
  birthdayRewardGrants,
  campaignAudiences,
  campaignExecutionLogs,
  campaigns,
  customerNotifications,
  notificationPreferences,
} from "./campaigns"
import { instagramUpdates } from "./instagram"
import {
  membershipTierAssignments,
  membershipTierConfigs,
  membershipUpgradeRequests,
} from "./membership"
import { birthdayBenefitRedemptions, storeBills } from "./billing"
import { pushDeliveryLogs, pushSubscriptions } from "./push"
import { homeContentItems, storeSettings } from "./store"

export const businessesRelations = relations(businesses, ({ many }) => ({
  locations: many(businessLocations),
  users: many(users),
  staffProfiles: many(staffProfiles),
  customerProfiles: many(customerProfiles),
  storeSettings: many(storeSettings),
}))

export const businessLocationsRelations = relations(
  businessLocations,
  ({ one, many }) => ({
    business: one(businesses, {
      fields: [businessLocations.businessId],
      references: [businesses.id],
    }),
    customerProfiles: many(customerProfiles),
  })
)

export const rolesRelations = relations(roles, ({ many }) => ({
  staffProfiles: many(staffProfiles),
}))

export const usersRelations = relations(users, ({ one, many }) => ({
  business: one(businesses, {
    fields: [users.businessId],
    references: [businesses.id],
  }),
  sessions: many(sessions),
  accounts: many(accounts),
  authIdentities: many(authIdentities),
  staffProfile: one(staffProfiles, {
    fields: [users.id],
    references: [staffProfiles.userId],
    relationName: "staffProfileUser",
  }),
  createdStaffProfiles: many(staffProfiles, {
    relationName: "staffProfileCreator",
  }),
  customerProfile: one(customerProfiles, {
    fields: [users.id],
    references: [customerProfiles.userId],
  }),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}))

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}))

export const authIdentitiesRelations = relations(authIdentities, ({ one }) => ({
  user: one(users, {
    fields: [authIdentities.userId],
    references: [users.id],
  }),
}))

export const staffProfilesRelations = relations(staffProfiles, ({ one }) => ({
  business: one(businesses, {
    fields: [staffProfiles.businessId],
    references: [businesses.id],
  }),
  location: one(businessLocations, {
    fields: [staffProfiles.locationId],
    references: [businessLocations.id],
  }),
  user: one(users, {
    fields: [staffProfiles.userId],
    references: [users.id],
    relationName: "staffProfileUser",
  }),
  createdBy: one(users, {
    fields: [staffProfiles.createdByUserId],
    references: [users.id],
    relationName: "staffProfileCreator",
  }),
  role: one(roles, {
    fields: [staffProfiles.roleId],
    references: [roles.id],
  }),
}))

export const customerProfilesRelations = relations(
  customerProfiles,
  ({ one, many }) => ({
    business: one(businesses, {
      fields: [customerProfiles.businessId],
      references: [businesses.id],
    }),
    location: one(businessLocations, {
      fields: [customerProfiles.locationId],
      references: [businessLocations.id],
    }),
    user: one(users, {
      fields: [customerProfiles.userId],
      references: [users.id],
    }),
    loyaltyMembership: one(loyaltyMemberships, {
      fields: [customerProfiles.id],
      references: [loyaltyMemberships.customerId],
    }),
    notificationPreferences: one(notificationPreferences, {
      fields: [customerProfiles.id],
      references: [notificationPreferences.customerId],
    }),
    stampTransactions: many(stampTransactions),
    rewardVouchers: many(rewardVouchers),
    rewardRedemptions: many(rewardRedemptions),
    campaignAudiences: many(campaignAudiences),
    notifications: many(customerNotifications),
    birthdayGrants: many(birthdayRewardGrants),
    tierAssignments: many(membershipTierAssignments),
    bills: many(storeBills),
  })
)

export const loyaltyMembershipsRelations = relations(
  loyaltyMemberships,
  ({ one, many }) => ({
    customer: one(customerProfiles, {
      fields: [loyaltyMemberships.customerId],
      references: [customerProfiles.id],
    }),
    stampTransactions: many(stampTransactions),
    rewardVouchers: many(rewardVouchers),
    rewardRedemptions: many(rewardRedemptions),
    birthdayGrants: many(birthdayRewardGrants),
    tierAssignments: many(membershipTierAssignments),
    bills: many(storeBills),
  })
)

export const stampTransactionsRelations = relations(
  stampTransactions,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [stampTransactions.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [stampTransactions.membershipId],
      references: [loyaltyMemberships.id],
    }),
    staffUser: one(users, {
      fields: [stampTransactions.staffUserId],
      references: [users.id],
    }),
  })
)

export const rewardDefinitionsRelations = relations(
  rewardDefinitions,
  ({ one, many }) => ({
    createdBy: one(users, {
      fields: [rewardDefinitions.createdByUserId],
      references: [users.id],
    }),
    vouchers: many(rewardVouchers),
    redemptions: many(rewardRedemptions),
  })
)

export const rewardVouchersRelations = relations(rewardVouchers, ({ one }) => ({
  reward: one(rewardDefinitions, {
    fields: [rewardVouchers.rewardId],
    references: [rewardDefinitions.id],
  }),
  customer: one(customerProfiles, {
    fields: [rewardVouchers.customerId],
    references: [customerProfiles.id],
  }),
  membership: one(loyaltyMemberships, {
    fields: [rewardVouchers.membershipId],
    references: [loyaltyMemberships.id],
  }),
  redemption: one(rewardRedemptions, {
    fields: [rewardVouchers.id],
    references: [rewardRedemptions.voucherId],
  }),
}))

export const rewardRedemptionsRelations = relations(
  rewardRedemptions,
  ({ one }) => ({
    voucher: one(rewardVouchers, {
      fields: [rewardRedemptions.voucherId],
      references: [rewardVouchers.id],
    }),
    reward: one(rewardDefinitions, {
      fields: [rewardRedemptions.rewardId],
      references: [rewardDefinitions.id],
    }),
    customer: one(customerProfiles, {
      fields: [rewardRedemptions.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [rewardRedemptions.membershipId],
      references: [loyaltyMemberships.id],
    }),
    staffUser: one(users, {
      fields: [rewardRedemptions.staffUserId],
      references: [users.id],
    }),
  })
)

export const campaignsRelations = relations(campaigns, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [campaigns.createdByUserId],
    references: [users.id],
  }),
  audiences: many(campaignAudiences),
  notifications: many(customerNotifications),
  executionLogs: many(campaignExecutionLogs),
}))

export const campaignExecutionLogsRelations = relations(
  campaignExecutionLogs,
  ({ one }) => ({
    campaign: one(campaigns, {
      fields: [campaignExecutionLogs.campaignId],
      references: [campaigns.id],
    }),
  })
)

export const campaignAudiencesRelations = relations(
  campaignAudiences,
  ({ one }) => ({
    campaign: one(campaigns, {
      fields: [campaignAudiences.campaignId],
      references: [campaigns.id],
    }),
    customer: one(customerProfiles, {
      fields: [campaignAudiences.customerId],
      references: [customerProfiles.id],
    }),
  })
)

export const customerNotificationsRelations = relations(
  customerNotifications,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [customerNotifications.customerId],
      references: [customerProfiles.id],
    }),
    campaign: one(campaigns, {
      fields: [customerNotifications.campaignId],
      references: [campaigns.id],
    }),
    instagramUpdate: one(instagramUpdates, {
      fields: [customerNotifications.instagramUpdateId],
      references: [instagramUpdates.id],
    }),
  })
)

export const notificationPreferencesRelations = relations(
  notificationPreferences,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [notificationPreferences.customerId],
      references: [customerProfiles.id],
    }),
  })
)

export const birthdayRewardGrantsRelations = relations(
  birthdayRewardGrants,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [birthdayRewardGrants.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [birthdayRewardGrants.membershipId],
      references: [loyaltyMemberships.id],
    }),
    stampTransaction: one(stampTransactions, {
      fields: [birthdayRewardGrants.stampTransactionId],
      references: [stampTransactions.id],
    }),
    notification: one(customerNotifications, {
      fields: [birthdayRewardGrants.notificationId],
      references: [customerNotifications.id],
    }),
    staffUser: one(users, {
      fields: [birthdayRewardGrants.staffUserId],
      references: [users.id],
    }),
  })
)

export const storeSettingsRelations = relations(storeSettings, ({ one }) => ({
  updatedBy: one(users, {
    fields: [storeSettings.updatedByUserId],
    references: [users.id],
  }),
}))

export const homeContentItemsRelations = relations(
  homeContentItems,
  ({ one }) => ({
    createdBy: one(users, {
      fields: [homeContentItems.createdByUserId],
      references: [users.id],
    }),
  })
)

export const instagramUpdatesRelations = relations(
  instagramUpdates,
  ({ one, many }) => ({
    createdBy: one(users, {
      fields: [instagramUpdates.createdByUserId],
      references: [users.id],
    }),
    publishedBy: one(users, {
      fields: [instagramUpdates.publishedByUserId],
      references: [users.id],
    }),
    notifications: many(customerNotifications),
  })
)

export const membershipTierConfigsRelations = relations(
  membershipTierConfigs,
  ({ one }) => ({
    updatedBy: one(users, {
      fields: [membershipTierConfigs.updatedByUserId],
      references: [users.id],
    }),
  })
)

export const membershipTierAssignmentsRelations = relations(
  membershipTierAssignments,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [membershipTierAssignments.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [membershipTierAssignments.membershipId],
      references: [loyaltyMemberships.id],
    }),
    assignedBy: one(users, {
      fields: [membershipTierAssignments.assignedByUserId],
      references: [users.id],
    }),
  })
)

export const storeBillsRelations = relations(storeBills, ({ one }) => ({
  customer: one(customerProfiles, {
    fields: [storeBills.customerId],
    references: [customerProfiles.id],
  }),
  membership: one(loyaltyMemberships, {
    fields: [storeBills.membershipId],
    references: [loyaltyMemberships.id],
  }),
  appliedVoucher: one(rewardVouchers, {
    fields: [storeBills.appliedVoucherId],
    references: [rewardVouchers.id],
  }),
  stampTransaction: one(stampTransactions, {
    fields: [storeBills.stampTransactionId],
    references: [stampTransactions.id],
  }),
  rewardRedemption: one(rewardRedemptions, {
    fields: [storeBills.rewardRedemptionId],
    references: [rewardRedemptions.id],
  }),
  staffUser: one(users, {
    fields: [storeBills.staffUserId],
    references: [users.id],
  }),
}))

export const pushSubscriptionsRelations = relations(
  pushSubscriptions,
  ({ one, many }) => ({
    customer: one(customerProfiles, {
      fields: [pushSubscriptions.customerId],
      references: [customerProfiles.id],
    }),
    user: one(users, {
      fields: [pushSubscriptions.userId],
      references: [users.id],
    }),
    deliveryLogs: many(pushDeliveryLogs),
  })
)

export const pushDeliveryLogsRelations = relations(
  pushDeliveryLogs,
  ({ one }) => ({
    notification: one(customerNotifications, {
      fields: [pushDeliveryLogs.notificationId],
      references: [customerNotifications.id],
    }),
    subscription: one(pushSubscriptions, {
      fields: [pushDeliveryLogs.subscriptionId],
      references: [pushSubscriptions.id],
    }),
    customer: one(customerProfiles, {
      fields: [pushDeliveryLogs.customerId],
      references: [customerProfiles.id],
    }),
  })
)

export const membershipUpgradeRequestsRelations = relations(
  membershipUpgradeRequests,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [membershipUpgradeRequests.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [membershipUpgradeRequests.membershipId],
      references: [loyaltyMemberships.id],
    }),
    reviewedBy: one(users, {
      fields: [membershipUpgradeRequests.reviewedByUserId],
      references: [users.id],
    }),
  })
)

export const birthdayBenefitRedemptionsRelations = relations(
  birthdayBenefitRedemptions,
  ({ one }) => ({
    customer: one(customerProfiles, {
      fields: [birthdayBenefitRedemptions.customerId],
      references: [customerProfiles.id],
    }),
    membership: one(loyaltyMemberships, {
      fields: [birthdayBenefitRedemptions.membershipId],
      references: [loyaltyMemberships.id],
    }),
    bill: one(storeBills, {
      fields: [birthdayBenefitRedemptions.billId],
      references: [storeBills.id],
    }),
    staffUser: one(users, {
      fields: [birthdayBenefitRedemptions.staffUserId],
      references: [users.id],
    }),
  })
)
