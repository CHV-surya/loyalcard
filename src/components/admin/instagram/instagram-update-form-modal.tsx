"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  ExternalLink,
  Film,
  Image as ImageIcon,
  Camera,
  Loader2,
  Send,
  Trash2,
  Upload,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import {
  instagramUpdateFormSchema,
  type InstagramUpdateFormValues,
} from "@/lib/validations/instagram"
import { generateReelPreviewClip } from "@/lib/client-video-trimmer"
import { vastraToast } from "@/lib/toast"
import type { InstagramUpdate } from "@/types/instagram"
import { cn } from "@/lib/utils"

interface InstagramUpdateFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingUpdate: InstagramUpdate | null
  activeCustomersCount: number
  onSaveDraft: (
    values: InstagramUpdateFormValues,
    existingId?: string
  ) => Promise<void>
  onPublishNow: (
    values: InstagramUpdateFormValues,
    existingId?: string
  ) => Promise<void>
}

export function InstagramUpdateFormModal({
  open,
  onOpenChange,
  editingUpdate,
  activeCustomersCount,
  onSaveDraft,
  onPublishNow,
}: InstagramUpdateFormModalProps) {
  const isEditingPublished = editingUpdate?.status === "published"
  const [submittingMode, setSubmittingMode] = React.useState<
    "draft" | "publish" | null
  >(null)
  const [uploadingImage, setUploadingImage] = React.useState(false)
  const [uploadError, setUploadError] = React.useState<string | null>(null)
  const [processingVideo, setProcessingVideo] = React.useState(false)
  const [videoError, setVideoError] = React.useState<string | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const videoInputRef = React.useRef<HTMLInputElement>(null)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<InstagramUpdateFormValues>({
    resolver: zodResolver(instagramUpdateFormSchema),
    defaultValues: {
      title: "",
      caption: "",
      instagramUrl: "",
      contentType: "reel",
      thumbnailUrl: "",
      videoPreviewUrl: "",
      videoPreviewObjectKey: "",
      videoPreviewDurationMs: undefined,
      videoPreviewMimeType: "",
      videoPreviewSizeBytes: undefined,
    },
  })

  const watched = useWatch({ control })

  React.useEffect(() => {
    if (!open) return
    if (editingUpdate) {
      reset({
        title: editingUpdate.title,
        caption: editingUpdate.caption,
        instagramUrl: editingUpdate.instagramUrl,
        contentType: editingUpdate.contentType,
        thumbnailUrl: editingUpdate.thumbnailUrl ?? "",
        videoPreviewUrl: editingUpdate.videoPreviewUrl ?? "",
        videoPreviewObjectKey: editingUpdate.videoPreviewObjectKey ?? "",
        videoPreviewDurationMs: editingUpdate.videoPreviewDurationMs,
        videoPreviewMimeType: editingUpdate.videoPreviewMimeType ?? "",
        videoPreviewSizeBytes: editingUpdate.videoPreviewSizeBytes,
      })
    } else {
      reset({
        title: "",
        caption: "",
        instagramUrl: "",
        contentType: "reel",
        thumbnailUrl: "",
        videoPreviewUrl: "",
        videoPreviewObjectKey: "",
        videoPreviewDurationMs: undefined,
        videoPreviewMimeType: "",
        videoPreviewSizeBytes: undefined,
      })
    }
  }, [open, editingUpdate, reset])

  const handleUploadThumbnail = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    if (!file) return
    setUploadError(null)

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Please select a JPG, PNG, or WEBP image.")
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      setUploadError("Image size must be 3 MB or smaller.")
      return
    }

    setUploadingImage(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("entityType", "instagram")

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
        const message =
          data?.error || "Unable to upload thumbnail to cloud storage."
        setUploadError(message)
        vastraToast.error("Thumbnail upload failed", message)
        return
      }

      setValue("thumbnailUrl", data.asset.url, { shouldValidate: true })
      vastraToast.success(
        "Thumbnail uploaded",
        "Cover image saved to cloud storage."
      )
    } catch {
      setUploadError("Network error while uploading thumbnail.")
    } finally {
      setUploadingImage(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  const handleUploadReelVideo = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    if (!file) return
    setVideoError(null)
    setProcessingVideo(true)

    try {
      const generated = await generateReelPreviewClip(file)

      const formData = new FormData()
      const ext = generated.videoMimeType === "video/mp4" ? "mp4" : "webm"
      const previewFile = new File(
        [generated.videoBlob],
        `reel-preview-${Date.now()}.${ext}`,
        { type: generated.videoMimeType }
      )
      formData.append("file", previewFile)
      formData.append("durationMs", String(generated.durationMs))

      const res = await fetch("/api/media/video-preview", {
        method: "POST",
        credentials: "include",
        body: formData,
      })
      const data = (await res.json().catch(() => null)) as {
        asset?: {
          url: string
          objectKey: string
          durationMs: number
          mimeType: string
          sizeBytes: number
        }
        error?: string
      } | null

      if (!res.ok || !data?.asset?.url) {
        const msg =
          data?.error ||
          "Could not store Reel preview. Original video was NOT saved."
        setVideoError(msg)
        vastraToast.error("Reel preview upload failed", msg)
        return
      }

      setValue("videoPreviewUrl", data.asset.url, { shouldValidate: true })
      setValue("videoPreviewObjectKey", data.asset.objectKey)
      setValue("videoPreviewDurationMs", data.asset.durationMs)
      setValue("videoPreviewMimeType", data.asset.mimeType)
      setValue("videoPreviewSizeBytes", data.asset.sizeBytes)

      if (generated.posterBlob && !watched.thumbnailUrl) {
        const posterData = new FormData()
        posterData.append(
          "file",
          new File([generated.posterBlob], `reel-poster-${Date.now()}.jpg`, {
            type: "image/jpeg",
          })
        )
        posterData.append("entityType", "instagram")
        const posterRes = await fetch("/api/media/upload", {
          method: "POST",
          credentials: "include",
          body: posterData,
        })
        const posterJson = (await posterRes.json().catch(() => null)) as {
          asset?: { url: string }
        } | null
        if (posterRes.ok && posterJson?.asset?.url) {
          setValue("thumbnailUrl", posterJson.asset.url, {
            shouldValidate: true,
          })
        }
      }

      vastraToast.success(
        "2.5s Reel preview ready",
        `Stored ${(data.asset.sizeBytes / 1024).toFixed(0)} KB preview clip. Original video discarded.`
      )
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to trim video into a 2–3 second preview. Original video was NOT uploaded."
      setVideoError(msg)
      vastraToast.error("Video preview generation failed", msg)
    } finally {
      setProcessingVideo(false)
      if (videoInputRef.current) {
        videoInputRef.current.value = ""
      }
    }
  }

  const runSubmit = (mode: "draft" | "publish") =>
    handleSubmit(async (values) => {
      if (submittingMode) return
      setSubmittingMode(mode)
      try {
        if (mode === "publish" && !isEditingPublished) {
          await onPublishNow(values, editingUpdate?.id)
        } else {
          await onSaveDraft(values, editingUpdate?.id)
        }
        onOpenChange(false)
      } finally {
        setSubmittingMode(null)
      }
    })

  const previewTypeLabel =
    watched.contentType === "post" ? "Instagram Post" : "Instagram Reel"

  return (
    <VastraModal
      open={open}
      onOpenChange={(next) => {
        if (submittingMode) return
        if (!next) setUploadError(null)
        onOpenChange(next)
      }}
      className="sm:max-w-3xl"
      title={
        editingUpdate
          ? isEditingPublished
            ? "Edit Published Instagram Update"
            : "Edit Instagram Draft"
          : "New Instagram Update"
      }
      description={
        isEditingPublished
          ? "Update the stored title, note, link, or cover image without re-notifying customers."
          : "Share a new Instagram Reel or Post and notify every active MANHAR customer."
      }
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={Boolean(submittingMode)}
          >
            Cancel
          </Button>

          <div className="flex flex-col gap-2 sm:flex-row">
            {isEditingPublished ? (
              <Button
                type="button"
                onClick={runSubmit("draft")}
                disabled={Boolean(submittingMode) || uploadingImage || processingVideo}
              >
                {submittingMode === "draft" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Changes</span>
                )}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={runSubmit("draft")}
                  disabled={Boolean(submittingMode) || uploadingImage || processingVideo}
                >
                  {submittingMode === "draft" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Saving Draft...</span>
                    </>
                  ) : (
                    <span>Save as Draft</span>
                  )}
                </Button>
                <Button
                  type="button"
                  onClick={runSubmit("publish")}
                  disabled={Boolean(submittingMode) || uploadingImage || processingVideo}
                >
                  {submittingMode === "publish" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Send className="size-4" />
                      <span>
                        Publish &amp; Notify ({activeCustomersCount})
                      </span>
                    </>
                  )}
                </Button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {isEditingPublished && (
          <div className="rounded-xl border border-[#D9AD52]/40 bg-[#FDFBF7] px-3.5 py-2.5 text-xs text-[#5B6662]">
            This update was already published and delivered to{" "}
            <strong className="text-[#063D2E]">
              {editingUpdate.notifiedCustomersCount} active{" "}
              {editingUpdate.notifiedCustomersCount === 1
                ? "customer"
                : "customers"}
            </strong>
            . Saving edits will <strong>not</strong> send another notification.
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Form Inputs */}
          <div className="space-y-4 lg:col-span-7">
            {/* Content Type Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold tracking-wide text-[#1C2321]">
                Content Type <span className="text-destructive">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      value: "reel",
                      label: "Instagram Reel",
                      icon: Film,
                    },
                    {
                      value: "post",
                      label: "Instagram Post",
                      icon: ImageIcon,
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon
                  const active = watched.contentType === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setValue("contentType", opt.value, {
                          shouldValidate: true,
                        })
                      }
                      className={cn(
                        "flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all",
                        active
                          ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm"
                          : "border-[#E5DFCF] bg-white text-[#5B6662] hover:border-[#063D2E]/40"
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-4",
                          active ? "text-[#D9AD52]" : "text-[#5B6662]"
                        )}
                      />
                      <span>{opt.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <FormInput
              label="Short Title / Announcement"
              placeholder="e.g. New Reel Posted!"
              error={errors.title?.message}
              required
              {...register("title")}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="ig-caption"
                className="text-xs font-semibold tracking-wide text-[#1C2321]"
              >
                Note / Instagram Caption{" "}
                <span className="text-destructive">*</span>
              </label>
              <textarea
                id="ig-caption"
                rows={3}
                placeholder="Check out our latest collection. We've just shared something new on Instagram."
                className={cn(
                  "w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#1C2321] placeholder:text-[#8A9490] focus:border-[#063D2E] focus:ring-2 focus:ring-[#063D2E]/15 focus:outline-none",
                  errors.caption ? "border-destructive" : "border-[#E5DFCF]"
                )}
                {...register("caption")}
              />
              {errors.caption && (
                <p className="text-xs text-destructive">
                  {errors.caption.message}
                </p>
              )}
            </div>

            <FormInput
              label="Instagram Reel or Post URL"
              type="url"
              placeholder="https://www.instagram.com/reel/C9xYz1234Ab/"
              leftIcon={<Camera className="size-4" />}
              error={errors.instagramUrl?.message}
              required
              {...register("instagramUrl")}
            />

            {/* Reel Video Upload (2–3s Preview Only) */}
            {watched.contentType === "reel" && (
              <div className="space-y-2 rounded-xl border border-[#D9AD52]/50 bg-[#FDFBF7] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold tracking-wide text-[#1C2321]">
                    Reel Video Upload{" "}
                    <span className="font-normal text-[#5B6662]">
                      (Auto-trimmed to 2.5s preview)
                    </span>
                  </label>
                  {watched.videoPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setValue("videoPreviewUrl", "")
                        setValue("videoPreviewObjectKey", "")
                        setValue("videoPreviewDurationMs", undefined)
                        setValue("videoPreviewMimeType", "")
                        setValue("videoPreviewSizeBytes", undefined)
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-destructive hover:underline"
                    >
                      <Trash2 className="size-3" />
                      Remove preview
                    </button>
                  )}
                </div>

                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleUploadReelVideo}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={processingVideo}
                    onClick={() => videoInputRef.current?.click()}
                  >
                    {processingVideo ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        <span>Trimming 2.5s preview…</span>
                      </>
                    ) : (
                      <>
                        <Film className="size-3.5 text-[#063D2E]" />
                        <span>
                          {watched.videoPreviewUrl
                            ? "Replace Reel Video"
                            : "Upload Reel Video"}
                        </span>
                      </>
                    )}
                  </Button>
                  <span className="text-[11px] text-[#5B6662]">
                    MP4/WebM/MOV · Only 2–3s muted preview is stored (original
                    discarded)
                  </span>
                </div>

                {watched.videoPreviewUrl && (
                  <p className="text-[11px] font-medium text-[#063D2E]">
                    Preview stored:{" "}
                    {watched.videoPreviewDurationMs
                      ? `${(watched.videoPreviewDurationMs / 1000).toFixed(1)}s`
                      : "2.5s"}
                    {watched.videoPreviewSizeBytes
                      ? ` · ${(watched.videoPreviewSizeBytes / 1024).toFixed(0)} KB`
                      : ""}
                  </p>
                )}

                {videoError && (
                  <p className="text-xs font-medium text-destructive">
                    {videoError}
                  </p>
                )}
              </div>
            )}

            {/* Optional Thumbnail Upload */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold tracking-wide text-[#1C2321]">
                  Cover Thumbnail{" "}
                  <span className="font-normal text-[#7A847F]">(Optional)</span>
                </label>
                {watched.thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setValue("thumbnailUrl", "", { shouldValidate: true })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-destructive hover:underline"
                  >
                    <Trash2 className="size-3" />
                    Remove image
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadThumbnail}
                className="hidden"
              />

              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingImage ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="size-3.5" />
                      <span>
                        {watched.thumbnailUrl
                          ? "Replace Thumbnail"
                          : "Upload Thumbnail"}
                      </span>
                    </>
                  )}
                </Button>
                <span className="text-[11px] text-[#7A847F]">
                  JPG, PNG, or WEBP · up to 3 MB
                </span>
              </div>

              {uploadError && (
                <p className="text-xs text-destructive">{uploadError}</p>
              )}
            </div>
          </div>

          {/* Right: Live Customer Notification Preview */}
          <div className="space-y-2 lg:col-span-5">
            <p className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
              Customer Notification Preview
            </p>
            <div className="rounded-2xl border border-[#D9AD52]/55 bg-[#F8F5EC] p-3.5">
              <div className="rounded-2xl border border-[#D9AD52]/60 bg-[#FDFBF7] p-4 shadow-vastra-sm">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
                    <Camera className="size-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
                        {previewTypeLabel}
                      </span>
                      <span className="size-2 shrink-0 rounded-full bg-[#D9AD52]" />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-[#1C2321]">
                      {watched.title?.trim() || "New Reel Posted!"}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B6662]">
                      {watched.caption?.trim() ||
                        "Check out our latest collection. We've just shared something new on Instagram."}
                    </p>
                  </div>
                </div>

                {watched.videoPreviewUrl && watched.contentType === "reel" ? (
                  <div className="mt-3 overflow-hidden rounded-xl border border-[#E5DFCF] bg-black">
                    <video
                      src={watched.videoPreviewUrl}
                      poster={watched.thumbnailUrl || undefined}
                      controls
                      muted
                      loop
                      playsInline
                      className="max-h-44 w-full object-cover"
                    />
                  </div>
                ) : watched.thumbnailUrl ? (
                  <div className="mt-3 overflow-hidden rounded-xl border border-[#E5DFCF]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={watched.thumbnailUrl}
                      alt="Instagram cover preview"
                      className="h-32 w-full object-cover"
                    />
                  </div>
                ) : null}

                <div className="mt-3 flex items-center justify-between border-t border-[#EFEADE] pt-3">
                  <span className="text-[10px] text-[#7A847F]">Just now</span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#063D2E] px-3 py-1.5 text-[11px] font-semibold text-[#F8F5EC]">
                    <span>View on Instagram</span>
                    <ExternalLink className="size-3 text-[#D9AD52]" />
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between px-1 text-[11px] text-[#5B6662]">
                <span>Audience</span>
                <StatusBadge tone="forest">
                  {activeCustomersCount} active{" "}
                  {activeCustomersCount === 1 ? "customer" : "customers"}
                </StatusBadge>
              </div>
            </div>
          </div>
        </div>
      </div>
    </VastraModal>
  )
}
