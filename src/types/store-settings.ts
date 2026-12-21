export interface PublicStoreInfoDto {
  storeName: string
  tagline: string
  storeTitle: string
  location: string
  hours: string
  supportPhone: string
  supportEmail: string
  stampsPerPurchase: number
  stampsPerCard: number
  completionRewardTitle: string
  duplicateStampCooldownSeconds: number
  silverBirthdayBenefitInr: number
  goldBirthdayBenefitInr: number
  platinumBirthdayBenefitInr: number
  updatedAt: string | null
}

export interface StoreSettingsDto extends PublicStoreInfoDto {
  birthdayCampaignEnabled: boolean
  birthdayTitle: string
  birthdayMessage: string
  birthdayRewardHighlight: string
  birthdayGrantBonusStamp: boolean
  birthdayLookaheadDays: number
  manharDiscountPercent: number
  storeTimezone: string
  birthdayBenefitMode: "capped_credit" | "discount"
  phonepeQrImageUrl: string
  adminWhatsappNumber: string
}

export const DEFAULT_LEGACY_COMPLETION_REWARD_TITLE =
  "1 Free Signature Linen Shirt"

export const DEFAULT_PUBLIC_STORE_INFO: PublicStoreInfoDto = {
  storeName: "MANHAR",
  tagline: "MANHAR Shopping Mall",
  storeTitle: "MANHAR Shopping Mall",
  location: "Flagship Boutique, Indiranagar, Bengaluru",
  hours: "10:30 AM – 8:30 PM · Open All Days",
  supportPhone: "+91 80 4128 9400",
  supportEmail: "concierge@manharatelier.in",
  stampsPerPurchase: 1,
  stampsPerCard: 8,
  completionRewardTitle: DEFAULT_LEGACY_COMPLETION_REWARD_TITLE,
  duplicateStampCooldownSeconds: 45,
  silverBirthdayBenefitInr: 500,
  goldBirthdayBenefitInr: 500,
  platinumBirthdayBenefitInr: 700,
  updatedAt: null,
}
