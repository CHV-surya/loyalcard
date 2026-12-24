import "server-only"

import type {
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  stampTransactions,
  storeBills,
  rewardDefinitions,
  rewardVouchers,
  rewardRedemptions,
  campaigns,
  campaignAudiences,
  customerNotifications,
  notificationPreferences,
  birthdayRewardGrants,
  storeSettings,
} from "@/db/schema"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_VIZAG_LOCATION_ID,
} from "@/constants/businesses"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  normalizeTierCode,
  tierCodeToLabel,
} from "@/lib/membership-rules"
import {
  evaluateBadgeExpiry,
  partitionCurrentCycleBadges,
  toStoreCalendarDateIso,
} from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import type {
  MembershipRewardType,
  MembershipTierAssignmentRecord,
  MembershipTierConfig,
} from "@/types/membership"
import type {
  EligibleVoucherSummary,
  StoreBillRecord,
} from "@/types/billing"
import type {
  Customer,
  CustomerActivity,
  CustomerGender,
  CustomerTier,
  PurchaseRecord,
  RewardRedemption as CustomerRewardHistoryItem,
  StampTransaction as CustomerStampHistoryItem,
} from "@/types/customer"
import type { StampTransactionRecord } from "@/types/stamp"
import type {
  RewardCategory,
  RewardDefinition,
  RewardImagePreset,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"
import type {
  BirthdayCampaignConfig,
  BirthdayGrantRecord,
  Campaign,
  CampaignBannerPreset,
} from "@/types/campaign"
import type {
  BadgeBillSummary,
  CustomerNotification,
  NotificationPreferences,
} from "@/types/loyalty"

/* ---------------- Enum Bidirectional Mappers ---------------- */

export function dbTierToUi(tier: string | null | undefined): CustomerTier {
  return tierCodeToLabel(tier)
}

export function uiTierToDb(
  tier: string | null | undefined
): "silver" | "gold" | "platinum" {
  return normalizeTierCode(tier)
}

export function dbGenderToUi(
  gender: string | null | undefined
): CustomerGender | undefined {
  switch (gender) {
    case "female":
      return "Female"
    case "male":
      return "Male"
    case "non_binary":
      return "Non-binary"
    case "prefer_not_to_say":
      return "Prefer not to say"
    default:
      return undefined
  }
}

export function uiGenderToDb(
  gender: string | null | undefined
): "female" | "male" | "non_binary" | "prefer_not_to_say" | null {
  switch (gender) {
    case "Female":
    case "female":
      return "female"
    case "Male":
    case "male":
      return "male"
    case "Non-binary":
    case "non_binary":
      return "non_binary"
    case "Prefer not to say":
    case "prefer_not_to_say":
      return "prefer_not_to_say"
    default:
      return null
  }
}

export function dbRewardCategoryToUi(category: string): RewardCategory {
  switch (category) {
    case "signature_apparel":
      return "Signature Apparel"
    case "atelier_voucher":
      return "Atelier Voucher"
    case "bespoke_service":
      return "Bespoke Service"
    case "vip_preview":
      return "VIP Preview"
    default:
      return "Atelier Voucher"
  }
}

export function uiRewardCategoryToDb(
  category: string
): "signature_apparel" | "atelier_voucher" | "bespoke_service" | "vip_preview" {
  switch (category) {
    case "Signature Apparel":
    case "signature_apparel":
      return "signature_apparel"
    case "Atelier Voucher":
    case "atelier_voucher":
      return "atelier_voucher"
    case "Bespoke Service":
    case "bespoke_service":
      return "bespoke_service"
    case "VIP Preview":
    case "vip_preview":
      return "vip_preview"
    default:
      return "atelier_voucher"
  }
}

/* ---------------- Date & Time Formatters ---------------- */

export function toIsoDate(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString().slice(0, 10)
  if (typeof value === "string") return value.slice(0, 10)
  return value.toISOString().slice(0, 10)
}

export function toTimeLabel(value: Date | string): string {
  const dt = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(dt.getTime())) return "12:00 PM"
  return dt.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  })
}

