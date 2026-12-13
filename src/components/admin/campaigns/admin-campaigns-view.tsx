"use client"

import * as React from "react"
import Link from "next/link"
import { Clock, Plus, Smartphone } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button, buttonVariants } from "@/components/ui/button"
import { CampaignsSummaryCards } from "@/components/admin/campaigns/campaigns-summary-cards"
import { CampaignListSection } from "@/components/admin/campaigns/campaign-list-section"
import { CampaignFormModal } from "@/components/admin/campaigns/campaign-form-modal"
import { BirthdayCampaignPanel } from "@/components/admin/campaigns/birthday-campaign-panel"
import { ProximityReadinessCard } from "@/components/admin/campaigns/proximity-readiness-card"
import { useCampaigns } from "@/hooks/use-campaigns"
import { useCustomers } from "@/hooks/use-customers"
import { useRewards } from "@/hooks/use-rewards"
import { useStoreAuth } from "@/hooks/use-auth"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type {
  Campaign,
  CampaignStatus,
  CreateCampaignInput,
} from "@/types/campaign"
import { cn } from "@/lib/utils"

export function AdminCampaignsView() {
  const { user } = useStoreAuth()
  const { customers } = useCustomers()
  const { vouchers } = useRewards()
  const {
    campaigns,
    birthdayConfig,
    birthdayGrants,
    notifications,
    refresh,
    createCampaign,
    updateCampaign,
    setCampaignStatus,
    updateBirthdayConfig,
    sendBirthdayRewardToCustomer,
  } = useCampaigns()

  const [runningCron, setRunningCron] = React.useState(false)

  const handleRunSchedulerNow = async () => {
    setRunningCron(true)
    try {
      const res = await fetch("/api/cron/campaigns", {
        method: "POST",
        credentials: "include",
      })
      const data = (await res.json().catch(() => null)) as {
        skipped?: boolean
        summary?: {
          skipped?: boolean
          launchedCount: number
          completedCount: number
          notificationsCreated: number
        }
        error?: string
      } | null
      if (!res.ok || !data?.summary) {
        vastraToast.error("Scheduler check failed", data?.error || "Unable to run campaign scheduler.")
        return
      }
      await refresh()
      if (data.skipped || data.summary.skipped) {
        vastraToast.info(
          "Scheduler already running",
          "Another campaign scheduler execution is already in progress. Try again in a moment."
        )
        return
      }
      vastraToast.success(
        "Scheduled campaign check complete",
        `Launched ${data.summary.launchedCount}, completed ${data.summary.completedCount}, created ${data.summary.notificationsCreated} notifications.`
      )
    } finally {
      setRunningCron(false)
    }
  }

  const [createOpen, setCreateOpen] = React.useState(false)
  const [editingCampaign, setEditingCampaign] = React.useState<Campaign | null>(
    null
  )

  const handleSubmitCampaign = async (
    input: CreateCampaignInput,
    existingId?: string
  ) => {
    const res = existingId
      ? await updateCampaign(existingId, input)
      : await createCampaign(input)

    if (!res.ok) {
      vastraToast.error("Campaign save failed", res.error)
      return
    }

    if (input.status === "draft") {
      vastraToast.info("Saved as Draft", `${input.name} saved without sending notifications.`)
    } else if (input.status === "scheduled") {
      vastraToast.info(
        "Campaign Scheduled",
        `${input.name} queued for ${input.schedule.startDateTime}. No external SMS/email delivery service is connected.`
      )
    } else {
      vastraToast.success(
        "Campaign Live in Customer App",
        res.notificationsCreated > 0
          ? `${res.notificationsCreated} in-app notifications created for targeted patrons.`
          : res.skippedByPreferences > 0
            ? `Campaign active (${res.skippedByPreferences} skipped due to customer notification preferences).`
            : `${input.name} is active (existing recipients preserved without duplicates).`
      )
    }
  }

  const handleChangeStatus = async (
    campaign: Campaign,
    nextStatus: CampaignStatus
  ) => {
    const res = await setCampaignStatus(campaign.id, nextStatus)
    if (!res.ok) {
      vastraToast.error("Status update failed", res.error)
      return
    }
    if (nextStatus === "active") {
      vastraToast.success(
        `Campaign Active: ${campaign.name}`,
        res.notificationsCreated > 0
          ? `Created ${res.notificationsCreated} in-app notifications.`
          : "Campaign resumed without duplicating previous notifications."
      )
    } else if (nextStatus === "paused") {
      vastraToast.info("Campaign paused", `${campaign.name} is now paused.`)
    } else if (nextStatus === "completed") {
      vastraToast.success("Campaign marked complete", campaign.name)
    } else if (nextStatus === "cancelled") {
      vastraToast.warning("Campaign cancelled", campaign.name)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${BRAND.name} Flagship · Patron Engagement`}
        title="Campaigns & Notifications"
        description="Segment MANHAR patrons, launch in-app collection announcements, manage birthday rewards, and track in-app read engagement."
        actions={
          <>
            <Link
              href={ROUTES.customer.notifications}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "rounded-xl"
              )}
            >
              <Smartphone className="size-3.5 text-[#063D2E]" />
              <span className="hidden sm:inline">Customer Inbox</span>
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={runningCron}
              onClick={() => void handleRunSchedulerNow()}
              className="rounded-xl"
            >
              <Clock className="size-3.5 text-[#063D2E]" />
              <span className="hidden sm:inline">
                {runningCron ? "Checking..." : "Run Scheduler"}
              </span>
            </Button>
            <Button
              type="button"
              size="default"
              onClick={() => setCreateOpen(true)}
              className="rounded-xl"
            >
              <Plus className="size-4" />
              <span>Create Campaign</span>
            </Button>
          </>
        }
      />

      {/* 5 KPI Summary Cards */}
      <CampaignsSummaryCards campaigns={campaigns} />

      {/* Workspace Tabs */}
      <Tabs defaultValue="campaigns" className="space-y-5">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 rounded-2xl border border-[#E5DFCF] bg-white p-1.5 shadow-vastra-sm sm:w-fit">
          <TabsTrigger
            value="campaigns"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            All Campaigns ({campaigns.length})
          </TabsTrigger>
          <TabsTrigger
            value="birthdays"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            Birthday Campaigns
          </TabsTrigger>
          <TabsTrigger
            value="proximity"
            className="rounded-xl px-4 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
          >
            Proximity (Future)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns">
          <CampaignListSection
            campaigns={campaigns}
            notifications={notifications}
            onEdit={(c) => setEditingCampaign(c)}
            onChangeStatus={handleChangeStatus}
            onCreateNew={() => setCreateOpen(true)}
          />
        </TabsContent>

        <TabsContent value="birthdays">
          <BirthdayCampaignPanel
            key={`${birthdayConfig.title}-${birthdayConfig.grantBonusStamp}-${birthdayConfig.enabled}`}
            customers={customers}
            config={birthdayConfig}
            grants={birthdayGrants}
            staffName={user.name}
            onSaveConfig={updateBirthdayConfig}
            onSendBirthdayReward={sendBirthdayRewardToCustomer}
          />
        </TabsContent>

        <TabsContent value="proximity">
          <ProximityReadinessCard />
        </TabsContent>
      </Tabs>

      {/* Create Campaign Modal */}
      <CampaignFormModal
        key={createOpen ? "create-cmp-open" : "create-cmp-closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        customers={customers}
        vouchers={vouchers}
        createdBy={user.name}
        birthdayWindowDays={birthdayConfig.daysAheadWindow}
        onSubmitCampaign={handleSubmitCampaign}
      />

      {/* Edit Campaign Modal */}
      <CampaignFormModal
        key={editingCampaign?.id ?? "edit-cmp-closed"}
        open={Boolean(editingCampaign)}
        onOpenChange={(open) => {
          if (!open) setEditingCampaign(null)
        }}
        mode="edit"
        campaign={editingCampaign}
        customers={customers}
        vouchers={vouchers}
        createdBy={user.name}
        birthdayWindowDays={birthdayConfig.daysAheadWindow}
        onSubmitCampaign={handleSubmitCampaign}
      />
    </div>
  )
}
