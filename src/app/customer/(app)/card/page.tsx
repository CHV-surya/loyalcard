"use client"

import * as React from "react"
import Link from "next/link"
import { Award, ChevronRight, Smartphone, Sparkles } from "lucide-react"
import { LoyaltyStampCard } from "@/components/customer/loyalty-stamp-card"
import { MemberQrCode } from "@/components/customer/member-qr-code"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import { Button } from "@/components/ui/button"
import { useCustomerWallet } from "@/hooks/use-customer-wallet"
import { ROUTES } from "@/constants/routes"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type { LoyaltyStamp } from "@/types/loyalty"
import { cn } from "@/lib/utils"

export default function CustomerCardPage() {
  const { loyaltyCard } = useCustomerWallet()
  const [selectedStamp, setSelectedStamp] = React.useState<LoyaltyStamp | null>(null)
  const [fullScreenQr, setFullScreenQr] = React.useState(false)
  const tierConfig =
    loyaltyCard.membershipTier ??
    DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(loyaltyCard.tier)]
  const tierStyle = getTierBadgeStyle(tierConfig.tierCode)

  return (
    <div className="space-y-5">
      {/* Main Digital Loyalty Card */}
      <LoyaltyStampCard
        card={loyaltyCard}
        onSelectStamp={setSelectedStamp}
        onOpenFullScreenQr={() => setFullScreenQr(true)}
      />

      {/* Membership Category & Qualification Details */}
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
              ₹{tierConfig.membershipFeeInr.toLocaleString("en-IN")}
            </p>
          </div>
          <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-2.5">
            <p className="text-[10px] text-[#7A847F] uppercase">
              Purchase for 1 Badge
            </p>
            <p className="mt-0.5 font-semibold text-[#063D2E]">
              Above ₹{tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}
            </p>
          </div>
          <div className="col-span-2 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-2.5">
            <p className="text-[10px] text-[#7A847F] uppercase">
              Reward After {tierConfig.badgesRequired} Badges
            </p>
            <p className="mt-0.5 font-semibold text-[#1C2321]">
              {tierConfig.rewardTitle}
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
                {loyaltyCard.stampsCollected} / {loyaltyCard.stampsRequired} badges collected
              </p>
              <StatusBadge tone="gold">{loyaltyCard.progressPercent}%</StatusBadge>
            </div>
            <p className="text-xs leading-relaxed text-[#5B6662]">
              {loyaltyCard.isCompleted
                ? `Congratulations! You have unlocked ${loyaltyCard.rewardGoalTitle}.`
                : `${loyaltyCard.remainingStamps} more qualifying ${
                    loyaltyCard.remainingStamps === 1 ? "purchase" : "purchases"
                  } (above ₹${tierConfig.minQualifyingPurchaseInr.toLocaleString("en-IN")}) to unlock ${loyaltyCard.rewardGoalTitle}. Tap any badge to view visit details.`}
            </p>
          </div>
        </div>
      </SurfaceCard>

      {/* Dedicated Counter QR Pass Section */}
      <MemberQrCode
        membershipId={loyaltyCard.membershipId}
        qrPayload={loyaltyCard.qrPayload}
        memberName={loyaltyCard.customerName}
        fullScreenOpen={fullScreenQr}
        onFullScreenOpenChange={setFullScreenQr}
      />

      {/* Rewards Link */}
      <Link
        href={ROUTES.customer.rewards}
        className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5DFCF] bg-white p-4 shadow-vastra-sm transition-all hover:border-[#063D2E]/30 active:scale-[0.99]"
      >
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
            <Award className="size-4.5" />
          </span>
          <div>
            <p className="text-xs font-semibold text-[#1C2321]">
              Explore All Loyalty Rewards
            </p>
            <p className="text-[11px] text-[#5B6662]">
              See perks at 4, 5, 6, and 8 stamps
            </p>
          </div>
        </div>
        <ChevronRight className="size-4 text-[#063D2E]" />
      </Link>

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

      {/* Stamp Inspection Modal */}
      <VastraModal
        open={Boolean(selectedStamp)}
        onOpenChange={(open) => {
          if (!open) setSelectedStamp(null)
        }}
        title={
          selectedStamp?.earned
            ? `Stamp #${selectedStamp.position} Collected`
            : `Stamp #${selectedStamp?.position ?? ""} Remaining`
        }
        description={
          selectedStamp?.earned
            ? `Credited on ${selectedStamp.date} at MANHAR Flagship Boutique.`
            : selectedStamp?.position === loyaltyCard.stampsRequired
              ? `Collect all ${loyaltyCard.stampsRequired} stamps to unlock ${loyaltyCard.rewardGoalTitle}.`
              : "Show your MANHAR membership QR at the counter on your next visit to collect this stamp."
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
          <div className="space-y-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-3.5 text-xs">
            <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
              Boutique Visit Summary
            </p>
            <p className="font-semibold text-[#1C2321]">
              {selectedStamp.note ?? "Flagship Store Purchase"}
            </p>
            {selectedStamp.invoiceNumber && (
              <p className="font-mono text-[11px] text-[#063D2E]">
                Invoice {selectedStamp.invoiceNumber}
              </p>
            )}
          </div>
        )}
      </VastraModal>
    </div>
  )
}
