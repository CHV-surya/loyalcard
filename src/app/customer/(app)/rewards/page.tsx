"use client"

import * as React from "react"
import Link from "next/link"
import { Award, Check, CheckCircle2, Copy, Lock, QrCode, Ticket } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button, buttonVariants } from "@/components/ui/button"
import { RewardCard } from "@/components/customer/reward-card"
import { BirthdayBenefitCard } from "@/components/customer/birthday-benefit-card"
import { VastraModal } from "@/components/shared/vastra-modal"
import { EmptyState } from "@/components/shared/empty-state"
import { StatusBadge } from "@/components/shared/status-badge"
import { useCustomerWallet } from "@/hooks/use-customer-wallet"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { CustomerReward } from "@/types/loyalty"
import { cn } from "@/lib/utils"

export default function CustomerRewardsPage() {
  const { business } = useCustomerAuth()
  const { loyaltyCard, rewards, birthdayBenefit } = useCustomerWallet()
  const [selectedReward, setSelectedReward] =
    React.useState<CustomerReward | null>(null)
  const [copiedCode, setCopiedCode] = React.useState(false)

  const available = rewards.filter((r) => r.status === "available")
  const locked = rewards.filter((r) => r.status === "locked")
  const redeemed = rewards.filter((r) => r.status === "redeemed")

  const modalProgressPct = selectedReward
    ? selectedReward.status === "redeemed" || selectedReward.status === "available"
      ? 100
      : Math.min(
          100,
          Math.round(
            (loyaltyCard.stampsCollected / selectedReward.stampsRequired) * 100
          )
        )
    : 0

  const handleCopyVoucher = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(true)
      vastraToast.success("Voucher code copied", code)
      setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      vastraToast.info("Voucher Code", code)
    }
  }

  return (
    <div className="space-y-4">
      {/* Stamp Progress Summary Banner */}
      <div className="rounded-2xl border border-[#E5DFCF] bg-white p-4 shadow-vastra-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-[#5B6662]">
              Active Card Progress
            </p>
            <p className="font-serif text-lg font-semibold text-[#063D2E] tabular-nums">
              {loyaltyCard.stampsCollected} / {loyaltyCard.stampsRequired} Stamps
            </p>
          </div>
          <StatusBadge tone="gold">
            {available.length} Eligible
          </StatusBadge>
        </div>

        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EFEADE]">
          <div
            className="h-full rounded-full bg-[#D9AD52] transition-all duration-300"
            style={{ width: `${loyaltyCard.progressPercent}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-[#5B6662]">
          {loyaltyCard.isCompleted
            ? `Goal reached: ${loyaltyCard.rewardGoalTitle} voucher ready below!`
            : `${loyaltyCard.remainingStamps} more ${
                loyaltyCard.remainingStamps === 1 ? "purchase" : "purchases"
              } to unlock ${loyaltyCard.rewardGoalTitle}.`}
        </p>
      </div>

      {/* Birthday Benefit Status */}
      {birthdayBenefit && <BirthdayBenefitCard benefit={birthdayBenefit} />}

      {/* Rewards Tabs */}
      <Tabs defaultValue="available" className="space-y-4">
        <TabsList className="grid h-10.5 w-full grid-cols-3 rounded-xl bg-[#EDE8DC] p-1">
          <TabsTrigger
            value="available"
            className="rounded-lg text-xs font-semibold data-active:bg-white data-active:text-[#063D2E]"
          >
            Available ({available.length})
          </TabsTrigger>
          <TabsTrigger
            value="locked"
            className="rounded-lg text-xs font-semibold data-active:bg-white data-active:text-[#063D2E]"
          >
            Locked ({locked.length})
          </TabsTrigger>
          <TabsTrigger
            value="redeemed"
            className="rounded-lg text-xs font-semibold data-active:bg-white data-active:text-[#063D2E]"
          >
            Redeemed ({redeemed.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="available" className="space-y-3">
          {available.length > 0 ? (
            available.map((reward) => (
              <RewardCard
                key={reward.id}
                reward={reward}
                currentStamps={loyaltyCard.stampsCollected}
                onSelect={setSelectedReward}
              />
            ))
          ) : (
            <EmptyState
              compact
              icon={<Award className="size-5" />}
              title="No eligible vouchers yet"
              description={`Collect stamps on your ${business.name} visits to generate unique reward vouchers.`}
            />
          )}
        </TabsContent>

        <TabsContent value="locked" className="space-y-3">
          {locked.length > 0 ? (
            locked.map((reward) => (
              <RewardCard
                key={reward.id}
                reward={reward}
                currentStamps={loyaltyCard.stampsCollected}
                onSelect={setSelectedReward}
              />
            ))
          ) : (
            <EmptyState
              compact
              icon={<Lock className="size-5" />}
              title="All active rewards unlocked"
              description={`Every active privilege in ${business.displayName} is currently unlocked for you.`}
            />
          )}
        </TabsContent>

        <TabsContent value="redeemed" className="space-y-3">
          {redeemed.length > 0 ? (
            redeemed.map((reward) => (
              <RewardCard
                key={reward.id}
                reward={reward}
                currentStamps={loyaltyCard.stampsCollected}
                onSelect={setSelectedReward}
              />
            ))
          ) : (
            <EmptyState
              compact
              icon={<CheckCircle2 className="size-5" />}
              title="No redeemed rewards yet"
              description="Vouchers you redeem at our boutique will remain permanently recorded here."
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Reward Detail Modal */}
      <VastraModal
        open={Boolean(selectedReward)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedReward(null)
            setCopiedCode(false)
          }
        }}
        title={selectedReward?.title ?? ""}
        description={selectedReward?.description}
        footer={
          selectedReward?.status === "available" ? (
            <Link
              href={ROUTES.customer.card}
              onClick={() => setSelectedReward(null)}
              className={cn(
                buttonVariants({ variant: "default", size: "default" }),
                "w-full"
              )}
            >
              <QrCode className="size-4 text-[#D9AD52]" />
              <span>Open Loyalty Card & Counter QR</span>
            </Link>
          ) : (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setSelectedReward(null)}
            >
              Close
            </Button>
          )
        }
      >
        {selectedReward && (
          <div className="space-y-4">
            {/* Status & Voucher Code Box */}
            {selectedReward.voucherCode && (
              <div
                className={cn(
                  "rounded-xl border p-3.5",
                  selectedReward.status === "available"
                    ? "border-dashed border-[#D9AD52] bg-[#FDFBF7]"
                    : "border-[#E5DFCF] bg-[#EFEADE]/60"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                      <Ticket className="size-3 text-[#063D2E]" />
                      {selectedReward.status === "available"
                        ? "Unique Voucher Code"
                        : "Redeemed Voucher Code"}
                    </p>
                    <p className="mt-1 font-mono text-base font-bold tracking-wider text-[#063D2E]">
                      {selectedReward.voucherCode}
                    </p>
                  </div>

                  {selectedReward.status === "available" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        void handleCopyVoucher(selectedReward.voucherCode!)
                      }
                    >
                      {copiedCode ? (
                        <Check className="size-3.5 text-[#063D2E]" />
                      ) : (
                        <Copy className="size-3.5 text-[#5B6662]" />
                      )}
                      <span>{copiedCode ? "Copied" : "Copy"}</span>
                    </Button>
                  ) : (
                    <StatusBadge tone="neutral">Redeemed</StatusBadge>
                  )}
                </div>

                <p className="mt-2 text-[11px] font-medium text-[#5B6662]">
                  {selectedReward.expiryText}
                </p>
              </div>
            )}

            {/* Progress / Instructions Box */}
            <div className="space-y-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1C2321]">
                  Requirement: {selectedReward.stampsRequired} Stamps
                </span>
                <span className="font-semibold text-[#063D2E] tabular-nums">
                  {modalProgressPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5DFCF]">
                <div
                  className="h-full rounded-full bg-[#063D2E]"
                  style={{ width: `${modalProgressPct}%` }}
                />
              </div>
              <p className="text-xs leading-relaxed text-[#5B6662]">
                {selectedReward.unlockGuide}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#1C2321]">
                Redemption Terms
              </p>
              <ul className="space-y-1.5">
                {selectedReward.terms.map((term) => (
                  <li
                    key={term}
                    className="flex items-start gap-2 text-xs text-[#5B6662]"
                  >
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[#063D2E]" />
                    <span>{term}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </VastraModal>
    </div>
  )
}
