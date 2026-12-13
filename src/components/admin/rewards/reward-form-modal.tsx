"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ImagePlus, Trash2 } from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { RewardImageBadge } from "@/components/shared/reward-image-badge"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import {
  REWARD_AVAILABILITIES,
  REWARD_CATEGORIES,
  rewardDefinitionSchema,
  type RewardFormValues,
} from "@/lib/validations/reward"
import { vastraToast } from "@/lib/toast"
import type {
  CreateRewardInput,
  RewardDefinition,
  RewardImagePreset,
} from "@/types/reward"
import { cn } from "@/lib/utils"

interface RewardFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  reward?: RewardDefinition | null
  onSave: (input: CreateRewardInput, existingId?: string) => void
}

const IMAGE_PRESET_OPTIONS: {
  id: Exclude<RewardImagePreset, "custom">
  label: string
}[] = [
  { id: "linen-shirt", label: "Signature Shirt" },
  { id: "gift-credit", label: "Gift Credit" },
  { id: "bespoke-tailoring", label: "Tailoring" },
  { id: "handloom-preview", label: "VIP Preview" },
  { id: "styling-session", label: "Styling" },
]

export function RewardFormModal({
  open,
  onOpenChange,
  mode,
  reward,
  onSave,
}: RewardFormModalProps) {
  const isEdit = mode === "edit" && Boolean(reward)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const [customImageDataUrl, setCustomImageDataUrl] = React.useState<
    string | undefined
  >(isEdit && reward ? reward.customImageDataUrl : undefined)
  const [uploadingImage, setUploadingImage] = React.useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<RewardFormValues>({
    resolver: zodResolver(rewardDefinitionSchema),
    defaultValues:
      isEdit && reward
        ? {
            name: reward.name,
            subtitle: reward.subtitle,
            description: reward.description,
            category: reward.category,
            requiredStamps: reward.requiredStamps,
            validityDays: reward.validityDays,
            availability: reward.availability,
            resetsLoyaltyCycle: reward.resetsLoyaltyCycle,
            status: reward.status,
            imagePreset: reward.imagePreset,
            termsText: reward.terms.join("\n"),
          }
        : {
            name: "",
            subtitle: "",
            description: "",
            category: "Signature Apparel",
            requiredStamps: 8,
            validityDays: 60,
            availability: "always",
            resetsLoyaltyCycle: false,
            status: "active",
            imagePreset: "linen-shirt",
            termsText:
              "Valid exclusively at MANHAR Flagship Boutique.\nPresent your unique voucher code at checkout.",
          },
  })

  const selectedPreset = useWatch({ control, name: "imagePreset" })
  const resetsCycle = useWatch({ control, name: "resetsLoyaltyCycle" })
  const statusVal = useWatch({ control, name: "status" })

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      vastraToast.error(
        "Invalid file",
        "Please upload a PNG, JPG, or WebP image."
      )
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      vastraToast.error("Image too large", "Maximum reward image size is 3 MB.")
      return
    }

    setUploadingImage(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("entityType", "reward")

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
          data?.error || "Unable to upload reward image to cloud storage."
        )
        return
      }

      setCustomImageDataUrl(data.asset.url)
      setValue("imagePreset", "custom", { shouldValidate: true })
      vastraToast.success(
        "Reward image uploaded",
        "Stored securely in Neon Object Storage."
      )
    } catch {
      vastraToast.error("Upload failed", "Network error during image upload.")
    } finally {
      setUploadingImage(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  const onSubmit = (values: RewardFormValues) => {
    const terms = values.termsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)

    onSave(
      {
        name: values.name,
        subtitle: values.subtitle,
        description: values.description,
        category: values.category,
        requiredStamps: values.requiredStamps,
        validityDays: values.validityDays,
        availability: values.availability,
        resetsLoyaltyCycle: values.resetsLoyaltyCycle,
        status: values.status,
        imagePreset:
          values.imagePreset === "custom" && !customImageDataUrl
            ? "linen-shirt"
            : values.imagePreset,
        customImageDataUrl:
          values.imagePreset === "custom" ? customImageDataUrl : undefined,
        terms: terms.length > 0 ? terms : ["Valid at MANHAR Flagship Boutique."],
      },
      reward?.id
    )
    onOpenChange(false)
  }

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit Reward Configuration" : "Create Loyalty Reward"}
      description={
        isEdit
          ? "Update stamp threshold, validity, availability, or artwork for this MANHAR reward."
          : "Configure a new loyalty privilege for MANHAR Atelier Circle patrons."
      }
      className="max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-2xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Visual Artwork Preview & Upload / Preset Picker */}
        <div className="space-y-2.5 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-semibold text-[#1C2321]">
              Reward Visual Artwork
            </Label>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="size-3.5 text-[#063D2E]" />
                <span>{uploadingImage ? "Uploading..." : "Upload Image"}</span>
              </Button>
              {customImageDataUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    setCustomImageDataUrl(undefined)
                    setValue("imagePreset", "linen-shirt")
                  }}
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <RewardImageBadge
              preset={selectedPreset}
              customImageDataUrl={customImageDataUrl}
              alt="Reward preview"
              size="md"
            />
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_PRESET_OPTIONS.map((opt) => {
                const active = selectedPreset === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setValue("imagePreset", opt.id, { shouldValidate: true })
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
            label="Reward Name"
            placeholder="e.g. 1 Free Signature Linen Shirt"
            error={errors.name?.message}
            required
            {...register("name")}
          />

          <div className="space-y-1.5">
            <Label
              htmlFor="reward-category"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Category
            </Label>
            <select
              id="reward-category"
              {...register("category")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              {REWARD_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <FormInput
          label="Short Subtitle"
          placeholder="e.g. Complete all 8 stamps on your MANHAR loyalty card"
          error={errors.subtitle?.message}
          required
          {...register("subtitle")}
        />

        <div className="space-y-1.5">
          <Label
            htmlFor="reward-description"
            className="text-[13px] font-medium text-[#1C2321]"
          >
            Description <span className="text-destructive">*</span>
          </Label>
          <textarea
            id="reward-description"
            rows={2}
            placeholder="Describe what the customer receives and how they enjoy it in-store."
            {...register("description")}
            className="w-full rounded-lg border border-input bg-white px-3.5 py-2.5 text-sm text-foreground shadow-xs outline-none transition-colors placeholder:text-muted-foreground/80 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
          />
          {errors.description && (
            <p className="text-xs font-medium text-destructive">
              {errors.description.message}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormInput
            label="Required Stamps"
            type="number"
            min={1}
            max={24}
            error={errors.requiredStamps?.message}
            required
            {...register("requiredStamps", { valueAsNumber: true })}
          />

          <FormInput
            label="Validity (Days)"
            type="number"
            min={7}
            max={365}
            error={errors.validityDays?.message}
            required
            {...register("validityDays", { valueAsNumber: true })}
          />

          <div className="space-y-1.5">
            <Label
              htmlFor="reward-availability"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Availability
            </Label>
            <select
              id="reward-availability"
              {...register("availability")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              {REWARD_AVAILABILITIES.map((av) => (
                <option key={av} value={av}>
                  {av === "always"
                    ? "Always Available"
                    : av === "limited"
                      ? "Limited Edition"
                      : "Seasonal"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="reward-terms"
            className="text-[13px] font-medium text-[#1C2321]"
          >
            Redemption Terms (one per line)
          </Label>
          <textarea
            id="reward-terms"
            rows={3}
            {...register("termsText")}
            className="w-full rounded-lg border border-input bg-white px-3.5 py-2 text-xs leading-relaxed text-foreground shadow-xs outline-none focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
          />
          {errors.termsText && (
            <p className="text-xs font-medium text-destructive">
              {errors.termsText.message}
            </p>
          )}
        </div>

        {/* Behavioral Toggles */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-3">
            <div>
              <p className="text-xs font-semibold text-[#1C2321]">
                Reset Loyalty Card Cycle
              </p>
              <p className="text-[11px] text-[#5B6662]">
                Resets 8-stamp card to 0/8 upon redemption
              </p>
            </div>
            <Switch
              checked={resetsCycle}
              onCheckedChange={(checked) =>
                setValue("resetsLoyaltyCycle", checked)
              }
              aria-label="Reset loyalty card cycle on redemption"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-3">
            <div>
              <p className="text-xs font-semibold text-[#1C2321]">
                Reward Active Status
              </p>
              <p className="text-[11px] text-[#5B6662]">
                {statusVal === "active"
                  ? "Visible & unlockable by patrons"
                  : "Paused — hidden from new unlocks"}
              </p>
            </div>
            <Switch
              checked={statusVal === "active"}
              onCheckedChange={(checked) =>
                setValue("status", checked ? "active" : "inactive")
              }
              aria-label="Toggle reward active status"
            />
          </div>
        </div>

        <div className="-mx-6 -mb-6 mt-4 flex flex-col-reverse gap-2 rounded-b-2xl border-t border-[#E5DFCF] bg-[#FDFBF7] px-6 py-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit">
            {isEdit ? "Save Reward Changes" : "Create Reward"}
          </Button>
        </div>
      </form>
    </VastraModal>
  )
}