export function toRelativeTimestamp(value: Date | string): string {
  const dt = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(dt.getTime())) return "Recently"
  const diffMs = Date.now() - dt.getTime()
  const diffMin = Math.floor(diffMs / 60_000)
  if (diffMin < 1) return "Just now"
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return "Yesterday"
  if (diffDays < 7) return `${diffDays} days ago`
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export function toLocalDateTimeInput(value: Date | string): string {
  const dt = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 16)
  // Format as YYYY-MM-DDTHH:mm in IST (+05:30)
  const ist = new Date(dt.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().slice(0, 16)
}

export function parseLocalDateTimeToDate(value: string): Date {
  if (!value) return new Date()
  if (value.includes("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed
  }
  const normalized = value.length === 16 ? `${value}:00+05:30` : `${value}+05:30`
  const parsed = new Date(normalized)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

/* ---------------- Entity DTO Mappers ---------------- */

export function mapStampTransactionToDto(
  row: typeof stampTransactions.$inferSelect
): StampTransactionRecord {
  const issuedAt = new Date(row.issuedAt)
  return {
    transactionId: row.transactionCode,
    customerId: row.customerId,
    membershipId: row.membershipCodeSnapshot,
    customerName: row.customerNameSnapshot,
    date: toIsoDate(issuedAt),
    time: toTimeLabel(issuedAt),
    timestampIso: issuedAt.toISOString(),
    stampsIssued: row.stampsIssued,
    previousStamps: row.previousStamps,
    newStamps: row.newStamps,
    stampsThreshold: row.stampsThresholdSnapshot,
    staffName: row.staffNameSnapshot,
    staffRole: row.staffRoleSnapshot,
    purchaseAmountInr:
      row.purchaseAmountInr !== null ? Number(row.purchaseAmountInr) : undefined,
    purchaseNote: row.purchaseNote ?? undefined,
    invoiceNumber: row.invoiceNumber ?? `INV-${row.transactionCode.slice(-4)}`,
    status: row.status,
    rewardUnlockedTitle: row.rewardUnlockedTitleSnapshot ?? undefined,
  }
}

export function resolveLocationShortNameById(
  locationId?: string | null
): string | null {
  if (!locationId) return null
  if (locationId === ATTACH_VIZAG_LOCATION_ID) return "Vizag"
  if (locationId === ATTACH_BOBBILI_LOCATION_ID) return "Bobbili"
  return null
}

export function mapStoreBillToDto(
  row: typeof storeBills.$inferSelect
): StoreBillRecord {
  const billedAt = new Date(row.billedAt)
  const originalAmount = Number(row.originalAmountInr)
  const storedRegular = Number(row.regularItemsAmountInr ?? 0)
  const storedOffer = Number(row.offerItemsAmountInr ?? 0)
  const hasCategoryBreakdown = storedRegular > 0 || storedOffer > 0
  const discountAmount = Number(row.discountAmountInr)
  return {
    id: row.id,
    billCode: row.billCode,
    manualBillNumber: row.manualBillNumber ?? undefined,
    customerId: row.customerId ?? "",
    membershipId: row.membershipCodeSnapshot,
    customerName: row.customerNameSnapshot,
    membershipTier: dbTierToUi(row.membershipTierSnapshot),
    qualifyingThresholdInr: Number(row.qualifyingThresholdSnapshotInr),
    originalAmountInr: originalAmount,
    regularItemsAmountInr: hasCategoryBreakdown ? storedRegular : originalAmount,
    offerItemsAmountInr: hasCategoryBreakdown ? storedOffer : 0,
    manharOfferDiscountInr: Number(row.manharOfferDiscountInr ?? 0),
    offerItemDiscountInr: Number(row.offerItemDiscountInr ?? 0),
    itemDescription: row.itemDescription ?? undefined,
    appliedVoucherCode: row.appliedVoucherCodeSnapshot ?? undefined,
    appliedRewardName: row.appliedRewardNameSnapshot ?? undefined,
    manharDiscountPercent: Number(row.manharDiscountPercentSnapshot ?? 0),
    membershipBenefitSharePercent: Number(
      row.membershipBenefitSharePercentSnapshot ?? 0
    ),
    manharBaseDiscountInr: Number(row.manharBaseDiscountInr ?? 0),
    manharMemberDiscountInr: Number(row.manharMemberDiscountInr ?? 0),
    birthdayBenefitApplied: Boolean(row.birthdayBenefitApplied),
    birthdayBenefitMode:
      row.birthdayBenefitModeSnapshot === "discount"
        ? "discount"
        : row.birthdayBenefitModeSnapshot === "capped_credit"
          ? "capped_credit"
          : undefined,
    birthdayBenefitAmountInr: Number(row.birthdayBenefitAmountInr ?? 0),
    voucherDiscountAmountInr: Number(row.voucherDiscountAmountInr ?? 0),
    discountAmountInr: discountAmount,
    totalSavedInr: discountAmount,
    finalPayableAmountInr: Number(row.finalPayableAmountInr),
    isExchangePurchase: Boolean(row.isExchangePurchase),
    badgeEarned: row.badgeEarned,
    staffName: row.staffNameSnapshot,
    staffRole: row.staffRoleSnapshot,
    locationId: row.locationId ?? null,
    transactionLocationShortName: resolveLocationShortNameById(row.locationId),
    date: toIsoDate(billedAt),
    time: toTimeLabel(billedAt),
    timestampIso: billedAt.toISOString(),
  }
}

export function mapEligibleVoucherSummary(
  row: typeof rewardVouchers.$inferSelect
): EligibleVoucherSummary {
  return {
    voucherCode: row.voucherCode,
    rewardId: row.rewardId,
    rewardName: row.rewardNameSnapshot,
    rewardType:
      (row.rewardTypeSnapshot as MembershipRewardType | "catalogue" | null) ??
      "catalogue",
    rewardPercent:
      row.rewardPercentSnapshot !== null
        ? Number(row.rewardPercentSnapshot)
        : undefined,
    rewardMaxValueInr:
      row.rewardMaxValueSnapshotInr !== null
        ? Number(row.rewardMaxValueSnapshotInr)
        : undefined,
    requiredStamps: row.requiredStampsSnapshot,
    resetsLoyaltyCycle: row.resetsLoyaltyCycleSnapshot,
    expiryDate: toIsoDate(row.expiryDate),
  }
}

export function mapCustomerToDto(params: {
  profile: typeof customerProfiles.$inferSelect
  membership: typeof loyaltyMemberships.$inferSelect | null | undefined
  stamps?: (typeof stampTransactions.$inferSelect)[]
  vouchers?: (typeof rewardVouchers.$inferSelect)[]
  redemptions?: (typeof rewardRedemptions.$inferSelect)[]
  bills?: (typeof storeBills.$inferSelect)[]
  tierConfig?: MembershipTierConfig
  tierAssignments?: (typeof membershipTierAssignments.$inferSelect)[]
}): Customer {
  const { profile, membership } = params
  const stamps = [...(params.stamps ?? [])].sort(
    (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime()
  )
  const vouchers = params.vouchers ?? []
  const redemptions = [...(params.redemptions ?? [])].sort(
    (a, b) =>
      new Date(b.redeemedAt).getTime() - new Date(a.redeemedAt).getTime()
  )

  const eligibleVoucherCount = vouchers.filter(
    (v) => v.status === "eligible"
  ).length

  const customerHomeLocName = resolveLocationShortNameById(profile.locationId)
  const purchases: PurchaseRecord[] = stamps
    .filter((st) => st.source !== "REGISTRATION_APPROVAL")
    .map((st) => {
      const txnLocName = resolveLocationShortNameById(st.locationId)
      return {
        id: st.id,
        invoiceNumber: st.invoiceNumber ?? `INV-${st.transactionCode.slice(-4)}`,
        date: toIsoDate(st.issuedAt),
        itemsSummary: st.purchaseNote ?? "Flagship Boutique Purchase",
        category:
          st.source === "birthday_bonus"
            ? "Birthday Privilege"
            : "Boutique Purchase",
        amountInr: st.purchaseAmountInr !== null ? Number(st.purchaseAmountInr) : 0,
        stampsEarned: st.stampsIssued,
        locationId: st.locationId ?? null,
        transactionLocationShortName: txnLocName,
        customerHomeLocationShortName: customerHomeLocName,
        isCrossLocation: Boolean(
          st.locationId && profile.locationId && st.locationId !== profile.locationId
        ),
      }
    })

  const bills = params.bills ?? []
  const now = new Date()
  const currentCycleNumber = membership?.currentCycleNumber ?? 1
  const billByStampId = new Map<string, typeof storeBills.$inferSelect>()
  const billByCode = new Map<string, typeof storeBills.$inferSelect>()
  for (const b of bills) {
    if (b.customerId !== profile.id) continue
    if (b.stampTransactionId && !billByStampId.has(b.stampTransactionId)) {
      billByStampId.set(b.stampTransactionId, b)
    }
    if (b.billCode && !billByCode.has(b.billCode.toUpperCase())) {
      billByCode.set(b.billCode.toUpperCase(), b)
    }
  }

  const toBillSummary = (
    b: typeof storeBills.$inferSelect | undefined
  ): BadgeBillSummary | null => {
    if (!b || b.customerId !== profile.id) return null
    const originalAmount = Number(b.originalAmountInr)
    const storedRegular = Number(b.regularItemsAmountInr ?? 0)
    const storedOffer = Number(b.offerItemsAmountInr ?? 0)
    const hasCategoryBreakdown = storedRegular > 0 || storedOffer > 0
    return {
      billId: b.id,
      billCode: b.manualBillNumber || b.billCode,
      purchaseDate: toStoreCalendarDateIso(b.billedAt, DEFAULT_STORE_TIMEZONE),
      purchaseTime: toTimeLabel(b.billedAt),
      regularItemsAmountInr: hasCategoryBreakdown ? storedRegular : originalAmount,
      manharOfferDiscountInr: Number(b.manharOfferDiscountInr ?? 0),
      offerItemsAmountInr: hasCategoryBreakdown ? storedOffer : 0,
      offerItemDiscountInr: Number(b.offerItemDiscountInr ?? 0),
      membershipDiscountInr: Number(b.manharMemberDiscountInr ?? 0),
      totalBillInr: originalAmount,
      totalSavedInr: Number(b.discountAmountInr ?? 0),
      finalPayableAmountInr: Number(b.finalPayableAmountInr),
      membershipTier: b.membershipTierSnapshot,
      birthdayBenefitAmountInr: Number(b.birthdayBenefitAmountInr ?? 0),
    }
  }

  const stampHistory: CustomerStampHistoryItem[] = stamps.map((st) => {
    const expiryEval = evaluateBadgeExpiry({
      issuedAt: st.issuedAt,
      storedExpiryDateIso: st.expiryDate,
      now,
      timeZone: DEFAULT_STORE_TIMEZONE,
    })
    const linkedBill =
      billByStampId.get(st.id) ??
      (st.invoiceNumber
        ? billByCode.get(st.invoiceNumber.trim().toUpperCase())
        : undefined)
    const summary = toBillSummary(linkedBill)
    const txnLocationId = st.locationId ?? linkedBill?.locationId ?? null
    const txnLocName = resolveLocationShortNameById(txnLocationId)
    return {
      id: st.id,
      date: expiryEval.earnedDateIso,
      source: st.source,
      earnedDateIso: expiryEval.earnedDateIso,
      expiryDateIso: expiryEval.expiryDateIso,
      isExpired: expiryEval.isExpired,
      isCurrentCycle: st.cycleNumber === currentCycleNumber,
      cycleNumber: st.cycleNumber,
      billCode: summary?.billCode ?? st.invoiceNumber ?? undefined,
      billSummary: summary,
      stampsDelta: st.stampsIssued,
      balanceAfter: st.newStamps,
      reason: st.purchaseNote ?? "Flagship Boutique Purchase",
      staffName: st.staffNameSnapshot,
      locationId: txnLocationId,
      transactionLocationShortName: txnLocName,
      customerHomeLocationShortName: customerHomeLocName,
      isCrossLocation: Boolean(
        txnLocationId && profile.locationId && txnLocationId !== profile.locationId
      ),
    }
  })

  const rewardHistory: CustomerRewardHistoryItem[] = redemptions.map((rdm) => ({
    id: rdm.id,
    date: toIsoDate(rdm.redeemedAt),
    rewardName: rdm.rewardNameSnapshot,
    voucherCode: rdm.voucherCodeSnapshot,
    stampsUsed: rdm.stampsUsedSnapshot,
    staffName: rdm.staffNameSnapshot,
    status: "redeemed",
    membershipTier: rdm.membershipTierSnapshot
      ? dbTierToUi(rdm.membershipTierSnapshot)
      : undefined,
    originalPurchaseAmountInr:
      rdm.originalPurchaseAmountInr !== null
        ? Number(rdm.originalPurchaseAmountInr)
        : undefined,
    discountOrRewardValueInr:
      rdm.discountOrRewardValueInr !== null
        ? Number(rdm.discountOrRewardValueInr)
        : undefined,
    finalPayableAmountInr:
      rdm.finalPayableAmountInr !== null
        ? Number(rdm.finalPayableAmountInr)
        : undefined,
  }))

  const activities: CustomerActivity[] = [
    ...stamps.map((st) => ({
      id: `act-st-${st.id}`,
      date: toIsoDate(st.issuedAt),
      time: toTimeLabel(st.issuedAt),
      type: "stamp" as const,
      title:
        st.status === "card_completed"
          ? `Card Complete (${st.newStamps}/${st.stampsThresholdSnapshot} Stamps)`
          : `${st.stampsIssued} Stamp Issued (${st.newStamps}/${st.stampsThresholdSnapshot})`,
      description: `${st.purchaseNote ?? "Flagship Boutique Purchase"}${
        st.purchaseAmountInr && Number(st.purchaseAmountInr) > 0
          ? ` · ₹${Number(st.purchaseAmountInr).toLocaleString("en-IN")}`
          : ""
      } · Issued by ${st.staffNameSnapshot}.`,
    })),
    ...redemptions.map((rdm) => ({
      id: `act-rdm-${rdm.id}`,
      date: toIsoDate(rdm.redeemedAt),
      time: toTimeLabel(rdm.redeemedAt),
      type: "reward" as const,
      title: rdm.cycleResetApplied
        ? `Reward Redeemed · New Card Cycle Started`
        : `Reward Redeemed · ${rdm.rewardNameSnapshot}`,
      description: `Voucher ${rdm.voucherCodeSnapshot} verified by ${rdm.staffNameSnapshot}.`,
    })),
    {
      id: `act-reg-${profile.id}`,
      date: toIsoDate(profile.registrationDate),
      time: toTimeLabel(profile.createdAt),
      type: "registration" as const,
      title: "Joined MANHAR Atelier Circle",
      description: `Membership ${membership?.membershipCode ?? "VST-PENDING"} activated.`,
    },
  ].sort((a, b) => b.date.localeCompare(a.date))

  const normalizedTierCode = normalizeTierCode(membership?.tier)
  const resolvedTierConfig =
    params.tierConfig ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizedTierCode]
  const tierAssignments: MembershipTierAssignmentRecord[] = (
    params.tierAssignments ?? []
  ).map((a) => ({
    id: a.id,
    previousTier: a.previousTier ? dbTierToUi(a.previousTier) : null,
    newTier: dbTierToUi(a.newTier),
    membershipFeeSnapshotInr: Number(a.membershipFeeSnapshotInr),
    minQualifyingPurchaseSnapshotInr: Number(a.minQualifyingPurchaseSnapshotInr),
    assignedByName: a.assignedByNameSnapshot,
    notes: a.notes ?? undefined,
    assignedAt: new Date(a.assignedAt).toISOString(),
  }))

  const membershipStatus = membership?.status ?? "active"
  const isMembershipActive = membershipStatus === "active"
  const stampsPerCard =
    membership?.stampsPerCard ?? resolvedTierConfig.badgesRequired
  const evaluatedCurrentCycle = partitionCurrentCycleBadges({
    stamps,
    currentCycleNumber,
    stampsPerCard,
    now,
    timeZone: DEFAULT_STORE_TIMEZONE,
  })
  const currentStamps =
    evaluatedCurrentCycle.totalCycleCount > 0
      ? evaluatedCurrentCycle.activeCount
      : membership?.currentStamps ?? 0
  const expiredStampsCount = evaluatedCurrentCycle.expiredCount
  const isEligibleForNinthReward =
    isMembershipActive && currentStamps >= stampsPerCard

  return {
    id: profile.id,
    customerId: membership?.membershipCode ?? "VST-PENDING",
    fullName: profile.fullName,
    phone: profile.phone,
    email: profile.email,
    birthday: toIsoDate(profile.birthday),
    gender: dbGenderToUi(profile.gender),
    address: profile.address ?? undefined,
    registrationDate: toIsoDate(profile.registrationDate),
    status: isMembershipActive ? profile.status : "inactive",
    tier: dbTierToUi(membership?.tier),
    membershipStatus,
    isMembershipActive,
    lastQualifyingActivityDate: membership?.lastQualifyingActivityAt
      ? toIsoDate(membership.lastQualifyingActivityAt)
      : null,
    inactivatedAt: membership?.inactivatedAt
      ? new Date(membership.inactivatedAt).toISOString()
      : null,
    membershipFeePaidInr:
      membership?.membershipFeeInr !== null &&
      membership?.membershipFeeInr !== undefined
        ? Number(membership.membershipFeeInr)
        : resolvedTierConfig.membershipFeeInr,
    isEligibleForNinthReward,
    membershipTier: resolvedTierConfig,
    tierAssignments,
    totalVisits: profile.totalVisits,
    currentStamps,
    expiredStampsCount,
    stampsPerCard,
    totalStampsEarned: membership?.lifetimeStampsEarned ?? 0,
    availableRewards: isEligibleForNinthReward
      ? Math.max(1, eligibleVoucherCount)
      : eligibleVoucherCount,
    totalRewardsRedeemed: membership?.lifetimeRewardsRedeemed ?? redemptions.length,
    lastVisitDate: toIsoDate(profile.lastVisitDate ?? profile.registrationDate),
    purchases,
    bills: (params.bills ?? []).map(mapStoreBillToDto),
    stampHistory,
    rewardHistory,
    activities,
  }
}

export function mapRewardDefinitionToDto(
  row: typeof rewardDefinitions.$inferSelect
): RewardDefinition {
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    description: row.description,
    category: dbRewardCategoryToUi(row.category),
    requiredStamps: row.requiredStamps,
    validityDays: row.validityDays,
    availability: row.availability,
    resetsLoyaltyCycle: row.resetsLoyaltyCycle,
    membershipTierCode:
      row.membershipTierCode === "silver" ||
      row.membershipTierCode === "gold" ||
      row.membershipTierCode === "platinum"
        ? row.membershipTierCode
        : undefined,
    status: row.status === "active" ? "active" : "inactive",
    imagePreset: (row.imagePreset as RewardImagePreset) || "linen-shirt",
    customImageDataUrl: row.imageUrl ?? undefined,
    terms: Array.isArray(row.terms) ? row.terms : [],
    createdAt: toIsoDate(row.createdAt),
  }
}

export function mapVoucherToDto(params: {
  voucher: typeof rewardVouchers.$inferSelect
  customerName: string
  membershipCode: string
  redemption?: typeof rewardRedemptions.$inferSelect | null
}): RewardVoucher {
  const { voucher, customerName, membershipCode, redemption } = params
  return {
    voucherCode: voucher.voucherCode,
    rewardId: voucher.rewardId,
    rewardName: voucher.rewardNameSnapshot,
    rewardCategory: dbRewardCategoryToUi(voucher.rewardCategorySnapshot),
    requiredStamps: voucher.requiredStampsSnapshot,
    resetsLoyaltyCycle: voucher.resetsLoyaltyCycleSnapshot,
    membershipTierSnapshot: voucher.membershipTierSnapshot
      ? dbTierToUi(voucher.membershipTierSnapshot)
      : undefined,
    rewardTypeSnapshot:
      (voucher.rewardTypeSnapshot as
        | MembershipRewardType
        | "catalogue"
        | null) ?? undefined,
    rewardPercentSnapshot:
      voucher.rewardPercentSnapshot !== null
        ? Number(voucher.rewardPercentSnapshot)
        : undefined,
    rewardMaxValueSnapshotInr:
      voucher.rewardMaxValueSnapshotInr !== null
        ? Number(voucher.rewardMaxValueSnapshotInr)
        : undefined,
    customerId: voucher.customerId,
    membershipId: membershipCode,
    customerName,
    cycleNumber: voucher.cycleNumber,
    issuedDate: toIsoDate(voucher.issuedDate),
    expiryDate: toIsoDate(voucher.expiryDate),
    status: voucher.status,
    redeemedDate: redemption
      ? toIsoDate(redemption.redeemedAt)
      : voucher.redeemedAt
        ? toIsoDate(voucher.redeemedAt)
        : undefined,
    redeemedTime: redemption
      ? toTimeLabel(redemption.redeemedAt)
      : voucher.redeemedAt
        ? toTimeLabel(voucher.redeemedAt)
        : undefined,
    redeemedAtIso: redemption
      ? new Date(redemption.redeemedAt).toISOString()
      : voucher.redeemedAt
        ? new Date(voucher.redeemedAt).toISOString()
        : undefined,
    redeemedByStaff: redemption?.staffNameSnapshot,
    redeemedByRole: redemption?.staffRoleSnapshot,
  }
}

export function mapRedemptionToDto(
  row: typeof rewardRedemptions.$inferSelect
): RewardRedemption {
  const redeemedAt = new Date(row.redeemedAt)
  return {
    redemptionId: row.redemptionCode,
    voucherCode: row.voucherCodeSnapshot,
    rewardId: row.rewardId,
    rewardName: row.rewardNameSnapshot,
    customerId: row.customerId ?? "",
    membershipId: row.membershipCodeSnapshot,
    customerName: row.customerNameSnapshot,
    stampsUsed: row.stampsUsedSnapshot,
    cycleResetApplied: row.cycleResetApplied,
    membershipTierSnapshot: row.membershipTierSnapshot
      ? dbTierToUi(row.membershipTierSnapshot)
      : undefined,
    rewardTypeSnapshot:
      (row.rewardTypeSnapshot as
        | MembershipRewardType
        | "catalogue"
        | null) ?? undefined,
    originalPurchaseAmountInr:
      row.originalPurchaseAmountInr !== null
        ? Number(row.originalPurchaseAmountInr)
        : undefined,
    discountOrRewardValueInr:
      row.discountOrRewardValueInr !== null
        ? Number(row.discountOrRewardValueInr)
        : undefined,
    finalPayableAmountInr:
      row.finalPayableAmountInr !== null
        ? Number(row.finalPayableAmountInr)
        : undefined,
    redeemedDate: toIsoDate(redeemedAt),
    redeemedTime: toTimeLabel(redeemedAt),
    timestampIso: redeemedAt.toISOString(),
    staffName: row.staffNameSnapshot,
    staffRole: row.staffRoleSnapshot,
    notes: row.notes ?? undefined,
  }
}

export function mapCampaignToDto(params: {
  campaign: typeof campaigns.$inferSelect
  audiences: (typeof campaignAudiences.$inferSelect)[]
}): Campaign {
  const { campaign, audiences } = params
  return {
    id: campaign.id,
    name: campaign.name,
    title: campaign.title,
    message: campaign.message,
    category: campaign.category,
    audience: campaign.audienceType,
    deliveryChannel: campaign.deliveryChannel,
    schedule: {
      startDateTime: toLocalDateTimeInput(campaign.startsAt),
      endDateTime: toLocalDateTimeInput(campaign.endsAt),
    },
    status: campaign.status,
    bannerPreset:
      (campaign.bannerPreset as CampaignBannerPreset) || "winter-handloom",
    customBannerDataUrl: campaign.bannerUrl ?? undefined,
    targetedCustomerIds: audiences.map((a) => a.customerId),
    notifiedCustomerIds: audiences
      .filter((a) => a.notified)
      .map((a) => a.customerId),
    skippedByPreferencesCount: campaign.skippedByPreferencesCount,
    createdBy: campaign.createdByNameSnapshot,
    createdAt: toIsoDate(campaign.createdAt),
    launchedAt: campaign.launchedAt ? toIsoDate(campaign.launchedAt) : undefined,
  }
}

export function mapNotificationToDto(
  row: typeof customerNotifications.$inferSelect
): CustomerNotification {
  return {
    id: row.id,
    title: row.title,
    preview: row.preview,
    details: row.details,
    timestamp: toRelativeTimestamp(row.createdAt),
    category: row.category,
    read: row.isRead,
    actionLabel: row.actionLabel ?? undefined,
    actionHref: row.actionHref ?? undefined,
    campaignId: row.campaignId ?? undefined,
    instagramUpdateId: row.instagramUpdateId ?? undefined,
    customerId: row.customerId ?? undefined,
    bannerDataUrl: row.bannerUrl ?? undefined,
    campaignCategoryLabel: row.categoryLabel ?? undefined,
  }
}

export function mapPreferencesToDto(
  row: typeof notificationPreferences.$inferSelect | null | undefined
): NotificationPreferences {
  const enabled = row?.notificationsEnabled !== false
  return {
    notifications_enabled: enabled,
    new_collections: enabled,
    store_announcements: enabled,
    birthday_gifts: enabled,
    loyalty_updates: enabled,
    special_invitations: enabled,
    proximity_offers: false,
  }
}

export function mapBirthdayConfigFromSettings(
  row: typeof storeSettings.$inferSelect | null | undefined
): BirthdayCampaignConfig {
  return {
    enabled: row?.birthdayCampaignEnabled ?? true,
    title: row?.birthdayTitle ?? "Happy Birthday from MANHAR Atelier!",
    message:
      row?.birthdayMessage ??
      "Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style.",
    rewardHighlight:
      row?.birthdayRewardHighlight ??
      "Complimentary Silk Care Gift + Optional 1 Bonus Stamp",
    grantBonusStamp: row?.birthdayGrantBonusStamp ?? true,
    daysAheadWindow: row?.birthdayLookaheadDays ?? 35,
  }
}

export function mapBirthdayGrantToDto(params: {
  grant: typeof birthdayRewardGrants.$inferSelect
  customerName: string
  membershipCode: string
}): BirthdayGrantRecord {
  return {
    id: params.grant.id,
    customerId: params.grant.customerId,
    membershipId: params.membershipCode,
    customerName: params.customerName,
    birthdayYear: params.grant.birthdayYear,
    bonusStampAwarded: params.grant.bonusStampAwarded,
    sentDate: toIsoDate(params.grant.grantedAt),
    staffName: params.grant.staffNameSnapshot,
    notificationId: params.grant.notificationId ?? "",
  }
}
