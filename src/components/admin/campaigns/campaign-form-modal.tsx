"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  CalendarClock,
  ImagePlus,
  Play,
  Save,
  Trash2,
  Users,
} from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { StatusBadge } from "@/components/shared/status-badge"
import { CampaignBannerPreview } from "@/components/admin/campaigns/campaign-banner-preview"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  CAMPAIGN_AUDIENCES,
  CAMPAIGN_CATEGORIES,
  campaignFormSchema,
  type CampaignFormValues,
} from "@/lib/validations/campaign"
import {
  CAMPAIGN_AUDIENCE_LABELS,
  CAMPAIGN_CATEGORY_LABELS,
  getTargetedCustomersForAudience,
} from "@/lib/campaign-utils"
import { vastraToast } from "@/lib/toast"
import type {
  Campaign,
  CampaignBannerPreset,
  CreateCampaignInput,
} from "@/types/campaign"
import type { Customer } from "@/types/customer"
import type { RewardVoucher } from "@/types/reward"
import { cn } from "@/lib/utils"

interface CampaignFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  campaign?: Campaign | null
  customers: Customer[]
  vouchers: RewardVoucher[]
  createdBy: string
  birthdayWindowDays: number
  onSubmitCampaign: (
    input: CreateCampaignInput,
    existingId?: string
  ) => void
}

const BANNER_OPTIONS: {
  id: Exclude<CampaignBannerPreset, "custom">
  label: string
}[] = [
  { id: "winter-handloom", label: "Winter Handloom" },
  { id: "festive-gold", label: "Festive Gold" },
  { id: "vip-preview", label: "VIP Preview" },
  { id: "birthday-celebration", label: "Birthday" },
  { id: "atelier-announcement", label: "Boutique Notice" },
]

