"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  CreditCard,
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
import { ROUTES } from "@/constants/routes"
import { formatCurrencyInr } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { notifyCustomerWalletRefresh } from "@/hooks/use-customer-wallet"
import { vastraToast } from "@/lib/toast"
import {
  type MemberPrivilegeCardData,
  type UpgradeUnlockEvaluation,
} from "@/lib/manhar-benefits"
import type { MembershipTierCode, MembershipTierLabel } from "@/types/membership"
import type { MembershipUpgradeRequestDto } from "@/types/upgrade"
import { cn } from "@/lib/utils"

interface AvailableUpgradeOption extends MemberPrivilegeCardData {
  existingFeePaidInr: number
  existingPaymentAdjustmentInr: number
  upgradePayableInr: number
  requiredBadges: number
  remainingBadges: number
  isEligible: boolean
  ineligibilityMessage: string | null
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
  activeQualifyingBadges: number
  badgesPerCard: number
  upgradeMinBadgesRequired: number
  remainingBadgesForUpgrade: number
  isUpgradeUnlocked: boolean
  upgradeEligibility?: UpgradeUnlockEvaluation
  allPrivileges: MemberPrivilegeCardData[]
  availableUpgrades: AvailableUpgradeOption[]
  requests: MembershipUpgradeRequestDto[]
}

interface PaymentThemeTokens {
  tier: MembershipTierCode
  isDark: boolean
  pageBg: string
  headingText: string
  mutedText: string
  accentText: string
  heroCard: string
  surfaceCard: string
  innerBox: string
  innerHighlightBox: string
  divider: string
  optionUnselected: string
  optionSelectedGold: string
  optionSelectedPlatinum: string
  ctaButton: string
  whatsappButton: string
  historyCard: string
  qrContainer: string
  qrPlaceholder: string
  strongText: string
  listText: string
  errorBanner: string
}

