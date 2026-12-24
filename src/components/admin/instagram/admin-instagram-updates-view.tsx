"use client"

import * as React from "react"
import {
  Bell,
  Calendar,
  Edit3,
  ExternalLink,
  Eye,
  Film,
  Image as ImageIcon,
  Camera,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { LoadingState } from "@/components/shared/loading-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { InstagramUpdateFormModal } from "@/components/admin/instagram/instagram-update-form-modal"
import type { InstagramUpdateFormValues } from "@/lib/validations/instagram"
import type {
  InstagramUpdate,
  InstagramUpdatesSummary,
} from "@/types/instagram"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function formatPublishedDate(iso?: string): string {
  if (!iso) return "Not published yet"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function AdminInstagramUpdatesView() {
  const [updates, setUpdates] = React.useState<InstagramUpdate[]>([])
  const [summary, setSummary] = React.useState<InstagramUpdatesSummary>({
    totalUpdates: 0,
    publishedCount: 0,
    draftCount: 0,
    totalNotificationsSent: 0,
    activeCustomersCount: 0,
  })
  const [isLoading, setIsLoading] = React.useState(true)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "published" | "draft"
  >("all")
  const [searchQuery, setSearchQuery] = React.useState("")

  const [formOpen, setFormOpen] = React.useState(false)
  const [editingUpdate, setEditingUpdate] =
    React.useState<InstagramUpdate | null>(null)
  const [viewingUpdate, setViewingUpdate] =
    React.useState<InstagramUpdate | null>(null)
  const [deletingDraft, setDeletingDraft] =
    React.useState<InstagramUpdate | null>(null)
  const [resendingTarget, setResendingTarget] =
    React.useState<InstagramUpdate | null>(null)
  const [publishingId, setPublishingId] = React.useState<string | null>(null)
  const [resendingId, setResendingId] = React.useState<string | null>(null)
  const [deletingBusy, setDeletingBusy] = React.useState(false)

  const loadUpdatesData = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/instagram-updates", {
        credentials: "include",
      })
      const data = (await res.json().catch(() => null)) as {
        updates?: InstagramUpdate[]
        summary?: InstagramUpdatesSummary
        error?: string
      } | null
      if (!res.ok || !data?.updates || !data?.summary) {
        return {
          ok: false as const,
          error:
            data?.error || "Unable to load Instagram updates from database.",
        }
      }
      return {
        ok: true as const,
        updates: data.updates,
        summary: data.summary,
      }
    } catch {
      return {
        ok: false as const,
        error: "Network error while loading Instagram updates.",
      }
    }
  }, [])

  const fetchUpdates = React.useCallback(async () => {
    const result = await loadUpdatesData()
    if (!result.ok) {
      setErrorMessage(result.error)
    } else {
      setErrorMessage(null)
      setUpdates(result.updates)
      setSummary(result.summary)
    }
    setIsLoading(false)
  }, [loadUpdatesData])

  React.useEffect(() => {
    let active = true
    loadUpdatesData().then((result) => {
      if (!active) return
      if (!result.ok) {
        setErrorMessage(result.error)
      } else {
        setErrorMessage(null)
        setUpdates(result.updates)
        setSummary(result.summary)
      }
      setIsLoading(false)
    })
    return () => {
      active = false
    }
  }, [loadUpdatesData])

  const handleSaveDraft = async (
    values: InstagramUpdateFormValues,
    existingId?: string
  ) => {
    const endpoint = existingId
      ? `/api/admin/instagram-updates/${existingId}`
      : "/api/admin/instagram-updates"
    const method = existingId ? "PATCH" : "POST"
    const payload = existingId ? values : { ...values, action: "draft" }

    const res = await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    })
    const data = (await res.json().catch(() => null)) as {
      error?: string
      update?: InstagramUpdate
    } | null
    if (!res.ok || !data?.update) {
      vastraToast.error(
        "Unable to save update",
        data?.error || "Please check your inputs and try again."
      )
      throw new Error(data?.error || "Save failed")
    }

    await fetchUpdates()
    if (existingId && data.update.status === "published") {
      vastraToast.success(
        "Published update edited",
        "Details saved without sending duplicate customer notifications."
      )
    } else {
      vastraToast.success(
        existingId ? "Draft updated" : "Saved as draft",
        "No customer notifications were sent."
      )
    }
  }

  const handlePublishFromModal = async (
    values: InstagramUpdateFormValues,
    existingId?: string
  ) => {
    if (existingId) {
      // Save latest draft edits first, then publish idempotently
      const editRes = await fetch(`/api/admin/instagram-updates/${existingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      })
      if (!editRes.ok) {
        const err = (await editRes.json().catch(() => null)) as {
          error?: string
        } | null
        vastraToast.error(
          "Could not save draft edits",
          err?.error || "Please review the fields."
        )
        throw new Error(err?.error || "Edit failed")
      }

      const pubRes = await fetch(
        `/api/admin/instagram-updates/${existingId}/publish`,
        {
          method: "POST",
          credentials: "include",
        }
      )
      const pubData = (await pubRes.json().catch(() => null)) as {
        alreadyPublished?: boolean
        notificationsCreated?: number
        error?: string
      } | null
      if (!pubRes.ok) {
        vastraToast.error(
          "Publish failed",
          pubData?.error || "Unable to publish Instagram update."
        )
        throw new Error(pubData?.error || "Publish failed")
      }
      await fetchUpdates()
      if (pubData?.alreadyPublished) {
        vastraToast.info(
          "Already published",
          "Duplicate notifications were prevented."
        )
      } else {
        vastraToast.success(
          "Instagram update published!",
          `Notified ${pubData?.notificationsCreated ?? 0} active customers.`
        )
      }
      return
    }

    const res = await fetch("/api/admin/instagram-updates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ ...values, action: "publish" }),
    })
    const data = (await res.json().catch(() => null)) as {
      notificationsCreated?: number
      error?: string
    } | null
    if (!res.ok) {
      vastraToast.error(
        "Publish failed",
        data?.error || "Unable to publish Instagram update."
      )
      throw new Error(data?.error || "Publish failed")
    }

    await fetchUpdates()
    vastraToast.success(
      "Instagram update published!",
      `Notified ${data?.notificationsCreated ?? 0} active MANHAR customers.`
    )
  }

  const handlePublishExistingDraft = async (item: InstagramUpdate) => {
    if (publishingId) return
    setPublishingId(item.id)
    try {
      const res = await fetch(
        `/api/admin/instagram-updates/${item.id}/publish`,
        {
          method: "POST",
          credentials: "include",
        }
      )
      const data = (await res.json().catch(() => null)) as {
        alreadyPublished?: boolean
        notificationsCreated?: number
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Publish failed",
          data?.error || "Unable to publish this draft."
        )
        return
      }
      await fetchUpdates()
      if (data?.alreadyPublished) {
        vastraToast.info(
          "Already published",
          "This update was already sent — no duplicate notifications created."
        )
      } else {
        vastraToast.success(
          "Published & notified customers",
          `Delivered in-app notification to ${data?.notificationsCreated ?? 0} active customers.`
        )
      }
    } finally {
      setPublishingId(null)
    }
  }

  const handleConfirmDeleteDraft = async () => {
    if (!deletingDraft || deletingBusy) return
    setDeletingBusy(true)
    try {
      const res = await fetch(
        `/api/admin/instagram-updates/${deletingDraft.id}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      )
      const data = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Delete failed",
          data?.error || "Unable to delete draft."
        )
        return
      }
      setDeletingDraft(null)
      await fetchUpdates()
      vastraToast.success("Draft deleted", "Saved draft removed permanently.")
    } finally {
      setDeletingBusy(false)
    }
  }

  const handleConfirmResend = async () => {
    if (!resendingTarget) return
    const target = resendingTarget
    setResendingId(target.id)
    try {
      const res = await fetch(
        `/api/admin/instagram-updates/${target.id}/resend`,
        {
          method: "POST",
          credentials: "include",
        }
      )
      const data = (await res.json().catch(() => null)) as {
        notificationsCreated?: number
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Resend failed",
          data?.error || "Unable to resend Instagram notifications."
        )
        return
      }
      setResendingTarget(null)
      setViewingUpdate((prev) => (prev?.id === target.id ? null : prev))
      await fetchUpdates()
      vastraToast.success(
        "Notifications resent!",
        `Sent "${target.title}" to ${data?.notificationsCreated ?? 0} active customers.`
      )
    } finally {
      setResendingId(null)
    }
  }

  const filteredUpdates = updates.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      return (
        item.title.toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q) ||
        item.instagramUrl.toLowerCase().includes(q)
      )
    }
    return true
  })

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Social Engagement"
        title="Instagram Updates"
        description="Publish new Instagram Reels or Posts and automatically notify every active MANHAR customer inside the app."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchUpdates()}
              disabled={isLoading}
            >
              <RefreshCw className="size-4" />
              <span>Refresh</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditingUpdate(null)
                setFormOpen(true)
              }}
            >
              <Plus className="size-4" />
              <span>New Instagram Update</span>
            </Button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SurfaceCard padding="md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[#5B6662]">
                Published Updates
              </p>
              <p className="mt-1.5 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {summary.publishedCount}
              </p>
              <p className="mt-1 text-[11px] text-[#7A847F]">
                Live Reels &amp; Posts shared
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
              <Camera className="size-4.5" />
            </span>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[#5B6662]">Saved Drafts</p>
              <p className="mt-1.5 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {summary.draftCount}
              </p>
              <p className="mt-1 text-[11px] text-[#7A847F]">
                Ready to review &amp; publish
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#EFEADE] text-[#063D2E]">
              <Edit3 className="size-4.5" />
            </span>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[#5B6662]">
                Customer Notifications
              </p>
              <p className="mt-1.5 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {summary.totalNotificationsSent}
              </p>
              <p className="mt-1 text-[11px] text-[#7A847F]">
                Confirmed in-app deliveries
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#D9AD52]/20 text-[#8F6B1F]">
              <Bell className="size-4.5" />
            </span>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-[#5B6662]">
                Active Reach
              </p>
              <p className="mt-1.5 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {summary.activeCustomersCount}
              </p>
              <p className="mt-1 text-[11px] text-[#7A847F]">
                All MANHAR &amp; ATTACH customers notified
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#063D2E]/10 text-[#063D2E]">
              <Users className="size-4.5" />
            </span>
          </div>
        </SurfaceCard>
      </div>

      {/* Filters Bar */}
      <SurfaceCard padding="md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl bg-[#EDE8DC] p-1">
            {(
              [
                { value: "all", label: `All (${updates.length})` },
                {
                  value: "published",
                  label: `Published (${summary.publishedCount})`,
                },
                { value: "draft", label: `Drafts (${summary.draftCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={cn(
                  "cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  statusFilter === tab.value
                    ? "bg-white text-[#063D2E] shadow-xs"
                    : "text-[#5B6662] hover:text-[#1C2321]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#7A847F]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, caption, or URL..."
              className="h-9.5 w-full rounded-xl border border-[#E5DFCF] bg-white pr-3 pl-9 text-xs text-[#1C2321] placeholder:text-[#8A9490] focus:border-[#063D2E] focus:outline-none"
            />
          </div>
        </div>
      </SurfaceCard>

      {/* Main Content List */}
      {isLoading ? (
        <LoadingState
          title="Loading..."
          description="Please wait..."
        />
      ) : errorMessage ? (
        <EmptyState
          icon={<Camera className="size-5" />}
          title="Unable to load Instagram updates"
          description={errorMessage}
          action={
            <Button size="sm" onClick={() => void fetchUpdates()}>
              Retry
            </Button>
          }
        />
      ) : filteredUpdates.length === 0 ? (
        <EmptyState
          icon={<Camera className="size-5" />}
          title={
            updates.length === 0
              ? "No Instagram updates yet"
              : "No matching updates"
          }
          description={
            updates.length === 0
              ? "Share your first MANHAR Reel or Post to notify all active customers directly in their app."
              : "Try switching tabs or clearing your search filter."
          }
          action={
            updates.length === 0 ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingUpdate(null)
                  setFormOpen(true)
                }}
              >
                <Plus className="size-4" />
                <span>Create First Update</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStatusFilter("all")
                  setSearchQuery("")
                }}
              >
                Reset Filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredUpdates.map((item) => {
            const isPublished = item.status === "published"
            const TypeIcon = item.contentType === "reel" ? Film : ImageIcon
            return (
              <SurfaceCard
                key={item.id}
                padding="md"
                className="flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  {/* Thumbnail or Emblem */}
                  {item.thumbnailUrl ? (
                    <div className="size-20 shrink-0 overflow-hidden rounded-xl border border-[#E5DFCF] bg-[#F8F5EC]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="size-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="flex size-20 shrink-0 flex-col items-center justify-center rounded-xl border border-[#D9AD52]/35 bg-[#063D2E] text-[#D9AD52]">
                      <TypeIcon className="size-6" />
                      <span className="mt-1 text-[9px] font-semibold tracking-wider uppercase">
                        {item.contentType}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={isPublished ? "forest" : "gold"}>
                        {isPublished ? "Published" : "Draft"}
                      </StatusBadge>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E5DFCF] bg-[#F8F5EC] px-2.5 py-0.5 text-[10px] font-semibold text-[#063D2E] uppercase">
                        <TypeIcon className="size-3 text-[#D9AD52]" />
                        {item.contentType === "reel" ? "Reel" : "Post"}
                      </span>
                    </div>

                    <h3 className="truncate font-serif text-base font-semibold text-[#1C2321]">
                      {item.title}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[#5B6662]">
                      {item.caption}
                    </p>
                  </div>
                </div>

                {/* Metadata & Actions */}
                <div className="space-y-3 border-t border-[#EFEADE] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B6662]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="size-3.5 text-[#7A847F]" />
                      {isPublished
                        ? `Published ${formatPublishedDate(item.publishedAt)}`
                        : `Draft saved ${formatPublishedDate(item.createdAt)}`}
                    </span>

                    {isPublished ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#063D2E]">
                        <Bell className="size-3.5 text-[#D9AD52]" />
                        Notified {item.notifiedCustomersCount}{" "}
                        {item.notifiedCustomersCount === 1
                          ? "customer"
                          : "customers"}
                      </span>
                    ) : (
                      <span className="text-[#7A847F]">
                        0 notifications sent
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={item.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#063D2E] hover:underline"
                    >
                      <Camera className="size-3.5" />
                      <span>Open on Instagram</span>
                      <ExternalLink className="size-3" />
                    </a>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isPublished ? (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setEditingUpdate(item)
                              setFormOpen(true)
                            }}
                          >
                            <Edit3 className="size-3" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setDeletingDraft(item)}
                          >
                            <Trash2 className="size-3" />
                            <span>Delete</span>
                          </Button>
                          <Button
                            size="xs"
                            disabled={publishingId === item.id}
                            onClick={() =>
                              void handlePublishExistingDraft(item)
                            }
                          >
                            {publishingId === item.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Send className="size-3" />
                            )}
                            <span>Publish &amp; Notify</span>
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => setViewingUpdate(item)}
                          >
                            <Eye className="size-3" />
                            <span>Details</span>
                          </Button>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setEditingUpdate(item)
                              setFormOpen(true)
                            }}
                          >
                            <Edit3 className="size-3" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            size="xs"
                            data-testid={`resend-instagram-btn-${item.id}`}
                            disabled={resendingId === item.id}
                            onClick={() => setResendingTarget(item)}
                          >
                            {resendingId === item.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Bell className="size-3" />
                            )}
                            <span>Resend Notification</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </SurfaceCard>
            )
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <InstagramUpdateFormModal
        open={formOpen}
        onOpenChange={(next) => {
          setFormOpen(next)
          if (!next) setEditingUpdate(null)
        }}
        editingUpdate={editingUpdate}
        activeCustomersCount={summary.activeCustomersCount}
        onSaveDraft={handleSaveDraft}
        onPublishNow={handlePublishFromModal}
      />

      {/* Published Details Modal */}
      <VastraModal
        open={Boolean(viewingUpdate)}
        onOpenChange={(open) => {
          if (!open) setViewingUpdate(null)
        }}
        title={viewingUpdate?.title ?? ""}
        description={
          viewingUpdate
            ? `${viewingUpdate.contentType === "reel" ? "Instagram Reel" : "Instagram Post"} · Published ${formatPublishedDate(viewingUpdate.publishedAt)}`
            : undefined
        }
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
            {viewingUpdate && (
              <>
                <Button
                  variant="outline"
                  disabled={resendingId === viewingUpdate.id}
                  onClick={() => setResendingTarget(viewingUpdate)}
                >
                  <Bell className="size-3.5" />
                  <span>Resend Notification</span>
                </Button>
                <a
                  href={viewingUpdate.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#063D2E] px-4 text-xs font-semibold text-[#F8F5EC] hover:bg-[#022B20]"
                >
                  <span>View on Instagram</span>
                  <ExternalLink className="size-3.5 text-[#D9AD52]" />
                </a>
              </>
            )}
            <Button variant="outline" onClick={() => setViewingUpdate(null)}>
              Close
            </Button>
          </div>
        }
      >
        {viewingUpdate && (
          <div className="space-y-4">
            {viewingUpdate.thumbnailUrl && (
              <div className="overflow-hidden rounded-xl border border-[#E5DFCF]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={viewingUpdate.thumbnailUrl}
                  alt={viewingUpdate.title}
                  className="max-h-56 w-full object-cover"
                />
              </div>
            )}

            <p className="text-sm leading-relaxed text-[#1C2321]">
              {viewingUpdate.caption}
            </p>

            <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="text-[#7A847F]">Customers Notified</span>
                <p className="mt-0.5 font-semibold text-[#063D2E]">
                  {viewingUpdate.notifiedCustomersCount} active customers
                </p>
              </div>
              <div>
                <span className="text-[#7A847F]">Published By</span>
                <p className="mt-0.5 font-semibold text-[#1C2321]">
                  {viewingUpdate.publishedBy ?? viewingUpdate.createdBy}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[#7A847F]">Instagram URL</span>
                <p className="mt-0.5 truncate font-mono text-[11px] text-[#063D2E]">
                  {viewingUpdate.instagramUrl}
                </p>
              </div>
            </div>
          </div>
        )}
      </VastraModal>

      {/* Resend Notification Confirmation Modal */}
      <VastraModal
        open={Boolean(resendingTarget)}
        onOpenChange={(open) => {
          if (!open && !resendingId) setResendingTarget(null)
        }}
        title="Resend Instagram notification?"
        description={`This will send a fresh in-app and push notification to all ${summary.activeCustomersCount} active customers with notifications enabled.`}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button
              variant="outline"
              disabled={Boolean(resendingId)}
              onClick={() => setResendingTarget(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={Boolean(resendingId)}
              data-testid="confirm-resend-instagram-btn"
              onClick={() => void handleConfirmResend()}
            >
              {resendingId ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  <span>Resend Notification</span>
                </>
              )}
            </Button>
          </div>
        }
      >
        {resendingTarget && (
          <div className="rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-3.5 text-xs">
            <p className="font-semibold text-[#1C2321]">
              {resendingTarget.title}
            </p>
            <p className="mt-1 line-clamp-3 text-[#5B6662]">
              {resendingTarget.caption}
            </p>
          </div>
        )}
      </VastraModal>

      {/* Delete Draft Confirmation Modal */}
      <VastraModal
        open={Boolean(deletingDraft)}
        onOpenChange={(open) => {
          if (!open && !deletingBusy) setDeletingDraft(null)
        }}
        title="Delete Instagram draft?"
        description="This permanently removes the saved draft. Published Instagram updates are unaffected."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button
              variant="outline"
              disabled={deletingBusy}
              onClick={() => setDeletingDraft(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deletingBusy}
              onClick={() => void handleConfirmDeleteDraft()}
            >
              {deletingBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete Draft</span>
              )}
            </Button>
          </div>
        }
      >
        {deletingDraft && (
          <div className="rounded-xl border border-[#E5DFCF] bg-[#F8F5EC] p-3.5 text-xs">
            <p className="font-semibold text-[#1C2321]">{deletingDraft.title}</p>
            <p className="mt-1 text-[#5B6662]">{deletingDraft.caption}</p>
          </div>
        )}
      </VastraModal>
    </div>
  )
}
