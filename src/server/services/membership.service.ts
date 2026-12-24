import "server-only"

import { and, eq } from "drizzle-orm"
import { getDb } from "@/db"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import {
  customerProfiles,
  loyaltyMemberships,
  membershipTierAssignments,
  membershipTierConfigs,
  rewardDefinitions,
} from "@/db/schema"
import {
  buildDefaultRewardTitle,
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  formatTierRewardDescription,
  MEMBERSHIP_TIER_ORDER,
  normalizeTierCode,
  tierCodeToLabel,
} from "@/lib/membership-rules"
import type {
  MembershipRewardType,
  MembershipTierCode,
  MembershipTierConfig,
} from "@/types/membership"

type DbInstance = ReturnType<typeof getDb>
type DbOrTx = DbInstance | Parameters<Parameters<DbInstance["transaction"]>[0]>[0]

function mapTierConfigRow(
  row: typeof membershipTierConfigs.$inferSelect
): MembershipTierConfig {
  return {
    id: row.id,
    tierCode: row.tierCode,
    displayName: tierCodeToLabel(row.tierCode),
    membershipFeeInr: Number(row.membershipFeeInr),
    minQualifyingPurchaseInr: Number(row.minQualifyingPurchaseInr),
    minNinthPurchaseInr: Number(row.minNinthPurchaseInr),
    badgesRequired: row.badgesRequired,
    rewardType: row.rewardType,
    rewardPercent: row.rewardPercent !== null ? Number(row.rewardPercent) : null,
    rewardMaxValueInr:
      row.rewardMaxValueInr !== null ? Number(row.rewardMaxValueInr) : null,
    rewardTitle: row.rewardTitle,
    rewardValidityDays: row.rewardValidityDays,
  }
}

export function getTierRewardSlug(tierCode: MembershipTierCode): string {
  return `tier-reward-${tierCode}`
}

function buildTierRewardTerms(config: MembershipTierConfig): string[] {
  if (config.rewardType === "percentage_discount") {
    const pct = config.rewardPercent ?? 50
    return [
      `Exclusive to ${config.displayName} members upon completing ${config.badgesRequired} badges.`,
      `Applies a straight ${pct}% discount on your qualifying purchase.`,
      "Single-use voucher; resets your badge cycle upon redemption.",
    ]
  }
  const cap = config.rewardMaxValueInr ?? 500
  const minBill = config.minNinthPurchaseInr ?? 1500
  return [
    `Exclusive to ${config.displayName} members upon completing ${config.badgesRequired} badges.`,
    `Covers up to ₹${cap.toLocaleString("en-IN")} on your 9th purchase (minimum bill ₹${minBill.toLocaleString("en-IN")}). Pay only the balance exceeding ₹${cap.toLocaleString("en-IN")}.`,
    "Single-use voucher; resets your badge cycle upon redemption.",
  ]
}

const TIER_CACHE_TTL_MS = 60_000
const tierConfigCache = new Map<
  string,
  { map: Map<MembershipTierCode, MembershipTierConfig>; expiresAt: number }
>()
const rewardDefsSeededBizIds = new Set<string>()

export function invalidateMembershipTierCache(businessId?: string) {
  if (businessId) {
    tierConfigCache.delete(businessId)
  } else {
    tierConfigCache.clear()
  }
}

