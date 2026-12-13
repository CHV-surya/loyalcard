"use client"

import * as React from "react"
import {
  Ban,
  BarChart2,
  Calendar,
  CheckCircle2,
  Info,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Search,
  Users,
  X,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { CampaignBannerPreview } from "@/components/admin/campaigns/campaign-banner-preview"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  CAMPAIGN_AUDIENCE_LABELS,
  CAMPAIGN_CATEGORY_LABELS,
  computeCampaignAnalytics,
  formatScheduleRange,
} from "@/lib/campaign-utils"
import type {
  Campaign,
  CampaignCategory,
  CampaignStatus,
} from "@/types/campaign"
import type { CustomerNotification } from "@/types/loyalty"
import { cn } from "@/lib/utils"

interface CampaignListSectionProps {
  campaigns: Campaign[]
  notifications: CustomerNotification[]
  onEdit: (campaign: Campaign) => void
  onChangeStatus: (campaign: Campaign, status: CampaignStatus) => void
  onCreateNew: () => void
}

const STATUS_FILTER_OPTIONS: {
  value: "all" | CampaignStatus
  label: string
}[] = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "scheduled", label: "Scheduled" },
  { value: "draft", label: "Draft" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
]

const STATUS_BADGE_META: Record<
  CampaignStatus,
  { label: string; tone: "success" | "gold" | "forest" | "warning" | "neutral" }
> = {
  active: { label: "Active", tone: "success" },
  scheduled: { label: "Scheduled", tone: "gold" },
  draft: { label: "Draft", tone: "neutral" },
  paused: { label: "Paused", tone: "warning" },
  completed: { label: "Completed", tone: "forest" },
  cancelled: { label: "Cancelled", tone: "neutral" },
}

