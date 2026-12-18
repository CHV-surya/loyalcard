"use client"

import * as React from "react"
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Loader2,
  MessageCircle,
  QrCode,
  Sparkles,
  XCircle,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { formatCurrencyInr } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { notifyCustomerWalletRefresh } from "@/hooks/use-customer-wallet"
import { vastraToast } from "@/lib/toast"
import type { MemberPrivilegeCardData } from "@/lib/manhar-benefits"
import type { MembershipTierCode, MembershipTierLabel } from "@/types/membership"
import type { MembershipUpgradeRequestDto } from "@/types/upgrade"
import { cn } from "@/lib/utils"

interface AvailableUpgradeOption extends MemberPrivilegeCardData {
  existingFeePaidInr: number
  existingPaymentAdjustmentInr: number
  upgradePayableInr: number
}

interface UpgradeContextPayload {
  customerName: string
  membershipCode: string
  currentTier: MembershipTierCode
  currentTierLabel: MembershipTierLabel
  membershipStatus: "active" | "inactive" | "suspended" | "archived"
  isMembershipActive: boolean
  inactivityReason: string | null
  existingFeePaidInr: number
  manharDiscountPercent: number
  phonepeQrImageUrl: string | null
  adminWhatsappNumber: string
  allPrivileges: MemberPrivilegeCardData[]
  availableUpgrades: AvailableUpgradeOption[]
  requests: MembershipUpgradeRequestDto[]
}

