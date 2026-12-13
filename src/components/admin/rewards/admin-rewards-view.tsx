"use client"

import * as React from "react"
import Link from "next/link"
import { Plus, Smartphone } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button, buttonVariants } from "@/components/ui/button"
import { RewardsSummaryCards } from "@/components/admin/rewards/rewards-summary-cards"
import { VoucherRedemptionPanel } from "@/components/admin/rewards/voucher-redemption-panel"
import { RewardDefinitionsGrid } from "@/components/admin/rewards/reward-definitions-grid"
import { RewardFormModal } from "@/components/admin/rewards/reward-form-modal"
import { RewardRedemptionHistoryTable } from "@/components/admin/rewards/reward-redemption-history-table"
import { useRewards } from "@/hooks/use-rewards"
import { useStoreAuth } from "@/hooks/use-auth"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { CreateRewardInput, RewardDefinition } from "@/types/reward"
import { cn } from "@/lib/utils"

export function AdminRewardsView() {
  const { user } = useStoreAuth()
  const {
    definitions,
    vouchers,
    redemptions,
    createReward,
    updateReward,
    toggleRewardStatus,
    lookupVoucher,
    redeemVoucher,
  } = useRewards()

  const [createOpen, setCreateOpen] = React.useState(false)
  const [editingReward, setEditingReward] =
    React.useState<RewardDefinition | null>(null)

  const handleSaveReward = async (
    input: CreateRewardInput,
    existingId?: string
  ) => {
    const res = existingId
      ? await updateReward(existingId, input)
      : await createReward(input)

    if (!res.ok) {
      vastraToast.error("Unable to save reward", res.error)
      return
    }

    if (existingId) {
      vastraToast.success(
        "Reward updated",
        `${res.reward.name} (${res.reward.requiredStamps} stamps) saved.`
      )
    } else {
      vastraToast.success(
        "New reward created",
        `${res.reward.name} is now ${res.reward.status === "active" ? "active" : "saved as inactive"}.`
      )
    }
  }

  const handleToggleStatus = async (reward: RewardDefinition) => {
    const res = await toggleRewardStatus(reward.id)
    if (!res.ok) {
      vastraToast.error("Status update failed", res.error)
      return
    }
    vastraToast.info(
      res.reward.status === "active" ? "Reward activated" : "Reward deactivated",
      `${res.reward.name} is now ${res.reward.status}.`
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${BRAND.name} Flagship · Privilege Management`}
        title="Rewards & Redemption"
        description="Configure loyalty rewards, verify patron voucher codes at the counter, and track reward redemptions."
        actions={
          <>
            <Link
              href={ROUTES.customer.rewards}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "rounded-xl"
              )}
            >
              <Smartphone className="size-3.5 text-[#063D2E]" />
              <span className="hidden sm:inline">Customer Rewards</span>
            </Link>
            {user.role === "admin" && (
              <Button
                type="button"
                size="default"
                onClick={() => setCreateOpen(true)}
                className="rounded-xl"
              >
                <Plus className="size-4" />
                <span>Create Reward</span>
              </Button>
            )}
          </>
        }
      />

      {/* Summary KPIs */}
      <RewardsSummaryCards
        definitions={definitions}
        vouchers={vouchers}
        redemptions={redemptions}
      />

      {/* Primary Workspace Tabs */}
      <Tabs defaultValue="redeem" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 rounded-2xl border border-[#E5DFCF] bg-white p-1.5 shadow-vastra-sm sm:w-fit">
          <TabsTrigger
            value="redeem"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            Store Redemption
          </TabsTrigger>
          <TabsTrigger
            value="manage"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            Manage Rewards ({definitions.length})
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            Redemption History ({redemptions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="redeem">
          <VoucherRedemptionPanel
            vouchers={vouchers}
            staffName={user.name}
            staffRole={user.role}
            lookupVoucher={lookupVoucher}
            onRedeemVoucher={redeemVoucher}
          />
        </TabsContent>

        <TabsContent value="manage">
          <RewardDefinitionsGrid
            definitions={definitions}
            vouchers={vouchers}
            redemptions={redemptions}
            onEdit={(r) => setEditingReward(r)}
            onToggleStatus={handleToggleStatus}
            onCreateNew={() => setCreateOpen(true)}
          />
        </TabsContent>

        <TabsContent value="history">
          <RewardRedemptionHistoryTable redemptions={redemptions} />
        </TabsContent>
      </Tabs>

      {/* Create Reward Modal */}
      <RewardFormModal
        key={createOpen ? "create-open" : "create-closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        onSave={handleSaveReward}
      />

      {/* Edit Reward Modal */}
      <RewardFormModal
        key={editingReward?.id ?? "edit-closed"}
        open={Boolean(editingReward)}
        onOpenChange={(open) => {
          if (!open) setEditingReward(null)
        }}
        mode="edit"
        reward={editingReward}
        onSave={handleSaveReward}
      />
    </div>
  )
}
