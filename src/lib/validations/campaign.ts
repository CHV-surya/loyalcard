import { z } from "zod"

export const CAMPAIGN_CATEGORIES = [
  "new_collections",
  "festival_offers",
  "birthday_rewards",
  "loyalty_updates",
  "special_invitations",
  "general_announcements",
] as const

export const CAMPAIGN_AUDIENCES = [
  "all",
  "new",
  "regular",
  "vip",
  "inactive",
  "nearing_reward",
  "available_vouchers",
  "upcoming_birthdays",
] as const

export const CAMPAIGN_CHANNELS = [
  "in_app",
  "in_app_email_future",
  "in_app_whatsapp_future",
] as const

export const CAMPAIGN_BANNER_PRESETS = [
  "winter-handloom",
  "festive-gold",
  "birthday-celebration",
  "vip-preview",
  "atelier-announcement",
  "custom",
] as const

export const campaignFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Campaign name must be at least 3 characters")
      .max(80, "Campaign name cannot exceed 80 characters"),
    title: z
      .string()
      .trim()
      .min(4, "Notification title must be at least 4 characters")
      .max(100, "Title cannot exceed 100 characters"),
    message: z
      .string()
      .trim()
      .min(10, "Message must be at least 10 characters")
      .max(450, "Message cannot exceed 450 characters"),
    category: z.enum(CAMPAIGN_CATEGORIES),
    audience: z.enum(CAMPAIGN_AUDIENCES),
    deliveryChannel: z.enum(CAMPAIGN_CHANNELS),
    startDateTime: z
      .string()
      .min(1, "Start date and time are required"),
    endDateTime: z
      .string()
      .min(1, "End date and time are required"),
    bannerPreset: z.enum(CAMPAIGN_BANNER_PRESETS),
  })
  .refine((data) => data.endDateTime > data.startDateTime, {
    message: "End date & time must be after the start date & time",
    path: ["endDateTime"],
  })

export type CampaignFormValues = z.infer<typeof campaignFormSchema>