function getPaymentTheme(tier: MembershipTierCode): PaymentThemeTokens {
  if (tier === "gold") {
    return {
      tier: "gold",
      isDark: true,
      pageBg:
        "bg-gradient-to-b from-[#063D2E] via-[#043225] to-[#022B20] text-[#F8F5EC]",
      headingText: "text-[#F8F5EC]",
      mutedText: "text-[#F8F5EC]/75",
      accentText: "text-[#D9AD52]",
      heroCard:
        "border-[#D9AD52]/65 bg-gradient-to-br from-[#0B4F3C] via-[#063D2E] to-[#022B20] text-[#F8F5EC]",
      surfaceCard:
        "border-[#D9AD52]/45 bg-[#022B20]/85 text-[#F8F5EC] shadow-vastra-md",
      innerBox: "border-[#D9AD52]/30 bg-[#063D2E]/80 text-[#F8F5EC]",
      innerHighlightBox:
        "border-[#D9AD52]/65 bg-[#0A4A38]/90 text-[#F8F5EC]",
      divider: "border-[#F8F5EC]/15",
      optionUnselected:
        "border-[#F8F5EC]/22 bg-[#022B20]/55 text-[#F8F5EC] hover:border-[#D9AD52]/60",
      optionSelectedGold:
        "border-2 border-[#D9AD52] bg-[#0B4F3C] text-[#F8F5EC] shadow-vastra-md ring-2 ring-[#D9AD52]/30",
      optionSelectedPlatinum:
        "border-2 border-[#D9AD52] bg-[#4A1021] text-[#FCF6F7] shadow-vastra-md ring-2 ring-[#D9AD52]/30",
      ctaButton:
        "bg-[#D9AD52] text-[#022B20] hover:bg-[#E4BD68] shadow-vastra-sm",
      whatsappButton:
        "bg-[#D9AD52] text-[#022B20] hover:bg-[#E4BD68] font-semibold",
      historyCard:
        "border-[#D9AD52]/30 bg-[#022B20]/70 text-[#F8F5EC]",
      qrContainer:
        "border-[#D9AD52]/40 bg-[#063D2E]/75 text-[#F8F5EC]",
      qrPlaceholder:
        "border-[#D9AD52]/45 bg-[#022B20]/80 text-[#F8F5EC]/75",
      strongText: "text-[#F8F5EC]",
      listText: "text-[#F8F5EC]/85",
      errorBanner:
        "border-[#FCA5A5]/45 bg-[#450A0A]/80 text-[#FEE2E2]",
    }
  }

  if (tier === "platinum") {
    return {
      tier: "platinum",
      isDark: true,
      pageBg:
        "bg-gradient-to-b from-[#521326] via-[#3C0C1B] to-[#24060F] text-[#FCF6F7]",
      headingText: "text-[#FCF6F7]",
      mutedText: "text-[#FCF6F7]/75",
      accentText: "text-[#D9AD52]",
      heroCard:
        "border-[#D9AD52]/60 bg-gradient-to-br from-[#63182F] via-[#481022] to-[#2A0812] text-[#FCF6F7]",
      surfaceCard:
        "border-[#D9AD52]/45 bg-[#24060F]/88 text-[#FCF6F7] shadow-vastra-md",
      innerBox: "border-[#D9AD52]/30 bg-[#3B0C1B]/80 text-[#FCF6F7]",
      innerHighlightBox:
        "border-[#D9AD52]/65 bg-[#541427]/90 text-[#FCF6F7]",
      divider: "border-[#FCF6F7]/15",
      optionUnselected:
        "border-[#FCF6F7]/22 bg-[#24060F]/55 text-[#FCF6F7] hover:border-[#D9AD52]/60",
      optionSelectedGold:
        "border-2 border-[#D9AD52] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-md ring-2 ring-[#D9AD52]/30",
      optionSelectedPlatinum:
        "border-2 border-[#D9AD52] bg-[#63182F] text-[#FCF6F7] shadow-vastra-md ring-2 ring-[#D9AD52]/30",
      ctaButton:
        "bg-[#D9AD52] text-[#24060F] hover:bg-[#E4BD68] shadow-vastra-sm",
      whatsappButton:
        "bg-[#D9AD52] text-[#24060F] hover:bg-[#E4BD68] font-semibold",
      historyCard:
        "border-[#D9AD52]/30 bg-[#24060F]/72 text-[#FCF6F7]",
      qrContainer:
        "border-[#D9AD52]/40 bg-[#3B0C1B]/75 text-[#FCF6F7]",
      qrPlaceholder:
        "border-[#D9AD52]/45 bg-[#24060F]/80 text-[#FCF6F7]/75",
      strongText: "text-[#FCF6F7]",
      listText: "text-[#FCF6F7]/85",
      errorBanner:
        "border-[#FCA5A5]/50 bg-[#450A0A]/85 text-[#FEE2E2]",
    }
  }

  // Silver: Premium Metallic Silver / Brushed Steel appearance
  return {
    tier: "silver",
    isDark: false,
    pageBg:
      "bg-gradient-to-b from-[#F4F6F8] via-[#E8ECF0] to-[#D9DFE6] text-[#1A2024]",
    headingText: "text-[#1A2024]",
    mutedText: "text-[#434E57]",
    accentText: "text-[#253038]",
    heroCard:
      "border-[#96A0AB] bg-gradient-to-br from-[#F8FAFC] via-[#DCE1E7] to-[#B7C0CA] text-[#1A2024]",
    surfaceCard:
      "border-[#B5BFC9] bg-white/95 text-[#1A2024] shadow-vastra-sm",
    innerBox: "border-[#CBD3DC] bg-[#F4F6F8] text-[#1A2024]",
    innerHighlightBox:
      "border-[#8E99A4] bg-[#E5EAF0]/75 text-[#1A2024]",
    divider: "border-[#D8E0E8]",
    optionUnselected:
      "border-[#B5BFC9] bg-white text-[#1A2024] hover:border-[#253038]/60",
    optionSelectedGold:
      "border-2 border-[#063D2E] bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm",
    optionSelectedPlatinum:
      "border-2 border-[#561428] bg-[#4A1021] text-[#FCF6F7] shadow-vastra-sm",
    ctaButton:
      "bg-[#253038] text-[#F1F5F8] hover:bg-[#1A2024] shadow-vastra-sm",
    whatsappButton:
      "bg-[#253038] text-[#F1F5F8] hover:bg-[#1A2024] font-semibold",
    historyCard:
      "border-[#B5BFC9] bg-white/95 text-[#1A2024]",
    qrContainer:
      "border-[#CBD3DC] bg-[#F4F6F8] text-[#1A2024]",
    qrPlaceholder:
      "border-[#96A0AB] bg-white text-[#434E57]",
    strongText: "text-[#1A2024]",
    listText: "text-[#434E57]",
    errorBanner:
      "border-destructive/25 bg-destructive/5 text-destructive",
  }
}