export function CampaignFormModal({
  open,
  onOpenChange,
  mode,
  campaign,
  customers,
  vouchers,
  createdBy,
  birthdayWindowDays,
  onSubmitCampaign,
}: CampaignFormModalProps) {
  const isEdit = mode === "edit" && Boolean(campaign)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const submitIntentRef = React.useRef<"draft" | "scheduled" | "active">("draft")

  const [customBannerDataUrl, setCustomBannerDataUrl] = React.useState<
    string | undefined
  >(isEdit && campaign ? campaign.customBannerDataUrl : undefined)
  const [uploadingBanner, setUploadingBanner] = React.useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<CampaignFormValues>({
    resolver: zodResolver(campaignFormSchema),
    defaultValues:
      isEdit && campaign
        ? {
            name: campaign.name,
            title: campaign.title,
            message: campaign.message,
            category: campaign.category,
            audience: campaign.audience,
            deliveryChannel: campaign.deliveryChannel,
            startDateTime: campaign.schedule.startDateTime,
            endDateTime: campaign.schedule.endDateTime,
            bannerPreset: campaign.bannerPreset,
          }
        : {
            name: "",
            title: "",
            message: "",
            category: "new_collections",
            audience: "all",
            deliveryChannel: "in_app",
            startDateTime: "2026-12-14T10:30",
            endDateTime: "2026-12-28T20:30",
            bannerPreset: "winter-handloom",
          },
  })

  const selectedAudience = useWatch({ control, name: "audience" })
  const selectedPreset = useWatch({ control, name: "bannerPreset" })

  const estimatedRecipients = React.useMemo(
    () =>
      getTargetedCustomersForAudience(
        selectedAudience,
        customers,
        vouchers,
        birthdayWindowDays
      ),
    [selectedAudience, customers, vouchers, birthdayWindowDays]
  )

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      vastraToast.error("Invalid image", "Upload a PNG, JPG, or WebP banner.")
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      vastraToast.error("Image too large", "Maximum campaign banner size is 3 MB.")
      return
    }

    setUploadingBanner(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("entityType", "campaign")

      const res = await fetch("/api/media/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      })
      const data = (await res.json().catch(() => null)) as {
        asset?: { url: string }
        error?: string
      } | null

      if (!res.ok || !data?.asset?.url) {
        vastraToast.error(
          "Upload failed",
          data?.error || "Unable to upload campaign banner to cloud storage."
        )
        return
      }

      setCustomBannerDataUrl(data.asset.url)
      setValue("bannerPreset", "custom", { shouldValidate: true })
      vastraToast.success(
        "Campaign banner uploaded",
        "Stored securely in Neon Object Storage."
      )
    } catch {
      vastraToast.error("Upload failed", "Network error during banner upload.")
    } finally {
      setUploadingBanner(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  const handleValidSubmit = (values: CampaignFormValues) => {
    onSubmitCampaign(
      {
        name: values.name,
        title: values.title,
        message: values.message,
        category: values.category,
        audience: values.audience,
        deliveryChannel: values.deliveryChannel,
        schedule: {
          startDateTime: values.startDateTime,
          endDateTime: values.endDateTime,
        },
        status: submitIntentRef.current,
        bannerPreset:
          values.bannerPreset === "custom" && !customBannerDataUrl
            ? "winter-handloom"
            : values.bannerPreset,
        customBannerDataUrl:
          values.bannerPreset === "custom" ? customBannerDataUrl : undefined,
        createdBy,
      },
      campaign?.id
    )
    onOpenChange(false)
  }

  const triggerSubmitWithStatus = (
    status: "draft" | "scheduled" | "active"
  ) => {
    submitIntentRef.current = status
    void handleSubmit(handleValidSubmit)()
  }

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit Campaign" : "Create Retention Campaign"}
      description="Craft a targeted MANHAR announcement, collection preview, or loyalty reminder for your patrons."
      className="max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-2xl"
    >
      <form
        onSubmit={(e) => e.preventDefault()}
        className="space-y-4"
        noValidate
      >
        {/* Banner Selector / Uploader */}
        <div className="space-y-2.5 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-semibold text-[#1C2321]">
              Campaign Banner
            </Label>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleBannerUpload}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={uploadingBanner}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="size-3.5 text-[#063D2E]" />
                <span>{uploadingBanner ? "Uploading..." : "Upload Banner"}</span>
              </Button>
              {customBannerDataUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setCustomBannerDataUrl(undefined)
                    setValue("bannerPreset", "winter-handloom")
                  }}
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <CampaignBannerPreview
              preset={selectedPreset}
              customBannerDataUrl={customBannerDataUrl}
              alt="Campaign banner preview"
            />
            <div className="flex flex-wrap gap-1.5">
              {BANNER_OPTIONS.map((opt) => {
                const active = selectedPreset === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setValue("bannerPreset", opt.id, { shouldValidate: true })
                    }
                    className={cn(
                      "cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                        : "border-[#E5DFCF] bg-white text-[#5B6662] hover:border-[#063D2E]/35"
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Campaign Name"
            placeholder="e.g. Sankranti Handloom Preview"
            error={errors.name?.message}
            required
            {...register("name")}
          />

          <div className="space-y-1.5">
            <Label
              htmlFor="campaign-category"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Campaign Category
            </Label>
            <select
              id="campaign-category"
              {...register("category")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              {CAMPAIGN_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CAMPAIGN_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <FormInput
          label="Customer Notification Title"
          placeholder="e.g. Private Preview: Winter Silk & Velvet Edit"
          error={errors.title?.message}
          required
          {...register("title")}
        />

        <div className="space-y-1.5">
          <Label
            htmlFor="campaign-message"
            className="text-[13px] font-medium text-[#1C2321]"
          >
            Message <span className="text-destructive">*</span>
          </Label>
          <textarea
            id="campaign-message"
            rows={3}
            placeholder="Write a warm, concise message for MANHAR patrons..."
            {...register("message")}
            className="w-full rounded-lg border border-input bg-white px-3.5 py-2.5 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground/80 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
          />
          {errors.message && (
            <p className="text-xs font-medium text-destructive">
              {errors.message.message}
            </p>
          )}
        </div>

        {/* Audience & Delivery Channel + Live Estimated Reach */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor="campaign-audience"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Target Audience
            </Label>
            <select
              id="campaign-audience"
              {...register("audience")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              {CAMPAIGN_AUDIENCES.map((aud) => (
                <option key={aud} value={aud}>
                  {CAMPAIGN_AUDIENCE_LABELS[aud]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="campaign-channel"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Delivery Channel
            </Label>
            <select
              id="campaign-channel"
              {...register("deliveryChannel")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              <option value="in_app">In-App Notification Centre (Active)</option>
              <option value="in_app_email_future">
                In-App (+ Email Connector Planned)
              </option>
              <option value="in_app_whatsapp_future">
                In-App (+ WhatsApp Connector Planned)
              </option>
            </select>
          </div>
        </div>

        {/* Estimated Recipient Preview Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D9AD52]/45 bg-[#F3E8CE]/40 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[#022B20]">
            <Users className="size-4 text-[#063D2E]" />
            <span>
              Estimated Recipients for{" "}
              <strong>{CAMPAIGN_AUDIENCE_LABELS[selectedAudience]}</strong>:
            </span>
          </div>
          <StatusBadge tone="forest">
            {estimatedRecipients.length}{" "}
            {estimatedRecipients.length === 1 ? "Customer" : "Customers"}
          </StatusBadge>
        </div>

        {/* Schedule Window */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Start Date & Time"
            type="datetime-local"
            error={errors.startDateTime?.message}
            required
            {...register("startDateTime")}
          />

          <FormInput
            label="End Date & Time"
            type="datetime-local"
            error={errors.endDateTime?.message}
            required
            {...register("endDateTime")}
          />
        </div>

        {/* Explicit Scheduling / Launch Footer */}
        <div className="-mx-6 -mb-6 mt-4 flex flex-col-reverse gap-2 rounded-b-2xl border-t border-[#E5DFCF] bg-[#FDFBF7] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => triggerSubmitWithStatus("draft")}
            >
              <Save className="size-3.5 text-[#5B6662]" />
              <span>Save Draft</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => triggerSubmitWithStatus("scheduled")}
            >
              <CalendarClock className="size-3.5 text-[#063D2E]" />
              <span>Schedule</span>
            </Button>

            <Button
              type="button"
              variant="default"
              onClick={() => triggerSubmitWithStatus("active")}
            >
              <Play className="size-3.5 text-[#D9AD52]" />
              <span>Start Immediately</span>
            </Button>
          </div>
        </div>
      </form>
    </VastraModal>
  )
}
