"use client"

import * as React from "react"
import {
  AlertCircle,
  Award,
  Cake,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Phone,
  ReceiptText,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { SurfaceCard } from "@/components/shared/surface-card"
import { EmptyState } from "@/components/shared/empty-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import {
  notifyAdminRegistrationsRefresh,
  useAdminRegistrationNotifications,
} from "@/hooks/use-admin-registration-notifications"
import {
  formatCalendarDateLong,
  formatCurrencyInr,
  formatIsoDate,
} from "@/lib/customer-utils"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type {
  AdminRegistrationsPayload,
  CustomerRegistrationRequestDto,
  FirstPurchaseBillPreviewDto,
  RegistrationApprovalStatus,
} from "@/types/registration"

function formatIstDateTime(iso: string | null): string {
  if (!iso) return "—"
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return iso
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  })
}

function ApprovalStatusPill({
  status,
}: {
  status: RegistrationApprovalStatus
}) {
  if (status === "APPROVED") {
    return (
      <Badge className="border-[#063D2E]/20 bg-[#063D2E]/10 text-[#063D2E] hover:bg-[#063D2E]/10">
        Approved
      </Badge>
    )
  }
  if (status === "REJECTED") {
    return (
      <Badge className="border-red-200 bg-red-100 text-red-800 hover:bg-red-100">
        Rejected
      </Badge>
    )
  }
  return (
    <Badge className="border-[#D9AD52]/50 bg-[#D9AD52]/20 text-[#6F4E0E] hover:bg-[#D9AD52]/20">
      Pending Approval
    </Badge>
  )
}

