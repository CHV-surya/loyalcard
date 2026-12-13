import type {
  BirthdayCampaignConfig,
  BirthdayGrantRecord,
  Campaign,
} from "@/types/campaign"

export const INITIAL_CAMPAIGNS: Campaign[] = [
  {
    id: "cmp-winter-handloom",
    name: "Winter Handloom Edit Launch",
    title: "Winter Handloom Edit Has Arrived",
    message:
      "Explore rich Banarasi brocades, velvet jackets, and heirloom pashminas freshly curated at our Indiranagar flagship boutique.",
    category: "new_collections",
    audience: "all",
    deliveryChannel: "in_app",
    schedule: {
      startDateTime: "2026-12-10T10:30",
      endDateTime: "2026-12-28T20:30",
    },
    status: "active",
    bannerPreset: "winter-handloom",
    targetedCustomerIds: [
      "cust-1042",
      "cust-0894",
      "cust-1185",
      "cust-1108",
      "cust-1204",
      "cust-0972",
    ],
    notifiedCustomerIds: ["cust-1042"],
    skippedByPreferencesCount: 0,
    createdBy: "Meera Deshmukh",
    createdAt: "2026-12-09",
    launchedAt: "2026-12-10",
  },
  {
    id: "cmp-spring-vip-preview",
    name: "Spring Weaves VIP Preview",
    title: "Private Preview Invitation: Spring Weaves",
    message:
      "Enjoy 48-hour priority boutique access with complimentary artisanal chai before our Chanderi & Jamdani spring edit opens publicly.",
    category: "special_invitations",
    audience: "vip",
    deliveryChannel: "in_app",
    schedule: {
      startDateTime: "2026-12-18T11:00",
      endDateTime: "2026-12-22T20:00",
    },
    status: "scheduled",
    bannerPreset: "vip-preview",
    targetedCustomerIds: ["cust-1042", "cust-0894", "cust-1108", "cust-0972", "cust-0749"],
    notifiedCustomerIds: [],
    skippedByPreferencesCount: 0,
    createdBy: "Meera Deshmukh",
    createdAt: "2026-12-12",
  },
  {
    id: "cmp-nearing-reward-nudge",
    name: "Almost There — 1 Free Shirt Reminder",
    title: "You Are Just 1–2 Stamps from 1 Free Shirt",
    message:
      "Visit our flagship boutique this week to complete your 8-stamp VASTRA card and unlock your complimentary signature linen shirt.",
    category: "loyalty_updates",
    audience: "nearing_reward",
    deliveryChannel: "in_app",
    schedule: {
      startDateTime: "2026-12-14T10:30",
      endDateTime: "2026-12-31T20:30",
    },
    status: "draft",
    bannerPreset: "festive-gold",
    targetedCustomerIds: ["cust-1042", "cust-1185", "cust-1204", "cust-1139", "cust-1091"],
    notifiedCustomerIds: [],
    skippedByPreferencesCount: 0,
    createdBy: "Rohan Kulkarni",
    createdAt: "2026-12-13",
  },
  {
    id: "cmp-diwali-festive-2026",
    name: "Diwali Couture & Handloom Soiree",
    title: "Festive Evening Hours & Silk Care Privileges",
    message:
      "Thank you for celebrating Diwali with VASTRA. Complimentary garment steaming and silk care consultations were featured throughout the festival week.",
    category: "festival_offers",
    audience: "regular",
    deliveryChannel: "in_app",
    schedule: {
      startDateTime: "2026-10-25T10:30",
      endDateTime: "2026-11-05T21:00",
    },
    status: "completed",
    bannerPreset: "festive-gold",
    targetedCustomerIds: ["cust-1042", "cust-1185", "cust-1204", "cust-1139", "cust-1091"],
    notifiedCustomerIds: ["cust-1042", "cust-1185", "cust-1204"],
    skippedByPreferencesCount: 0,
    createdBy: "Meera Deshmukh",
    createdAt: "2026-10-20",
    launchedAt: "2026-10-25",
  },
]

export const INITIAL_BIRTHDAY_CONFIG: BirthdayCampaignConfig = {
  enabled: true,
  title: "Happy Birthday from VASTRA Atelier!",
  message:
    "Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style.",
  rewardHighlight: "Complimentary Silk Care Gift + Optional 1 Bonus Stamp",
  grantBonusStamp: true,
  daysAheadWindow: 35,
}

export const INITIAL_BIRTHDAY_GRANTS: BirthdayGrantRecord[] = [
  {
    id: "bdg-2026-1042",
    customerId: "cust-1042",
    membershipId: "VST-1042",
    customerName: "Ananya Sharma",
    birthdayYear: 2026,
    bonusStampAwarded: false,
    sentDate: "2026-11-10",
    staffName: "Meera Deshmukh",
    notificationId: "notif-c4",
  },
]