export default function CustomerPaymentPage() {
  const { business } = useCustomerAuth()
  const [ctx, setCtx] = React.useState<UpgradeContextPayload | null>(null)
  const [selectedPlan, setSelectedPlan] = React.useState<
    MembershipTierCode | null
  >(null)
  const [loading, setLoading] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [proceedError, setProceedError] = React.useState<string | null>(null)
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
    let inFlight = false
    let lastSyncAt = 0
    const requestedPlanParam =
      typeof window !== "undefined"
        ? (
            new URLSearchParams(window.location.search).get("plan") || ""
          ).toLowerCase()
        : ""

    const syncContext = (isInitial: boolean, force = false) => {
      if (cancelled || inFlight) return
      const now = Date.now()
      if (!force && !isInitial && now - lastSyncAt < 1_500) return
      inFlight = true
      lastSyncAt = now
      loadUpgradeContext()
        .then(({ data, err }) => {
          if (cancelled) return
          if (err) {
            if (isInitial) setError(err)
          } else if (data) {
            setCtx(data)
            if (isInitial) {
              const matchingParam = data.availableUpgrades.find(
                (u) => u.tierCode === requestedPlanParam
              )
              // Only pre-select when explicitly navigated with ?plan=gold or ?plan=platinum
              // AND the requested tier is actually unlocked/available from the server.
              setSelectedPlan(matchingParam ? matchingParam.tierCode : null)
            } else {
              // Keep selectedPlan valid if badge progress changed (e.g., expiry or tier change)
              setSelectedPlan((prev) =>
                prev && data.availableUpgrades.some((u) => u.tierCode === prev)
                  ? prev
                  : null
              )
            }
          }
          if (isInitial) setLoading(false)
        })
        .finally(() => {
          inFlight = false
        })
    }

    syncContext(true, true)

    const onForceRefresh = () => syncContext(false, true)
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncContext(false, false)
    }
    const onFocus = () => syncContext(false, false)
    const onSwMessage = (event: MessageEvent) => {
      const msgType = (event.data as { type?: string } | null)?.type
      if (
        msgType === "MANHAR_PUSH_RECEIVED" ||
        msgType === "MANHAR_NOTIFICATIONS_REFRESH"
      ) {
        syncContext(false, true)
      }
    }

    window.addEventListener("vastra:api-wallet-refresh", onForceRefresh)
    window.addEventListener("vastra:api-customer-notifs-refresh", onForceRefresh)
    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("focus", onFocus)
    const swContainer =
      typeof navigator !== "undefined" && "serviceWorker" in navigator
        ? navigator.serviceWorker
        : null
    swContainer?.addEventListener("message", onSwMessage)

    return () => {
      cancelled = true
      window.removeEventListener("vastra:api-wallet-refresh", onForceRefresh)
      window.removeEventListener(
        "vastra:api-customer-notifs-refresh",
        onForceRefresh
      )
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("focus", onFocus)
      swContainer?.removeEventListener("message", onSwMessage)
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
        const refreshed = await loadUpgradeContext()
        if (refreshed.data) setCtx(refreshed.data)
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

  const handleProceedToPayment = async () => {
    if (!selectedPlan || submitting) return
    setSubmitting(true)
    setError(null)
    setProceedError(null)
    try {
      // Revalidate authoritative server-side eligibility before allowing payment
      const refreshed = await loadUpgradeContext()
      if (refreshed.err || !refreshed.data) {
        const msg = refreshed.err || "Unable to verify badge eligibility."
        setError(msg)
        vastraToast.error("Verification failed", msg)
        return
      }
      setCtx(refreshed.data)
      const latestPlan = refreshed.data.availableUpgrades.find(
        (u) => u.tierCode === selectedPlan
      )
      if (!latestPlan?.isEligible) {
        const msg =
          latestPlan?.ineligibilityMessage ??
          `You need to complete ${latestPlan?.requiredBadges ?? 5} badges to upgrade to ${latestPlan?.displayName ?? "this tier"}.`
        setProceedError(msg)
        vastraToast.error("Upgrade eligibility not met", msg)
        return
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-xs text-[#5B6662]">
        <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
        <span>Loading {business.displayName} payment options…</span>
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
    (p) => uTierMatches(p.tierCode, selectedPlan)
  )
  const activePendingRequest = ctx.requests.find((r) => r.status === "pending")
  const activeQualifyingBadges = ctx.activeQualifyingBadges ?? 0
  const selectedPlanEligible = targetPlanDetails?.isEligible ?? false
  const selectedPlanIneligibleMessage =
    targetPlanDetails && !targetPlanDetails.isEligible
      ? targetPlanDetails.ineligibilityMessage ??
        `You need to complete ${targetPlanDetails.requiredBadges} badges to upgrade to ${targetPlanDetails.displayName}.`
      : null

  // Active Payment Page Theme:
  // - If customer selects Upgrade to Gold -> Gold deep forest green theme
  // - If customer selects Upgrade to Platinum -> Platinum premium maroon theme
  // - If no upgrade is selected -> customer's current membership theme (or Silver cream when inactive)
  const activeThemeTier: MembershipTierCode = !ctx.isMembershipActive
    ? "silver"
    : selectedPlan ?? activePendingRequest?.requestedTier ?? ctx.currentTier
  const theme = getPaymentTheme(activeThemeTier)

  return (
    <div
      data-payment-theme={activeThemeTier}
      className={cn(
        "-mx-4 -mt-4 -mb-[calc(5.75rem+env(safe-area-inset-bottom))] min-h-[calc(100dvh-3.75rem)] space-y-5 px-4 pt-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] transition-colors duration-300 md:-mb-6 md:min-h-[692px] md:pb-8",
        theme.pageBg
      )}
    >
      {/* Current Plan Summary */}
      <div
        data-membership-tier={ctx.currentTier}
        className={cn(
          "space-y-2 rounded-2xl border p-4 shadow-vastra-sm transition-colors duration-300",
          theme.heroCard
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p
              className={cn(
                "text-[10px] font-semibold tracking-[0.18em] uppercase",
                theme.accentText
              )}
            >
              {business.displayName} · Current Membership
            </p>
            <h1 className="mt-0.5 font-serif text-xl font-semibold">
              {ctx.currentTierLabel} Membership
            </h1>
          </div>
          <span className={cn("font-mono text-xs font-semibold", theme.accentText)}>
            {ctx.membershipCode}
          </span>
        </div>
        {currentPlanDetails && (
          <p className={cn("text-xs", theme.mutedText)}>
            {currentPlanDetails.discountSharePercent}% of {business.name} Discount ·{" "}
            {currentPlanDetails.birthdayBenefitInr > 0
              ? `₹${currentPlanDetails.birthdayBenefitInr} Birthday Benefit`
              : "No Birthday Benefit"}
          </p>
        )}
      </div>

      {error && (
        <div
          className={cn(
            "flex items-start gap-2 rounded-xl border p-3 text-xs",
            theme.errorBanner
          )}
        >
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
                contact {business.name} Store Admin ({ctx.adminWhatsappNumber}) regarding
                membership reactivation.
              </p>
            </div>
          </div>
        </SurfaceCard>
      ) : ctx.currentTier === "platinum" ? (
        <div
          className={cn(
            "space-y-2 rounded-2xl border p-4 transition-colors duration-300",
            theme.surfaceCard
          )}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#D9AD52]/50 bg-[#3B0C1B] text-[#D9AD52]">
              <Crown className="size-5" />
            </span>
            <div>
              <h2
                className={cn(
                  "font-serif text-base font-semibold",
                  theme.headingText
                )}
              >
                Highest Membership Active
              </h2>
              <p className={cn("text-xs", theme.mutedText)}>
                You already hold our highest tier —{" "}
                <strong className={theme.strongText}>Platinum Membership</strong>{" "}
                with 100% of the {business.name} Discount and ₹700 annual birthday
                benefit.
              </p>
            </div>
          </div>
        </div>
      ) : ctx.availableUpgrades.length === 0 ? (
        <div
          className={cn(
            "space-y-2 rounded-2xl border p-4 transition-colors duration-300",
            theme.surfaceCard
          )}
        >
          <p className={cn("text-xs", theme.mutedText)}>
            No upgrade options are currently available for your membership.
          </p>
        </div>
      ) : (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2
                className={cn(
                  "font-serif text-base font-semibold",
                  theme.headingText
                )}
              >
                Select an Upgrade Plan
              </h2>
              <p className={cn("text-[11px]", theme.mutedText)}>
                Upgrade via PhonePe / UPI QR and share your payment screenshot
                on WhatsApp for {business.name} Admin verification.
              </p>
            </div>
            {selectedPlan && !activePendingRequest && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPlan(null)
                  setError(null)
                  setProceedError(null)
                }}
                className={cn(
                  "shrink-0 cursor-pointer text-[11px] font-semibold underline-offset-4 hover:underline",
                  theme.accentText
                )}
              >
                Reset
              </button>
            )}
          </div>

          {/* Available Higher Plans */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ctx.availableUpgrades.map((plan) => {
              const active = selectedPlan === plan.tierCode
              return (
                <button
                  key={plan.tierCode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedPlan((prev) =>
                      prev === plan.tierCode ? null : plan.tierCode
                    )
                    setError(null)
                    setProceedError(null)
                  }}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-2xl border p-3.5 text-left transition-all duration-200",
                    active
                      ? plan.tierCode === "platinum"
                        ? theme.optionSelectedPlatinum
                        : theme.optionSelectedGold
                      : theme.optionUnselected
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
                        active || theme.isDark
                          ? "text-[#D9AD52]"
                          : "text-[#063D2E]"
                      )}
                    >
                      Pay {formatCurrencyInr(plan.upgradePayableInr)}
                    </span>
                  </div>
                  <p
                    className={cn(
                      "text-[11px]",
                      active
                        ? "text-[#F8F5EC]/85"
                        : theme.isDark
                          ? "text-[#F8F5EC]/75"
                          : "text-[#5B6662]"
                    )}
                  >
                    New {formatCurrencyInr(plan.membershipFeeInr)} − Paid{" "}
                    {formatCurrencyInr(plan.existingFeePaidInr)} ·{" "}
                    {plan.discountSharePercent}% discount share ·{" "}
                    {plan.eightBadgeRewardTitle}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Prompt when no upgrade option is currently selected */}
          {!targetPlanDetails && !activePendingRequest && (
            <div
              className={cn(
                "rounded-2xl border border-dashed p-4 text-center text-xs transition-colors duration-300",
                theme.surfaceCard
              )}
            >
              <p className={cn("font-semibold", theme.headingText)}>
                Choose an upgrade tier above to view payment details
              </p>
              <p className={cn("mt-1 text-[11px]", theme.mutedText)}>
                Select{" "}
                {ctx.availableUpgrades
                  .map((p) => `Upgrade to ${p.displayName}`)
                  .join(" or ")}{" "}
                to preview your upgrade fee adjustment and PhonePe UPI QR code.
              </p>
            </div>
          )}

          {/* Active Pending Request / Post-"I Have Paid" WhatsApp Card */}
          {(justSubmitted || activePendingRequest) && (
            <div
              className={cn(
                "space-y-3 rounded-2xl border-2 border-[#D9AD52]/75 p-4 transition-colors duration-300",
                theme.surfaceCard
              )}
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
                        <h3
                          className={cn(
                            "mt-1.5 font-serif text-base font-semibold",
                            theme.headingText
                          )}
                        >
                          Request {pending.requestCode}
                        </h3>
                        <p className={cn("text-xs", theme.mutedText)}>
                          {pending.currentTierLabel} →{" "}
                          <strong className={theme.strongText}>
                            {pending.requestedTierLabel}
                          </strong>{" "}
                          · {formatCurrencyInr(pending.amountInr)}
                        </p>
                      </div>
                    </div>

                    <div
                      className={cn(
                        "rounded-xl border p-3 text-xs leading-relaxed",
                        theme.innerBox
                      )}
                    >
                      <strong>Important:</strong> WhatsApp cannot automatically
                      attach your screenshot. Tap the button below to open our
                      prefilled message, then{" "}
                      <strong>
                        manually attach your PhonePe payment screenshot
                      </strong>{" "}
                      and send it to {business.name} Admin. Your membership will be
                      upgraded once verified.
                    </div>

                    <a
                      href={pending.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        buttonVariants({ variant: "default", size: "lg" }),
                        "h-11 w-full rounded-xl text-xs",
                        theme.whatsappButton
                      )}
                    >
                      <MessageCircle className="size-4" />
                      <span>Send Screenshot on WhatsApp to Admin</span>
                      <ExternalLink className="size-3.5" />
                    </a>
                  </>
                )
              })()}
            </div>
          )}

          {/* Selected Plan Comparison + PhonePe QR Payment Card */}
          {targetPlanDetails && !activePendingRequest && (
            <div
              data-selected-upgrade={targetPlanDetails.tierCode}
              className={cn(
                "space-y-4 rounded-2xl border p-4 transition-colors duration-300",
                theme.surfaceCard
              )}
            >
              <div
                className={cn(
                  "flex items-center justify-between gap-2 border-b pb-3",
                  theme.divider
                )}
              >
                <div>
                  <p
                    className={cn(
                      "text-[10px] font-semibold tracking-wider uppercase",
                      theme.accentText
                    )}
                  >
                    Selected Upgrade
                  </p>
                  <h3
                    className={cn(
                      "font-serif text-lg font-semibold",
                      theme.headingText
                    )}
                  >
                    {ctx.currentTierLabel} → {targetPlanDetails.displayName}
                  </h3>
                </div>
                <div className="text-right">
                  <p
                    className={cn(
                      "font-serif text-xl font-bold tabular-nums",
                      theme.accentText
                    )}
                  >
                    {formatCurrencyInr(targetPlanDetails.upgradePayableInr)}
                  </p>
                  <p className={cn("text-[10px]", theme.mutedText)}>
                    Upgrade Difference Payable
                  </p>
                </div>
              </div>

              {/* Explicit Upgrade Fee Difference Breakdown */}
              <div
                className={cn(
                  "divide-y rounded-xl border px-3.5 text-xs",
                  theme.innerBox,
                  theme.isDark ? "divide-white/12" : "divide-[#EFEADE]"
                )}
              >
                <div className="flex items-center justify-between py-2">
                  <span className={theme.mutedText}>Current Membership</span>
                  <span className={cn("font-semibold", theme.strongText)}>
                    {ctx.currentTierLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className={theme.mutedText}>
                    Previously Paid Membership Amount
                  </span>
                  <span
                    className={cn("font-medium tabular-nums", theme.strongText)}
                  >
                    {formatCurrencyInr(targetPlanDetails.existingFeePaidInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className={theme.mutedText}>
                    New Membership Fee ({targetPlanDetails.displayName})
                  </span>
                  <span
                    className={cn("font-medium tabular-nums", theme.strongText)}
                  >
                    {formatCurrencyInr(targetPlanDetails.membershipFeeInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className={theme.mutedText}>
                    Existing Payment Adjustment
                  </span>
                  <span
                    className={cn("font-semibold tabular-nums", theme.accentText)}
                  >
                    -{formatCurrencyInr(targetPlanDetails.existingPaymentAdjustmentInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 text-sm">
                  <span className={cn("font-bold", theme.headingText)}>
                    Final Upgrade Amount Payable
                  </span>
                  <span
                    className={cn(
                      "font-serif text-lg font-bold tabular-nums",
                      theme.accentText
                    )}
                  >
                    {formatCurrencyInr(targetPlanDetails.upgradePayableInr)}
                  </span>
                </div>
              </div>

              {/* Current vs New Benefits Comparison */}
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className={cn("rounded-xl border p-3", theme.innerBox)}>
                  <p
                    className={cn(
                      "text-[10px] font-semibold uppercase",
                      theme.mutedText
                    )}
                  >
                    Current ({ctx.currentTierLabel})
                  </p>
                  <ul className={cn("mt-1.5 space-y-1 text-[11px]", theme.listText)}>
                    <li>
                      • {currentPlanDetails?.discountSharePercent ?? 50}% of{" "}
                      {business.name} Discount
                    </li>
                    <li>
                      •{" "}
                      {(currentPlanDetails?.birthdayBenefitInr ?? 0) > 0
                        ? `₹${currentPlanDetails?.birthdayBenefitInr} birthday benefit`
                        : "No birthday benefit"}
                    </li>
                    <li>• {currentPlanDetails?.eightBadgeRewardTitle}</li>
                  </ul>
                </div>

                <div
                  className={cn(
                    "rounded-xl border p-3",
                    theme.innerHighlightBox
                  )}
                >
                  <p
                    className={cn(
                      "text-[10px] font-semibold uppercase",
                      theme.accentText
                    )}
                  >
                    New ({targetPlanDetails.displayName})
                  </p>
                  <ul
                    className={cn(
                      "mt-1.5 space-y-1 text-[11px] font-medium",
                      theme.strongText
                    )}
                  >
                    <li>
                      • {targetPlanDetails.discountSharePercent}% of{" "}
                      {business.name} Discount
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

              {/* PhonePe / UPI QR Code Display (Only shown when eligible) vs Eligibility Enforcement */}
              {selectedPlanEligible ? (
                <>
                  <div
                    className={cn(
                      "space-y-3 rounded-2xl border p-4 text-center transition-colors duration-300",
                      theme.qrContainer
                    )}
                  >
                    <p className={cn("text-xs font-semibold", theme.accentText)}>
                      Scan &amp; Pay{" "}
                      {formatCurrencyInr(targetPlanDetails.upgradePayableInr)}{" "}
                      via PhonePe / UPI
                    </p>

                    {ctx.phonepeQrImageUrl ? (
                      <div className="mx-auto w-fit rounded-2xl border-2 border-[#D9AD52] bg-white p-3 shadow-xs">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ctx.phonepeQrImageUrl}
                          alt={`${business.displayName} PhonePe UPI QR Code`}
                          className="size-48 object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "mx-auto flex size-44 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-4",
                          theme.qrPlaceholder
                        )}
                      >
                        <QrCode className="size-10 text-[#D9AD52]/70" />
                        <p className="text-[11px] leading-snug">
                          PhonePe QR not uploaded yet by Store Admin. Pay at
                          counter or contact {ctx.adminWhatsappNumber}.
                        </p>
                      </div>
                    )}

                    <ol
                      className={cn(
                        "space-y-1 text-left text-[11px]",
                        theme.listText
                      )}
                    >
                      <li>
                        1. Scan the QR code above using{" "}
                        <strong className={theme.strongText}>PhonePe</strong>,
                        Google Pay, Paytm, or any UPI app.
                      </li>
                      <li>
                        2. Pay exactly{" "}
                        <strong className={theme.accentText}>
                          ₹
                          {targetPlanDetails.upgradePayableInr.toLocaleString(
                            "en-IN"
                          )}
                        </strong>{" "}
                        (upgrade difference) and take a screenshot of the
                        payment receipt.
                      </li>
                      <li>
                        3. Tap{" "}
                        <strong className={theme.strongText}>
                          &ldquo;I Have Paid&rdquo;
                        </strong>{" "}
                        below, then send your screenshot on WhatsApp for Admin
                        verification.
                      </li>
                    </ol>
                  </div>

                  <Button
                    type="button"
                    size="lg"
                    disabled={submitting}
                    onClick={() => void handleConfirmPaid()}
                    className={cn(
                      "h-12 w-full rounded-xl text-sm font-semibold",
                      theme.ctaButton
                    )}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>Recording Request…</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="size-4" />
                        <span>I Have Paid</span>
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <div
                  data-upgrade-ineligible={targetPlanDetails.tierCode}
                  role="alert"
                  className={cn(
                    "space-y-3 rounded-2xl border p-4 transition-colors duration-300",
                    theme.qrContainer
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#D9AD52]/50 bg-[#D9AD52]/15 text-[#D9AD52]">
                      <Award className="size-4.5" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className={cn(
                          "text-sm font-semibold",
                          theme.headingText
                        )}
                      >
                        {proceedError || selectedPlanIneligibleMessage}
                      </p>
                      <p className={cn("text-[11px]", theme.mutedText)}>
                        Active qualifying regular badges:{" "}
                        <strong className={theme.accentText}>
                          {activeQualifyingBadges} /{" "}
                          {targetPlanDetails.requiredBadges}
                        </strong>{" "}
                        (expired badges, exchange purchases, and 9th reward
                        redemptions do not count).
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-black/15">
                      <div
                        className="h-full rounded-full bg-[#D9AD52] transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (activeQualifyingBadges /
                                Math.max(
                                  1,
                                  targetPlanDetails.requiredBadges
                                )) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      size="lg"
                      disabled={submitting}
                      onClick={() => void handleProceedToPayment()}
                      className={cn(
                        "h-11 w-full rounded-xl text-xs font-semibold",
                        theme.ctaButton
                      )}
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          <span>Checking Eligibility…</span>
                        </>
                      ) : (
                        <>
                          <ArrowRight className="size-4" />
                          <span>Proceed to Payment</span>
                        </>
                      )}
                    </Button>
                    <Link
                      href={ROUTES.customer.card}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "lg" }),
                        "h-11 w-full rounded-xl border-[#D9AD52]/50 bg-transparent text-xs font-semibold",
                        theme.headingText,
                        theme.isDark
                          ? "hover:bg-white/10"
                          : "hover:bg-[#EFEADE]"
                      )}
                    >
                      <CreditCard className="size-4 text-[#D9AD52]" />
                      <span>View Loyalty Card</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Upgrade Request History */}
      <section className="space-y-2.5">
        <h2
          className={cn(
            "font-serif text-base font-semibold",
            theme.headingText
          )}
        >
          Your Upgrade Requests
        </h2>
        {ctx.requests.length === 0 ? (
          <div
            className={cn(
              "rounded-2xl border p-3.5 text-xs transition-colors duration-300",
              theme.historyCard
            )}
          >
            <p className={theme.mutedText}>
              No membership upgrade payment requests submitted yet.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {ctx.requests.map((req) => (
              <div
                key={req.id}
                className={cn(
                  "space-y-2 rounded-2xl border p-3.5 transition-colors duration-300",
                  theme.historyCard
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p
                      className={cn(
                        "font-mono text-xs font-semibold",
                        theme.accentText
                      )}
                    >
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
                      <ArrowRight className={cn("size-3", theme.mutedText)} />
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
                    <p
                      className={cn(
                        "text-xs font-bold tabular-nums",
                        theme.strongText
                      )}
                    >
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

                <div
                  className={cn(
                    "flex items-center justify-between border-t pt-2 text-[11px]",
                    theme.divider,
                    theme.mutedText
                  )}
                >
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
                      className={cn(
                        "inline-flex items-center gap-1 font-semibold hover:underline",
                        theme.accentText
                      )}
                    >
                      <MessageCircle className="size-3" />
                      <span>Open WhatsApp</span>
                    </a>
                  ) : req.reviewNote ? (
                    <span className={cn("truncate font-medium", theme.listText)}>
                      {req.reviewNote}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Award className="size-3 text-[#D9AD52]" />
                      <span>Verified</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function uTierMatches(
  a: MembershipTierCode,
  b: MembershipTierCode | null
): boolean {
  return b !== null && a === b
}