export async function ensureMembershipTierDefaults(
  dbOrTx?: DbOrTx,
  businessId: string = MANHAR_BUSINESS_ID
): Promise<Map<MembershipTierCode, MembershipTierConfig>> {
  const targetBizId = businessId || MANHAR_BUSINESS_ID

  // Fast path: return cached tier map when outside a transaction and within TTL
  if (!dbOrTx) {
    const cached = tierConfigCache.get(targetBizId)
    if (cached && cached.expiresAt > Date.now()) {
      return new Map(cached.map)
    }
  }

  const db = dbOrTx ?? getDb()

  // 1. Read existing tier configs first (single SELECT instead of 3 blind INSERTs)
  let rows = await db
    .select()
    .from(membershipTierConfigs)
    .where(eq(membershipTierConfigs.businessId, targetBizId))

  if (rows.length < MEMBERSHIP_TIER_ORDER.length) {
    await db
      .insert(membershipTierConfigs)
      .values(
        MEMBERSHIP_TIER_ORDER.map((tierCode) => {
          const def = DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode]
          return {
            businessId: targetBizId,
            tierCode: def.tierCode,
            displayName: def.displayName,
            membershipFeeInr: def.membershipFeeInr.toFixed(2),
            minQualifyingPurchaseInr: def.minQualifyingPurchaseInr.toFixed(2),
            minNinthPurchaseInr: def.minNinthPurchaseInr.toFixed(2),
            badgesRequired: def.badgesRequired,
            rewardType: def.rewardType,
            rewardPercent:
              def.rewardPercent !== null ? def.rewardPercent.toFixed(2) : null,
            rewardMaxValueInr:
              def.rewardMaxValueInr !== null
                ? def.rewardMaxValueInr.toFixed(2)
                : null,
            rewardTitle: def.rewardTitle,
            rewardValidityDays: def.rewardValidityDays,
          }
        })
      )
      .onConflictDoNothing({
        target: [
          membershipTierConfigs.businessId,
          membershipTierConfigs.tierCode,
        ],
      })

    rows = await db
      .select()
      .from(membershipTierConfigs)
      .where(eq(membershipTierConfigs.businessId, targetBizId))
  }

  const map = new Map<MembershipTierCode, MembershipTierConfig>()
  for (const r of rows) {
    map.set(r.tierCode, mapTierConfigRow(r))
  }

  // 2. Seed canonical tier completion reward definitions once per business per process
  if (!rewardDefsSeededBizIds.has(targetBizId)) {
    await db
      .insert(rewardDefinitions)
      .values(
        MEMBERSHIP_TIER_ORDER.map((tierCode) => {
          const cfg =
            map.get(tierCode) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierCode]
          return {
            businessId: targetBizId,
            slug: getTierRewardSlug(tierCode),
            name: `${cfg.displayName} Membership · ${cfg.rewardTitle}`,
            subtitle: `Complete ${cfg.badgesRequired} ${cfg.displayName} badges`,
            description: formatTierRewardDescription(cfg),
            category: "atelier_voucher" as const,
            requiredStamps: cfg.badgesRequired,
            validityDays: cfg.rewardValidityDays,
            availability: "always" as const,
            resetsLoyaltyCycle: true,
            membershipTierCode: tierCode,
            status: "active" as const,
            imagePreset: (
              tierCode === "platinum"
                ? "handloom-preview"
                : tierCode === "gold"
                  ? "gift-credit"
                  : "linen-shirt"
            ) as "handloom-preview" | "gift-credit" | "linen-shirt",
            terms: buildTierRewardTerms(cfg),
          }
        })
      )
      .onConflictDoNothing({
        target: [rewardDefinitions.businessId, rewardDefinitions.slug],
      })
    rewardDefsSeededBizIds.add(targetBizId)
  }

  if (!dbOrTx) {
    tierConfigCache.set(targetBizId, {
      map: new Map(map),
      expiresAt: Date.now() + TIER_CACHE_TTL_MS,
    })
  }

  return map
}