export function CampaignListSection({
  campaigns,
  notifications,
  onEdit,
  onChangeStatus,
  onCreateNew,
}: CampaignListSectionProps) {
  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | CampaignStatus
  >("all")
  const [categoryFilter, setCategoryFilter] = React.useState<
    "all" | CampaignCategory
  >("all")

  const normalized = query.trim().toLowerCase()

  const filtered = campaigns.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false
    if (categoryFilter !== "all" && c.category !== categoryFilter) return false
    if (normalized) {
      return (
        c.name.toLowerCase().includes(normalized) ||
        c.title.toLowerCase().includes(normalized) ||
        c.message.toLowerCase().includes(normalized)
      )
    }
    return true
  })

  const hasFilters =
    statusFilter !== "all" ||
    categoryFilter !== "all" ||
    query.trim().length > 0

  return (
    <div className="space-y-4">
      {/* Search & Filters Card */}
      <SurfaceCard tone="white" padding="sm" className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#5B6662]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search campaign name, title, message..."
              aria-label="Search campaigns"
              className="h-9.5 pl-10 pr-8 text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#5B6662] hover:text-[#1C2321]"
                aria-label="Clear campaign search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as "all" | CampaignCategory)
              }
              aria-label="Filter by campaign category"
              className="h-9.5 rounded-xl border border-[#DDD6C5] bg-white px-3 text-xs font-medium text-[#1C2321] outline-none focus:border-[#063D2E]"
            >
              <option value="all">All Categories</option>
              {(Object.keys(CAMPAIGN_CATEGORY_LABELS) as CampaignCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {CAMPAIGN_CATEGORY_LABELS[cat]}
                  </option>
                )
              )}
            </select>

            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setQuery("")
                  setStatusFilter("all")
                  setCategoryFilter("all")
                }}
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                    : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/35"
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </SurfaceCard>

      {/* Honest Prototype Analytics Disclaimer */}
      <div className="flex items-start gap-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs text-[#5B6662]">
        <Info className="mt-0.5 size-3.5 shrink-0 text-[#063D2E]" />
        <p>
          <strong>In-App Notification Metrics (Prototype):</strong> Metrics
          below reflect live in-app notifications created and read in{" "}
          <code>/customer/notifications</code>. Scheduled campaigns wait for
          manual/live activation and do not claim external SMS, WhatsApp, or push delivery.
        </p>
      </div>

      {/* Campaign List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="size-6" />}
          title="No campaigns found"
          description="Create a new VASTRA retention campaign or reset your active filters."
          action={
            hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("")
                  setStatusFilter("all")
                  setCategoryFilter("all")
                }}
              >
                Reset Filters
              </Button>
            ) : (
              <Button size="sm" onClick={onCreateNew}>
                Create Campaign
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((campaign) => {
            const badge = STATUS_BADGE_META[campaign.status]
            const analytics = computeCampaignAnalytics(campaign, notifications)

            return (
              <SurfaceCard
                key={campaign.id}
                tone="white"
                padding="md"
                className="space-y-4"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex items-start gap-4">
                    <CampaignBannerPreview
                      preset={campaign.bannerPreset}
                      customBannerDataUrl={campaign.customBannerDataUrl}
                      alt={campaign.name}
                      className="hidden sm:flex"
                    />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                        <StatusBadge tone="neutral">
                          {CAMPAIGN_CATEGORY_LABELS[campaign.category]}
                        </StatusBadge>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B6662]">
                          <Users className="size-3 text-[#063D2E]" />
                          {CAMPAIGN_AUDIENCE_LABELS[campaign.audience]}
                        </span>
                      </div>

                      <h3 className="font-serif text-lg font-semibold text-[#1C2321]">
                        {campaign.name}
                      </h3>
                      <p className="text-xs font-semibold text-[#063D2E]">
                        {campaign.title}
                      </p>
                      <p className="max-w-2xl text-xs leading-relaxed text-[#5B6662]">
                        {campaign.message}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-[#7A847F]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="size-3 text-[#063D2E]" />
                          {formatScheduleRange(
                            campaign.schedule.startDateTime,
                            campaign.schedule.endDateTime
                          )}
                        </span>
                        <span>
                          Channel:{" "}
                          <strong className="text-[#5B6662]">
                            {campaign.deliveryChannel === "in_app"
                              ? "In-App Notification Centre"
                              : campaign.deliveryChannel === "in_app_email_future"
                                ? "In-App (+ Email Future)"
                                : "In-App (+ WhatsApp Future)"}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Lifecycle Controls */}
                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    {(campaign.status === "draft" ||
                      campaign.status === "scheduled" ||
                      campaign.status === "paused") && (
                      <Button
                        type="button"
                        variant="default"
                        size="xs"
                        onClick={() => onChangeStatus(campaign, "active")}
                      >
                        <Play className="size-3 text-[#D9AD52]" />
                        <span>
                          {campaign.status === "paused"
                            ? "Resume"
                            : "Start Now"}
                        </span>
                      </Button>
                    )}

                    {campaign.status === "active" && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onChangeStatus(campaign, "paused")}
                        >
                          <Pause className="size-3 text-[#8B6418]" />
                          <span>Pause</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => onChangeStatus(campaign, "completed")}
                        >
                          <CheckCircle2 className="size-3 text-[#063D2E]" />
                          <span>Complete</span>
                        </Button>
                      </>
                    )}

                    {campaign.status !== "completed" &&
                      campaign.status !== "cancelled" && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => onEdit(campaign)}
                          >
                            <Pencil className="size-3 text-[#5B6662]" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="xs"
                            onClick={() => onChangeStatus(campaign, "cancelled")}
                          >
                            <Ban className="size-3" />
                            <span>Cancel</span>
                          </Button>
                        </>
                      )}
                  </div>
                </div>

                {/* Live Prototype In-App Analytics Strip */}
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3 text-xs sm:grid-cols-5">
                  <div>
                    <p className="text-[10px] text-[#7A847F] uppercase">
                      Targeted
                    </p>
                    <p className="mt-0.5 font-semibold text-[#1C2321] tabular-nums">
                      {analytics.targetedCustomers} patrons
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#7A847F] uppercase">
                      In-App Created
                    </p>
                    <p className="mt-0.5 font-semibold text-[#063D2E] tabular-nums">
                      {analytics.notificationsCreated}
                      {analytics.skippedByPreferences > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-[#7A847F]">
                          ({analytics.skippedByPreferences} opted out)
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#7A847F] uppercase">Read</p>
                    <p className="mt-0.5 font-semibold text-[#063D2E] tabular-nums">
                      {analytics.readNotifications}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#7A847F] uppercase">Unread</p>
                    <p className="mt-0.5 font-semibold text-[#8B6418] tabular-nums">
                      {analytics.unreadNotifications}
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <p className="inline-flex items-center gap-1 text-[10px] text-[#7A847F] uppercase">
                      <BarChart2 className="size-3 text-[#063D2E]" />
                      In-App Read %
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5DFCF]">
                        <div
                          className="h-full rounded-full bg-[#063D2E]"
                          style={{ width: `${analytics.readPercentage}%` }}
                        />
                      </div>
                      <span className="font-semibold text-[#063D2E] tabular-nums">
                        {analytics.readPercentage}%
                      </span>
                    </div>
                  </div>
                </div>
              </SurfaceCard>
            )
          })}
        </div>
      )}
    </div>
  )
}
