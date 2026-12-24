"use client"

import * as React from "react"
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { formatCurrencyInr } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import {
  notifyAdminUpgradesRefresh,
  useAdminUpgradeNotifications,
} from "@/hooks/use-admin-upgrade-notifications"
import { vastraToast } from "@/lib/toast"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import type { MembershipUpgradeRequestDto } from "@/types/upgrade"
import { cn } from "@/lib/utils"

export function UpgradeRequestsPanel() {
  const { unreadIds, markAsRead } = useAdminUpgradeNotifications()
  const [requests, setRequests] = React.useState<MembershipUpgradeRequestDto[]>(
    []
  )
  const [highlightedId, setHighlightedId] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "pending" | "approved" | "rejected"
  >("pending")
  const [reviewTarget, setReviewTarget] = React.useState<{
    req: MembershipUpgradeRequestDto
    decision: "approve" | "reject"
  } | null>(null)
  const [reviewNote, setReviewNote] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  const fetchRequests = React.useCallback(async () => {
    try {
      const res = await fetch(appendAdminLocationQuery("/api/admin/upgrades"), {
        credentials: "include",
        cache: "no-store",
      })
      if (!res.ok) return null
      const data = (await res.json().catch(() => null)) as {
        requests?: MembershipUpgradeRequestDto[]
      } | null
      return data?.requests ?? []
    } catch {
      return null
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setLoading(true)
    const list = await fetchRequests()
    if (list) setRequests(list)
    setLoading(false)
  }, [fetchRequests])

  React.useEffect(() => {
    let cancelled = false
    const loadAndHighlight = () => {
      fetchRequests().then((list) => {
        if (cancelled) return
        if (list) {
          setRequests(list)
          if (typeof window !== "undefined") {
            const targetId = new URLSearchParams(window.location.search).get(
              "upgrade"
            )
            if (targetId) {
              const match = list.find(
                (r) => r.id === targetId || r.requestCode === targetId
              )
              if (match) {
                setHighlightedId(match.id)
                markAsRead(match.id)
                setStatusFilter(match.status !== "pending" ? "all" : "pending")
                const el = document.getElementById("upgrade-requests")
                if (el) {
                  el.scrollIntoView({ behavior: "smooth", block: "start" })
                }
              }
            }
          }
        }
        setLoading(false)
      })
    }

    loadAndHighlight()
    const onRefreshEvent = () => loadAndHighlight()
    window.addEventListener("manhar:admin-upgrades-refresh", onRefreshEvent)
    return () => {
      cancelled = true
      window.removeEventListener(
        "manhar:admin-upgrades-refresh",
        onRefreshEvent
      )
    }
  }, [fetchRequests, markAsRead])

  const handleConfirmReview = async () => {
    if (!reviewTarget || submitting) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/admin/upgrades/${reviewTarget.req.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          decision: reviewTarget.decision,
          reviewNote: reviewNote.trim() || undefined,
        }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        request?: MembershipUpgradeRequestDto
        error?: string
      } | null
      if (!res.ok || !data?.ok) {
        vastraToast.error(
          "Action failed",
          data?.error || "Unable to update upgrade request."
        )
        return
      }
      setReviewTarget(null)
      setReviewNote("")
      await refresh()
      notifyAdminUpgradesRefresh()
      notifyCustomersRefresh()
      vastraToast.success(
        reviewTarget.decision === "approve"
          ? `Upgraded to ${reviewTarget.req.requestedTierLabel}!`
          : "Upgrade request rejected",
        reviewTarget.decision === "approve"
          ? `${reviewTarget.req.customerName} is now ${reviewTarget.req.requestedTierLabel} and has been notified.`
          : `${reviewTarget.req.requestCode} marked as rejected.`
      )
    } finally {
      setSubmitting(false)
    }
  }

  const pendingCount = requests.filter((r) => r.status === "pending").length
  const visible =
    statusFilter === "all"
      ? requests
      : requests.filter((r) => r.status === statusFilter)

  return (
    <>
      <SurfaceCard id="upgrade-requests" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                Manual PhonePe UPI Verification
              </p>
              {pendingCount > 0 && (
                <StatusBadge tone="gold">{pendingCount} Pending</StatusBadge>
              )}
            </div>
            <h2 className="mt-0.5 font-serif text-lg font-semibold text-[#1C2321]">
              Membership Upgrade Payment Requests
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "pending", label: `Pending (${pendingCount})` },
                {
                  key: "approved",
                  label: `Approved (${requests.filter((r) => r.status === "approved").length})`,
                },
                {
                  key: "rejected",
                  label: `Rejected (${requests.filter((r) => r.status === "rejected").length})`,
                },
                { key: "all", label: `All (${requests.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  statusFilter === tab.key
                    ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                    : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/40"
                )}
              >
                {tab.label}
              </button>
            ))}

            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void refresh()}
              disabled={loading}
            >
              <RefreshCw className="size-3" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-[#5B6662]">
            <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
            <span>Loading upgrade requests…</span>
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            compact
            icon={<Award className="size-5" />}
            title="No upgrade requests in this view"
            description="When customers submit a PhonePe UPI upgrade payment confirmation, it appears here for your manual verification and approval."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                  <th className="pb-2.5 pr-3">Request ID / Time</th>
                  <th className="px-3 pb-2.5">Customer</th>
                  <th className="px-3 pb-2.5">Plan Upgrade</th>
                  <th className="px-3 pb-2.5 text-right">Fee Amount</th>
                  <th className="px-3 pb-2.5">Status</th>
                  <th className="pb-2.5 pl-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEADE]">
                {visible.map((req) => {
                  const isHighlighted = highlightedId === req.id
                  const isUnread = req.status === "pending" && unreadIds.has(req.id)
                  return (
                  <tr
                    key={req.id}
                    onClick={() => {
                      if (isUnread) markAsRead(req.id)
                    }}
                    className={cn(
                      "transition-colors hover:bg-[#FDFBF7]",
                      isHighlighted && "bg-[#F3E8CE]/55 ring-1 ring-inset ring-[#D9AD52]",
                      !isHighlighted && isUnread && "bg-[#F3E8CE]/25"
                    )}
                  >
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {isUnread && (
                          <span
                            className="size-2 shrink-0 rounded-full bg-[#D9AD52]"
                            title="Unread upgrade request"
                          />
                        )}
                        <p className="font-mono font-semibold text-[#063D2E]">
                          {req.requestCode}
                        </p>
                      </div>
                      <p className="text-[11px] text-[#7A847F]">
                        {new Date(req.createdAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-[#1C2321]">
                        {req.customerName}
                      </p>
                      <p className="text-[11px] text-[#5B6662]">
                        <span className="font-mono">{req.membershipCode}</span>{" "}
                        · {req.customerPhone}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            getTierBadgeStyle(req.currentTier).badgeClass
                          )}
                        >
                          {req.currentTierLabel}
                        </span>
                        <ArrowRight className="size-3 text-[#7A847F]" />
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            getTierBadgeStyle(req.requestedTier).badgeClass
                          )}
                        >
                          {req.requestedTierLabel}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <p className="font-semibold text-[#063D2E]">
                        {formatCurrencyInr(req.amountInr)}
                      </p>
                      <p className="text-[10px] text-[#7A847F]">
                        New {formatCurrencyInr(req.newMembershipFeeInr)} − Paid{" "}
                        {formatCurrencyInr(req.existingFeePaidInr)}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {req.status === "pending" ? (
                        <StatusBadge tone="gold">
                          <Clock className="size-3" />
                          <span>Pending Verification</span>
                        </StatusBadge>
                      ) : req.status === "approved" ? (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="size-3" />
                          <span>Approved</span>
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">
                          <XCircle className="size-3" />
                          <span>Rejected</span>
                        </StatusBadge>
                      )}
                      {req.reviewedByName && (
                        <p className="mt-0.5 text-[10px] text-[#7A847F]">
                          by {req.reviewedByName}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      {req.status === "pending" ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => {
                              setReviewNote("")
                              setReviewTarget({ req, decision: "approve" })
                            }}
                          >
                            <CheckCircle2 className="size-3 text-[#D9AD52]" />
                            <span>Verify &amp; Approve</span>
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                            onClick={() => {
                              setReviewNote("")
                              setReviewTarget({ req, decision: "reject" })
                            }}
                          >
                            <XCircle className="size-3" />
                            <span>Reject</span>
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#7A847F]">
                          {req.reviewNote || "Completed"}
                        </span>
                      )}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Approve / Reject Confirmation Modal */}
      <VastraModal
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open && !submitting) setReviewTarget(null)
        }}
        title={
          reviewTarget?.decision === "approve"
            ? `Approve Upgrade to ${reviewTarget.req.requestedTierLabel}?`
            : "Reject Upgrade Payment Request?"
        }
        description={
          reviewTarget?.decision === "approve"
            ? "Confirm that you have verified the customer's PhonePe payment screenshot in WhatsApp before approving."
            : "The customer's existing membership will remain unchanged and they will be notified."
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setReviewTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={
                reviewTarget?.decision === "reject" ? "destructive" : "default"
              }
              disabled={submitting}
              onClick={() => void handleConfirmReview()}
            >
              {submitting
                ? "Processing…"
                : reviewTarget?.decision === "approve"
                  ? "Confirm & Upgrade Membership"
                  : "Confirm Rejection"}
            </Button>
          </>
        }
      >
        {reviewTarget && (
          <div className="space-y-3 text-xs">
            <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Request ID</span>
                <span className="font-mono font-semibold text-[#063D2E]">
                  {reviewTarget.req.requestCode}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Customer</span>
                <span className="font-semibold text-[#1C2321]">
                  {reviewTarget.req.customerName} (
                  {reviewTarget.req.membershipCode})
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Membership Change</span>
                <span className="font-semibold text-[#063D2E]">
                  {reviewTarget.req.currentTierLabel} →{" "}
                  {reviewTarget.req.requestedTierLabel}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Amount Paid</span>
                <span className="font-semibold text-[#1C2321] tabular-nums">
                  {formatCurrencyInr(reviewTarget.req.amountInr)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#1C2321]">
                Admin Verification Note (Optional)
              </label>
              <input
                type="text"
                maxLength={250}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  reviewTarget.decision === "approve"
                    ? "e.g. Verified PhonePe UTR on WhatsApp"
                    : "e.g. Screenshot not received / amount mismatch"
                }
                className="h-9.5 w-full rounded-xl border border-[#E5DFCF] bg-white px-3 text-xs text-[#1C2321] focus:border-[#063D2E] focus:outline-none"
              />
            </div>
          </div>
        )}
      </VastraModal>
    </>
  )
}
