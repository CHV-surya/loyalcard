import { NextResponse } from "next/server"
import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayBenefitRedemptions,
  loyaltyMemberships,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeBills,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  buildMemberPrivilegesList,
  evaluateBirthdayBenefitWindow,
  evaluateUpgradeUnlockEligibility,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import {
  dbRewardCategoryToUi,
  dbTierToUi,
  mapRedemptionToDto,
  toIsoDate,
} from "@/server/mappers"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import {
  getTierDefaultMinNinthPurchaseInr,
  getTierDefaultRewardCreditInr,
  normalizeTierCode,
} from "@/lib/membership-rules"
import {
  ensureMembershipTierDefaults,
  membershipService,
} from "@/server/services/membership.service"
import { partitionCurrentCycleBadges } from "@/lib/badge-expiry"
import {
  badgeExpiryService,
  createCustomerBillLookup,
} from "@/server/services/badge-expiry.service"
import { membershipInactivityService } from "@/server/services/membership-inactivity.service"
import {
  getBirthdayBenefitAmountsMap,
  storeSettingsService,
} from "@/server/services/store-settings.service"
import { DEFAULT_LEGACY_COMPLETION_REWARD_TITLE } from "@/types/store-settings"
import type {
  CustomerLoyaltyCard,
  CustomerReward,
  CustomerVisit,
  LoyaltyStamp,
} from "@/types/loyalty"

function formatStampShortDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
}

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer loyalty profile not found." },
      { status: 404 }
    )
  }

  try {
    const db = getDb()
    const businessId = guard.context.business.id

    // Parallelize ALL independent customer wallet queries in a single roundtrip batch
    // (eliminates sequential pre-fetch inactivity waterfall).
    const [
      membershipRows,
      stamps,
      bills,
      activeDefs,
      vouchers,
      redemptions,
      settings,
      bdayRedemptions,
      tierMap,
    ] = await Promise.all([
      db
        .select()
        .from(loyaltyMemberships)
        .where(eq(loyaltyMemberships.customerId, profile.id))
        .limit(1),
      db
        .select()
        .from(stampTransactions)
        .where(eq(stampTransactions.customerId, profile.id))
        .orderBy(desc(stampTransactions.issuedAt)),
      db
        .select()
        .from(storeBills)
        .where(eq(storeBills.customerId, profile.id))
        .orderBy(desc(storeBills.billedAt)),
      db
        .select()
        .from(rewardDefinitions)
        .where(
          and(
            eq(rewardDefinitions.businessId, businessId),
            eq(rewardDefinitions.status, "active")
          )
        ),
      db
        .select()
        .from(rewardVouchers)
        .where(eq(rewardVouchers.customerId, profile.id))
        .orderBy(desc(rewardVouchers.createdAt)),
      db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.customerId, profile.id))
        .orderBy(desc(rewardRedemptions.redeemedAt)),
      storeSettingsService.getStoreSettings(db, businessId),
      db
        .select({ birthdayYear: birthdayBenefitRedemptions.birthdayYear })
        .from(birthdayBenefitRedemptions)
        .where(eq(birthdayBenefitRedemptions.customerId, profile.id)),
      ensureMembershipTierDefaults(db, businessId),
    ])

    const membership = membershipRows[0]
    // Fast-path 6-month inactivity check: only invoke DB sync if the customer's
    // latest recorded activity is older than 160 days (avoids 5 extra DB queries
    // on every active customer's wallet load).
    let activitySync: Awaited<
      ReturnType<typeof membershipInactivityService.evaluateAndSyncForCustomer>
    > = null
    if (membership) {
      const latestCandidates: number[] = [
        new Date(membership.createdAt).getTime(),
      ]
      if (membership.tierAssignedAt) {
        latestCandidates.push(new Date(membership.tierAssignedAt).getTime())
      }
      if (membership.lastQualifyingActivityAt) {
        latestCandidates.push(
          new Date(membership.lastQualifyingActivityAt).getTime()
        )
      }
      if (stamps[0]?.issuedAt) {
        latestCandidates.push(new Date(stamps[0].issuedAt).getTime())
      }
      if (bills[0]?.billedAt) {
        latestCandidates.push(new Date(bills[0].billedAt).getTime())
      }
      const mostRecentMs = Math.max(...latestCandidates)
      const needsInactivityCheck =
        membership.status === "inactive" ||
        Date.now() - mostRecentMs >= 160 * 24 * 60 * 60 * 1000
      if (needsInactivityCheck) {
        activitySync =
          await membershipInactivityService.evaluateAndSyncForCustomer({
            customerId: profile.id,
            timeZone: settings.storeTimezone,
            dbOrTx: db,
          })
      }
    }
    const tierCode = normalizeTierCode(membership?.tier ?? profile.tier)
    const membershipStatus =
      activitySync?.membershipStatus ?? membership?.status ?? "active"
    const isMembershipActive = membershipStatus === "active"
    const tierConfig =
      tierMap.get(tierCode) ??
      (await membershipService.getTierConfig(tierCode, db, businessId))
    const storeTitle = settings.storeTitle
    const manharDiscountPercent = settings.manharDiscountPercent
    const storeTimezone = settings.storeTimezone
    const birthdayBenefitMode: BirthdayBenefitMode =
      settings.birthdayBenefitMode === "discount"
        ? "discount"
        : "capped_credit"

    const birthdayBenefitAmounts = getBirthdayBenefitAmountsMap(settings)
    const rawBirthdayBenefit = evaluateBirthdayBenefitWindow({
      birthdayIso: profile.birthday,
      tier: tierCode,
      timeZone: storeTimezone,
      benefitMode: birthdayBenefitMode,
      birthdayBenefitAmounts,
      redeemedYears: bdayRedemptions.map((r) => r.birthdayYear),
    })
    const birthdayBenefit = isMembershipActive
      ? rawBirthdayBenefit
      : {
          ...rawBirthdayBenefit,
          isEligibleNow: false,
          statusMessage:
            "Membership is currently inactive due to 6+ months without qualifying activity. Birthday benefits require an active membership.",
        }

    const memberPrivileges = buildMemberPrivilegesList(
      Array.from(tierMap.values()),
      manharDiscountPercent,
      birthdayBenefitAmounts
    )
    const configuredCompletionTitle = settings.completionRewardTitle.trim()
    const hasCustomStoreCompletionTitle =
      configuredCompletionTitle.length > 0 &&
      configuredCompletionTitle.toLowerCase() !==
        DEFAULT_LEGACY_COMPLETION_REWARD_TITLE.toLowerCase()
    const completionRewardTitle = hasCustomStoreCompletionTitle
      ? `${configuredCompletionTitle} (${tierConfig.rewardTitle})`
      : tierConfig.rewardTitle
    const rewardCreditAmountInr =
      tierConfig.rewardMaxValueInr ?? getTierDefaultRewardCreditInr(tierCode)
    const minNinthPurchaseInr =
      tierConfig.minNinthPurchaseInr ??
      getTierDefaultMinNinthPurchaseInr(tierCode)

    const stampsRequired = settings.stampsPerCard
    const currentCycle = membership?.currentCycleNumber ?? 1
    const now = new Date()

    // Enforce individual 1-calendar-year badge expiry server-side (Asia/Kolkata)
    const evaluatedCycle = partitionCurrentCycleBadges({
      stamps,
      currentCycleNumber: currentCycle,
      stampsPerCard: stampsRequired,
      now,
      timeZone: storeTimezone,
    })

    if (
      membership &&
      (membership.stampsPerCard !== stampsRequired ||
        (evaluatedCycle.totalCycleCount > 0 &&
          membership.currentStamps !== evaluatedCycle.activeCount))
    ) {
      await badgeExpiryService.computeAndSyncActiveStampsForCustomer({
        customerId: profile.id,
        membership: {
          id: membership.id,
          currentStamps: membership.currentStamps,
          stampsPerCard: stampsRequired,
          currentCycleNumber: currentCycle,
        },
        now,
        timeZone: storeTimezone,
        dbOrTx: db,
      })
    }

    const stampsCollected =
      evaluatedCycle.totalCycleCount > 0
        ? evaluatedCycle.activeCount
        : Math.min(stampsRequired, membership?.currentStamps ?? 0)
    const expiredStampsCount = evaluatedCycle.expiredCount
    const remainingStamps = Math.max(0, stampsRequired - stampsCollected)
    const progressPercent = Math.round((stampsCollected / stampsRequired) * 100)
    const activeQualifyingBadgesForUpgrade = membership
      ? await badgeExpiryService.computeActiveQualifyingRegularBadgesForUpgrade(
          {
            customerId: profile.id,
            membership: {
              id: membership.id,
              currentStamps: stampsCollected,
              stampsPerCard: stampsRequired,
              currentCycleNumber: currentCycle,
            },
            now,
            timeZone: storeTimezone,
            dbOrTx: db,
          }
        )
      : stampsCollected
    const isEligibleForNinthReward =
      isMembershipActive && stampsCollected >= stampsRequired
    const upgradeEligibility = evaluateUpgradeUnlockEligibility({
      currentTier: tierCode,
      activeQualifyingBadges: activeQualifyingBadgesForUpgrade,
      isMembershipActive,
    })

    // Build customer-scoped badge -> actual store_bills lookup (never exposes another customer's bill)
    const billLookup = createCustomerBillLookup(profile.id, bills, storeTimezone)

    const stampSlots: LoyaltyStamp[] = Array.from(
      { length: stampsRequired },
      (_, idx) => {
        const position = idx + 1
        const activeEntry = evaluatedCycle.activeBadges[idx]
        if (activeEntry) {
          const billSummary = billLookup.findForStamp(activeEntry.item)
          return {
            position,
            earned: true,
            source: activeEntry.item.source,
            stampTransactionId: activeEntry.item.id,
            date: formatStampShortDate(activeEntry.earnedDateIso),
            earnedDateIso: activeEntry.earnedDateIso,
            expiryDateIso: activeEntry.expiryDateIso,
            isExpired: false,
            cycleNumber: activeEntry.item.cycleNumber,
            note: activeEntry.item.purchaseNote ?? undefined,
            invoiceNumber:
              billSummary?.billCode ?? activeEntry.item.invoiceNumber ?? undefined,
            billSummary,
          }
        }
        // Fallback only when no stamp rows exist in cycle (legacy seed)
        if (evaluatedCycle.totalCycleCount === 0 && position <= stampsCollected) {
          return {
            position,
            earned: true,
            date: "Earned",
            isExpired: false,
            billSummary: null,
          }
        }
        // Unearned position — never attach a bill
        return { position, earned: false }
      }
    )

    const expiredBadges: LoyaltyStamp[] = evaluatedCycle.expiredBadges.map(
      (entry, idx) => {
        const billSummary = billLookup.findForStamp(entry.item)
        return {
          position: idx + 1,
          earned: true,
          source: entry.item.source,
          stampTransactionId: entry.item.id,
          date: formatStampShortDate(entry.earnedDateIso),
          earnedDateIso: entry.earnedDateIso,
          expiryDateIso: entry.expiryDateIso,
          isExpired: true,
          cycleNumber: entry.item.cycleNumber,
          note: entry.item.purchaseNote ?? undefined,
          invoiceNumber:
            billSummary?.billCode ?? entry.item.invoiceNumber ?? undefined,
          billSummary,
        }
      }
    )

    const loyaltyCard: CustomerLoyaltyCard = {
      membershipId:
        membership?.membershipCode ?? profile.membershipCode ?? "VST-PENDING",
      qrPayload:
        membership?.qrPayload ?? profile.qrPayload ?? "vastra:member:VST-PENDING",
      programName: isMembershipActive
        ? `${tierConfig.displayName} Membership · ${guard.context.business.name}${
            profile.locationShortName ? ` (${profile.locationShortName})` : ""
          }`
        : `${guard.context.business.displayName} · Standard Customer Card`,
      customerName: profile.fullName,
      tier: dbTierToUi(tierCode),
      membershipStatus,
      isMembershipActive,
      lastQualifyingActivityIso:
        activitySync?.evaluation.lastActivityDateIso ?? null,
      expiryCutoffDateIso:
        activitySync?.evaluation.expiryCutoffDateIso ?? null,
      inactivatedAtIso: activitySync?.inactivatedAt
        ? activitySync.inactivatedAt.toISOString()
        : null,
      inactivityReason: !isMembershipActive
        ? activitySync?.evaluation.reason ??
          "Membership inactive due to more than 6 calendar months without qualifying activity."
        : null,
      membershipTier: tierConfig,
      stampsCollected,
      stampsRequired,
      stampsPerPurchase: settings.stampsPerPurchase,
      remainingStamps,
      progressPercent,
      rewardGoalTitle: completionRewardTitle,
      storeCompletionRewardTitle: settings.completionRewardTitle,
      rewardGoalSummary: `Complete ${stampsRequired} qualifying badges (min ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}${
        settings.stampsPerPurchase > 1
          ? ` · ${settings.stampsPerPurchase} badges/purchase`
          : ""
      }) to unlock ${completionRewardTitle} on your next reward purchase of ₹${minNinthPurchaseInr.toLocaleString("en-IN")}+.`,
      rewardCreditAmountInr,
      isCompleted: remainingStamps === 0,
      isEligibleForNinthReward,
      memberSince: formatIsoDate(profile.registrationDate),
      expiredStampsCount,
      expiredBadges,
      stamps: stampSlots,
    }

    // Build customer rewards catalogue (available eligible vouchers, locked active defs, redeemed history)
    const todayIso = new Date().toISOString().slice(0, 10)
    const defMap = new Map(activeDefs.map((d) => [d.id, d]))

    const eligibleVouchers = vouchers.filter(
      (v) => v.status === "eligible" && v.expiryDate >= todayIso
    )
    const availableRewards: CustomerReward[] = eligibleVouchers.map((v) => {
      const def = defMap.get(v.rewardId)
      return {
        id: `voucher-${v.voucherCode}`,
        title: v.rewardNameSnapshot,
        subtitle: def?.subtitle ?? `Unlocked at ${v.requiredStampsSnapshot} stamps`,
        description:
          def?.description ??
          `Present voucher code ${v.voucherCode} at the ${guard.context.business.name} billing counter to redeem this privilege.`,
        category: dbRewardCategoryToUi(v.rewardCategorySnapshot),
        stampsRequired: v.requiredStampsSnapshot,
        status: "available",
        expiryText: `Expires ${formatIsoDate(v.expiryDate)}`,
        unlockGuide: `Eligible now! Show voucher code ${v.voucherCode} to your ${guard.context.business.name} associate at the billing counter before ${formatIsoDate(v.expiryDate)}.`,
        voucherCode: v.voucherCode,
        terms: Array.isArray(def?.terms)
          ? def.terms
          : [
              `Present this unique voucher code at the ${guard.context.business.name} billing counter.`,
              "Single-use voucher; cannot be redeemed more than once.",
            ],
      }
    })

    const eligibleRewardIds = new Set(eligibleVouchers.map((v) => v.rewardId))
    const lockedRewards: CustomerReward[] = activeDefs
      .filter(
        (d) =>
          (!d.membershipTierCode || d.membershipTierCode === tierCode) &&
          !eligibleRewardIds.has(d.id) &&
          stampsCollected < d.requiredStamps
      )
      .map((d) => {
        const remaining = Math.max(0, d.requiredStamps - stampsCollected)
        return {
          id: `locked-${d.id}`,
          title: d.name,
          subtitle: d.subtitle,
          description: d.description,
          category: dbRewardCategoryToUi(d.category),
          stampsRequired: d.requiredStamps,
          status: "locked",
          expiryText: `Valid ${d.validityDays} days once unlocked`,
          unlockGuide: `Collect ${remaining} more ${
            remaining === 1 ? "badge" : "badges"
          } (${stampsCollected}/${d.requiredStamps}) on purchases of ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")} or more to unlock ${d.name}.`,
          terms: Array.isArray(d.terms) ? d.terms : [],
        }
      })

    const redeemedRewards: CustomerReward[] = redemptions.map((r) => {
      const rdmDate = toIsoDate(r.redeemedAt)
      const origAmt =
        r.originalPurchaseAmountInr !== null
          ? Number(r.originalPurchaseAmountInr)
          : undefined
      const discVal =
        r.discountOrRewardValueInr !== null
          ? Number(r.discountOrRewardValueInr)
          : undefined
      const finalPay =
        r.finalPayableAmountInr !== null
          ? Number(r.finalPayableAmountInr)
          : undefined
      const financialNote =
        origAmt !== undefined && discVal !== undefined && finalPay !== undefined
          ? ` Original bill ${formatCurrencyInr(origAmt)} · Reward applied ${formatCurrencyInr(discVal)} · Paid ${formatCurrencyInr(finalPay)}.`
          : ""
      return {
        id: `rdm-${r.redemptionCode}`,
        title: r.rewardNameSnapshot,
        subtitle: `Redeemed on ${formatIsoDate(rdmDate)} · Staff: ${r.staffNameSnapshot}`,
        description: `Redeemed at ${storeTitle} with ${r.staffNameSnapshot} (${r.redemptionCode}).${financialNote}${
          r.cycleResetApplied ? " Loyalty card cycle reset started." : ""
        }`,
        category: "Atelier Voucher",
        stampsRequired: r.stampsUsedSnapshot,
        status: "redeemed",
        expiryText: `Redeemed ${formatIsoDate(rdmDate)}`,
        unlockGuide: `Already redeemed on ${formatIsoDate(rdmDate)} by ${r.staffNameSnapshot}.`,
        voucherCode: r.voucherCodeSnapshot,
        redeemedDate: formatIsoDate(rdmDate),
        originalPurchaseAmountInr: origAmt,
        discountOrRewardValueInr: discVal,
        finalPayableAmountInr: finalPay,
        terms: [
          `Redemption ID: ${r.redemptionCode}`,
          `Verified by: ${r.staffNameSnapshot}`,
          ...(origAmt !== undefined
            ? [`Original Purchase: ${formatCurrencyInr(origAmt)}`]
            : []),
          ...(discVal !== undefined
            ? [`Reward Value Applied: ${formatCurrencyInr(discVal)}`]
            : []),
          ...(finalPay !== undefined
            ? [`Final Payable: ${formatCurrencyInr(finalPay)}`]
            : []),
          "Already redeemed in-store and cannot be reused.",
        ],
      }
    })

    const purchaseOrVisitStamps = stamps.filter(
      (s) => s.source !== "REGISTRATION_APPROVAL" || Boolean(s.invoiceNumber)
    )
    const visits: CustomerVisit[] =
      purchaseOrVisitStamps.length > 0
        ? purchaseOrVisitStamps.map((s) => ({
            id: s.id,
            date: formatIsoDate(toIsoDate(s.issuedAt)),
            invoiceNumber: s.invoiceNumber ?? undefined,
            purchaseSummary: s.purchaseNote ?? "Flagship Boutique Purchase",
            category:
              s.source === "birthday_bonus"
                ? "Birthday Privilege"
                : "Boutique Purchase",
            amountInr:
              s.purchaseAmountInr !== null
                ? Number(s.purchaseAmountInr)
                : undefined,
            stampsEarned: s.stampsIssued,
            storeLocation: storeTitle,
          }))
        : [
            {
              id: `vis-enroll-${profile.id}`,
              date: formatIsoDate(profile.registrationDate),
              purchaseSummary: `Joined ${guard.context.business.displayName}`,
              category: "Enrollment",
              stampsEarned: 0,
              storeLocation: storeTitle,
            },
          ]

    return NextResponse.json(
      {
        loyaltyCard,
        rewards: [...availableRewards, ...lockedRewards, ...redeemedRewards],
        visits,
        customerRedemptions: redemptions.map(mapRedemptionToDto),
        manharDiscountPercent,
        birthdayBenefit,
        memberPrivileges,
        upgradeEligibility,
        storeInfo: {
          storeTitle: settings.storeTitle,
          location: settings.location,
          hours: settings.hours,
          supportPhone: settings.supportPhone,
          supportEmail: settings.supportEmail,
          completionRewardTitle: settings.completionRewardTitle,
          stampsPerPurchase: settings.stampsPerPurchase,
          stampsPerCard: settings.stampsPerCard,
          duplicateStampCooldownSeconds: settings.duplicateStampCooldownSeconds,
          phonepeQrImageUrl: settings.phonepeQrImageUrl,
          adminWhatsappNumber:
            settings.adminWhatsappNumber || settings.supportPhone,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[GET /api/customer/wallet] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load your loyalty wallet from database." },
      { status: 500 }
    )
  }
}
