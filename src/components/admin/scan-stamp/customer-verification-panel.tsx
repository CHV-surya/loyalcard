"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Award,
  Cake,
  Check,
  CheckCircle2,
  ExternalLink,
  Gift,
  IndianRupee,
  Phone,
  ReceiptText,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { VASTRA_STAMP_RULES } from "@/constants/loyalty-rules"
import { ROUTES } from "@/constants/routes"
import { formatCurrencyInr, formatIsoDate, getCustomerInitials } from "@/lib/customer-utils"
import {
  calculateManharDiscount,
  roundCurrencyInr,
  type BirthdayBenefitEligibility,
} from "@/lib/manhar-benefits"
import {
  calculateRewardRedemption,
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  isQualifyingPurchase,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type {
  ConfirmBillResult,
  EligibleVoucherSummary,
} from "@/types/billing"
import type { Customer } from "@/types/customer"
import { cn } from "@/lib/utils"

type ConfirmedBillSuccess = Extract<ConfirmBillResult, { ok: true }>

interface CustomerVerificationPanelProps {
  customer: Customer | null
  eligibleVouchers: EligibleVoucherSummary[]
  manharDiscountPercent?: number
  birthdayBenefit?: BirthdayBenefitEligibility
  verificationSource: "qr" | "manual" | null
  staffName: string
  staffRole: "admin" | "staff"
  lastBillResult: ConfirmedBillSuccess | null
  billError: string | null
  onConfirmBill: (params: {
    originalAmountInr: number
    itemDescription?: string
    applyVoucherCode?: string
    applyBirthdayBenefit?: boolean
    idempotencyKey: string
  }) => Promise<ConfirmBillResult>
  onResetForNewBill: () => void
  onClearCustomer: () => void
}

function createIdempotencyKey(customerId: string): string {
  return `bill-${customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function formatVoucherBenefit(v: EligibleVoucherSummary): string {
  if (v.rewardType === "percentage_discount" && v.rewardPercent) {
    return `${v.rewardPercent}% discount on this bill`
  }
  if (v.rewardType === "free_purchase_cap" && v.rewardMaxValueInr) {
    return `Free purchase up to ₹${v.rewardMaxValueInr.toLocaleString("en-IN")}`
  }
  return "Complimentary reward benefit"
}

export function CustomerVerificationPanel({
  customer,
  eligibleVouchers,
  manharDiscountPercent = 10,
  birthdayBenefit,
  verificationSource,
  staffName,
  staffRole,
  lastBillResult,
  billError,
  onConfirmBill,
  onResetForNewBill,
  onClearCustomer,
}: CustomerVerificationPanelProps) {
  const [purchaseAmount, setPurchaseAmount] = React.useState("")
  const [itemDescription, setItemDescription] = React.useState("")
  const [selectedVoucherCode, setSelectedVoucherCode] = React.useState<
    string | null
  >(null)
  const [applyBirthdayBenefit, setApplyBirthdayBenefit] = React.useState(false)
  const [amountError, setAmountError] = React.useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)

  // Stable idempotency key per draft bill attempt to prevent accidental duplicate submission
  const idempotencyKeyRef = React.useRef<string>("")

  if (!customer) {
    return (
      <SurfaceCard
        tone="white"
        padding="md"
        className="flex h-full flex-col justify-center"
      >
        <EmptyState
          icon={<ScanLine className="size-6" />}
          badge="Step 1 · Identify Patron"
          title="Waiting for Customer Scan"
          description="Scan a patron's MANHAR QR pass using the camera or enter their Membership ID to start counter billing with automatic badge and reward calculation."
        />
      </SurfaceCard>
    )
  }

  const tierConfig =
    customer.membershipTier ??
    DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(customer.tier)]
  const tierStyle = getTierBadgeStyle(tierConfig.tierCode)
  const threshold =
    customer.stampsPerCard ||
    tierConfig.badgesRequired ||
    VASTRA_STAMP_RULES.defaultStampsThreshold
  const collected = Math.min(threshold, customer.currentStamps)
  const remaining = Math.max(0, threshold - collected)
  const progressPct = Math.round((collected / threshold) * 100)
  const isCardFull = collected >= threshold
  const minQualifyingPurchase = tierConfig.minQualifyingPurchaseInr

  const parsedAmount =
    purchaseAmount.trim() === ""
      ? undefined
      : Number.parseFloat(purchaseAmount.trim())
  const hasValidAmount =
    typeof parsedAmount === "number" &&
    !Number.isNaN(parsedAmount) &&
    parsedAmount > 0

  const selectedVoucher =
    selectedVoucherCode !== null
      ? eligibleVouchers.find((v) => v.voucherCode === selectedVoucherCode) ??
        null
      : null

  const effectiveBirthdayToggle =
    Boolean(birthdayBenefit?.isEligibleNow) &&
    applyBirthdayBenefit &&
    !selectedVoucher

  const manharDiscountPreview = hasValidAmount
    ? calculateManharDiscount({
        originalAmountInr: parsedAmount,
        manharDiscountPercent,
        tier: tierConfig.tierCode,
      })
    : null

  const billPreview = hasValidAmount
    ? selectedVoucher
      ? (() => {
          const vCalc = calculateRewardRedemption({
            originalPurchaseAmountInr: parsedAmount,
            rewardType: selectedVoucher.rewardType,
            rewardPercent: selectedVoucher.rewardPercent ?? null,
            rewardMaxValueInr: selectedVoucher.rewardMaxValueInr ?? null,
          })
          return {
            originalPurchaseAmountInr: vCalc.originalPurchaseAmountInr,
            manharMemberDiscountInr: 0,
            birthdayBenefitAmountInr: 0,
            voucherDiscountAmountInr: vCalc.discountOrRewardValueInr,
            discountOrRewardValueInr: vCalc.discountOrRewardValueInr,
            finalPayableAmountInr: vCalc.finalPayableAmountInr,
          }
        })()
      : (() => {
          const orig = roundCurrencyInr(parsedAmount)
          const manharDisc = manharDiscountPreview?.customerDiscountInr ?? 0
          const afterManhar = roundCurrencyInr(Math.max(0, orig - manharDisc))
          const bdayDisc = effectiveBirthdayToggle
            ? roundCurrencyInr(
                Math.min(afterManhar, birthdayBenefit?.benefitCapInr ?? 0)
              )
            : 0
          const totalDisc = roundCurrencyInr(Math.min(orig, manharDisc + bdayDisc))
          return {
            originalPurchaseAmountInr: orig,
            manharMemberDiscountInr: manharDisc,
            birthdayBenefitAmountInr: bdayDisc,
            voucherDiscountAmountInr: 0,
            discountOrRewardValueInr: totalDisc,
            finalPayableAmountInr: roundCurrencyInr(Math.max(0, orig - totalDisc)),
          }
        })()
    : null

  const qualifiesForBadge =
    !selectedVoucher &&
    hasValidAmount &&
    isQualifyingPurchase(parsedAmount, minQualifyingPurchase)
  const willEarnBadge = qualifiesForBadge && !isCardFull
  const willCompleteCard = willEarnBadge && collected + 1 >= threshold

  const handleOpenConfirm = () => {
    if (!hasValidAmount || !parsedAmount) {
      setAmountError("Enter a valid purchase amount greater than ₹0.")
      return
    }
    setAmountError(null)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey(customer.id)
    }
    setConfirmOpen(true)
  }

  const handleSubmitBill = async () => {
    if (!hasValidAmount || !parsedAmount || submitting) return
    setSubmitting(true)
    const key =
      idempotencyKeyRef.current || createIdempotencyKey(customer.id)
    idempotencyKeyRef.current = key

    try {
      const result = await onConfirmBill({
        originalAmountInr: parsedAmount,
        itemDescription: itemDescription.trim() || undefined,
        applyVoucherCode: selectedVoucher?.voucherCode,
        applyBirthdayBenefit: effectiveBirthdayToggle || undefined,
        idempotencyKey: key,
      })
      setConfirmOpen(false)
      if (result.ok) {
        setPurchaseAmount("")
        setItemDescription("")
        setSelectedVoucherCode(null)
        setApplyBirthdayBenefit(false)
        idempotencyKeyRef.current = ""
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleStartAnotherBill = () => {
    idempotencyKeyRef.current = ""
    setPurchaseAmount("")
    setItemDescription("")
    setSelectedVoucherCode(null)
    setApplyBirthdayBenefit(false)
    setAmountError(null)
    onResetForNewBill()
  }

  // =========================================================================
  // POST-CONFIRMATION RECEIPT VIEW
  // =========================================================================
  if (lastBillResult && lastBillResult.bill.customerId === customer.id) {
    const { bill } = lastBillResult
    return (
      <SurfaceCard
        tone="white"
        padding="md"
        className="flex h-full flex-col justify-between gap-5"
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                Counter Receipt · Recorded in Neon
              </p>
              <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
                Bill Confirmed
              </h2>
            </div>
            <StatusBadge
              tone={
                lastBillResult.rewardRedeemed ||
                lastBillResult.rewardJustCompleted
                  ? "gold"
                  : lastBillResult.badgeEarned
                    ? "success"
                    : "neutral"
              }
            >
              <CheckCircle2 className="size-3" />
              <span>{bill.billCode}</span>
            </StatusBadge>
          </div>

          {/* Receipt Outcome Banner */}
          <div
            role="status"
            className={cn(
              "rounded-2xl border p-4",
              lastBillResult.rewardRedeemed ||
                lastBillResult.rewardJustCompleted
                ? "border-[#D9AD52]/60 bg-[#F3E8CE]/45 text-[#022B20]"
                : lastBillResult.badgeEarned
                  ? "border-[#063D2E]/25 bg-[#E7F3EE] text-[#022B20]"
                  : "border-[#E5DFCF] bg-[#FDFBF7] text-[#1C2321]"
            )}
          >
            <div className="flex items-start gap-3">
              {lastBillResult.rewardRedeemed ||
              lastBillResult.rewardJustCompleted ? (
                <Gift className="mt-0.5 size-5 shrink-0 text-[#B58A33]" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#063D2E]" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold">
                  {lastBillResult.statusMessage}
                </p>
                <p className="text-xs text-[#5B6662]">
                  Updated badge balance:{" "}
                  <strong className="text-[#063D2E]">
                    {lastBillResult.currentStamps} /{" "}
                    {lastBillResult.stampsPerCard} badges
                  </strong>
                  {lastBillResult.mintedVoucherCodes.length > 0 && (
                    <>
                      {" "}
                      · Voucher unlocked:{" "}
                      <span className="font-mono font-semibold text-[#063D2E]">
                        {lastBillResult.mintedVoucherCodes[0]}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Receipt Summary Card */}
          <div className="divide-y divide-[#EFEADE] rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] px-4 text-xs">
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Patron</span>
              <span className="font-semibold text-[#1C2321]">
                {bill.customerName} ({bill.membershipId})
              </span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Membership Category</span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                  getTierBadgeStyle(bill.membershipTier).badgeClass
                )}
              >
                <Award className="size-2.5" />
                {bill.membershipTier}
              </span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Garment / Description</span>
              <span className="max-w-[220px] truncate font-medium text-[#1C2321]">
                {bill.itemDescription || "Boutique Purchase"}
              </span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Original Bill Amount</span>
              <span className="font-semibold text-[#1C2321] tabular-nums">
                {formatCurrencyInr(bill.originalAmountInr)}
              </span>
            </div>
            {bill.manharMemberDiscountInr > 0 && (
              <div className="flex items-center justify-between py-3">
                <span className="text-[#5B6662]">
                  MANHAR Discount ({bill.manharDiscountPercent}% ×{" "}
                  {bill.membershipBenefitSharePercent}%)
                </span>
                <span className="font-semibold text-[#063D2E] tabular-nums">
                  -{formatCurrencyInr(bill.manharMemberDiscountInr)}
                </span>
              </div>
            )}
            {bill.birthdayBenefitApplied && bill.birthdayBenefitAmountInr > 0 && (
              <div className="flex items-center justify-between py-3">
                <span className="text-[#5B6662]">Birthday Benefit</span>
                <span className="font-semibold text-[#063D2E] tabular-nums">
                  -{formatCurrencyInr(bill.birthdayBenefitAmountInr)}
                </span>
              </div>
            )}
            {bill.appliedVoucherCode && (
              <div className="flex items-center justify-between py-3">
                <span className="text-[#5B6662]">8-Badge Reward</span>
                <span className="font-semibold text-[#063D2E] tabular-nums">
                  {bill.appliedRewardName} (-
                  {formatCurrencyInr(bill.voucherDiscountAmountInr || bill.discountAmountInr)})
                </span>
              </div>
            )}
            <div className="flex items-center justify-between py-3.5 text-sm">
              <span className="font-semibold text-[#1C2321]">
                Final Payable Amount
              </span>
              <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                {formatCurrencyInr(bill.finalPayableAmountInr)}
              </span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Loyalty Outcome</span>
              {bill.badgeEarned ? (
                <StatusBadge tone="success">+1 Badge Issued</StatusBadge>
              ) : lastBillResult.cycleResetApplied ? (
                <StatusBadge tone="gold">
                  Reward Redeemed · Reset to 0/{lastBillResult.stampsPerCard}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">No Badge Earned</StatusBadge>
              )}
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-[#5B6662]">Processed By</span>
              <span className="font-medium text-[#1C2321]">
                {bill.staffName} · {bill.time}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-[#EFEADE] pt-4 sm:flex-row">
          <Button
            type="button"
            variant="default"
            size="lg"
            onClick={onClearCustomer}
            className="flex-1 rounded-xl"
          >
            <ScanLine className="size-4 text-[#D9AD52]" />
            <span>Scan Next Customer</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleStartAnotherBill}
            className="rounded-xl"
          >
            <RotateCcw className="size-3.5" />
            <span>Bill Same Customer</span>
          </Button>
        </div>
      </SurfaceCard>
    )
  }

  // =========================================================================
  // COUNTER BILLING WORKSPACE
  // =========================================================================
  return (
    <>
      <SurfaceCard
        tone="white"
        padding="md"
        className="flex h-full flex-col justify-between gap-5"
      >
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                Step 2 · Counter Billing
              </p>
              <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
                Customer &amp; Bill Entry
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <StatusBadge tone="success">
                <ShieldCheck className="size-3" />
                <span>
                  {verificationSource === "qr" ? "QR Verified" : "ID Verified"}
                </span>
              </StatusBadge>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onClearCustomer}
                aria-label="Clear verified customer"
              >
                <X className="size-4 text-[#5B6662]" />
              </Button>
            </div>
          </div>

          {/* 1. Customer Information Banner */}
          <div className="rounded-2xl border border-[#D9AD52]/40 bg-[#063D2E] p-4 text-[#F8F5EC]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <Avatar
                  size="lg"
                  className="size-12 shrink-0 border-2 border-[#D9AD52]"
                >
                  <AvatarFallback className="bg-[#022B20] font-serif text-base font-semibold text-[#D9AD52]">
                    {getCustomerInitials(customer.fullName)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-serif text-lg font-semibold text-[#F8F5EC]">
                      {customer.fullName}
                    </h3>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                        tierStyle.badgeClass
                      )}
                    >
                      <Award className="size-3" />
                      {tierConfig.displayName}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#F8F5EC]/80">
                    <span className="font-mono font-semibold text-[#D9AD52]">
                      {customer.customerId}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="size-3 text-[#D9AD52]" />
                      {customer.phone}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#F8F5EC]/80">
                    Membership Fee: ₹
                    {tierConfig.membershipFeeInr.toLocaleString("en-IN")} ·
                    Qualifying Purchase:{" "}
                    <strong className="text-[#D9AD52]">
                      Min ₹{minQualifyingPurchase.toLocaleString("en-IN")}
                    </strong>
                  </p>
                </div>
              </div>

              <Link
                href={`${ROUTES.admin.customers}/${customer.id}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F8F5EC]/20 bg-[#022B20] px-2.5 py-1 text-[11px] font-medium text-[#F8F5EC] transition-colors hover:border-[#D9AD52]"
              >
                <span>Profile</span>
                <ExternalLink className="size-3 text-[#D9AD52]" />
              </Link>
            </div>
          </div>

          {/* Error Banner */}
          {billError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p className="leading-relaxed font-medium">{billError}</p>
            </div>
          )}

          {/* 2. Loyalty Progress (8 Badge Indicators) */}
          <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#1C2321]">
                  Loyalty Badge Progress
                </p>
                <p className="text-[11px] text-[#5B6662]">
                  {tierConfig.displayName}: Min ₹
                  {minQualifyingPurchase.toLocaleString("en-IN")} = 1 badge ·{" "}
                  {threshold} badges = {tierConfig.rewardTitle}
                </p>
              </div>
              <span className="font-serif text-lg font-semibold text-[#063D2E] tabular-nums">
                {collected} / {threshold}
              </span>
            </div>

            <div className="grid grid-cols-8 gap-1.5 sm:gap-2">
              {Array.from({ length: threshold }, (_, idx) => idx + 1).map(
                (slot) => {
                  const earned = slot <= collected
                  const isFinal = slot === threshold
                  return (
                    <div
                      key={slot}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-xl border text-xs font-semibold transition-all",
                        earned
                          ? "border-[#063D2E] bg-[#063D2E] text-[#D9AD52]"
                          : isFinal
                            ? "border-dashed border-[#D9AD52] bg-[#F3E8CE]/50 text-[#8B6418]"
                            : "border-dashed border-[#D8D0BE] bg-white text-[#8A928E]"
                      )}
                    >
                      {earned ? (
                        <Check className="size-3.5" strokeWidth={2.7} />
                      ) : isFinal ? (
                        <Gift className="size-3.5" />
                      ) : (
                        slot
                      )}
                    </div>
                  )
                }
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-white px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Award className="size-4 shrink-0 text-[#D9AD52]" />
                <span className="font-medium text-[#1C2321]">
                  {eligibleVouchers.length > 0
                    ? `${eligibleVouchers.length} available reward${eligibleVouchers.length === 1 ? "" : "s"} ready to apply`
                    : `${collected} collected · ${remaining} remaining (${progressPct}%)`}
                </span>
              </div>
              <StatusBadge
                tone={
                  eligibleVouchers.length > 0
                    ? "gold"
                    : isCardFull
                      ? "gold"
                      : "forest"
                }
              >
                {eligibleVouchers.length > 0
                  ? "Reward Ready"
                  : `${remaining} left`}
              </StatusBadge>
            </div>
          </div>

          {/* 3a. Eligible Birthday Benefit Selection (Gold ₹500 / Platinum ₹700, 3-day window) */}
          {birthdayBenefit?.isEligibleNow && (
            <div className="space-y-2 rounded-2xl border-2 border-[#063D2E]/35 bg-[#E7F3EE]/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cake className="size-4 text-[#063D2E]" />
                  <p className="text-xs font-bold tracking-wide text-[#063D2E] uppercase">
                    Birthday Benefit Eligible ({birthdayBenefit.tierLabel} · ₹
                    {birthdayBenefit.benefitCapInr})
                  </p>
                </div>
                <StatusBadge tone="success">
                  {birthdayBenefit.windowStartIso} –{" "}
                  {birthdayBenefit.windowEndIso}
                </StatusBadge>
              </div>

              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#063D2E]/25 bg-white p-3">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={effectiveBirthdayToggle}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      const next = e.target.checked
                      setApplyBirthdayBenefit(next)
                      if (next) setSelectedVoucherCode(null)
                    }}
                    className="mt-0.5 size-4 rounded border-[#063D2E] accent-[#063D2E]"
                  />
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#1C2321]">
                      Apply ₹{birthdayBenefit.benefitCapInr}{" "}
                      {birthdayBenefit.tierLabel} Birthday Benefit
                    </p>
                    <p className="text-[11px] text-[#5B6662]">
                      Applied as{" "}
                      {birthdayBenefit.benefitMode === "discount"
                        ? "direct birthday discount"
                        : "capped bill credit"}{" "}
                      (once per birthday year; cannot be combined with an
                      8-badge voucher).
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    effectiveBirthdayToggle
                      ? "bg-[#063D2E] text-[#F8F5EC]"
                      : "bg-[#F8F5EC] text-[#5B6662]"
                  )}
                >
                  {effectiveBirthdayToggle ? "Applied" : "Apply"}
                </span>
              </label>
            </div>
          )}

          {/* 3b. Available Reward Selection (Explicit Staff Opt-In — Never Auto-Redeems) */}
          {eligibleVouchers.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border-2 border-[#D9AD52]/70 bg-[#F3E8CE]/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="size-4 text-[#8B6418]" />
                  <p className="text-xs font-bold tracking-wide text-[#022B20] uppercase">
                    Available Reward Unlocked
                  </p>
                </div>
                <StatusBadge tone="gold">Optional on this bill</StatusBadge>
              </div>

              <div className="space-y-2">
                {eligibleVouchers.map((voucher) => {
                  const isSelected = selectedVoucherCode === voucher.voucherCode
                  return (
                    <label
                      key={voucher.voucherCode}
                      className={cn(
                        "flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 transition-colors",
                        isSelected
                          ? "border-[#063D2E] bg-white shadow-xs"
                          : "border-[#D9AD52]/40 bg-white/80 hover:border-[#063D2E]/50"
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            idempotencyKeyRef.current = ""
                            const nextCode = isSelected
                              ? null
                              : voucher.voucherCode
                            setSelectedVoucherCode(nextCode)
                            if (nextCode) setApplyBirthdayBenefit(false)
                          }}
                          className="mt-0.5 size-4 rounded border-[#063D2E] accent-[#063D2E]"
                        />
                        <div className="space-y-0.5 text-xs">
                          <p className="font-semibold text-[#1C2321]">
                            {voucher.rewardName}
                          </p>
                          <p className="text-[11px] font-medium text-[#063D2E]">
                            {formatVoucherBenefit(voucher)}
                          </p>
                          <p className="text-[10px] text-[#5B6662]">
                            Voucher{" "}
                            <span className="font-mono font-semibold text-[#1C2321]">
                              {voucher.voucherCode}
                            </span>{" "}
                            · Valid until {formatIsoDate(voucher.expiryDate)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                          isSelected
                            ? "bg-[#063D2E] text-[#F8F5EC]"
                            : "bg-[#F8F5EC] text-[#5B6662]"
                        )}
                      >
                        {isSelected ? "Applied" : "Apply"}
                      </span>
                    </label>
                  )
                })}
              </div>

              <p className="text-[11px] text-[#5B6662]">
                {selectedVoucher
                  ? `Applying this reward will redeem voucher ${selectedVoucher.voucherCode} and reset badge progress to 0/${threshold} for the next cycle.`
                  : "Leave unchecked if the customer wants to save this reward for a future visit — their badge progress and voucher will remain untouched."}
              </p>
            </div>
          )}

          {/* 4. Bill Entry */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label
                htmlFor="bill-purchase-amount"
                className="text-xs font-medium text-[#1C2321]"
              >
                Purchase Amount (₹){" "}
                <span className="font-semibold text-destructive">*</span>
              </Label>
              <div className="relative">
                <IndianRupee className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                <Input
                  id="bill-purchase-amount"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={purchaseAmount}
                  onChange={(e) => {
                    idempotencyKeyRef.current = ""
                    setPurchaseAmount(e.target.value)
                    if (amountError) setAmountError(null)
                  }}
                  placeholder={`e.g. ${minQualifyingPurchase}`}
                  className="pl-8.5 text-sm font-semibold"
                />
              </div>
              {amountError ? (
                <p className="text-[11px] font-medium text-destructive">
                  {amountError}
                </p>
              ) : hasValidAmount ? (
                selectedVoucher ? (
                  <p className="text-[11px] font-semibold text-[#8B6418]">
                    Reward applied — badge cycle resets to 0/{threshold} on
                    confirmation.
                  </p>
                ) : willEarnBadge ? (
                  <p className="text-[11px] font-semibold text-[#063D2E]">
                    Qualifies for +1 {tierConfig.displayName} badge (
                    {collected} → {collected + 1}/{threshold}
                    {willCompleteCard ? ` · Unlocks ${tierConfig.rewardTitle}!` : ""}
                    ).
                  </p>
                ) : qualifiesForBadge && isCardFull ? (
                  <p className="text-[11px] font-medium text-[#8B6418]">
                    Card is full ({collected}/{threshold}) — bill will be
                    recorded and existing reward stays available.
                  </p>
                ) : (
                  <p className="text-[11px] text-[#5B6662]">
                    Below ₹{minQualifyingPurchase.toLocaleString("en-IN")}{" "}
                    threshold — bill will still be recorded with no badge.
                  </p>
                )
              ) : (
                <p className="text-[11px] text-[#7A847F]">
                  {tierConfig.displayName} badge minimum: ₹
                  {minQualifyingPurchase.toLocaleString("en-IN")} (inclusive)
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="bill-item-description"
                className="text-xs font-medium text-[#1C2321]"
              >
                Garment / Item Description{" "}
                <span className="font-normal text-[#7A847F]">(Optional)</span>
              </Label>
              <div className="relative">
                <ReceiptText className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                <Input
                  id="bill-item-description"
                  type="text"
                  maxLength={140}
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  placeholder="e.g. Handwoven Linen Kurta"
                  className="pl-8.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 5. Live MANHAR Discount, Birthday & Reward Summary */}
          {billPreview && (
            <div className="rounded-2xl border border-[#063D2E]/20 bg-[#F8F5EC] p-4 text-xs">
              <p className="mb-2.5 text-[10px] font-semibold tracking-[0.14em] text-[#063D2E] uppercase">
                Bill &amp; Discount Breakdown
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[#5B6662]">
                  <span>Original Bill Amount</span>
                  <span className="font-semibold text-[#1C2321] tabular-nums">
                    {formatCurrencyInr(billPreview.originalPurchaseAmountInr)}
                  </span>
                </div>

                {!selectedVoucher && manharDiscountPreview && (
                  <div className="flex items-center justify-between text-[#5B6662]">
                    <span>
                      MANHAR Discount ({manharDiscountPreview.manharDiscountPercent}
                      % × {manharDiscountPreview.membershipSharePercent}%{" "}
                      {tierConfig.displayName})
                    </span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      -
                      {formatCurrencyInr(
                        manharDiscountPreview.customerDiscountInr
                      )}
                    </span>
                  </div>
                )}

                {effectiveBirthdayToggle &&
                  billPreview.birthdayBenefitAmountInr > 0 && (
                    <div className="flex items-center justify-between text-[#5B6662]">
                      <span>
                        {birthdayBenefit?.tierLabel} Birthday Benefit (Max ₹
                        {birthdayBenefit?.benefitCapInr})
                      </span>
                      <span className="font-semibold text-[#063D2E] tabular-nums">
                        -
                        {formatCurrencyInr(billPreview.birthdayBenefitAmountInr)}
                      </span>
                    </div>
                  )}

                {selectedVoucher && (
                  <div className="flex items-center justify-between text-[#5B6662]">
                    <span>8-Badge Reward ({selectedVoucher.rewardName})</span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      -{formatCurrencyInr(billPreview.voucherDiscountAmountInr)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[#E5DFCF] pt-2 text-sm">
                  <span className="font-semibold text-[#1C2321]">
                    Final Payable Amount
                  </span>
                  <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                    {formatCurrencyInr(billPreview.finalPayableAmountInr)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 6. Confirmation Action Row */}
        <div className="flex flex-col gap-2.5 border-t border-[#EFEADE] pt-4 sm:flex-row">
          <Button
            type="button"
            variant="default"
            size="lg"
            disabled={!hasValidAmount || submitting}
            onClick={handleOpenConfirm}
            className="flex-1 rounded-xl"
          >
            <CheckCircle2 className="size-4 text-[#D9AD52]" />
            <span>
              {selectedVoucher && billPreview
                ? `OK / Confirm Bill · Collect ${formatCurrencyInr(billPreview.finalPayableAmountInr)}`
                : "OK / Confirm Bill"}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onClearCustomer}
            className="rounded-xl"
          >
            Scan Next Customer
          </Button>
        </div>
      </SurfaceCard>

      {/* Explicit Bill Confirmation Modal */}
      <VastraModal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={
          selectedVoucher
            ? "Confirm Bill & Reward Redemption"
            : "Confirm Customer Bill"
        }
        description="Verify the bill amount, reward calculation, and automatic loyalty outcome before recording this transaction."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitBill()}
            >
              {submitting ? "Processing Bill..." : "OK / Confirm Bill"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5">
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Customer</span>
              <span className="font-semibold text-[#1C2321]">
                {customer.fullName} ({customer.customerId})
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Membership</span>
              <span className="font-semibold text-[#063D2E]">
                {tierConfig.displayName} (Min ₹
                {minQualifyingPurchase.toLocaleString("en-IN")})
              </span>
            </div>
            {billPreview && (
              <>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-[#5B6662]">Original Bill</span>
                  <span className="font-semibold text-[#1C2321] tabular-nums">
                    {formatCurrencyInr(billPreview.originalPurchaseAmountInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-[#5B6662]">Total Discount / Benefit</span>
                  <span className="font-semibold text-[#063D2E] tabular-nums">
                    {billPreview.discountOrRewardValueInr > 0
                      ? `-${formatCurrencyInr(billPreview.discountOrRewardValueInr)}`
                      : "None (₹0)"}
                  </span>
                </div>
                {effectiveBirthdayToggle && (
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#5B6662]">Birthday Benefit</span>
                    <span className="font-semibold text-[#063D2E]">
                      Included (-{formatCurrencyInr(billPreview.birthdayBenefitAmountInr)})
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between py-2.5">
                  <span className="font-semibold text-[#1C2321]">
                    Final Payable
                  </span>
                  <span className="text-sm font-bold text-[#063D2E] tabular-nums">
                    {formatCurrencyInr(billPreview.finalPayableAmountInr)}
                  </span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Automatic Loyalty Action</span>
              <span className="font-semibold text-[#063D2E]">
                {selectedVoucher
                  ? `Redeem reward & reset to 0/${threshold}`
                  : willEarnBadge
                    ? `Issue +1 badge (${collected} → ${collected + 1}/${threshold})`
                    : qualifiesForBadge && isCardFull
                      ? "Card full (existing reward kept)"
                      : "Record bill (no badge)"}
              </span>
            </div>
            {itemDescription.trim() && (
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Item Description</span>
                <span className="max-w-[200px] truncate font-medium text-[#1C2321]">
                  {itemDescription.trim()}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Staff Member</span>
              <span className="font-medium text-[#1C2321]">
                {staffName} ({staffRole === "admin" ? "Admin" : "Staff"})
              </span>
            </div>
          </div>

          {willCompleteCard && (
            <div className="flex items-center gap-2 rounded-xl border border-[#D9AD52]/50 bg-[#F3E8CE]/60 p-3 text-[#022B20]">
              <Sparkles className="size-4 shrink-0 text-[#B58A33]" />
              <span>
                This bill completes all {threshold} {tierConfig.displayName}{" "}
                badges and unlocks <strong>{tierConfig.rewardTitle}</strong>!
              </span>
            </div>
          )}
        </div>
      </VastraModal>
    </>
  )
}
