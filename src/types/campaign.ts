export type CampaignCategory =
  | "new_collections"
  | "festival_offers"
  | "birthday_rewards"
  | "loyalty_updates"
  | "special_invitations"
  | "general_announcements"

export type CampaignAudience =
  | "all"
  | "new"
  | "regular"
  | "vip"
  | "inactive"
  | "nearing_reward"
  | "available_vouchers"
  | "upcoming_birthdays"

export type CampaignDeliveryChannel =
  | "in_app"
  | "in_app_email_future"
  | "in_app_whatsapp_future"

export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "active"
  | "paused"
  | "completed"
  | "cancelled"

export type CampaignBannerPreset =
  | "winter-handloom"
  | "festive-gold"
  | "birthday-celebration"
  | "vip-preview"
  | "atelier-announcement"
  | "custom"

export interface CampaignSchedule {
  startDateTime: string // YYYY-MM-DDTHH:mm
  endDateTime: string // YYYY-MM-DDTHH:mm
}

export interface CampaignAnalytics {
  targetedCustomers: number
  notificationsCreated: number
  readNotifications: number
  unreadNotifications: number
  readPercentage: number
  skippedByPreferences: number
}

export interface Campaign {
  id: string
  name: string
  title: string
  message: string
  category: CampaignCategory
  audience: CampaignAudience
  deliveryChannel: CampaignDeliveryChannel
  schedule: CampaignSchedule
  status: CampaignStatus
  bannerPreset: CampaignBannerPreset
  customBannerDataUrl?: string
  targetedCustomerIds: string[]
  notifiedCustomerIds: string[]
  skippedByPreferencesCount: number
  createdBy: string
  createdAt: string // YYYY-MM-DD
  launchedAt?: string
}

export interface CreateCampaignInput {
  name: string
  title: string
  message: string
  category: CampaignCategory
  audience: CampaignAudience
  deliveryChannel: CampaignDeliveryChannel
  schedule: CampaignSchedule
  status: "draft" | "scheduled" | "active"
  bannerPreset: CampaignBannerPreset
  customBannerDataUrl?: string
  createdBy: string
}

export interface BirthdayCampaignConfig {
  enabled: boolean
  title: string
  message: string
  rewardHighlight: string
  grantBonusStamp: boolean
  daysAheadWindow: number
}

export interface BirthdayGrantRecord {
  id: string
  customerId: string
  membershipId: string
  customerName: string
  birthdayYear: number
  bonusStampAwarded: boolean
  sentDate: string
  staffName: string
  notificationId: string
}
