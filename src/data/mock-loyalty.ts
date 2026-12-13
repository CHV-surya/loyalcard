import type {
  CollectionHighlight,
  CustomerReward,
  StoreAnnouncement,
} from "@/types/loyalty"

export const LOYALTY_PROGRAM_CONFIG = {
  programName: "VASTRA Atelier Circle",
  stampsRequired: 8,
  rewardGoalTitle: "1 Free Signature Shirt",
  rewardGoalSummary: "8 stamps = 1 Free Shirt or Handwoven Kurta",
} as const

export const CUSTOMER_REWARDS_CATALOGUE: Omit<CustomerReward, "status" | "unlockGuide">[] = [
  {
    id: "rew-free-shirt",
    title: "1 Free Signature Linen Shirt",
    subtitle: "Complete all 8 stamps on your VASTRA card",
    description:
      "Celebrate your 8th stamp with a complimentary VASTRA signature handwoven linen shirt or classic everyday kurta from our flagship boutique.",
    category: "Signature Apparel",
    stampsRequired: 8,
    expiryText: "Valid 60 days after unlocking",
    voucherCode: "VST-SHIRT-800",
    terms: [
      "Unlocked automatically upon reaching 8 stamps.",
      "Redeemable in-store at the VASTRA Indiranagar Flagship.",
      "Applicable on signature shirts & everyday kurtas up to ₹6,500.",
    ],
  },
  {
    id: "rew-gift-credit",
    title: "₹500 Atelier Gift Credit",
    subtitle: "Unlock at 6 stamps · Redeemable on your next purchase",
    description:
      "Enjoy ₹500 privilege credit towards any Chanderi, Tussar, or Festive Pret garment on your upcoming store visit.",
    category: "Atelier Voucher",
    stampsRequired: 6,
    expiryText: "Valid until 30 Apr 2027",
    voucherCode: "VST-GIFT-500",
    terms: [
      "Applicable on bills of ₹3,500 and above.",
      "Present your VASTRA membership QR at billing to apply credit.",
    ],
  },
  {
    id: "rew-alteration",
    title: "Complimentary Bespoke Alteration",
    subtitle: "Unlock at 4 stamps · Master tailor in-house fitting",
    description:
      "Experience precision bespoke finishing and silhouette tailoring by our flagship master tailor on any VASTRA garment.",
    category: "Bespoke Service",
    stampsRequired: 4,
    expiryText: "Valid until 31 Mar 2027",
    voucherCode: "VST-TAILOR-408",
    terms: [
      "Complimentary for one garment per visit.",
      "48-hour express boutique turnaround included.",
    ],
  },
  {
    id: "rew-preview",
    title: "Special Collection Access",
    subtitle: "Unlock at 5 stamps · 48-hour early preview pass",
    description:
      "Step into our boutique two days ahead of public release to browse and reserve limited-edition Banarasi and Jamdani handlooms.",
    category: "VIP Preview",
    stampsRequired: 5,
    expiryText: "Spring Handloom Preview · Feb 2027",
    voucherCode: "VST-VIP-050",
    terms: [
      "Includes complimentary artisanal chai and one guest invitation.",
      "Preview dates are shared via VASTRA in-app notifications.",
    ],
  },
  {
    id: "rew-styling",
    title: "Private Festive Styling Session",
    subtitle: "Unlock at 8 stamps · Personal wardrobe curation",
    description:
      "Enjoy a 45-minute private styling appointment with a senior VASTRA curator tailored for festive or wedding occasions.",
    category: "VIP Preview",
    stampsRequired: 8,
    expiryText: "By appointment · Flagship Atelier",
    voucherCode: "VST-STYLE-880",
    terms: [
      "Prior appointment requested 24 hours in advance.",
      "Includes complimentary lookbook curation and bespoke fitting.",
    ],
  },
]

export const STORE_ANNOUNCEMENTS: StoreAnnouncement[] = [
  {
    id: "ann-01",
    badge: "Boutique News",
    title: "Extended Festive Evening Hours",
    summary:
      "Our Indiranagar flagship now welcomes patrons until 9:00 PM on Fridays and Saturdays for unhurried styling.",
    dateLabel: "Updated Today",
  },
  {
    id: "ann-02",
    badge: "Atelier Care",
    title: "Complimentary Steam & Silk Refresh",
    summary:
      "Bring any past VASTRA handloom piece this month for complimentary garment steaming while you browse.",
    dateLabel: "December 2026",
  },
]

export const COLLECTION_HIGHLIGHTS: CollectionHighlight[] = [
  {
    id: "col-01",
    title: "Winter Handloom Edit",
    season: "New Arrival",
    tagline: "Velvet jackets, heirloom pashminas, and deep forest brocades.",
    fabricNote: "Banarasi Silk & Handwoven Wool",
    accentTone: "forest",
  },
  {
    id: "col-02",
    title: "Chanderi Festive Pret",
    season: "Limited Weave",
    tagline: "Featherlight gold-bordered kurtas crafted for intimate evenings.",
    fabricNote: "Pure Chanderi Cotton-Silk",
    accentTone: "gold",
  },
  {
    id: "col-03",
    title: "Classic Raw Silk & Linen",
    season: "Flagship Staple",
    tagline: "Breathable tailored silhouettes in ivory, sage, and charcoal.",
    fabricNote: "Handspun Linen & Raw Silk",
    accentTone: "ivory",
  },
]
