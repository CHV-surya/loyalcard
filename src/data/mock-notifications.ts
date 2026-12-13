import type { CustomerNotification, NotificationItem } from "@/types/loyalty"

export const INITIAL_CUSTOMER_NOTIFICATIONS: CustomerNotification[] = [
  {
    id: "notif-c1",
    title: "2 Stamps Away from 1 Free Shirt",
    preview: "Your VASTRA card now holds 6 of 8 stamps after your recent visit.",
    details:
      "Thank you for visiting our Indiranagar flagship. Your Chanderi Festive Kurta Set purchase brought your digital loyalty card to 6/8 stamps. Just two more qualifying visits will unlock 1 Free Signature Linen Shirt.",
    timestamp: "2 hours ago",
    category: "loyalty_updates",
    read: false,
    actionLabel: "Open Loyalty Card",
    actionHref: "/customer/card",
  },
  {
    id: "notif-c2",
    title: "Winter Handloom Edit Has Arrived",
    preview: "Explore velvet jackets, Banarasi brocades, and winter weaves in-store.",
    details:
      "Our curated Winter Handloom Edit is now on display at the VASTRA Flagship Boutique. Discover rich forest greens, antique zari weaves, and bespoke winter layers handcrafted by master artisans.",
    timestamp: "Yesterday",
    category: "new_collections",
    read: false,
    actionLabel: "View Rewards",
    actionHref: "/customer/rewards",
    campaignId: "cmp-winter-handloom",
    customerId: "cust-1042",
    campaignCategoryLabel: "New Collections",
  },
  {
    id: "notif-c3",
    title: "Private Preview Invitation: Spring Weaves",
    preview: "You are invited to a 48-hour member-only showcase with refreshments.",
    details:
      "As a valued VASTRA Atelier Circle patron, you have priority access to preview our upcoming Spring Chanderi & Jamdani weaves before public release. Bring one companion and enjoy artisanal chai with our curators.",
    timestamp: "2 days ago",
    category: "special_invitations",
    read: false,
    actionLabel: "View My Pass",
    actionHref: "/customer/card",
  },
  {
    id: "notif-c4",
    title: "Your Birthday Gift Privilege Awaits",
    preview: "Celebrate your birthday month with a complimentary styling surprise.",
    details:
      "During your birthday month, enjoy a complimentary bespoke silk pocket square or muslin garment care wrap alongside your boutique visit. Simply present your VASTRA membership QR at the counter.",
    timestamp: "5 days ago",
    category: "birthday_gifts",
    read: true,
    actionLabel: "Open Profile",
    actionHref: "/customer/profile",
  },
  {
    id: "notif-c5",
    title: "Extended Weekend Flagship Hours",
    preview: "Now open until 9:00 PM on Fridays and Saturdays for evening styling.",
    details:
      "To make festive shopping more relaxed, the VASTRA Flagship Boutique in Indiranagar is now open from 10:30 AM to 9:00 PM every Friday and Saturday throughout December.",
    timestamp: "1 week ago",
    category: "store_announcements",
    read: true,
  },
]

export const MOCK_ADMIN_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-a1",
    title: "Customer Management Active",
    message:
      "Store Admin dashboard analytics and customer directory are synchronized with prototype storage.",
    timestamp: "Just now",
    category: "store",
    read: false,
  },
  {
    id: "notif-a2",
    title: "6 Members Close to Reward Milestone",
    message:
      "Six returning VASTRA patrons have 6–7 stamps on their loyalty cards and are 1–2 visits away from redemption.",
    timestamp: "1 hour ago",
    category: "stamp",
    read: false,
  },
  {
    id: "notif-a3",
    title: "Festive Preview Campaign Drafted",
    message:
      "Campaign placeholder queued for upcoming workflow activation.",
    timestamp: "Yesterday",
    category: "collection",
    read: true,
  },
]
