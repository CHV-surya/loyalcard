"use client"

import * as React from "react"
import { Award, CheckCircle2, ChevronRight, Lock, Ticket } from "lucide-react"
import type { CustomerReward } from "@/types/loyalty"
import { StatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"

interface RewardCardProps {
  reward: CustomerReward
  currentStamps: number
  onSelect: (reward: CustomerReward) => void
}

export function RewardCard({
  reward,
  currentStamps,
  onSelect,
}: RewardCardProps) {
  const isAvailable = reward.status === "available"
  const isRedeemed = reward.status === "redeemed"
  const stampsRemaining = Math.max(0, reward.stampsRequired - currentStamps)
  const progressPct = isRedeemed
    ? 100
    : Math.min(100, Math.round((currentStamps / reward.stampsRequired) * 100))

  return (
    <button
      type="button"
      onClick={() => onSelect(reward)}
      className={cn(
        "group w-full cursor-pointer rounded-2xl border bg-white p-4 text-left shadow-vastra-sm transition-all duration-150 active:scale-[0.99]",
        isAvailable
          ? "border-[#D9AD52]/70 ring-1 ring-[#D9AD52]/20 hover:border-[#063D2E]/45"
          : "border-[#E5DFCF] hover:border-[#063D2E]/25",
        isRedeemed && "bg-[#FDFBF7] opacity-85"
      )}
    >
      <div className="flex items-start gap-3.5">
        <div
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-xl border",
            isAvailable
              ? "border-[#063D2E] bg-[#063D2E] text-[#D9AD52]"
              : isRedeemed
                ? "border-[#E5DFCF] bg-[#EFEADE] text-[#5B6662]"
                : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662]"
          )}
        >
          {isAvailable ? (
            <Award className="size-5" />
          ) : isRedeemed ? (
            <CheckCircle2 className="size-5" />
          ) : (
            <Lock className="size-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge
              tone={
                isAvailable ? "gold" : isRedeemed ? "neutral" : "success"
              }
            >
              {isAvailable
                ? "Eligible Voucher"
                : isRedeemed
                  ? "Redeemed"
                  : reward.category}
            </StatusBadge>
            <span className="text-[11px] font-semibold text-[#063D2E] tabular-nums">
              {reward.stampsRequired} stamps
            </span>
          </div>

          <h3 className="mt-2 font-serif text-base leading-snug font-semibold text-[#1C2321]">
            {reward.title}
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#5B6662]">
            {reward.subtitle}
          </p>

          {/* Unique Voucher Code Strip for Eligible Rewards */}
          {isAvailable && reward.voucherCode && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-dashed border-[#D9AD52] bg-[#FDFBF7] px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-[#063D2E]">
                <Ticket className="size-3.5 text-[#B58A33]" />
                {reward.voucherCode}
              </span>
              <span className="text-[10px] font-medium text-[#5B6662]">
                {reward.expiryText}
              </span>
            </div>
          )}

          {/* Locked Progress Bar */}
          {!isAvailable && !isRedeemed && (
            <div className="mt-3 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEADE]">
                <div
                  className="h-full rounded-full bg-[#D9AD52] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#8B6418]">
                  {stampsRemaining} more{" "}
                  {stampsRemaining === 1 ? "stamp" : "stamps"} needed
                </span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#063D2E]">
                  Details
                  <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          )}

          {/* Available Footer */}
          {isAvailable && (
            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#063D2E]">
                Show code at store counter
              </span>
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#063D2E]">
                View Voucher
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
          )}

          {/* Redeemed Footer */}
          {isRedeemed && (
            <div className="mt-3 space-y-2 border-t border-[#EFEADE] pt-2 text-[11px]">
              {reward.originalPurchaseAmountInr !== undefined && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8F5EC] px-2.5 py-1.5 text-[10px] text-[#5B6662] tabular-nums">
                  <span>
                    Bill: ₹
                    {reward.originalPurchaseAmountInr.toLocaleString("en-IN")}
                  </span>
                  <span className="font-semibold text-[#063D2E]">
                    Saved: ₹
                    {(reward.discountOrRewardValueInr ?? 0).toLocaleString(
                      "en-IN"
                    )}
                  </span>
                  <span className="font-semibold text-[#1C2321]">
                    Paid: ₹
                    {(reward.finalPayableAmountInr ?? 0).toLocaleString("en-IN")}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="font-mono text-[#5B6662]">
                  {reward.voucherCode ?? reward.expiryText}
                </span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#063D2E]">
                  Receipt
                  <ChevronRight className="size-3.5" />
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </button>
  )
}