export default function CustomerPaymentPage() {
  const [ctx, setCtx] = React.useState<UpgradeContextPayload | null>(null)
  const [selectedPlan, setSelectedPlan] = React.useState<
    MembershipTierCode | null
  >(null)
  const [loading, setLoading] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [justSubmitted, setJustSubmitted] =
    React.useState<MembershipUpgradeRequestDto | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const loadUpgradeContext = React.useCallback(async () => {
    try {
      const res = await fetch("/api/customer/upgrades", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as
        | (UpgradeContextPayload & { error?: string })
        | null
      if (!res.ok || !data?.currentTier) {
        return {
          data: null,
          err: data?.error || "Unable to load membership upgrade options.",
        }
      }
      return { data, err: null }
    } catch {
      return {
        data: null,
        err: "Network error while loading payment options.",
      }
    }
  }, [])

  React.useEffect(() => {
    let cancelled = false
    const requestedPlanParam =
      typeof window !== "undefined"
        ? (
            new URLSearchParams(window.location.search).get("plan") || ""
          ).toLowerCase()
        : ""

    loadUpgradeContext().then(({ data, err }) => {
      if (cancelled) return
      if (err) {
        setError(err)
      } else if (data) {
        setCtx(data)
        const matchingParam = data.availableUpgrades.find(
          (u) => u.tierCode === requestedPlanParam
        )
        if (matchingParam) {
          setSelectedPlan(matchingParam.tierCode)
        } else if (data.availableUpgrades.length > 0) {
          setSelectedPlan(data.availableUpgrades[0].tierCode)
        } else {
          setSelectedPlan(null)
        }
      }
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [loadUpgradeContext])

  const handleConfirmPaid = async () => {
    if (!selectedPlan || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch("/api/customer/upgrades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ requestedTier: selectedPlan }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        request?: MembershipUpgradeRequestDto
        error?: string
      } | null

      if (!res.ok || !data?.ok || !data.request) {
        const msg =
          data?.error || "Unable to create upgrade payment request."
        setError(msg)
        vastraToast.error("Request not created", msg)
        return
      }

      setJustSubmitted(data.request)
      const refreshed = await loadUpgradeContext()
      if (refreshed.data) setCtx(refreshed.data)
      notifyCustomerWalletRefresh()
      vastraToast.success(
        "Payment confirmation recorded",
        `Request ${data.request.requestCode} is Pending Admin Verification. Send your PhonePe screenshot via WhatsApp below.`
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-xs text-[#5B6662]">
        <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
        <span>Loading MANHAR Shopping Mall payment options…</span>
      </div>
    )
  }

  if (!ctx) {
    return (
      <EmptyState
        compact
        icon={<AlertCircle className="size-5" />}
        title="Unable to load payment screen"
        description={error || "Please try again in a moment."}
      />
    )
  }

  const currentPlanDetails = ctx.allPrivileges.find(
    (p) => p.tierCode === ctx.currentTier
  )
  const targetPlanDetails = ctx.availableUpgrades.find(
    (p) => p.tierCode === selectedPlan
  )
  const activePendingRequest = ctx.requests.find((r) => r.status === "pending")

  return (
    <div className="space-y-5">
      {/* Current Plan Summary (Tier-Based Colour Theme) */}
      <div
        data-membership-tier={ctx.currentTier}
        className={cn(
          "space-y-2 rounded-2xl border p-4 shadow-vastra-sm",
          ctx.currentTier === "platinum"
            ? "border-[#E0B8BE]/45 bg-gradient-to-br from-[#561428] via-[#3F0D1D] to-[#260711] text-[#FCF6F7]"
            : ctx.currentTier === "gold"
              ? "border-[#D9AD52]/70 bg-gradient-to-br from-[#063D2E] via-[#0A4A38] to-[#022B20] text-[#F8F5EC]"
              : "border-[#D6CEBA] bg-gradient-to-br from-[#FFFFFF] via-[#FBF8F0] to-[#F2ECE0] text-[#1C2321]"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p
              className={cn(
                "text-[10px] font-semibold tracking-[0.18em] uppercase",
                ctx.currentTier === "platinum"
                  ? "text-[#E8C39E]"
                  : ctx.currentTier === "gold"
                    ? "text-[#D9AD52]"
                    : "text-[#063D2E]"
              )}
            >
              MANHAR Shopping Mall · Current Membership
            </p>
            <h1 className="mt-0.5 font-serif text-xl font-semibold">
              {ctx.currentTierLabel} Membership
            </h1>
          </div>
          <span
            className={cn(
              "font-mono text-xs font-semibold",
              ctx.currentTier === "platinum"
                ? "text-[#E8C39E]"
                : ctx.currentTier === "gold"
                  ? "text-[#D9AD52]"
                  : "text-[#063D2E]"
            )}
          >
            {ctx.membershipCode}
          </span>
        </div>
        {currentPlanDetails && (
          <p
            className={cn(
              "text-xs",
              ctx.currentTier === "silver" ? "text-[#5B6662]" : "opacity-85"
            )}
          >
            {currentPlanDetails.discountSharePercent}% of MANHAR Discount ·{" "}
            {currentPlanDetails.birthdayBenefitInr > 0
              ? `₹${currentPlanDetails.birthdayBenefitInr} Birthday Benefit`
              : "No Birthday Benefit"}
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Inactive Membership Notice vs Upgrade Selection vs Highest Membership */}
      {!ctx.isMembershipActive ? (
        <SurfaceCard
          tone="white"
          padding="md"
          className="space-y-2 border-[#D8D0BE] bg-[#FDFBF7]"
        >
          <div className="flex items-start gap-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#EFEADE] text-[#063D2E]">
              <AlertCircle className="size-5" />
            </span>
            <div className="space-y-1">
              <h2 className="font-serif text-base font-semibold text-[#1C2321]">
                Membership Inactive (6+ Months)
              </h2>
              <p className="text-xs leading-relaxed text-[#5B6662]">
                {ctx.inactivityReason ||
                  "Your membership became inactive after more than 6 calendar months without a qualifying transaction."}
              </p>
              <p className="text-xs leading-relaxed text-[#5B6662]">
                Online tier upgrades require an active membership. Please
                contact MANHAR Store Admin ({ctx.adminWhatsappNumber}) regarding
                membership reactivation.
              </p>
            </div>
          </div>
        </SurfaceCard>
      ) : ctx.availableUpgrades.length === 0 ? (
        <SurfaceCard
          tone="white"
          padding="md"
          className="space-y-2 border-[#D9AD52]/60 bg-[#FDFBF7]"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
              <Crown className="size-5" />
            </span>
            <div>
              <h2 className="font-serif text-base font-semibold text-[#1C2321]">
                Highest Membership Active
              </h2>
              <p className="text-xs text-[#5B6662]">
                You already hold our highest tier —{" "}
                <strong>Platinum Membership</strong> with 100% of the MANHAR
                discount and ₹700 annual birthday benefit.
              </p>
            </div>
          </div>
        </SurfaceCard>
      ) : (
        <section className="space-y-3">
          <div>
            <h2 className="font-serif text-base font-semibold text-[#1C2321]">
              Select an Upgrade Plan
            </h2>
            <p className="text-[11px] text-[#5B6662]">
              Upgrade via PhonePe / UPI QR and share your payment screenshot on
              WhatsApp for MANHAR Admin verification.
            </p>
          </div>

          {/* Available Higher Plans */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ctx.availableUpgrades.map((plan) => {
              const active = selectedPlan === plan.tierCode
              return (
                <button
                  key={plan.tierCode}
                  type="button"
                  onClick={() => {
                    setSelectedPlan(plan.tierCode)
                    setError(null)
                  }}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-2xl border p-3.5 text-left transition-all",
                    active
                      ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm"
                      : "border-[#E5DFCF] bg-white text-[#1C2321] hover:border-[#063D2E]/40"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-serif text-sm font-semibold">
                      {plan.tierCode === "platinum" ? (
                        <Crown className="size-4 text-[#D9AD52]" />
                      ) : (
                        <Sparkles className="size-4 text-[#D9AD52]" />
                      )}
                      Upgrade to {plan.displayName}
                    </span>
                    <span
                      className={cn(
                        "font-serif text-base font-bold tabular-nums",
                        active ? "text-[#D9AD52]" : "text-[#063D2E]"
                      )}
                    >
                      Pay ₹{plan.upgradePayableInr.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p
                    className={cn(
                      "text-[11px]",
                      active ? "text-[#F8F5EC]/80" : "text-[#5B6662]"
                    )}
                  >
                    New ₹{plan.membershipFeeInr.toLocaleString("en-IN")} − Paid ₹
                    {plan.existingFeePaidInr.toLocaleString("en-IN")} ·{" "}
                    {plan.discountSharePercent}% discount share ·{" "}
                    {plan.eightBadgeRewardTitle}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Active Pending Request / Post-"I Have Paid" WhatsApp Card */}
          {(justSubmitted || activePendingRequest) && (
            <SurfaceCard
              tone="white"
              padding="md"
              className="space-y-3 border-2 border-[#D9AD52]/70 bg-[#FDFBF7]"
            >
              {(() => {
                const pending = justSubmitted ?? activePendingRequest!
                return (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <StatusBadge tone="gold">
                          <Clock className="size-3" />
                          <span>Pending Admin Verification</span>
                        </StatusBadge>
                        <h3 className="mt-1.5 font-serif text-base font-semibold text-[#1C2321]">
                          Request {pending.requestCode}
                        </h3>
                        <p className="text-xs text-[#5B6662]">
                          {pending.currentTierLabel} →{" "}
                          <strong>{pending.requestedTierLabel}</strong> ·{" "}
                          {formatCurrencyInr(pending.amountInr)}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#D9AD52]/40 bg-white p-3 text-xs leading-relaxed text-[#1C2321]">
                      <strong>Important:</strong> WhatsApp cannot automatically
                      attach your screenshot. Tap the button below to open our
                      prefilled message, then{" "}
                      <strong>
                        manually attach your PhonePe payment screenshot
                      </strong>{" "}
                      and send it to MANHAR Admin. Your membership will be
                      upgraded once verified.
                    </div>

                    <a
                      href={pending.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        buttonVariants({ variant: "default", size: "lg" }),
                        "h-11 w-full rounded-xl bg-[#063D2E] text-xs font-semibold text-[#F8F5EC] hover:bg-[#022B20]"
                      )}
                    >
                      <MessageCircle className="size-4 text-[#D9AD52]" />
                      <span>Send Screenshot on WhatsApp to Admin</span>
                      <ExternalLink className="size-3.5 text-[#D9AD52]" />
                    </a>
                  </>
                )
              })()}
            </SurfaceCard>
          )}

          {/* Selected Plan Comparison + PhonePe QR Payment Card */}
          {targetPlanDetails && !activePendingRequest && (
            <SurfaceCard tone="white" padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[#EFEADE] pb-3">
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
                    Selected Upgrade
                  </p>
                  <h3 className="font-serif text-lg font-semibold text-[#1C2321]">
                    {ctx.currentTierLabel} → {targetPlanDetails.displayName}
                  </h3>
                </div>
                <div className="text-right">
                  <p className="font-serif text-xl font-bold text-[#063D2E] tabular-nums">
                    ₹{targetPlanDetails.upgradePayableInr.toLocaleString("en-IN")}
                  </p>
                  <p className="text-[10px] text-[#7A847F]">
                    Upgrade Difference Payable
                  </p>
                </div>
              </div>

              {/* Explicit Upgrade Fee Difference Breakdown */}
              <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#D9AD52]/55 bg-[#FDFBF7] px-3.5 text-xs">
                <div className="flex items-center justify-between py-2">
                  <span className="text-[#5B6662]">Current Membership</span>
                  <span className="font-semibold text-[#1C2321]">
                    {ctx.currentTierLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[#5B6662]">
                    Previously Paid Membership Amount
                  </span>
                  <span className="font-medium text-[#1C2321] tabular-nums">
                    ₹{targetPlanDetails.existingFeePaidInr.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[#5B6662]">
                    New Membership Fee ({targetPlanDetails.displayName})
                  </span>
                  <span className="font-medium text-[#1C2321] tabular-nums">
                    ₹{targetPlanDetails.membershipFeeInr.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-[#5B6662]">
                    Existing Payment Adjustment
                  </span>
                  <span className="font-semibold text-[#063D2E] tabular-nums">
                    -₹
                    {targetPlanDetails.existingPaymentAdjustmentInr.toLocaleString(
                      "en-IN"
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-bold text-[#1C2321]">
                    Final Upgrade Amount Payable
                  </span>
                  <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                    ₹{targetPlanDetails.upgradePayableInr.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Current vs New Benefits Comparison */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3">
                  <p className="text-[10px] font-semibold text-[#7A847F] uppercase">
                    Current ({ctx.currentTierLabel})
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-[#5B6662]">
                    <li>
                      • {currentPlanDetails?.discountSharePercent ?? 50}% of
                      MANHAR discount
                    </li>
                    <li>
                      •{" "}
                      {(currentPlanDetails?.birthdayBenefitInr ?? 0) > 0
                        ? `₹${currentPlanDetails?.birthdayBenefitInr} birthday benefit`
                        : "No birthday benefit"}
                    </li>
                    <li>
                      • {currentPlanDetails?.eightBadgeRewardTitle}
                    </li>
                  </ul>
                </div>

                <div className="rounded-xl border border-[#D9AD52]/60 bg-[#F3E8CE]/35 p-3">
                  <p className="text-[10px] font-semibold text-[#063D2E] uppercase">
                    New ({targetPlanDetails.displayName})
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[11px] font-medium text-[#1C2321]">
                    <li>
                      • {targetPlanDetails.discountSharePercent}% of MANHAR
                      Offer Discount
                    </li>
                    <li>
                      • ₹{targetPlanDetails.birthdayBenefitInr} annual birthday
                      benefit (
                      {targetPlanDetails.tierCode === "platinum"
                        ? "1-month window"
                        : "7-day window"}
                      )
                    </li>
                    <li>• {targetPlanDetails.eightBadgeRewardTitle}</li>
                  </ul>
                </div>
              </div>

              {/* PhonePe / UPI QR Code Display (Uses Exact Upgrade Difference Payable) */}
              <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4 text-center">
                <p className="text-xs font-semibold text-[#063D2E]">
                  Scan &amp; Pay ₹
                  {targetPlanDetails.upgradePayableInr.toLocaleString("en-IN")}{" "}
                  via PhonePe / UPI
                </p>

                {ctx.phonepeQrImageUrl ? (
                  <div className="mx-auto w-fit rounded-2xl border border-[#D9AD52]/60 bg-white p-3 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ctx.phonepeQrImageUrl}
                      alt="MANHAR Shopping Mall PhonePe UPI QR Code"
                      className="size-48 object-contain"
                    />
                  </div>
                ) : (
                  <div className="mx-auto flex size-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D8D0BE] bg-white p-4 text-[#7A847F]">
                    <QrCode className="size-10 text-[#063D2E]/40" />
                    <p className="text-[11px] leading-snug">
                      PhonePe QR not uploaded yet by Store Admin. Pay at counter
                      or contact {ctx.adminWhatsappNumber}.
                    </p>
                  </div>
                )}

                <ol className="space-y-1 text-left text-[11px] text-[#5B6662]">
                  <li>
                    1. Scan the QR code above using <strong>PhonePe</strong>,
                    Google Pay, Paytm, or any UPI app.
                  </li>
                  <li>
                    2. Pay exactly{" "}
                    <strong className="text-[#1C2321]">
                      ₹{targetPlanDetails.upgradePayableInr.toLocaleString("en-IN")}
                    </strong>{" "}
                    (upgrade difference) and take a screenshot of the payment receipt.
                  </li>
                  <li>
                    3. Tap <strong>&ldquo;I Have Paid&rdquo;</strong> below, then
                    send your screenshot on WhatsApp for Admin verification.
                  </li>
                </ol>
              </div>

              <Button
                type="button"
                size="lg"
                disabled={submitting}
                onClick={() => void handleConfirmPaid()}
                className="h-12 w-full rounded-xl text-sm font-semibold"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Recording Request…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-4 text-[#D9AD52]" />
                    <span>I Have Paid</span>
                  </>
                )}
              </Button>
            </SurfaceCard>
          )}
        </section>
      )}

      {/* Upgrade Request History */}
      <section className="space-y-2.5">
        <h2 className="font-serif text-base font-semibold text-[#1C2321]">
          Your Upgrade Requests
        </h2>
        {ctx.requests.length === 0 ? (
          <SurfaceCard tone="ivory" padding="sm">
            <p className="text-xs text-[#5B6662]">
              No membership upgrade payment requests submitted yet.
            </p>
          </SurfaceCard>
        ) : (
          <div className="space-y-2.5">
            {ctx.requests.map((req) => (
              <SurfaceCard key={req.id} padding="sm" className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#063D2E]">
                      {req.requestCode}
                    </p>
                    <div className="mt-1 inline-flex items-center gap-1.5 text-xs">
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
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-[#1C2321] tabular-nums">
                      {formatCurrencyInr(req.amountInr)}
                    </p>
                    <div className="mt-1">
                      {req.status === "pending" ? (
                        <StatusBadge tone="gold">
                          <Clock className="size-2.5" />
                          <span>Pending</span>
                        </StatusBadge>
                      ) : req.status === "approved" ? (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="size-2.5" />
                          <span>Approved</span>
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">
                          <XCircle className="size-2.5" />
                          <span>Rejected</span>
                        </StatusBadge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#EFEADE] pt-2 text-[11px] text-[#7A847F]">
                  <span>
                    {new Date(req.createdAt).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {req.status === "pending" ? (
                    <a
                      href={req.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#063D2E] hover:underline"
                    >
                      <MessageCircle className="size-3" />
                      <span>Open WhatsApp</span>
                    </a>
                  ) : req.reviewNote ? (
                    <span className="truncate font-medium text-[#5B6662]">
                      {req.reviewNote}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Award className="size-3 text-[#D9AD52]" />
                      <span>Verified</span>
                    </span>
                  )}
                </div>
              </SurfaceCard>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