export const membershipService = {
  async getAllTierConfigs(
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<MembershipTierConfig[]> {
    const map = await ensureMembershipTierDefaults(undefined, businessId)
    return MEMBERSHIP_TIER_ORDER.map(
      (code) => map.get(code) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[code]
    )
  },

  async getTierConfig(
    tier: string | null | undefined,
    dbOrTx?: DbOrTx,
    businessId: string = MANHAR_BUSINESS_ID
  ): Promise<MembershipTierConfig> {
    const code = normalizeTierCode(tier)
    const map = await ensureMembershipTierDefaults(dbOrTx, businessId)
    return map.get(code) ?? DEFAULT_MEMBERSHIP_TIER_CONFIGS[code]
  },

  /**
   * Admin-only update of a tier's rules. Updates future qualification thresholds
   * and the canonical tier reward definition for FUTURE cycles only.
   * Never mutates historical stamp transactions, already-issued vouchers, or redemptions.
   */
  async updateTierConfig(params: {
    businessId?: string
    tierCode: MembershipTierCode
    membershipFeeInr: number
    minQualifyingPurchaseInr: number
    minNinthPurchaseInr?: number
    badgesRequired: number
    rewardType: MembershipRewardType
    rewardPercent: number | null
    rewardMaxValueInr: number | null
    rewardTitle?: string
    rewardValidityDays?: number
    updatedByUserId: string
  }): Promise<MembershipTierConfig> {
    const db = getDb()
    const targetBizId = params.businessId || MANHAR_BUSINESS_ID
    invalidateMembershipTierCache(targetBizId)
    const existingMap = await ensureMembershipTierDefaults(db, targetBizId)
    const existingTier =
      existingMap.get(params.tierCode) ??
      DEFAULT_MEMBERSHIP_TIER_CONFIGS[params.tierCode]
    const minNinthPurchaseInr =
      params.minNinthPurchaseInr !== undefined
        ? params.minNinthPurchaseInr
        : existingTier.minNinthPurchaseInr

    const resolvedTitle =
      params.rewardTitle?.trim() ||
      buildDefaultRewardTitle({
        rewardType: params.rewardType,
        rewardPercent: params.rewardPercent,
        rewardMaxValueInr: params.rewardMaxValueInr,
      })

    const validityDays = params.rewardValidityDays ?? 90
    const now = new Date()

    const updatedConfig = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(membershipTierConfigs)
        .set({
          membershipFeeInr: params.membershipFeeInr.toFixed(2),
          minQualifyingPurchaseInr: params.minQualifyingPurchaseInr.toFixed(2),
          minNinthPurchaseInr: minNinthPurchaseInr.toFixed(2),
          badgesRequired: params.badgesRequired,
          rewardType: params.rewardType,
          rewardPercent:
            params.rewardType === "percentage_discount" &&
            params.rewardPercent !== null
              ? params.rewardPercent.toFixed(2)
              : null,
          rewardMaxValueInr:
            params.rewardType === "free_purchase_cap" &&
            params.rewardMaxValueInr !== null
              ? params.rewardMaxValueInr.toFixed(2)
              : null,
          rewardTitle: resolvedTitle,
          rewardValidityDays: validityDays,
          updatedByUserId: params.updatedByUserId,
          updatedAt: now,
        })
        .where(
          and(
            eq(membershipTierConfigs.businessId, targetBizId),
            eq(membershipTierConfigs.tierCode, params.tierCode)
          )
        )
        .returning()

      const mapped = mapTierConfigRow(row)

      // Sync the canonical tier reward definition for FUTURE badge completions only
      await tx
        .update(rewardDefinitions)
        .set({
          name: `${mapped.displayName} Membership · ${mapped.rewardTitle}`,
          subtitle: `Complete ${mapped.badgesRequired} ${mapped.displayName} badges`,
          description: formatTierRewardDescription(mapped),
          requiredStamps: mapped.badgesRequired,
          validityDays: mapped.rewardValidityDays,
          terms: buildTierRewardTerms(mapped),
          updatedAt: now,
        })
        .where(
          and(
            eq(rewardDefinitions.businessId, targetBizId),
            eq(rewardDefinitions.slug, getTierRewardSlug(params.tierCode))
          )
        )

      return mapped
    })

    return updatedConfig
  },

  /**
   * Admin-only membership assignment / tier change.
   * Updates `loyalty_memberships` and appends an immutable audit record to
   * `membership_tier_assignments`. Preserves historical stamp & redemption records.
   */
  async assignCustomerTier(params: {
    businessId?: string
    customerId: string
    newTier: MembershipTierCode
    assignedByUserId: string
    assignedByName: string
    notes?: string
  }) {
    const db = getDb()
    return db.transaction(async (tx) => {
      const [profile] = await tx
        .select()
        .from(customerProfiles)
        .where(
          params.businessId
            ? and(
                eq(customerProfiles.id, params.customerId),
                eq(customerProfiles.businessId, params.businessId)
              )
            : eq(customerProfiles.id, params.customerId)
        )
        .for("update")

      if (!profile || profile.isArchived) {
        throw new Error("CUSTOMER_NOT_FOUND")
      }

      const tierMap = await ensureMembershipTierDefaults(tx, profile.businessId)
      const nextConfig =
        tierMap.get(params.newTier) ??
        DEFAULT_MEMBERSHIP_TIER_CONFIGS[params.newTier]

      const [membership] = await tx
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, profile.id))
        .for("update")

      if (!membership) {
        throw new Error("MEMBERSHIP_NOT_FOUND")
      }

      const previousTier = normalizeTierCode(membership.tier)
      const nextStampsPerCard = nextConfig.badgesRequired
      const safeCurrentStamps = Math.min(
        membership.currentStamps,
        nextStampsPerCard
      )
      const now = new Date()

      const [updatedMembership] = await tx
        .update(loyaltyMemberships)
        .set({
          tier: params.newTier,
          stampsPerCard: nextStampsPerCard,
          currentStamps: safeCurrentStamps,
          membershipFeeInr: nextConfig.membershipFeeInr.toFixed(2),
          tierAssignedAt: now,
          lastQualifyingActivityAt: now,
          tierAssignedByUserId: params.assignedByUserId,
          updatedAt: now,
        })
        .where(eq(loyaltyMemberships.id, membership.id))
        .returning()

      const [assignment] = await tx
        .insert(membershipTierAssignments)
        .values({
          businessId: profile.businessId,
          locationId: profile.locationId,
          customerId: profile.id,
          membershipId: membership.id,
          previousTier,
          newTier: params.newTier,
          membershipFeeSnapshotInr: nextConfig.membershipFeeInr.toFixed(2),
          minQualifyingPurchaseSnapshotInr:
            nextConfig.minQualifyingPurchaseInr.toFixed(2),
          assignedByUserId: params.assignedByUserId,
          assignedByNameSnapshot: params.assignedByName,
          notes: params.notes?.trim() || null,
          assignedAt: now,
        })
        .returning()

      return {
        profile,
        membership: updatedMembership,
        tierConfig: nextConfig,
        assignment,
      }
    })
  },
}
