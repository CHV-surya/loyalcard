import {
  matchesCustomerSegment,
  REFERENCE_TODAY_ISO,
} from "@/lib/customer-utils"
import type {
  Campaign,
  CampaignAnalytics,
  CampaignAudience,
  CampaignCategory,
} from "@/types/campaign"
import type { Customer } from "@/types/customer"
import type {
  CustomerNotification,
  CustomerNotificationCategory,
} from "@/types/loyalty"
import type { RewardVoucher } from "@/types/reward"

export const CAMPAIGN_CATEGORY_LABELS: Record<CampaignCategory, string> = {
  new_collections: "New Collections",
  festival_offers: "Festival Offers",
  birthday_rewards: "Birthday Rewards",
  loyalty_updates: "Loyalty Updates",
  special_invitations: "Special Invitations",
  general_announcements: "General Announcements",
}

export const CAMPAIGN_AUDIENCE_LABELS: Record<CampaignAudience, string> = {
  all: "All Customers",
  new: "New Customers",
  regular: "Regular Customers",
  vip: "VIP Customers",
  inactive: "Inactive Customers",
  nearing_reward: "Customers Nearing a Reward",
  available_vouchers: "Customers with Available Vouchers",
  upcoming_birthdays: "Customers with Upcoming Birthdays",
}

/**
 * Maps any of the 6 campaign categories onto the 5 customer notification categories
 * so customer preferences are always respected cleanly.
 */
export function mapCampaignCategoryToNotificationCategory(
  category: CampaignCategory
): CustomerNotificationCategory {
  switch (category) {
    case "new_collections":
      return "new_collections"
    case "festival_offers":
      return "special_invitations"
    case "birthday_rewards":
      return "birthday_gifts"
    case "loyalty_updates":
      return "loyalty_updates"
    case "special_invitations":
      return "special_invitations"
    case "general_announcements":
      return "store_announcements"
  }
}

/**
 * Computes days until a customer's next birthday (0..365) from the reference date,
 * handling December -> January year wrap cleanly.
 */
export function getDaysUntilBirthday(
  birthdayIso: string,
  referenceIso = REFERENCE_TODAY_ISO
): number | null {
  if (!birthdayIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthdayIso)) return null
  const ref = new Date(`${referenceIso}T00:00:00`)
  const [, monthStr, dayStr] = birthdayIso.split("-")
  const month = Number.parseInt(monthStr, 10) - 1
  const day = Number.parseInt(dayStr, 10)
  if (Number.isNaN(month) || Number.isNaN(day)) return null

  let nextBday = new Date(ref.getFullYear(), month, day)
  if (nextBday.getTime() < ref.getTime()) {
    nextBday = new Date(ref.getFullYear() + 1, month, day)
  }
  return Math.round((nextBday.getTime() - ref.getTime()) / 86_400_000)
}

export function isBirthdayUpcomingOrCurrentMonth(
  birthdayIso: string,
  windowDays = 35
): boolean {
  if (!birthdayIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthdayIso)) return false
  // Include customers whose birthday falls in the current month (e.g. December)
  const currentMonth = REFERENCE_TODAY_ISO.slice(5, 7)
  if (birthdayIso.slice(5, 7) === currentMonth) return true
  const days = getDaysUntilBirthday(birthdayIso)
  return days !== null && days <= windowDays
}

/**
 * Evaluates which customers match a campaign's target audience
 * using Phase 3 segmentation and Phase 6 eligible voucher data.
 */
export function getTargetedCustomersForAudience(
  audience: CampaignAudience,
  customers: Customer[],
  vouchers: RewardVoucher[],
  birthdayWindowDays = 35
): Customer[] {
  const eligibleVoucherCustomerIds = new Set(
    vouchers.filter((v) => v.status === "eligible").map((v) => v.customerId)
  )

  switch (audience) {
    case "all":
      return customers
    case "new":
      return customers.filter((c) => matchesCustomerSegment(c, "new"))
    case "regular":
      return customers.filter((c) => matchesCustomerSegment(c, "regular"))
    case "vip":
      return customers.filter(
        (c) => c.status === "vip" || c.tier === "Platinum"
      )
    case "inactive":
      return customers.filter((c) => matchesCustomerSegment(c, "inactive"))
    case "nearing_reward":
      return customers.filter((c) => matchesCustomerSegment(c, "nearing_reward"))
    case "available_vouchers":
      return customers.filter((c) => eligibleVoucherCustomerIds.has(c.id))
    case "upcoming_birthdays":
      return customers.filter((c) =>
        isBirthdayUpcomingOrCurrentMonth(c.birthday, birthdayWindowDays)
      )
    default:
      return customers
  }
}

/**
 * Computes live in-app prototype analytics directly from the shared customer
 * notification store (`vastra_customer_notifications_v1`).
 */
export function computeCampaignAnalytics(
  campaign: Campaign,
  allNotifications: CustomerNotification[]
): CampaignAnalytics {
  const linked = allNotifications.filter((n) => n.campaignId === campaign.id)
  const notificationsCreated = linked.length
  const readNotifications = linked.filter((n) => n.read).length
  const unreadNotifications = Math.max(0, notificationsCreated - readNotifications)
  const readPercentage =
    notificationsCreated > 0
      ? Math.round((readNotifications / notificationsCreated) * 100)
      : 0

  return {
    targetedCustomers: campaign.targetedCustomerIds.length,
    notificationsCreated,
    readNotifications,
    unreadNotifications,
    readPercentage,
    skippedByPreferences: campaign.skippedByPreferencesCount,
  }
}

export function formatScheduleRange(
  startDateTime: string,
  endDateTime: string
): string {
  const formatOne = (dt: string) => {
    const parsed = new Date(dt)
    if (Number.isNaN(parsed.getTime())) return dt
    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    })
  }
  return `${formatOne(startDateTime)} – ${formatOne(endDateTime)}`
}