export function PendingRegistrationsPanel() {
  const { unreadIds, markAsRead } = useAdminRegistrationNotifications()
  const [requests, setRequests] = React.useState<
    CustomerRegistrationRequestDto[]
  >([])
  const [counts, setCounts] = React.useState({
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
  })
  const [loading, setLoading] = React.useState(true)
  const [statusFilter, setStatusFilter] = React.useState<
    "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ALL"
  >("PENDING_APPROVAL")
  const [highlightedId, setHighlightedId] = React.useState<string | null>(null)
  const [detailsTarget, setDetailsTarget] =
    React.useState<CustomerRegistrationRequestDto | null>(null)
  const [reviewTarget, setReviewTarget] = React.useState<{
    req: CustomerRegistrationRequestDto
    decision: "approve" | "reject"
  } | null>(null)
  const [manualBillNumber, setManualBillNumber] = React.useState("")
  const [verifiedBill, setVerifiedBill] =
    React.useState<FirstPurchaseBillPreviewDto | null>(null)
  const [billValidationError, setBillValidationError] = React.useState<
    string | null
  >(null)
  const [validatingBill, setValidatingBill] = React.useState(false)
  const [rejectionReason, setRejectionReason] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  const resetReviewForm = React.useCallback(() => {
    setManualBillNumber("")
    setVerifiedBill(null)
    setBillValidationError(null)
    setValidatingBill(false)
    setRejectionReason("")
  }, [])

  const handleValidateBill = React.useCallback(async () => {
    if (!reviewTarget || reviewTarget.decision !== "approve") return
    const trimmed = manualBillNumber.trim()
    if (!trimmed) {
      setVerifiedBill(null)
      setBillValidationError("Please enter a valid bill number.")
      return
    }
    setValidatingBill(true)
    setBillValidationError(null)
    setVerifiedBill(null)
    try {
      const params = new URLSearchParams({
        billNumber: trimmed,
        customerId: reviewTarget.req.id,
      })
      const res = await fetch(
        `/api/admin/registrations/validate-bill?${params.toString()}`,
        {
          credentials: "include",
          cache: "no-store",
        }
      )
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        valid?: boolean
        bill?: FirstPurchaseBillPreviewDto
        error?: string
      } | null
      if (!res.ok || !data?.valid || !data.bill) {
        setVerifiedBill(null)
        setBillValidationError(
          data?.error || "Unable to validate bill number."
        )
        return
      }
      setVerifiedBill(data.bill)
      setBillValidationError(null)
    } catch {
      setVerifiedBill(null)
      setBillValidationError(
        "Network error while validating bill number. Please try again."
      )
    } finally {
      setValidatingBill(false)
    }
  }, [manualBillNumber, reviewTarget])

  const fetchRegistrations = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/registrations", {
        credentials: "include",
        cache: "no-store",
      })
      if (!res.ok) return null
      return (await res.json().catch(() => null)) as
        | AdminRegistrationsPayload
        | null
    } catch {
      return null
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setLoading(true)
    const data = await fetchRegistrations()
    if (data) {
      setRequests(data.requests)
      setCounts({
        pendingCount: data.pendingCount,
        approvedCount: data.approvedCount,
        rejectedCount: data.rejectedCount,
      })
    }
    setLoading(false)
  }, [fetchRegistrations])

  React.useEffect(() => {
    let cancelled = false
    const loadAndHighlight = () => {
      fetchRegistrations().then((data) => {
        if (cancelled) return
        if (data) {
          setRequests(data.requests)
          setCounts({
            pendingCount: data.pendingCount,
            approvedCount: data.approvedCount,
            rejectedCount: data.rejectedCount,
          })
          if (typeof window !== "undefined") {
            const targetId = new URLSearchParams(window.location.search).get(
              "registration"
            )
            if (targetId) {
              const match = data.requests.find((r) => r.id === targetId)
              if (match) {
                setHighlightedId(match.id)
                markAsRead(match.id)
                setStatusFilter(
                  match.approvalStatus === "PENDING_APPROVAL"
                    ? "PENDING_APPROVAL"
                    : "ALL"
                )
              }
            }
          }
        }
        setLoading(false)
      })
    }

    loadAndHighlight()
    const onRefreshEvent = () => loadAndHighlight()
    window.addEventListener("manhar:admin-registrations-refresh", onRefreshEvent)
    return () => {
      cancelled = true
      window.removeEventListener(
        "manhar:admin-registrations-refresh",
        onRefreshEvent
      )
    }
  }, [fetchRegistrations, markAsRead])

  const filteredRequests = React.useMemo(() => {
    if (statusFilter === "ALL") return requests
    return requests.filter((r) => r.approvalStatus === statusFilter)
  }, [requests, statusFilter])

  const handleConfirmReview = async () => {
    if (!reviewTarget || submitting) return
    if (reviewTarget.decision === "approve") {
      if (!manualBillNumber.trim() || !verifiedBill) {
        setBillValidationError(
          "Please enter and verify the customer's actual first-purchase bill number before approving."
        )
        return
      }
    }
    setSubmitting(true)
    try {
      const res = await fetch(
        `/api/admin/registrations/${reviewTarget.req.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            decision: reviewTarget.decision,
            manualBillNumber:
              reviewTarget.decision === "approve"
                ? manualBillNumber.trim()
                : undefined,
            rejectionReason:
              reviewTarget.decision === "reject"
                ? rejectionReason.trim() || undefined
                : undefined,
          }),
        }
      )

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        registration?: CustomerRegistrationRequestDto
        error?: string
      } | null

      if (!res.ok || !data?.ok || !data.registration) {
        const errMsg =
          data?.error || "Unable to update registration approval status."
        if (reviewTarget.decision === "approve") {
          setBillValidationError(errMsg)
        }
        throw new Error(errMsg)
      }

      if (reviewTarget.decision === "approve") {
        vastraToast.success(
          "Customer Registration Approved",
          `${data.registration.fullName} is now an active Silver member (${data.registration.membershipCode ?? "activated"}) with First Purchase Bill ${data.registration.firstPurchaseBillNumber ?? manualBillNumber.trim()} linked & 1st badge awarded.`
        )
      } else {
        vastraToast.info(
          "Customer Registration Rejected",
          `Access remains blocked for ${data.registration.fullName}.`
        )
      }

      markAsRead(reviewTarget.req.id)
      setReviewTarget(null)
      setDetailsTarget(null)
      resetReviewForm()
      notifyAdminRegistrationsRefresh()
      notifyCustomersRefresh()
      await refresh()
    } catch (error) {
      vastraToast.error(
        "Action Failed",
        error instanceof Error ? error.message : "Could not process request."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div id="pending-registrations" className="space-y-4">
      <SurfaceCard>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Customer Registration Approvals
            </h2>
            <p className="text-xs text-[#5B6662]">
              Verify newly registered customer accounts before activating their
              MANHAR Silver Membership.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refresh()}
            className="rounded-xl"
          >
            <RefreshCw
              className={cn("size-3.5", loading && "animate-spin")}
            />
            <span>Refresh</span>
          </Button>
        </div>
        {/* Filter Pills */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(
            [
              {
                key: "PENDING_APPROVAL",
                label: `Pending Approval (${counts.pendingCount})`,
              },
              {
                key: "APPROVED",
                label: `Approved (${counts.approvedCount})`,
              },
              {
                key: "REJECTED",
                label: `Rejected (${counts.rejectedCount})`,
              },
              { key: "ALL", label: "All Recent" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                statusFilter === tab.key
                  ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                  : "border-[#E5DFCF] bg-[#FDFBF7] text-[#1C2321] hover:border-[#063D2E]/40"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && requests.length === 0 ? (
          <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
            Loading customer registrations…
          </div>
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="size-6" />}
            title={
              statusFilter === "PENDING_APPROVAL"
                ? "No pending registrations"
                : "No registration records found"
            }
            description={
              statusFilter === "PENDING_APPROVAL"
                ? "All submitted customer registrations have been reviewed."
                : "Switch status filter to view other registration records."
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E5DFCF]">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5DFCF] bg-[#F8F5EC] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                  <th className="px-4 py-3">Customer Name</th>
                  <th className="px-4 py-3">Mobile Number</th>
                  <th className="px-4 py-3">Birthday Date</th>
                  <th className="px-4 py-3">Registration Date</th>
                  <th className="px-4 py-3">Approval Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEADE] bg-white">
                {filteredRequests.map((req) => {
                  const isPending = req.approvalStatus === "PENDING_APPROVAL"
                  const isUnread = isPending && unreadIds.has(req.id)
                  const isHighlighted = highlightedId === req.id
                  return (
                    <tr
                      key={req.id}
                      data-testid={`registration-row-${req.id}`}
                      className={cn(
                        "transition-colors hover:bg-[#FDFBF7]",
                        isHighlighted && "bg-[#F3E8CE]/45",
                        isUnread && !isHighlighted && "bg-[#FDFBF7]"
                      )}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {isUnread && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-[#D9AD52]"
                              title="Unread registration request"
                            />
                          )}
                          <div>
                            <p className="font-semibold text-[#1C2321]">
                              {req.fullName}
                            </p>
                            {req.membershipCode && (
                              <p className="font-mono text-[10px] text-[#063D2E]">
                                {req.membershipCode}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#1C2321]">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="size-3 text-[#063D2E]/70" />
                          {req.phone}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#1C2321]">
                        <span className="inline-flex items-center gap-1.5">
                          <Cake className="size-3 text-[#063D2E]/70" />
                          {formatCalendarDateLong(req.birthday)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#5B6662]">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="size-3 text-[#063D2E]/70" />
                          {formatIstDateTime(req.registrationRequestedAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <ApprovalStatusPill status={req.approvalStatus} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="rounded-lg"
                            onClick={() => {
                              markAsRead(req.id)
                              setDetailsTarget(req)
                            }}
                          >
                            <Eye className="size-3" />
                            <span>View Details</span>
                          </Button>
                          {isPending && (
                            <>
                              <Button
                                type="button"
                                size="xs"
                                data-testid={`approve-reg-${req.id}`}
                                className="rounded-lg bg-[#063D2E] text-[#F8F5EC] hover:bg-[#0B4F3C]"
                                onClick={() => {
                                  markAsRead(req.id)
                                  resetReviewForm()
                                  setReviewTarget({ req, decision: "approve" })
                                }}
                              >
                                <CheckCircle2 className="size-3 text-[#D9AD52]" />
                                <span>Approve</span>
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="xs"
                                data-testid={`reject-reg-${req.id}`}
                                className="rounded-lg"
                                onClick={() => {
                                  markAsRead(req.id)
                                  resetReviewForm()
                                  setReviewTarget({ req, decision: "reject" })
                                }}
                              >
                                <XCircle className="size-3" />
                                <span>Reject</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Registration Details Modal */}
      <VastraModal
        open={Boolean(detailsTarget)}
        onOpenChange={(open) => {
          if (!open) setDetailsTarget(null)
        }}
        title="Customer Registration Details"
        description="Inspect submitted details and approval audit metadata."
      >
        {detailsTarget && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC]/70 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-[#E5DFCF] pb-2">
                <span className="text-muted-foreground">Full Name</span>
                <span className="font-semibold text-[#1C2321]">
                  {detailsTarget.fullName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#E5DFCF] pb-2">
                <span className="text-muted-foreground">Mobile Number</span>
                <span className="font-semibold text-[#1C2321]">
                  {detailsTarget.phone}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#E5DFCF] pb-2">
                <span className="text-muted-foreground">Birthday Date</span>
                <span className="font-semibold text-[#1C2321]">
                  {formatCalendarDateLong(detailsTarget.birthday)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#E5DFCF] pb-2">
                <span className="text-muted-foreground">Submitted On</span>
                <span className="font-medium text-[#1C2321]">
                  {formatIstDateTime(detailsTarget.registrationRequestedAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Approval Status</span>
                <ApprovalStatusPill status={detailsTarget.approvalStatus} />
              </div>
              {detailsTarget.membershipCode && (
                <div className="flex items-center justify-between gap-2 border-t border-[#E5DFCF] pt-2">
                  <span className="text-muted-foreground">Membership ID</span>
                  <span className="font-mono font-semibold text-[#063D2E]">
                    {detailsTarget.membershipCode} (Silver)
                  </span>
                </div>
              )}
              {detailsTarget.firstPurchaseBillNumber && (
                <div className="flex items-center justify-between gap-2 border-t border-[#E5DFCF] pt-2">
                  <span className="text-muted-foreground">
                    First Purchase Bill
                  </span>
                  <span className="font-mono font-semibold text-[#063D2E]">
                    {detailsTarget.firstPurchaseBillNumber}
                  </span>
                </div>
              )}
              {detailsTarget.approvedAt && (
                <div className="flex items-center justify-between gap-2 border-t border-[#E5DFCF] pt-2">
                  <span className="text-muted-foreground">Approved By</span>
                  <span className="font-medium text-[#1C2321]">
                    {detailsTarget.approvedByName || "Admin"} ·{" "}
                    {formatIstDateTime(detailsTarget.approvedAt)}
                  </span>
                </div>
              )}
              {detailsTarget.rejectedAt && (
                <div className="space-y-1 border-t border-[#E5DFCF] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Rejected By</span>
                    <span className="font-medium text-[#1C2321]">
                      {detailsTarget.rejectedByName || "Admin"} ·{" "}
                      {formatIstDateTime(detailsTarget.rejectedAt)}
                    </span>
                  </div>
                  {detailsTarget.rejectionReason && (
                    <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-800">
                      Note: {detailsTarget.rejectionReason}
                    </p>
                  )}
                </div>
              )}
            </div>

            {detailsTarget.approvalStatus === "PENDING_APPROVAL" && (
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    resetReviewForm()
                    setReviewTarget({ req: detailsTarget, decision: "reject" })
                  }}
                >
                  <XCircle className="size-3.5" />
                  <span>Reject</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-[#063D2E] text-[#F8F5EC] hover:bg-[#0B4F3C]"
                  onClick={() => {
                    resetReviewForm()
                    setReviewTarget({ req: detailsTarget, decision: "approve" })
                  }}
                >
                  <CheckCircle2 className="size-3.5 text-[#D9AD52]" />
                  <span>Approve &amp; Link First Bill</span>
                </Button>
              </div>
            )}
          </div>
        )}
      </VastraModal>

      {/* Approve / Reject Confirmation Modal */}
      <VastraModal
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open && !submitting) {
            setReviewTarget(null)
            resetReviewForm()
          }
        }}
        title={
          reviewTarget?.decision === "approve"
            ? "Approve Registration & Link First Purchase Bill"
            : "Confirm Registration Rejection"
        }
        description={
          reviewTarget?.decision === "approve"
            ? "Enter and verify the customer's actual first-purchase bill number to activate Silver Membership and award their 1st loyalty badge."
            : "Reject this registration. Customer dashboard and membership access will remain blocked."
        }
      >
        {reviewTarget && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC]/75 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Customer Name</span>
                <span className="font-semibold text-[#1C2321]">
                  {reviewTarget.req.fullName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Mobile Number</span>
                <span className="font-medium text-[#1C2321]">
                  {reviewTarget.req.phone}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Birthday Date</span>
                <span className="font-medium text-[#1C2321]">
                  {formatCalendarDateLong(reviewTarget.req.birthday)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Submitted On</span>
                <span className="font-medium text-[#1C2321]">
                  {formatIstDateTime(reviewTarget.req.registrationRequestedAt)}
                </span>
              </div>
            </div>

            {reviewTarget.decision === "approve" ? (
              <div className="space-y-3">
                {/* Required Manual Bill Number Input + Live Verification */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="first-purchase-bill-input"
                    className="block font-semibold text-[#1C2321]"
                  >
                    Manual Bill Number (First Purchase){" "}
                    <span className="text-red-600">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="first-purchase-bill-input"
                      data-testid="approval-bill-number-input"
                      value={manualBillNumber}
                      onChange={(e) => {
                        setManualBillNumber(e.target.value)
                        setVerifiedBill(null)
                        setBillValidationError(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          void handleValidateBill()
                        }
                      }}
                      placeholder="Enter existing Manual Bill Number (e.g. INV-2026-101)"
                      className="h-9 flex-1 font-mono text-xs"
                      disabled={submitting || validatingBill}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="verify-approval-bill-btn"
                      disabled={
                        submitting ||
                        validatingBill ||
                        manualBillNumber.trim().length === 0
                      }
                      onClick={() => void handleValidateBill()}
                      className="h-9 shrink-0 rounded-xl"
                    >
                      {validatingBill ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Search className="size-3.5 text-[#063D2E]" />
                      )}
                      <span>Verify Bill</span>
                    </Button>
                  </div>
                  <p className="text-[11px] text-[#5B6662]">
                    Must match an existing, unassigned qualifying bill in the
                    MANHAR billing ledger.
                  </p>
                </div>

                {/* Validation Error */}
                {billValidationError && (
                  <div
                    role="alert"
                    data-testid="approval-bill-error"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-red-800"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{billValidationError}</span>
                  </div>
                )}

                {/* Verified First-Purchase Bill Preview */}
                {verifiedBill && (
                  <div
                    data-testid="approval-bill-preview"
                    className="space-y-2 rounded-xl border border-[#063D2E]/30 bg-[#063D2E]/5 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#063D2E]/15 pb-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#063D2E]">
                        <ReceiptText className="size-3.5 text-[#B58A33]" />
                        <span>
                          Verified Bill: {verifiedBill.displayBillNumber}
                        </span>
                      </span>
                      <Badge className="border-[#063D2E]/25 bg-[#063D2E] text-[#F8F5EC] hover:bg-[#063D2E]">
                        Eligible
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Purchase Date</span>
                        <span className="font-medium text-[#1C2321]">
                          {formatIsoDate(verifiedBill.purchaseDate)} ·{" "}
                          {verifiedBill.purchaseTime}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Billed By</span>
                        <span className="font-medium text-[#1C2321]">
                          {verifiedBill.staffName}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Regular Items</span>
                        <span className="font-medium text-[#1C2321]">
                          {formatCurrencyInr(
                            verifiedBill.regularItemsAmountInr
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Offer Items</span>
                        <span className="font-medium text-[#1C2321]">
                          {formatCurrencyInr(verifiedBill.offerItemsAmountInr)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Total Bill</span>
                        <span className="font-semibold text-[#1C2321]">
                          {formatCurrencyInr(verifiedBill.totalBillInr)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5B6662]">Total Saved</span>
                        <span className="font-semibold text-[#063D2E]">
                          {formatCurrencyInr(verifiedBill.totalSavedInr)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#063D2E]/15 pt-2 text-xs font-semibold text-[#1C2321]">
                      <span>Final Payable Amount</span>
                      <span className="text-[#063D2E]">
                        {formatCurrencyInr(verifiedBill.finalPayableAmountInr)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-2.5 rounded-xl border border-[#063D2E]/20 bg-[#063D2E]/5 p-3 text-[#063D2E]">
                  <Award className="mt-0.5 size-4 shrink-0 text-[#B58A33]" />
                  <p>
                    Approving will link this existing bill to{" "}
                    <strong>{reviewTarget.req.fullName}</strong>, activate
                    default <strong>Silver Membership</strong>, and award their{" "}
                    <strong>1st loyalty badge</strong> dated on the actual
                    purchase date.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="rejection-reason-input"
                  className="block font-medium text-[#1C2321]"
                >
                  Optional Rejection Note (visible to customer)
                </label>
                <textarea
                  id="rejection-reason-input"
                  rows={2}
                  maxLength={300}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. Duplicate mobile number or incomplete store verification"
                  className="w-full rounded-xl border border-[#E5DFCF] bg-white px-3 py-2 text-xs text-[#1C2321] outline-none focus:border-[#063D2E]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => {
                  setReviewTarget(null)
                  resetReviewForm()
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={
                  reviewTarget.decision === "approve" ? "default" : "destructive"
                }
                size="sm"
                data-testid="confirm-registration-review-btn"
                disabled={
                  submitting ||
                  (reviewTarget.decision === "approve" &&
                    (!manualBillNumber.trim() || !verifiedBill))
                }
                onClick={() => void handleConfirmReview()}
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Processing…</span>
                  </>
                ) : reviewTarget.decision === "approve" ? (
                  <>
                    <UserCheck className="size-3.5" />
                    <span>Confirm Approval</span>
                  </>
                ) : (
                  <>
                    <XCircle className="size-3.5" />
                    <span>Confirm Rejection</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </VastraModal>
    </div>
  )
}
