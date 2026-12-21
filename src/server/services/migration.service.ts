import "server-only"

import { and, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayRewardGrants,
  campaignAudiences,
  campaigns,
  customerNotifications,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeSettings,
} from "@/db/schema"
import { normalizePhone } from "@/lib/server-auth-helpers"
import {
  parseLocalDateTimeToDate,
  uiGenderToDb,
  uiRewardCategoryToDb,
  uiTierToDb,
} from "@/server/mappers"
import type { Customer } from "@/types/customer"
import type { StampTransactionRecord } from "@/types/stamp"
import type {
  RewardDefinition,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"
import type {
  BirthdayCampaignConfig,
  BirthdayGrantRecord,
  Campaign,
} from "@/types/campaign"
import type {
  CustomerNotification,
  NotificationPreferences,
} from "@/types/loyalty"

export interface MigrationPayload {
  storeSettings?: {
    storeTitle?: string
    location?: string
    hours?: string
    supportPhone?: string
    supportEmail?: string
    stampsPerPurchase?: number
    stampsPerCard?: number
    completionRewardTitle?: string
    duplicateStampCooldownSeconds?: number
  }
  birthdayConfig?: BirthdayCampaignConfig
  customers?: Customer[]
  stampTransactions?: StampTransactionRecord[]
  rewardDefinitions?: RewardDefinition[]
  rewardVouchers?: RewardVoucher[]
  rewardRedemptions?: RewardRedemption[]
  campaigns?: Campaign[]
  birthdayGrants?: BirthdayGrantRecord[]
  customerNotifications?: CustomerNotification[]
  notificationPreferences?: NotificationPreferences
}

export interface EntityMigrationCount {
  total: number
  imported: number
  skipped: number
  failed: number
}

export interface MigrationIssue {
  entity: string
  recordRef: string
  reason: string
}

export interface MigrationReport {
  mode: "preview" | "execute"
  executedAt: string
  counts: {
    storeSettings: EntityMigrationCount
    customers: EntityMigrationCount
    memberships: EntityMigrationCount
    notificationPreferences: EntityMigrationCount
    rewardDefinitions: EntityMigrationCount
    stampTransactions: EntityMigrationCount
    rewardVouchers: EntityMigrationCount
    rewardRedemptions: EntityMigrationCount
    campaigns: EntityMigrationCount
    customerNotifications: EntityMigrationCount
    birthdayGrants: EntityMigrationCount
  }
  warnings: MigrationIssue[]
  failures: MigrationIssue[]
}

function emptyCount(total = 0): EntityMigrationCount {
  return { total, imported: 0, skipped: 0, failed: 0 }
}

function sanitizeImageUrl(
  raw: string | undefined,
  entity: string,
  ref: string,
  warnings: MigrationIssue[]
): string | null {
  if (!raw) return null
  if (raw.startsWith("data:")) {
    warnings.push({
      entity,
      recordRef: ref,
      reason:
        "Skipped legacy base64 data URL; re-upload artwork via cloud object storage if needed.",
    })
    return null
  }
  if (raw.startsWith("https://") || raw.startsWith("http://")) {
    return raw
  }
  warnings.push({
    entity,
    recordRef: ref,
    reason: "Ignored non-HTTP image URL format.",
  })
  return null
}

function isValidIsoDate(val: string | undefined): boolean {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val))
}

function toSlug(idOrName: string): string {
  return (
    idOrName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 75) || "reward-item"
  )
}

