"use client"

import * as React from "react"
import {
  AlertTriangle,
  Award,
  CalendarClock,
  Clock,
  ReceiptText,
  Smartphone,
  Sparkles,
} from "lucide-react"
import { LoyaltyStampCard } from "@/components/customer/loyalty-stamp-card"
import { MemberQrCode } from "@/components/customer/member-qr-code"
import { BirthdayBenefitCard } from "@/components/customer/birthday-benefit-card"
import { BadgeBillSummaryCard } from "@/components/shared/badge-bill-summary-card"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import { Button } from "@/components/ui/button"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { useCustomerWallet } from "@/hooks/use-customer-wallet"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  getTierDefaultMinNinthPurchaseInr,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type { LoyaltyStamp } from "@/types/loyalty"
import { cn } from "@/lib/utils"

export default function CustomerCardPage() {
  const { business } = useCustomerAuth()
  const { loyaltyCard, birthdayBenefit } = useCustomerWallet()
  const [selectedStamp, setSelectedStamp] = React.useState<LoyaltyStamp | null>(null)
  const [fullScreenQr, setFullScreenQr] = React.useState(false)
  const tierConfig =
    loyaltyCard.membershipTier ??
    DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(loyaltyCard.tier)]
  const tierStyle = getTierBadgeStyle(tierConfig.tierCode)
  const minNinthBillInr =
    tierConfig.minNinthPurchaseInr ??
    getTierDefaultMinNinthPurchaseInr(tierConfig.tierCode)
  const activeEarnedBadges = loyaltyCard.stamps.filter((s) => s.earned && !s.isExpired)
  const expiredBadges = loyaltyCard.expiredBadges ?? []
  const expiredCount = loyaltyCard.expiredStampsCount ?? expiredBadges.length

  return (
    <div className="space-y-5">
      {/* Main Digital Loyalty Card */}
      <LoyaltyStampCard
        card={loyaltyCard}
        brandName={business.name}
        brandSubtitle={business.subtitle}
        onSelectStamp={setSelectedStamp}
        onOpenFullScreenQr={() => setFullScreenQr(true)}
      />

      {/* Membership Category & Qualification Details */}
      {/* Membership Category & Qualification Details (Active Only) */}
      {loyaltyCard.isMembershipActive !== false && (
        <>
          <SurfaceCard tone="white" padding="sm" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                Membership Details
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  tierStyle.badgeClass
                )}
              >
                {tierConfig.displayName} Tier
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">
                  Membership Fee
                </p>
                <p className="mt-0.5 font-semibold text-[#1C2321]">
                  {formatCurrencyInr(tierConfig.membershipFeeInr)}
                </p>
              </div>
              <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">
                  Purchase for{" "}
                  {(loyaltyCard.stampsPerPurchase ?? 1) > 1
                    ? `${loyaltyCard.stampsPerPurchase} Badges`
                    : "1 Badge"}
                </p>
                <p className="mt-0.5 font-semibold text-[#063D2E]">
                  Min {formatCurrencyInr(tierConfig.minQualifyingPurchaseInr)}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">
                  Card Completion Reward (After {loyaltyCard.stampsRequired}{" "}
                  Qualifying Badges)
                </p>
                <p className="mt-0.5 font-semibold text-[#1C2321]">
                  {loyaltyCard.rewardGoalTitle}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-[#063D2E]">
                  Minimum reward purchase bill: {formatCurrencyInr(minNinthBillInr)}{" "}
                  (pay balance above credit)
                </p>
              </div>
            </div>
          </SurfaceCard>

          {/* Badge Progress & Milestone Summary */}
          <SurfaceCard tone="ivory" padding="sm" className="border-[#D9AD52]/45">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#F3E8CE] text-[#022B20]">
                <Sparkles className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1C2321]">
                    {loyaltyCard.stampsCollected} / {loyaltyCard.stampsRequired}{" "}
                    active badges
                    {expiredCount > 0 ? ` · ${expiredCount} expired` : ""}
                  </p>
                  <StatusBadge tone="gold">
                    {loyaltyCard.progressPercent}%
                  </StatusBadge>
                </div>
                <p className="text-xs leading-relaxed text-[#5B6662]">
                  {loyaltyCard.isEligibleForNinthReward
                    ? `All ${loyaltyCard.stampsRequired} active badges complete! Present your QR pass on a reward purchase of ${formatCurrencyInr(minNinthBillInr)}+ to redeem ${loyaltyCard.rewardGoalTitle}.`
                    : `${loyaltyCard.remainingStamps} more qualifying ${
                        loyaltyCard.remainingStamps === 1
                          ? "badge"
                          : "badges"
                      } (min ${formatCurrencyInr(tierConfig.minQualifyingPurchaseInr)}) to unlock ${loyaltyCard.rewardGoalTitle} (min reward bill ${formatCurrencyInr(minNinthBillInr)}). Each badge is valid for 1 calendar year — tap any badge to view its bill summary.`}
                </p>
              </div>
            </div>
          </SurfaceCard>

          {/* Active Badge Validity Dates (Earned & Expiry) */}
          {activeEarnedBadges.length > 0 && (
            <SurfaceCard tone="white" padding="sm" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#063D2E] uppercase">
                  <CalendarClock className="size-3.5 text-[#B58A33]" />
                  Active Badges ({activeEarnedBadges.length}/
                  {loyaltyCard.stampsRequired})
                </span>
                <span className="text-[10px] text-[#7A847F]">
                  Valid 1 year each
                </span>
              </div>
              <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#EFEADE] bg-[#FDFBF7]">
                {activeEarnedBadges.map((badge) => (
                  <button
                    key={`active-badge-${badge.position}-${badge.stampTransactionId ?? badge.date}`}
                    type="button"
                    onClick={() => setSelectedStamp(badge)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F3E8CE]/35"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1C2321]">
                        Badge #{badge.position}
                        {badge.billSummary?.billCode || badge.invoiceNumber ? (
                          <span className="ml-1.5 font-mono text-[11px] font-medium text-[#063D2E]">
                            · {badge.billSummary?.billCode ?? badge.invoiceNumber}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[10px] text-[#5B6662]">
                        Earned{" "}
                        {badge.earnedDateIso
                          ? formatIsoDate(badge.earnedDateIso)
                          : badge.date}{" "}
                        · Expires{" "}
                        {badge.expiryDateIso
                          ? formatIsoDate(badge.expiryDateIso)
                          : "—"}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[#063D2E]">
                      <ReceiptText className="size-3" />
                      <span>Bill</span>
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>
          )}

          {/* Expired Badges Section (Historical — No Longer Counted) */}
          {expiredBadges.length > 0 && (
            <SurfaceCard
              tone="white"
              padding="sm"
              className="space-y-2.5 border-[#E5DFCF] bg-[#FAF8F2]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#7A847F] uppercase">
                  <Clock className="size-3.5 text-amber-700" />
                  Expired Badges ({expiredBadges.length})
                </span>
                <StatusBadge tone="neutral">Not Counted</StatusBadge>
              </div>
              <p className="text-[11px] leading-relaxed text-[#5B6662]">
                Badges expire individually after 1 calendar year and no longer
                count toward your {loyaltyCard.stampsRequired}-badge progress.
                Tap any expired badge to inspect its historical bill.
              </p>
              <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-white">
                {expiredBadges.map((badge, idx) => (
                  <button
                    key={`expired-badge-${badge.stampTransactionId ?? idx}`}
                    type="button"
                    onClick={() => setSelectedStamp(badge)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[#FAF8F2]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-[#5B6662]">
                          Expired Badge
                          {badge.billSummary?.billCode ? (
                            <span className="ml-1.5 font-mono text-[11px] font-medium">
                              · {badge.billSummary.billCode}
                            </span>
                          ) : null}
                        </p>
                        <StatusBadge tone="neutral">Expired</StatusBadge>
                      </div>
                      <p className="text-[10px] text-[#7A847F]">
                        Earned{" "}
                        {badge.earnedDateIso
                          ? formatIsoDate(badge.earnedDateIso)
                          : badge.date}{" "}
                        · Expired{" "}
                        {badge.expiryDateIso
                          ? formatIsoDate(badge.expiryDateIso)
                          : "—"}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[#5B6662]">
                      <ReceiptText className="size-3" />
                      <span>Bill</span>
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>
          )}
        </>
      )}

      {/* Dedicated Counter QR Pass Section */}
      <MemberQrCode
        membershipId={loyaltyCard.membershipId}
        qrPayload={loyaltyCard.qrPayload}
        memberName={loyaltyCard.customerName}
        fullScreenOpen={fullScreenQr}
        onFullScreenOpenChange={setFullScreenQr}
      />

      {/* Unlocked 9th-Purchase Reward Banner (Shown directly on Card — Active Only) */}
      {loyaltyCard.isMembershipActive !== false &&
        loyaltyCard.isEligibleForNinthReward && (
          <SurfaceCard
            tone="white"
            padding="sm"
            className="border-[#D9AD52]/60 bg-[#FDFBF7]"
          >
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
                <Award className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#1C2321]">
                  9th-Purchase Reward Ready: {loyaltyCard.rewardGoalTitle}
                </p>
                <p className="text-[11px] text-[#5B6662]">
                  Present your QR code at the {business.name} billing counter on your
                  9th purchase to apply your capped purchase credit.
                </p>
              </div>
            </div>
          </SurfaceCard>
        )}

      {/* Birthday Benefit Eligibility Window */}
      {birthdayBenefit && <BirthdayBenefitCard benefit={birthdayBenefit} />}

      {/* Future Digital Wallet Readiness Note (No Integration Yet) */}
      <SurfaceCard padding="sm" className="border-dashed bg-[#FDFBF7]">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEADE] text-[#5B6662]">
            <Smartphone className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#1C2321]">
              Apple Wallet & Google Wallet
            </p>
            <p className="text-[11px] text-[#5B6662]">
              One-tap mobile wallet pass export is planned for an upcoming release.
            </p>
          </div>
        </div>
      </SurfaceCard>

      {/* Badge Bill Summary Modal */}
      <VastraModal
        open={Boolean(selectedStamp)}
        onOpenChange={(open) => {
          if (!open) setSelectedStamp(null)
        }}
        title={
          selectedStamp?.earned
            ? selectedStamp.isExpired
              ? "Expired Badge · Bill Summary"
              : `Badge #${selectedStamp.position} · Bill Summary`
            : `Badge #${selectedStamp?.position ?? ""} Remaining`
        }
        description={
          selectedStamp?.earned
            ? selectedStamp.isExpired
              ? `Earned ${
                  selectedStamp.earnedDateIso
                    ? formatIsoDate(selectedStamp.earnedDateIso)
                    : selectedStamp.date
                } · Expired ${
                  selectedStamp.expiryDateIso
                    ? formatIsoDate(selectedStamp.expiryDateIso)
                    : ""
                }`
              : `Earned ${
                  selectedStamp.earnedDateIso
                    ? formatIsoDate(selectedStamp.earnedDateIso)
                    : selectedStamp.date
                } · Valid until ${
                  selectedStamp.expiryDateIso
                    ? formatIsoDate(selectedStamp.expiryDateIso)
                    : ""
                }`
            : selectedStamp?.position === loyaltyCard.stampsRequired
              ? `Collect all ${loyaltyCard.stampsRequired} active badges to unlock ${loyaltyCard.rewardGoalTitle} on your 9th purchase.`
              : `Spend ${formatCurrencyInr(tierConfig.minQualifyingPurchaseInr)} or more and show your ${business.name} membership QR at billing to earn this badge.`
        }
        footer={
          <Button
            className="w-full sm:w-auto"
            onClick={() => setSelectedStamp(null)}
          >
            Close
          </Button>
        }
      >
        {selectedStamp?.earned && (
          <div className="space-y-3">
            {/* Badge Validity Status Banner */}
            {selectedStamp.isExpired ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
                <div className="space-y-0.5">
                  <p className="font-semibold">This badge has expired</p>
                  <p className="text-[11px] leading-relaxed">
                    Expired badges no longer count toward your 8-badge reward
                    progress. Viewing this historical bill does not restore
                    badge eligibility.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#063D2E]/20 bg-[#E7F3EE]/60 px-3 py-2 text-[11px] text-[#022B20]">
                <span className="font-semibold">
                  Active Badge · Earned{" "}
                  {selectedStamp.earnedDateIso
                    ? formatIsoDate(selectedStamp.earnedDateIso)
                    : selectedStamp.date}
                </span>
                <span className="font-medium text-[#063D2E]">
                  Expires{" "}
                  {selectedStamp.expiryDateIso
                    ? formatIsoDate(selectedStamp.expiryDateIso)
                    : "—"}
                </span>
              </div>
            )}

            {/* Actual Persisted Bill Summary (All 10 Fields) or Recorded First Bill Reference */}
            <BadgeBillSummaryCard
              bill={selectedStamp.billSummary}
              businessName={business.name}
              badgeSource={selectedStamp.source}
              invoiceNumber={selectedStamp.invoiceNumber}
            />
          </div>
        )}
      </VastraModal>
    </div>
  )
}
