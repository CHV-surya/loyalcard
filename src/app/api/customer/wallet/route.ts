import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayBenefitRedemptions,
  loyaltyMemberships,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeSettings,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  buildMemberPrivilegesList,
  DEFAULT_MANHAR_DISCOUNT_PERCENT,
  DEFAULT_STORE_TIMEZONE,
  evaluateBirthdayBenefitWindow,
  type BirthdayBenefitMode,
} from "@/lib/manhar-benefits"
import {
  dbRewardCategoryToUi,
  dbTierToUi,
  mapRedemptionToDto,
  toIsoDate,
} from "@/server/mappers"
import { formatIsoDate } from "@/lib/customer-utils"
import { normalizeTierCode } from "@/lib/membership-rules"
import {
  ensureMembershipTierDefaults,
  membershipService,
} from "@/server/services/membership.service"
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
    const [
      membershipRows,
      stamps,
      activeDefs,
      vouchers,
      redemptions,
      settingsRows,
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
        .from(rewardDefinitions)
        .where(eq(rewardDefinitions.status, "active")),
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
      db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.storeKey, "vastra_flagship"))
        .limit(1),
      db
        .select({ birthdayYear: birthdayBenefitRedemptions.birthdayYear })
        .from(birthdayBenefitRedemptions)
        .where(eq(birthdayBenefitRedemptions.customerId, profile.id)),
      ensureMembershipTierDefaults(db),
    ])

    const membership = membershipRows[0]
    const settings = settingsRows[0]
    const tierCode = normalizeTierCode(membership?.tier ?? profile.tier)
    const tierConfig =
      tierMap.get(tierCode) ?? (await membershipService.getTierConfig(tierCode, db))
    const storeTitle = settings?.storeTitle ?? "MANHAR Shopping Mall"
    const manharDiscountPercent = settings
      ? Number(settings.manharDiscountPercent ?? DEFAULT_MANHAR_DISCOUNT_PERCENT)
      : DEFAULT_MANHAR_DISCOUNT_PERCENT
    const storeTimezone = settings?.storeTimezone || DEFAULT_STORE_TIMEZONE
    const birthdayBenefitMode: BirthdayBenefitMode =
      settings?.birthdayBenefitMode === "discount"
        ? "discount"
        : "capped_credit"

    const birthdayBenefit = evaluateBirthdayBenefitWindow({
      birthdayIso: profile.birthday,
      tier: tierCode,
      timeZone: storeTimezone,
      benefitMode: birthdayBenefitMode,
      redeemedYears: bdayRedemptions.map((r) => r.birthdayYear),
    })

    const memberPrivileges = buildMemberPrivilegesList(
      Array.from(tierMap.values()),
      manharDiscountPercent
    )
    const completionRewardTitle = tierConfig.rewardTitle

    const stampsRequired =
      membership?.stampsPerCard ?? tierConfig.badgesRequired ?? 8
    const stampsCollected = Math.min(
      stampsRequired,
      membership?.currentStamps ?? 0
    )
    const remainingStamps = Math.max(0, stampsRequired - stampsCollected)
    const progressPercent = Math.round((stampsCollected / stampsRequired) * 100)
    const currentCycle = membership?.currentCycleNumber ?? 1

    // Current cycle stamps in chronological order for stamp slot labels
    const currentCycleStamps = [...stamps]
      .filter((s) => s.cycleNumber === currentCycle && s.status !== "rejected")
      .reverse()

    const slotLogs: { date: string; note: string; invoiceNumber?: string }[] = []
    for (const txn of currentCycleStamps) {
      for (let i = 0; i < Math.max(1, txn.stampsIssued); i += 1) {
        slotLogs.push({
          date: formatStampShortDate(toIsoDate(txn.issuedAt)),
          note: txn.purchaseNote ?? "Flagship Boutique Visit",
          invoiceNumber: txn.invoiceNumber ?? undefined,
        })
      }
    }

    const stampSlots: LoyaltyStamp[] = Array.from(
      { length: stampsRequired },
      (_, idx) => {
        const position = idx + 1
        const earned = position <= stampsCollected
        if (!earned) return { position, earned: false }
        const log = slotLogs[idx]
        return {
          position,
          earned: true,
          date: log?.date ?? "Earned",
          note: log?.note ?? "Flagship Boutique Visit",
          invoiceNumber: log?.invoiceNumber,
        }
      }
    )

    const loyaltyCard: CustomerLoyaltyCard = {
      membershipId: membership?.membershipCode ?? profile.membershipCode,
      qrPayload: membership?.qrPayload ?? profile.qrPayload,
      programName: `${tierConfig.displayName} Membership · MANHAR`,
      customerName: profile.fullName,
      tier: dbTierToUi(tierCode),
      membershipTier: tierConfig,
      stampsCollected,
      stampsRequired,
      remainingStamps,
      progressPercent,
      rewardGoalTitle: completionRewardTitle,
      rewardGoalSummary: `Collect ${stampsRequired} badges (min purchase ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}) to unlock ${completionRewardTitle}.`,
      isCompleted: remainingStamps === 0,
      memberSince: formatIsoDate(profile.registrationDate),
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
          `Present voucher code ${v.voucherCode} at the MANHAR Flagship counter to redeem this privilege.`,
        category: dbRewardCategoryToUi(v.rewardCategorySnapshot),
        stampsRequired: v.requiredStampsSnapshot,
        status: "available",
        expiryText: `Expires ${formatIsoDate(v.expiryDate)}`,
        unlockGuide: `Eligible now! Show voucher code ${v.voucherCode} to your MANHAR associate at the billing counter before ${formatIsoDate(v.expiryDate)}.`,
        voucherCode: v.voucherCode,
        terms: Array.isArray(def?.terms)
          ? def.terms
          : [
              "Present this unique voucher code at the MANHAR Flagship counter.",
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
          ? ` Original bill ₹${origAmt.toLocaleString("en-IN")} · Reward applied ₹${discVal.toLocaleString("en-IN")} · Paid ₹${finalPay.toLocaleString("en-IN")}.`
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
            ? [`Original Purchase: ₹${origAmt.toLocaleString("en-IN")}`]
            : []),
          ...(discVal !== undefined
            ? [`Reward Value Applied: ₹${discVal.toLocaleString("en-IN")}`]
            : []),
          ...(finalPay !== undefined
            ? [`Final Payable: ₹${finalPay.toLocaleString("en-IN")}`]
            : []),
          "Already redeemed in-store and cannot be reused.",
        ],
      }
    })

    const visits: CustomerVisit[] =
      stamps.length > 0
        ? stamps.map((s) => ({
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
              purchaseSummary: "Joined MANHAR Atelier Circle",
              category: "Enrollment",
              stampsEarned: 0,
              storeLocation: storeTitle,
            },
          ]

    return NextResponse.json({
      loyaltyCard,
      rewards: [...availableRewards, ...lockedRewards, ...redeemedRewards],
      visits,
      customerRedemptions: redemptions.map(mapRedemptionToDto),
      manharDiscountPercent,
      birthdayBenefit,
      memberPrivileges,
      storeInfo: {
        storeTitle,
        location:
          settings?.location ?? "Flagship Boutique, Indiranagar, Bengaluru",
        hours: settings?.hours ?? "10:30 AM – 8:30 PM · Open All Days",
        supportPhone: settings?.supportPhone ?? "+91 80 4128 9400",
        supportEmail: settings?.supportEmail ?? "concierge@manharatelier.in",
        phonepeQrImageUrl: settings?.phonepeQrImageUrl ?? null,
        adminWhatsappNumber:
          settings?.adminWhatsappNumber ||
          settings?.supportPhone ||
          "+918041289400",
      },
    })
  } catch (error) {
    console.error("[GET /api/customer/wallet] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load your loyalty wallet from database." },
      { status: 500 }
    )
  }
}