export const migrationService = {
  async run(
    payload: MigrationPayload,
    mode: "preview" | "execute",
    actorUserId?: string
  ): Promise<MigrationReport> {
    const db = getDb()
    const warnings: MigrationIssue[] = []
    const failures: MigrationIssue[] = []

    const counts: MigrationReport["counts"] = {
      storeSettings: emptyCount(
        payload.storeSettings || payload.birthdayConfig ? 1 : 0
      ),
      customers: emptyCount(payload.customers?.length ?? 0),
      memberships: emptyCount(payload.customers?.length ?? 0),
      notificationPreferences: emptyCount(payload.customers?.length ?? 0),
      rewardDefinitions: emptyCount(payload.rewardDefinitions?.length ?? 0),
      stampTransactions: emptyCount(payload.stampTransactions?.length ?? 0),
      rewardVouchers: emptyCount(payload.rewardVouchers?.length ?? 0),
      rewardRedemptions: emptyCount(payload.rewardRedemptions?.length ?? 0),
      campaigns: emptyCount(payload.campaigns?.length ?? 0),
      customerNotifications: emptyCount(
        payload.customerNotifications?.length ?? 0
      ),
      birthdayGrants: emptyCount(payload.birthdayGrants?.length ?? 0),
    }

    // Maps legacy IDs & business codes -> live PostgreSQL UUIDs
    const customerIdMap = new Map<string, string>() // legacyId or VST-code -> customer_profiles.id
    const membershipIdByCustomerUuid = new Map<string, string>()
    const rewardIdMap = new Map<string, string>() // legacy rewardId or slug -> reward_definitions.id
    const voucherIdByCode = new Map<string, string>()
    const campaignIdMap = new Map<string, string>()

    // Preload existing DB records for accurate preview & idempotency
    const [
      existingProfiles,
      existingMemberships,
      existingRewards,
      existingStamps,
      existingVouchers,
      existingRedemptions,
      existingCampaigns,
      existingNotifs,
      existingGrants,
    ] = await Promise.all([
      db.select().from(customerProfiles),
      db.select().from(loyaltyMemberships),
      db.select().from(rewardDefinitions),
      db.select({ code: stampTransactions.transactionCode }).from(stampTransactions),
      db.select().from(rewardVouchers),
      db.select({ code: rewardRedemptions.redemptionCode, voucherId: rewardRedemptions.voucherId }).from(rewardRedemptions),
      db.select().from(campaigns),
      db.select({ dedupeKey: customerNotifications.dedupeKey }).from(customerNotifications),
      db.select({ customerId: birthdayRewardGrants.customerId, year: birthdayRewardGrants.birthdayYear }).from(birthdayRewardGrants),
    ])

    const existingPhoneToCustomerId = new Map(
      existingProfiles.map((p) => [p.phoneNormalized, p.id])
    )
    const existingCodeToMembership = new Map(
      existingMemberships.map((m) => [m.membershipCode.toUpperCase(), m])
    )
    for (const m of existingMemberships) {
      customerIdMap.set(m.membershipCode.toUpperCase(), m.customerId)
      membershipIdByCustomerUuid.set(m.customerId, m.id)
    }
    const existingRewardSlugMap = new Map(
      existingRewards.map((r) => [r.slug.toLowerCase(), r.id])
    )
    const existingStampCodes = new Set(
      existingStamps.map((s) => s.code.toUpperCase())
    )
    for (const v of existingVouchers) {
      voucherIdByCode.set(v.voucherCode.toUpperCase(), v.id)
    }
    const existingRedemptionCodes = new Set(
      existingRedemptions.map((r) => r.code.toUpperCase())
    )
    const existingRedeemedVoucherIds = new Set(
      existingRedemptions.map((r) => r.voucherId)
    )
    const existingCampaignKeyMap = new Map(
      existingCampaigns.map((c) => [
        `${c.name.trim().toLowerCase()}::${c.startsAt.toISOString().slice(0, 16)}`,
        c.id,
      ])
    )
    const existingNotifKeys = new Set(
      existingNotifs.map((n) => n.dedupeKey).filter(Boolean) as string[]
    )
    const existingGrantKeys = new Set(
      existingGrants.map((g) => `${g.customerId}::${g.year}`)
    )

    // 1. Store Settings + Birthday Config
    if (payload.storeSettings || payload.birthdayConfig) {
      if (mode === "execute") {
        const s = payload.storeSettings
        const b = payload.birthdayConfig
        await db
          .insert(storeSettings)
          .values({
            storeKey: "vastra_flagship",
            ...(s?.storeTitle ? { storeTitle: s.storeTitle } : {}),
            ...(s?.location ? { location: s.location } : {}),
            ...(s?.hours ? { hours: s.hours } : {}),
            ...(s?.supportPhone ? { supportPhone: s.supportPhone } : {}),
            ...(s?.supportEmail ? { supportEmail: s.supportEmail } : {}),
            ...(s?.stampsPerPurchase
              ? { stampsPerPurchase: s.stampsPerPurchase }
              : {}),
            ...(s?.stampsPerCard ? { stampsPerCard: s.stampsPerCard } : {}),
            ...(s?.completionRewardTitle
              ? { completionRewardTitle: s.completionRewardTitle }
              : {}),
            ...(typeof s?.duplicateStampCooldownSeconds === "number"
              ? {
                  duplicateStampCooldownSeconds:
                    s.duplicateStampCooldownSeconds,
                }
              : {}),
            ...(b
              ? {
                  birthdayCampaignEnabled: b.enabled,
                  birthdayTitle: b.title,
                  birthdayMessage: b.message,
                  birthdayRewardHighlight: b.rewardHighlight,
                  birthdayGrantBonusStamp: b.grantBonusStamp,
                  birthdayLookaheadDays: b.daysAheadWindow,
                }
              : {}),
            updatedByUserId: actorUserId ?? null,
          })
          .onConflictDoUpdate({
            target: storeSettings.storeKey,
            set: {
              ...(s?.storeTitle ? { storeTitle: s.storeTitle } : {}),
              ...(s?.location ? { location: s.location } : {}),
              ...(s?.hours ? { hours: s.hours } : {}),
              ...(s?.supportPhone ? { supportPhone: s.supportPhone } : {}),
              ...(s?.supportEmail ? { supportEmail: s.supportEmail } : {}),
              ...(s?.stampsPerPurchase
                ? { stampsPerPurchase: s.stampsPerPurchase }
                : {}),
              ...(s?.stampsPerCard ? { stampsPerCard: s.stampsPerCard } : {}),
              ...(s?.completionRewardTitle
                ? { completionRewardTitle: s.completionRewardTitle }
                : {}),
              ...(typeof s?.duplicateStampCooldownSeconds === "number"
                ? {
                    duplicateStampCooldownSeconds:
                      s.duplicateStampCooldownSeconds,
                  }
                : {}),
              ...(b
                ? {
                    birthdayCampaignEnabled: b.enabled,
                    birthdayTitle: b.title,
                    birthdayMessage: b.message,
                    birthdayRewardHighlight: b.rewardHighlight,
                    birthdayGrantBonusStamp: b.grantBonusStamp,
                    birthdayLookaheadDays: b.daysAheadWindow,
                  }
                : {}),
              updatedByUserId: actorUserId ?? null,
              updatedAt: new Date(),
            },
          })
      }
      counts.storeSettings.imported = 1
    }

    // 2. Customers + Loyalty Memberships + Notification Preferences
    const seenPhonesInPayload = new Set<string>()
    for (const c of payload.customers ?? []) {
      const ref = `${c.customerId || c.id || c.fullName}`
      if (!c.fullName?.trim() || !c.phone?.trim() || !c.email?.trim()) {
        counts.customers.failed += 1
        counts.memberships.failed += 1
        counts.notificationPreferences.failed += 1
        failures.push({
          entity: "customers",
          recordRef: ref,
          reason: "Missing required fullName, phone, or email.",
        })
        continue
      }

      const phoneNorm = normalizePhone(c.phone)
      if (phoneNorm.length < 10) {
        counts.customers.failed += 1
        counts.memberships.failed += 1
        counts.notificationPreferences.failed += 1
        failures.push({
          entity: "customers",
          recordRef: ref,
          reason: `Invalid phone number "${c.phone}".`,
        })
        continue
      }

      const memberCode = (c.customerId || "").trim().toUpperCase()
      if (!memberCode) {
        counts.customers.failed += 1
        counts.memberships.failed += 1
        counts.notificationPreferences.failed += 1
        failures.push({
          entity: "customers",
          recordRef: ref,
          reason: "Missing customer membership ID.",
        })
        continue
      }

      if (seenPhonesInPayload.has(phoneNorm)) {
        counts.customers.skipped += 1
        counts.memberships.skipped += 1
        counts.notificationPreferences.skipped += 1
        warnings.push({
          entity: "customers",
          recordRef: ref,
          reason: "Duplicate normalized phone within import payload; skipped.",
        })
        continue
      }
      seenPhonesInPayload.add(phoneNorm)

      const existingByPhone = existingPhoneToCustomerId.get(phoneNorm)
      const existingByCode = existingCodeToMembership.get(memberCode)

      if (existingByPhone || existingByCode) {
        const resolvedCustId = existingByPhone ?? existingByCode!.customerId
        customerIdMap.set(c.id, resolvedCustId)
        customerIdMap.set(memberCode, resolvedCustId)
        counts.customers.skipped += 1
        counts.memberships.skipped += 1
        counts.notificationPreferences.skipped += 1
        continue
      }

      const cycleCount =
        (payload.rewardRedemptions ?? []).filter(
          (r) =>
            (r.customerId === c.id || r.membershipId?.toUpperCase() === memberCode) &&
            r.cycleResetApplied
        ).length + 1

      const birthday = isValidIsoDate(c.birthday) ? c.birthday : "1995-01-01"
      const regDate = isValidIsoDate(c.registrationDate)
        ? c.registrationDate
        : new Date().toISOString().slice(0, 10)
      const lastVisit = isValidIsoDate(c.lastVisitDate)
        ? c.lastVisitDate
        : regDate
      const stampsPerCard = Math.max(1, c.stampsPerCard || 8)
      const currentStamps = Math.min(stampsPerCard, Math.max(0, c.currentStamps || 0))

      if (mode === "execute") {
        const prefs = payload.notificationPreferences
        const created = await db.transaction(async (tx) => {
          const [prof] = await tx
            .insert(customerProfiles)
            .values({
              fullName: c.fullName.trim(),
              phone: c.phone.trim(),
              phoneNormalized: phoneNorm,
              email: c.email.trim().toLowerCase(),
              birthday,
              gender: uiGenderToDb(c.gender),
              address: c.address?.trim() || null,
              status: c.status || "active",
              registrationDate: regDate,
              lastVisitDate: lastVisit,
              totalVisits: Math.max(0, c.totalVisits || 0),
            })
            .returning()

          const [mem] = await tx
            .insert(loyaltyMemberships)
            .values({
              customerId: prof.id,
              membershipCode: memberCode,
              qrPayload: `vastra:member:${memberCode}`,
              tier: uiTierToDb(c.tier),
              status: "active",
              currentCycleNumber: cycleCount,
              currentStamps,
              stampsPerCard,
              lifetimeStampsEarned: Math.max(
                currentStamps,
                c.totalStampsEarned || 0
              ),
              lifetimeRewardsRedeemed: Math.max(0, c.totalRewardsRedeemed || 0),
            })
            .returning()

          const globalEnabled =
            prefs?.notifications_enabled ??
            (prefs
              ? Boolean(
                  prefs.new_collections ||
                    prefs.store_announcements ||
                    prefs.birthday_gifts ||
                    prefs.loyalty_updates ||
                    prefs.special_invitations
                )
              : true)

          await tx
            .insert(notificationPreferences)
            .values({
              customerId: prof.id,
              notificationsEnabled: globalEnabled,
              newCollections: globalEnabled,
              storeAnnouncements: globalEnabled,
              birthdayGifts: globalEnabled,
              loyaltyUpdates: globalEnabled,
              specialInvitations: globalEnabled,
              proximityOffers: false,
              pushEnabled: globalEnabled,
            })
            .onConflictDoNothing({ target: notificationPreferences.customerId })

          return { prof, mem }
        })

        existingPhoneToCustomerId.set(phoneNorm, created.prof.id)
        customerIdMap.set(c.id, created.prof.id)
        customerIdMap.set(memberCode, created.prof.id)
        membershipIdByCustomerUuid.set(created.prof.id, created.mem.id)
      } else {
        const previewId = `preview-cust:${memberCode}`
        customerIdMap.set(c.id, previewId)
        customerIdMap.set(memberCode, previewId)
        membershipIdByCustomerUuid.set(previewId, `preview-mem:${memberCode}`)
      }

      counts.customers.imported += 1
      counts.memberships.imported += 1
      counts.notificationPreferences.imported += 1
    }

    // 3. Reward Definitions
    for (const r of payload.rewardDefinitions ?? []) {
      const ref = `${r.id || r.name}`
      if (!r.name?.trim() || !r.requiredStamps || r.requiredStamps < 1) {
        counts.rewardDefinitions.failed += 1
        failures.push({
          entity: "rewardDefinitions",
          recordRef: ref,
          reason: "Reward must have a valid name and positive requiredStamps.",
        })
        continue
      }

      const slug = toSlug(r.id || r.name)
      const existingId = existingRewardSlugMap.get(slug)
      if (existingId) {
        rewardIdMap.set(r.id, existingId)
        rewardIdMap.set(slug, existingId)
        counts.rewardDefinitions.skipped += 1
        continue
      }

      const imageUrl = sanitizeImageUrl(
        r.customImageDataUrl,
        "rewardDefinitions",
        ref,
        warnings
      )

      if (mode === "execute") {
        const [created] = await db
          .insert(rewardDefinitions)
          .values({
            slug,
            name: r.name.trim(),
            subtitle: r.subtitle?.trim() || r.name.trim(),
            description: r.description?.trim() || r.name.trim(),
            category: uiRewardCategoryToDb(r.category),
            requiredStamps: r.requiredStamps,
            validityDays: Math.max(1, r.validityDays || 60),
            availability: r.availability || "always",
            resetsLoyaltyCycle: Boolean(r.resetsLoyaltyCycle),
            status: r.status === "inactive" ? "inactive" : "active",
            imagePreset: r.imagePreset || "linen-shirt",
            imageUrl,
            terms: Array.isArray(r.terms) ? r.terms : [],
            createdByUserId: actorUserId ?? null,
          })
          .returning()
        existingRewardSlugMap.set(slug, created.id)
        rewardIdMap.set(r.id, created.id)
        rewardIdMap.set(slug, created.id)
      } else {
        const previewId = `preview-rew:${slug}`
        rewardIdMap.set(r.id, previewId)
        rewardIdMap.set(slug, previewId)
      }
      counts.rewardDefinitions.imported += 1
    }

    // 4. Stamp Transactions
    for (const t of payload.stampTransactions ?? []) {
      const code = (t.transactionId || "").trim().toUpperCase()
      if (!code) {
        counts.stampTransactions.failed += 1
        failures.push({
          entity: "stampTransactions",
          recordRef: "missing-id",
          reason: "Stamp transaction missing transactionId.",
        })
        continue
      }

      if (existingStampCodes.has(code)) {
        counts.stampTransactions.skipped += 1
        continue
      }

      const resolvedCustId =
        customerIdMap.get(t.customerId) ??
        customerIdMap.get((t.membershipId || "").toUpperCase())
      const resolvedMemId = resolvedCustId
        ? membershipIdByCustomerUuid.get(resolvedCustId)
        : undefined

      if (!resolvedCustId || !resolvedMemId) {
        counts.stampTransactions.failed += 1
        failures.push({
          entity: "stampTransactions",
          recordRef: code,
          reason: `Could not resolve customer (${t.customerId} / ${t.membershipId}).`,
        })
        continue
      }

      const threshold = Math.max(1, t.stampsThreshold || 8)
      const prevStamps = Math.max(0, t.previousStamps || 0)
      const newStamps = Math.min(threshold, Math.max(prevStamps, t.newStamps || 1))
      const issuedAt = t.timestampIso ? new Date(t.timestampIso) : new Date()

      if (mode === "execute") {
        await db
          .insert(stampTransactions)
          .values({
            transactionCode: code,
            customerId: resolvedCustId,
            membershipId: resolvedMemId,
            membershipCodeSnapshot: (t.membershipId || "VST-0000").toUpperCase(),
            customerNameSnapshot: t.customerName || "MANHAR Member",
            cycleNumber: 1,
            stampsIssued: Math.max(1, t.stampsIssued || 1),
            previousStamps: prevStamps,
            newStamps,
            stampsThresholdSnapshot: threshold,
            source: "adjustment",
            status: t.status || "completed",
            staffNameSnapshot: t.staffName || "MANHAR Staff",
            staffRoleSnapshot: t.staffRole === "admin" ? "admin" : "staff",
            purchaseAmountInr:
              typeof t.purchaseAmountInr === "number"
                ? Math.max(0, t.purchaseAmountInr).toFixed(2)
                : null,
            purchaseNote: t.purchaseNote || null,
            invoiceNumber: t.invoiceNumber || null,
            rewardUnlockedTitleSnapshot: t.rewardUnlockedTitle || null,
            idempotencyKey: `mig:stamp:${code}`,
            issuedAt: Number.isNaN(issuedAt.getTime()) ? new Date() : issuedAt,
          })
          .onConflictDoNothing({ target: stampTransactions.transactionCode })
      }
      existingStampCodes.add(code)
      counts.stampTransactions.imported += 1
    }

    // 5. Reward Vouchers
    for (const v of payload.rewardVouchers ?? []) {
      const code = (v.voucherCode || "").trim().toUpperCase()
      if (!code) {
        counts.rewardVouchers.failed += 1
        failures.push({
          entity: "rewardVouchers",
          recordRef: "missing-code",
          reason: "Reward voucher missing voucherCode.",
        })
        continue
      }

      if (voucherIdByCode.has(code)) {
        counts.rewardVouchers.skipped += 1
        continue
      }

      const resolvedCustId =
        customerIdMap.get(v.customerId) ??
        customerIdMap.get((v.membershipId || "").toUpperCase())
      const resolvedMemId = resolvedCustId
        ? membershipIdByCustomerUuid.get(resolvedCustId)
        : undefined
      const resolvedRewardId =
        rewardIdMap.get(v.rewardId) ??
        rewardIdMap.get(toSlug(v.rewardId || v.rewardName))

      if (!resolvedCustId || !resolvedMemId || !resolvedRewardId) {
        counts.rewardVouchers.failed += 1
        failures.push({
          entity: "rewardVouchers",
          recordRef: code,
          reason: `Unresolved foreign keys for customer (${v.membershipId}) or reward (${v.rewardId}).`,
        })
        continue
      }

      const issuedDate = isValidIsoDate(v.issuedDate)
        ? v.issuedDate
        : new Date().toISOString().slice(0, 10)
      const expiryDate =
        isValidIsoDate(v.expiryDate) && v.expiryDate >= issuedDate
          ? v.expiryDate
          : issuedDate

      if (mode === "execute") {
        const inserted = await db
          .insert(rewardVouchers)
          .values({
            voucherCode: code,
            rewardId: resolvedRewardId,
            customerId: resolvedCustId,
            membershipId: resolvedMemId,
            cycleNumber: Math.max(1, v.cycleNumber || 1),
            rewardNameSnapshot: v.rewardName || "MANHAR Reward",
            rewardCategorySnapshot: uiRewardCategoryToDb(v.rewardCategory),
            requiredStampsSnapshot: Math.max(1, v.requiredStamps || 8),
            resetsLoyaltyCycleSnapshot: Boolean(v.resetsLoyaltyCycle),
            status: v.status || "eligible",
            issuedDate,
            expiryDate,
            redeemedAt: v.redeemedAtIso ? new Date(v.redeemedAtIso) : null,
          })
          .onConflictDoNothing()
          .returning({ id: rewardVouchers.id })

        if (inserted[0]) {
          voucherIdByCode.set(code, inserted[0].id)
          counts.rewardVouchers.imported += 1
        } else {
          counts.rewardVouchers.skipped += 1
        }
      } else {
        voucherIdByCode.set(code, `preview-vch:${code}`)
        counts.rewardVouchers.imported += 1
      }
    }

    // 6. Reward Redemptions
    for (const rdm of payload.rewardRedemptions ?? []) {
      const code = (rdm.redemptionId || "").trim().toUpperCase()
      const voucherCode = (rdm.voucherCode || "").trim().toUpperCase()
      if (!code || !voucherCode) {
        counts.rewardRedemptions.failed += 1
        failures.push({
          entity: "rewardRedemptions",
          recordRef: code || "missing-id",
          reason: "Redemption missing redemptionId or voucherCode.",
        })
        continue
      }

      if (existingRedemptionCodes.has(code)) {
        counts.rewardRedemptions.skipped += 1
        continue
      }

      const resolvedVoucherId = voucherIdByCode.get(voucherCode)
      const resolvedCustId =
        customerIdMap.get(rdm.customerId) ??
        customerIdMap.get((rdm.membershipId || "").toUpperCase())
      const resolvedMemId = resolvedCustId
        ? membershipIdByCustomerUuid.get(resolvedCustId)
        : undefined
      const resolvedRewardId =
        rewardIdMap.get(rdm.rewardId) ??
        rewardIdMap.get(toSlug(rdm.rewardId || rdm.rewardName))

      if (
        !resolvedVoucherId ||
        !resolvedCustId ||
        !resolvedMemId ||
        !resolvedRewardId
      ) {
        counts.rewardRedemptions.failed += 1
        failures.push({
          entity: "rewardRedemptions",
          recordRef: code,
          reason: `Unresolved voucher (${voucherCode}), customer, or reward reference.`,
        })
        continue
      }

      if (existingRedeemedVoucherIds.has(resolvedVoucherId)) {
        counts.rewardRedemptions.skipped += 1
        continue
      }

      const redeemedAt = rdm.timestampIso
        ? new Date(rdm.timestampIso)
        : new Date()

      if (mode === "execute") {
        await db
          .insert(rewardRedemptions)
          .values({
            redemptionCode: code,
            voucherId: resolvedVoucherId,
            voucherCodeSnapshot: voucherCode,
            rewardId: resolvedRewardId,
            rewardNameSnapshot: rdm.rewardName || "MANHAR Reward",
            customerId: resolvedCustId,
            membershipId: resolvedMemId,
            membershipCodeSnapshot: (rdm.membershipId || "VST-0000").toUpperCase(),
            customerNameSnapshot: rdm.customerName || "MANHAR Member",
            stampsUsedSnapshot: Math.max(1, rdm.stampsUsed || 8),
            cycleNumber: 1,
            cycleResetApplied: Boolean(rdm.cycleResetApplied),
            staffNameSnapshot: rdm.staffName || "MANHAR Staff",
            staffRoleSnapshot: rdm.staffRole === "admin" ? "admin" : "staff",
            notes: rdm.notes || null,
            redeemedAt: Number.isNaN(redeemedAt.getTime())
              ? new Date()
              : redeemedAt,
          })
          .onConflictDoNothing()
      }
      existingRedemptionCodes.add(code)
      existingRedeemedVoucherIds.add(resolvedVoucherId)
      counts.rewardRedemptions.imported += 1
    }

    // 7. Campaigns + Campaign Audiences
    for (const cmp of payload.campaigns ?? []) {
      const ref = `${cmp.id || cmp.name}`
      if (!cmp.name?.trim() || !cmp.title?.trim() || !cmp.message?.trim()) {
        counts.campaigns.failed += 1
        failures.push({
          entity: "campaigns",
          recordRef: ref,
          reason: "Campaign missing name, title, or message.",
        })
        continue
      }

      const startsAt = parseLocalDateTimeToDate(
        cmp.schedule?.startDateTime || new Date().toISOString()
      )
      let endsAt = parseLocalDateTimeToDate(
        cmp.schedule?.endDateTime ||
          new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
      )
      if (endsAt.getTime() <= startsAt.getTime()) {
        endsAt = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000)
        warnings.push({
          entity: "campaigns",
          recordRef: ref,
          reason: "Adjusted campaign endDateTime to be after startDateTime.",
        })
      }

      const key = `${cmp.name.trim().toLowerCase()}::${startsAt.toISOString().slice(0, 16)}`
      const existingCmpId = existingCampaignKeyMap.get(key)
      if (existingCmpId) {
        campaignIdMap.set(cmp.id, existingCmpId)
        counts.campaigns.skipped += 1
        continue
      }

      const bannerUrl = sanitizeImageUrl(
        cmp.customBannerDataUrl,
        "campaigns",
        ref,
        warnings
      )

      if (mode === "execute") {
        const [created] = await db
          .insert(campaigns)
          .values({
            name: cmp.name.trim(),
            title: cmp.title.trim(),
            message: cmp.message.trim(),
            category: cmp.category,
            audienceType: cmp.audience,
            deliveryChannel: cmp.deliveryChannel || "in_app",
            status: cmp.status || "draft",
            bannerPreset: cmp.bannerPreset || "winter-handloom",
            bannerUrl,
            startsAt,
            endsAt,
            launchedAt: cmp.launchedAt ? new Date(`${cmp.launchedAt}T00:00:00Z`) : null,
            skippedByPreferencesCount: cmp.skippedByPreferencesCount || 0,
            createdByUserId: actorUserId ?? null,
            createdByNameSnapshot: cmp.createdBy || "MANHAR Admin",
          })
          .returning()

        existingCampaignKeyMap.set(key, created.id)
        campaignIdMap.set(cmp.id, created.id)

        const notifiedSet = new Set(cmp.notifiedCustomerIds ?? [])
        const audienceValues = (cmp.targetedCustomerIds ?? [])
          .map((legacyCid) => {
            const resolved = customerIdMap.get(legacyCid)
            if (!resolved) return null
            return {
              campaignId: created.id,
              customerId: resolved,
              notified: notifiedSet.has(legacyCid),
              notifiedAt: notifiedSet.has(legacyCid) ? new Date() : null,
            }
          })
          .filter(
            (v): v is NonNullable<typeof v> => v !== null
          )

        if (audienceValues.length > 0) {
          await db
            .insert(campaignAudiences)
            .values(audienceValues)
            .onConflictDoNothing()
        }
      } else {
        campaignIdMap.set(cmp.id, `preview-cmp:${key}`)
      }

      counts.campaigns.imported += 1
    }

    // 8. Customer Notifications
    for (const notif of payload.customerNotifications ?? []) {
      const ref = notif.id || notif.title
      if (!notif.title?.trim() || !notif.details?.trim()) {
        counts.customerNotifications.failed += 1
        failures.push({
          entity: "customerNotifications",
          recordRef: ref,
          reason: "Notification missing title or details.",
        })
        continue
      }

      const dedupeKey = `mig:notif:${notif.id || toSlug(notif.title)}`
      if (existingNotifKeys.has(dedupeKey)) {
        counts.customerNotifications.skipped += 1
        continue
      }

      const resolvedCustId = notif.customerId
        ? customerIdMap.get(notif.customerId) ?? null
        : null
      const resolvedCmpId = notif.campaignId
        ? campaignIdMap.get(notif.campaignId) ?? null
        : null

      if (notif.customerId && !resolvedCustId) {
        counts.customerNotifications.skipped += 1
        warnings.push({
          entity: "customerNotifications",
          recordRef: ref,
          reason: `Target customer (${notif.customerId}) not found; skipped.`,
        })
        continue
      }

      const bannerUrl = sanitizeImageUrl(
        notif.bannerDataUrl,
        "customerNotifications",
        ref,
        warnings
      )

      if (mode === "execute") {
        await db
          .insert(customerNotifications)
          .values({
            customerId: resolvedCustId,
            campaignId: resolvedCmpId,
            category: notif.category,
            categoryLabel: notif.campaignCategoryLabel || null,
            title: notif.title.trim().slice(0, 160),
            preview: (notif.preview || notif.details).trim().slice(0, 280),
            details: notif.details.trim(),
            bannerUrl,
            actionLabel: notif.actionLabel || null,
            actionHref: notif.actionHref || null,
            isRead: Boolean(notif.read),
            readAt: notif.read ? new Date() : null,
            dedupeKey,
          })
          .onConflictDoNothing({ target: customerNotifications.dedupeKey })
      }
      existingNotifKeys.add(dedupeKey)
      counts.customerNotifications.imported += 1
    }

    // 9. Birthday Reward Grants
    for (const grant of payload.birthdayGrants ?? []) {
      const ref = `${grant.id || grant.membershipId}-${grant.birthdayYear}`
      const resolvedCustId =
        customerIdMap.get(grant.customerId) ??
        customerIdMap.get((grant.membershipId || "").toUpperCase())
      const resolvedMemId = resolvedCustId
        ? membershipIdByCustomerUuid.get(resolvedCustId)
        : undefined

      if (!resolvedCustId || !resolvedMemId || !grant.birthdayYear) {
        counts.birthdayGrants.failed += 1
        failures.push({
          entity: "birthdayGrants",
          recordRef: ref,
          reason: "Unresolved customer/membership or invalid birthdayYear.",
        })
        continue
      }

      const grantKey = `${resolvedCustId}::${grant.birthdayYear}`
      if (existingGrantKeys.has(grantKey)) {
        counts.birthdayGrants.skipped += 1
        continue
      }

      if (mode === "execute") {
        const existingCheck = await db
          .select({ id: birthdayRewardGrants.id })
          .from(birthdayRewardGrants)
          .where(
            and(
              eq(birthdayRewardGrants.customerId, resolvedCustId),
              eq(birthdayRewardGrants.birthdayYear, grant.birthdayYear)
            )
          )
          .limit(1)

        if (existingCheck.length > 0) {
          counts.birthdayGrants.skipped += 1
          continue
        }

        await db
          .insert(birthdayRewardGrants)
          .values({
            customerId: resolvedCustId,
            membershipId: resolvedMemId,
            birthdayYear: grant.birthdayYear,
            bonusStampAwarded: Boolean(grant.bonusStampAwarded),
            staffNameSnapshot: grant.staffName || "MANHAR Admin",
            grantedAt: isValidIsoDate(grant.sentDate)
              ? new Date(`${grant.sentDate}T10:00:00Z`)
              : new Date(),
          })
          .onConflictDoNothing()
      }

      existingGrantKeys.add(grantKey)
      counts.birthdayGrants.imported += 1
    }

    return {
      mode,
      executedAt: new Date().toISOString(),
      counts,
      warnings,
      failures,
    }
  },
}
