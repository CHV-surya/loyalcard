"use client"

import * as React from "react"
import { Calendar, Gift, Pencil, RotateCcw, Stamp } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { RewardImageBadge } from "@/components/shared/reward-image-badge"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import type {
  RewardDefinition,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"

interface RewardDefinitionsGridProps {
  definitions: RewardDefinition[]
  vouchers: RewardVoucher[]
  redemptions: RewardRedemption[]
  onEdit: (reward: RewardDefinition) => void
  onToggleStatus: (reward: RewardDefinition) => void
  onCreateNew: () => void
}

export function RewardDefinitionsGrid({
  definitions,
  vouchers,
  redemptions,
  onEdit,
  onToggleStatus,
  onCreateNew,
}: RewardDefinitionsGridProps) {
  if (definitions.length === 0) {
    return (
      <EmptyState
        icon={<Gift className="size-6" />}
        title="No loyalty rewards configured"
        description="Create your first MANHAR loyalty reward to start issuing vouchers when patrons hit stamp milestones."
        action={
          <Button size="sm" onClick={onCreateNew}>
            Create First Reward
          </Button>
        }
      />
    )
  }

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
      {definitions.map((reward) => {
        const eligibleCount = vouchers.filter(
          (v) => v.rewardId === reward.id && v.status === "eligible"
        ).length
        const redeemedCount = redemptions.filter(
          (r) => r.rewardId === reward.id
        ).length
        const isActive = reward.status === "active"

        return (
          <SurfaceCard
            key={reward.id}
            tone="white"
            padding="md"
            hoverable
            className="flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <div className="flex items-start gap-3.5">
                <RewardImageBadge
                  preset={reward.imagePreset}
                  customImageDataUrl={reward.customImageDataUrl}
                  alt={reward.name}
                  size="md"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge tone={isActive ? "gold" : "neutral"}>
                      {reward.category}
                    </StatusBadge>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-[#5B6662]">
                        {isActive ? "Active" : "Inactive"}
                      </span>
                      <Switch
                        checked={isActive}
                        onCheckedChange={() => onToggleStatus(reward)}
                        aria-label={`Toggle ${reward.name} status`}
                      />
                    </div>
                  </div>

                  <h3 className="mt-1.5 font-serif text-lg leading-snug font-semibold text-[#1C2321]">
                    {reward.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#5B6662]">
                    {reward.subtitle}
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[#5B6662]">
                {reward.description}
              </p>

              {/* Config Metadata Pills */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E5DFCF] bg-[#F8F5EC] px-2.5 py-1 font-semibold text-[#063D2E]">
                  <Stamp className="size-3.5" />
                  {reward.requiredStamps} Stamps Required
                </span>

                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E5DFCF] bg-[#FDFBF7] px-2.5 py-1 font-medium text-[#5B6662]">
                  <Calendar className="size-3.5 text-[#063D2E]" />
                  Valid {reward.validityDays} days
                </span>

                <StatusBadge tone="neutral" className="capitalize">
                  {reward.availability}
                </StatusBadge>

                {reward.resetsLoyaltyCycle && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F3EE] px-2.5 py-0.5 font-semibold text-[#063D2E]">
                    <RotateCcw className="size-3" />
                    Resets 8-Stamp Cycle
                  </span>
                )}
              </div>
            </div>

            {/* Footer Counts & Edit CTA */}
            <div className="flex items-center justify-between gap-3 border-t border-[#EFEADE] pt-3.5 text-xs">
              <div className="flex items-center gap-4 text-[#5B6662]">
                <span>
                  Eligible:{" "}
                  <strong className="font-semibold text-[#063D2E] tabular-nums">
                    {eligibleCount}
                  </strong>
                </span>
                <span>
                  Redeemed:{" "}
                  <strong className="font-semibold text-[#1C2321] tabular-nums">
                    {redeemedCount}
                  </strong>
                </span>
              </div>

              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onEdit(reward)}
                className="rounded-lg"
              >
                <Pencil className="size-3 text-[#063D2E]" />
                <span>Edit Reward</span>
              </Button>
            </div>
          </SurfaceCard>
        )
      })}
    </div>
  )
}
