import { pgEnum } from "drizzle-orm/pg-core"

export const userAccountTypeEnum = pgEnum("user_account_type", [
  "store_staff",
  "customer",
])

export const appRoleEnum = pgEnum("app_role", [
  "admin",
  "manager",
  "staff",
  "customer",
])

export const staffRoleCodeEnum = pgEnum("staff_role_code", [
  "admin",
  "manager",
  "staff",
])

export const customerStatusEnum = pgEnum("customer_status", [
  "active",
  "vip",
  "inactive",
])

export const customerTierEnum = pgEnum("customer_tier", [
  "silver",
  "gold",
  "platinum",
  "royal",
])

export const membershipTierCodeEnum = pgEnum("membership_tier_code", [
  "silver",
  "gold",
  "platinum",
])

export const membershipRewardTypeEnum = pgEnum("membership_reward_type", [
  "percentage_discount",
  "free_purchase_cap",
])

export const customerGenderEnum = pgEnum("customer_gender", [
  "female",
  "male",
  "non_binary",
  "prefer_not_to_say",
])

export const membershipStatusEnum = pgEnum("membership_status", [
  "active",
  "inactive",
  "suspended",
  "archived",
])

export const stampTransactionStatusEnum = pgEnum("stamp_transaction_status", [
  "completed",
  "card_completed",
  "rejected",
])

export const stampSourceEnum = pgEnum("stamp_source", [
  "qr_scan",
  "manual_lookup",
  "birthday_bonus",
  "adjustment",
  "REGISTRATION_APPROVAL",
])

export const rewardCategoryEnum = pgEnum("reward_category", [
  "signature_apparel",
  "atelier_voucher",
  "bespoke_service",
  "vip_preview",
])

export const rewardAvailabilityEnum = pgEnum("reward_availability", [
  "always",
  "limited",
  "seasonal",
])

export const rewardStatusEnum = pgEnum("reward_status", ["active", "inactive"])

export const rewardVoucherStatusEnum = pgEnum("reward_voucher_status", [
  "eligible",
  "redeemed",
  "expired",
])

export const campaignCategoryEnum = pgEnum("campaign_category", [
  "new_collections",
  "festival_offers",
  "birthday_rewards",
  "loyalty_updates",
  "special_invitations",
  "general_announcements",
])

export const campaignAudienceTypeEnum = pgEnum("campaign_audience_type", [
  "all",
  "new",
  "regular",
  "vip",
  "inactive",
  "nearing_reward",
  "available_vouchers",
  "upcoming_birthdays",
])

export const campaignChannelEnum = pgEnum("campaign_channel", [
  "in_app",
  "in_app_email_future",
  "in_app_whatsapp_future",
])

export const campaignStatusEnum = pgEnum("campaign_status", [
  "draft",
  "scheduled",
  "active",
  "paused",
  "completed",
  "cancelled",
])

export const notificationCategoryEnum = pgEnum("notification_category", [
  "new_collections",
  "store_announcements",
  "birthday_gifts",
  "loyalty_updates",
  "special_invitations",
])

export const instagramContentTypeEnum = pgEnum("instagram_content_type", [
  "reel",
  "post",
])

export const instagramUpdateStatusEnum = pgEnum("instagram_update_status", [
  "draft",
  "published",
])

export const registrationApprovalStatusEnum = pgEnum(
  "registration_approval_status",
  ["PENDING_APPROVAL", "APPROVED", "REJECTED"]
)
