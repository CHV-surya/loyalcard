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
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Tag,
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
import {
  formatCurrencyInr,
  formatIsoDate,
  getCustomerInitials,
} from "@/lib/customer-utils"
import {
  calculateCategoryBill,
  MEMBERSHIP_DISCOUNT_SHARE_PERCENT,
  roundCurrencyInr,
  type BirthdayBenefitEligibility,
} from "@/lib/manhar-benefits"
import {
  calculateRewardRedemption,
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  getTierDefaultMinNinthPurchaseInr,
  getTierDefaultRewardCreditInr,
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
  birthdayBenefit?: BirthdayBenefitEligibility
  isFirstSilverPurchaseDiscountExcluded?: boolean
  verificationSource: "qr" | "manual" | null
  staffName: string
  staffRole: "admin" | "staff"
  lastBillResult: ConfirmedBillSuccess | null
  billError: string | null
  onConfirmBill: (params: {
    manualBillNumber: string
    regularItemsAmountInr: number
    offerItemsAmountInr: number
    originalAmountInr: number
    manharOfferDiscountInr: number
    offerItemDiscountInr: number
    applyVoucherCode?: string
    applyNinthPurchaseReward?: boolean
    applyBirthdayBenefit?: boolean
    isExchangePurchase?: boolean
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
    return `Free purchase up to ${formatCurrencyInr(v.rewardMaxValueInr)}`
  }
  return "Complimentary reward benefit"
}

function parseNonNegativeInput(raw: string): { valid: boolean; value: number } {
  const trimmed = raw.trim()
  if (trimmed === "") return { valid: true, value: 0 }
  const n = Number.parseFloat(trimmed)
  if (!Number.isFinite(n) || n < 0) return { valid: false, value: 0 }
  return { valid: true, value: Math.round(n) }
}

export function CustomerVerificationPanel({
  customer,
  eligibleVouchers,
  birthdayBenefit,
  isFirstSilverPurchaseDiscountExcluded = false,
  verificationSource,
  staffName,
  staffRole,
  lastBillResult,
  billError,
  onConfirmBill,
  onResetForNewBill,
  onClearCustomer,
}: CustomerVerificationPanelProps) {
  const [manualBillNumberInput, setManualBillNumberInput] = React.useState("")
  const [regularItemsInput, setRegularItemsInput] = React.useState("")
  const [offerItemsInput, setOfferItemsInput] = React.useState("")
  const [manharOfferDiscountInput, setManharOfferDiscountInput] =
    React.useState("")
  const [offerItemDiscountInput, setOfferItemDiscountInput] =
    React.useState("")
  const [selectedVoucherCode, setSelectedVoucherCode] = React.useState<
    string | null
  >(null)
  const [applyNinthPurchaseReward, setApplyNinthPurchaseReward] =
    React.useState(false)
  const [applyBirthdayBenefit, setApplyBirthdayBenefit] = React.useState(false)
  const [isExchangePurchase, setIsExchangePurchase] = React.useState(false)
  const [validationError, setValidationError] = React.useState<string | null>(
    null
  )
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
          description="Scan a patron's MANHAR QR pass using the camera or enter their Membership ID to start category-based counter billing with automatic membership savings and badge tracking."
        />
      </SurfaceCard>
    )
  }

  const tierConfig =
    customer.membershipTier ??
    DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(customer.tier)]
  const tierCode = tierConfig.tierCode
  const tierStyle = getTierBadgeStyle(tierCode)
  const isMembershipActive = customer.isMembershipActive !== false
  const silverFirstPurchaseActive =
    isMembershipActive &&
    tierCode === "silver" &&
    isFirstSilverPurchaseDiscountExcluded
  const excludeMembershipDiscount =
    !isMembershipActive || silverFirstPurchaseActive
  const membershipSharePct = excludeMembershipDiscount
    ? 0
    : MEMBERSHIP_DISCOUNT_SHARE_PERCENT[tierCode]
  const threshold =
    customer.stampsPerCard ||
    tierConfig.badgesRequired ||
    VASTRA_STAMP_RULES.defaultStampsThreshold
  const collected = Math.min(threshold, customer.currentStamps)
  const remaining = Math.max(0, threshold - collected)
  const isCardFull = collected >= threshold
  const isEligibleForNinthReward = isMembershipActive && isCardFull
  const ninthRewardCreditInr =
    tierConfig.rewardMaxValueInr ?? getTierDefaultRewardCreditInr(tierCode)
  const minNinthPurchaseInr =
    tierConfig.minNinthPurchaseInr ??
    getTierDefaultMinNinthPurchaseInr(tierCode)
  const minQualifyingPurchase = tierConfig.minQualifyingPurchaseInr

  const regularParsed = parseNonNegativeInput(regularItemsInput)
  const offerParsed = parseNonNegativeInput(offerItemsInput)
  const manharOfferDiscountParsed = parseNonNegativeInput(
    manharOfferDiscountInput
  )
  const offerItemDiscountParsed = parseNonNegativeInput(offerItemDiscountInput)

  const totalBillInr = roundCurrencyInr(
    regularParsed.value + offerParsed.value
  )
  const hasValidBillTotal =
    regularParsed.valid && offerParsed.valid && totalBillInr > 0

  const selectedVoucher =
    isMembershipActive && selectedVoucherCode !== null
      ? eligibleVouchers.find((v) => v.voucherCode === selectedVoucherCode) ??
        null
      : null

  const effectiveNinthRewardToggle =
    isEligibleForNinthReward && applyNinthPurchaseReward && !selectedVoucher

  const anyCycleRewardSelected = Boolean(
    selectedVoucher || effectiveNinthRewardToggle
  )

  const effectiveBirthdayToggle =
    isMembershipActive &&
    Boolean(birthdayBenefit?.isEligibleNow) &&
    applyBirthdayBenefit &&
    !anyCycleRewardSelected

  const effectiveManualManharDiscount = anyCycleRewardSelected
    ? 0
    : manharOfferDiscountParsed.value
  const effectiveManualOfferItemDiscount = anyCycleRewardSelected
    ? 0
    : offerItemDiscountParsed.value

  const categoryPreview = hasValidBillTotal
    ? calculateCategoryBill({
        regularItemsAmountInr: regularParsed.value,
        offerItemsAmountInr: offerParsed.value,
        manharOfferDiscountInr: effectiveManualManharDiscount,
        offerItemDiscountInr: effectiveManualOfferItemDiscount,
        tier: tierCode,
        excludeMembershipDiscount,
      })
    : null

  const discountExceedsBill = Boolean(
    !anyCycleRewardSelected &&
      hasValidBillTotal &&
      categoryPreview &&
      (effectiveManualManharDiscount + effectiveManualOfferItemDiscount >
        totalBillInr ||
        categoryPreview.totalSavedInr > totalBillInr)
  )

  const billPreview =
    hasValidBillTotal &&
    manharOfferDiscountParsed.valid &&
    offerItemDiscountParsed.valid &&
    !discountExceedsBill
      ? effectiveNinthRewardToggle
        ? (() => {
            const vCalc = calculateRewardRedemption({
              originalPurchaseAmountInr: totalBillInr,
              rewardType: tierConfig.rewardType,
              rewardPercent: tierConfig.rewardPercent,
              rewardMaxValueInr: tierConfig.rewardMaxValueInr,
            })
            return {
              regularItemsAmountInr: regularParsed.value,
              offerItemsAmountInr: offerParsed.value,
              totalBillInr: vCalc.originalPurchaseAmountInr,
              manharOfferDiscountInr: 0,
              offerItemDiscountInr: 0,
              membershipDiscountInr: 0,
              birthdayBenefitAmountInr: 0,
              voucherDiscountAmountInr: vCalc.discountOrRewardValueInr,
              totalSavedInr: vCalc.discountOrRewardValueInr,
              finalPayableAmountInr: vCalc.finalPayableAmountInr,
            }
          })()
        : selectedVoucher
          ? (() => {
              const vCalc = calculateRewardRedemption({
                originalPurchaseAmountInr: totalBillInr,
                rewardType: selectedVoucher.rewardType,
                rewardPercent: selectedVoucher.rewardPercent ?? null,
                rewardMaxValueInr: selectedVoucher.rewardMaxValueInr ?? null,
              })
              return {
                regularItemsAmountInr: regularParsed.value,
                offerItemsAmountInr: offerParsed.value,
                totalBillInr: vCalc.originalPurchaseAmountInr,
                manharOfferDiscountInr: 0,
                offerItemDiscountInr: 0,
                membershipDiscountInr: 0,
                birthdayBenefitAmountInr: 0,
                voucherDiscountAmountInr: vCalc.discountOrRewardValueInr,
                totalSavedInr: vCalc.discountOrRewardValueInr,
                finalPayableAmountInr: vCalc.finalPayableAmountInr,
              }
            })()
          : (() => {
              const cat = categoryPreview!
              const remainingAfterDiscounts = roundCurrencyInr(
                Math.max(0, totalBillInr - cat.totalSavedInr)
              )
              const bdayDisc = effectiveBirthdayToggle
                ? roundCurrencyInr(
                    Math.min(
                      remainingAfterDiscounts,
                      birthdayBenefit?.benefitCapInr ?? 0
                    )
                  )
                : 0
              const totalSaved = roundCurrencyInr(
                Math.min(totalBillInr, cat.totalSavedInr + bdayDisc)
              )
              return {
                regularItemsAmountInr: cat.regularItemsAmountInr,
                offerItemsAmountInr: cat.offerItemsAmountInr,
                totalBillInr: cat.totalBillInr,
                manharOfferDiscountInr: cat.manharOfferDiscountInr,
                offerItemDiscountInr: cat.offerItemDiscountInr,
                membershipDiscountInr: cat.membershipDiscountInr,
                birthdayBenefitAmountInr: bdayDisc,
                voucherDiscountAmountInr: 0,
                totalSavedInr: totalSaved,
                finalPayableAmountInr: roundCurrencyInr(
                  Math.max(0, totalBillInr - totalSaved)
                ),
              }
            })()
      : null

  const qualifiesForBadge =
    !isExchangePurchase &&
    isMembershipActive &&
    !anyCycleRewardSelected &&
    hasValidBillTotal &&
    isQualifyingPurchase(totalBillInr, minQualifyingPurchase)
  const willEarnBadge = qualifiesForBadge && !isCardFull
  const willCompleteCard = willEarnBadge && collected + 1 >= threshold

  const handleOpenConfirm = () => {
    if (!manualBillNumberInput.trim()) {
      setValidationError("Bill Number is required before confirming the bill.")
      return
    }
    if (!regularParsed.valid || !offerParsed.valid) {
      setValidationError("Regular Items and Offer Items cannot be negative.")
      return
    }
    if (totalBillInr <= 0) {
      setValidationError(
        "Enter Regular Items and/or Offer Items so Total Bill is greater than ₹0."
      )
      return
    }
    if (!manharOfferDiscountParsed.valid || !offerItemDiscountParsed.valid) {
      setValidationError(
        "MANHAR Discount and Offer Discount cannot be negative."
      )
      return
    }
    if (discountExceedsBill) {
      setValidationError(
        `Combined discounts (${formatCurrencyInr(categoryPreview?.totalSavedInr ?? 0)}) cannot exceed Total Bill (${formatCurrencyInr(totalBillInr)}).`
      )
      return
    }
    if (effectiveNinthRewardToggle && totalBillInr < minNinthPurchaseInr) {
      setValidationError(
        `${tierConfig.displayName} 9th-purchase reward (${formatCurrencyInr(ninthRewardCreditInr)} credit) requires a minimum bill of ${formatCurrencyInr(minNinthPurchaseInr)}. Current bill is ${formatCurrencyInr(totalBillInr)}.`
      )
      return
    }
    setValidationError(null)
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey(customer.id)
    }
    setConfirmOpen(true)
  }

  const handleSubmitBill = async () => {
    if (!billPreview || submitting) return
    setSubmitting(true)
    const key =
      idempotencyKeyRef.current || createIdempotencyKey(customer.id)
    idempotencyKeyRef.current = key

    try {
      const result = await onConfirmBill({
        manualBillNumber: manualBillNumberInput.trim(),
        regularItemsAmountInr: billPreview.regularItemsAmountInr,
        offerItemsAmountInr: billPreview.offerItemsAmountInr,
        originalAmountInr: billPreview.totalBillInr,
        manharOfferDiscountInr: billPreview.manharOfferDiscountInr,
        offerItemDiscountInr: billPreview.offerItemDiscountInr,
        applyVoucherCode: selectedVoucher?.voucherCode,
        applyNinthPurchaseReward: effectiveNinthRewardToggle || undefined,
        applyBirthdayBenefit: effectiveBirthdayToggle || undefined,
        isExchangePurchase: isExchangePurchase || undefined,
        idempotencyKey: key,
      })
      setConfirmOpen(false)
      if (result.ok) {
        setManualBillNumberInput("")
        setRegularItemsInput("")
        setOfferItemsInput("")
        setManharOfferDiscountInput("")
        setOfferItemDiscountInput("")
        setSelectedVoucherCode(null)
        setApplyNinthPurchaseReward(false)
        setApplyBirthdayBenefit(false)
        setIsExchangePurchase(false)
        if (effectiveNinthRewardToggle && totalBillInr < minNinthPurchaseInr) {
      setValidationError(
        `${tierConfig.displayName} 9th-purchase reward (${formatCurrencyInr(ninthRewardCreditInr)} credit) requires a minimum bill of ${formatCurrencyInr(minNinthPurchaseInr)}. Current bill is ${formatCurrencyInr(totalBillInr)}.`
      )
      return
    }
    setValidationError(null)
        idempotencyKeyRef.current = ""
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleStartAnotherBill = () => {
    idempotencyKeyRef.current = ""
    setManualBillNumberInput("")
    setRegularItemsInput("")
    setOfferItemsInput("")
    setManharOfferDiscountInput("")
    setOfferItemDiscountInput("")
    setSelectedVoucherCode(null)
    setApplyNinthPurchaseReward(false)
    setApplyBirthdayBenefit(false)
    setIsExchangePurchase(false)
    if (effectiveNinthRewardToggle && totalBillInr < minNinthPurchaseInr) {
      setValidationError(
        `${tierConfig.displayName} 9th-purchase reward (${formatCurrencyInr(ninthRewardCreditInr)} credit) requires a minimum bill of ${formatCurrencyInr(minNinthPurchaseInr)}. Current bill is ${formatCurrencyInr(totalBillInr)}.`
      )
      return
    }
    setValidationError(null)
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
              <span>{bill.manualBillNumber || bill.billCode}</span>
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

          {/* PRIMARY 4-VALUE RECEIPT SUMMARY BOX */}
          <div className="overflow-hidden rounded-2xl border-2 border-[#063D2E] bg-[#FDFBF7] shadow-vastra-sm">
            <div className="border-b border-[#E5DFCF] bg-[#063D2E] px-4 py-2.5 text-[#F8F5EC]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold tracking-wider uppercase">
                  {bill.customerName} · {bill.membershipId}
                </span>
                <span className="rounded-full bg-[#D9AD52] px-2 py-0.5 text-[10px] font-bold text-[#022B20] uppercase">
                  {bill.membershipTier}
                </span>
              </div>
            </div>

            <div className="divide-y divide-[#E5DFCF] px-4">
              <div className="flex items-center justify-between py-3">
                <span className="text-sm font-semibold text-[#1C2321]">
                  Total Bill
                </span>
                <span className="font-serif text-xl font-bold text-[#1C2321] tabular-nums">
                  {formatCurrencyInr(bill.originalAmountInr)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-sm font-semibold text-[#1C2321]">
                  MANHAR Discount
                </span>
                <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                  {formatCurrencyInr(bill.manharOfferDiscountInr)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-sm font-semibold text-[#1C2321]">
                  Membership Discount
                </span>
                <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                  {formatCurrencyInr(bill.manharMemberDiscountInr)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t-2 border-[#D9AD52] bg-[#063D2E] px-4 py-3.5 text-[#F8F5EC]">
              <span className="text-sm font-bold tracking-wide uppercase">
                Total Saved
              </span>
              <span className="font-serif text-2xl font-bold text-[#D9AD52] tabular-nums">
                {formatCurrencyInr(bill.totalSavedInr)}
              </span>
            </div>
          </div>

          {/* SECONDARY SUPPORTING DETAILS (Muted Grey) */}
          <div className="space-y-1.5 rounded-xl border border-[#EFEADE] bg-[#FAF8F2] px-4 py-3 text-[11px] text-[#7A847F]">
            <p className="mb-1 text-[10px] font-semibold tracking-wider text-[#8A928E] uppercase">
              Supporting Breakdown
            </p>
            <div className="flex items-center justify-between">
              <span>Regular Items Amount</span>
              <span className="tabular-nums">
                {formatCurrencyInr(bill.regularItemsAmountInr)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Offer Items Amount</span>
              <span className="tabular-nums">
                {formatCurrencyInr(bill.offerItemsAmountInr)}
              </span>
            </div>
            {bill.offerItemDiscountInr > 0 && (
              <div className="flex items-center justify-between">
                <span>Offer Discount</span>
                <span className="tabular-nums">
                  -{formatCurrencyInr(bill.offerItemDiscountInr)}
                </span>
              </div>
            )}
            {bill.manharOfferDiscountInr > 0 && (
              <div className="flex items-center justify-between">
                <span>MANHAR Discount</span>
                <span className="tabular-nums">
                  -{formatCurrencyInr(bill.manharOfferDiscountInr)}
                </span>
              </div>
            )}
            {bill.manharMemberDiscountInr > 0 && (
              <div className="flex items-center justify-between">
                <span>
                  Membership Discount ({bill.membershipTier}{" "}
                  {bill.membershipBenefitSharePercent}%)
                </span>
                <span className="tabular-nums">
                  -{formatCurrencyInr(bill.manharMemberDiscountInr)}
                </span>
              </div>
            )}
            {bill.birthdayBenefitApplied &&
              bill.birthdayBenefitAmountInr > 0 && (
                <div className="flex items-center justify-between">
                  <span>Birthday Benefit Applied</span>
                  <span className="tabular-nums">
                    -{formatCurrencyInr(bill.birthdayBenefitAmountInr)}
                  </span>
                </div>
              )}
            {bill.appliedVoucherCode && (
              <div className="flex items-center justify-between">
                <span>8-Badge Reward ({bill.appliedRewardName})</span>
                <span className="tabular-nums">
                  -{formatCurrencyInr(bill.voucherDiscountAmountInr)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-[#E5DFCF] pt-1.5 font-medium text-[#5B6662]">
              <span>Final Payable Amount</span>
              <span className="tabular-nums">
                {formatCurrencyInr(bill.finalPayableAmountInr)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-0.5 text-[10px] text-[#8A928E]">
              <span>
                Processed by {bill.staffName} · {bill.time}
              </span>
              <span>
                {bill.isExchangePurchase
                  ? "Exchange Purchase · No Badge Eligible"
                  : bill.badgeEarned
                    ? "+1 Badge Issued"
                    : lastBillResult.cycleResetApplied
                      ? `Reset to 0/${lastBillResult.stampsPerCard}`
                      : "No Badge Earned"}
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
  // COUNTER BILLING WORKSPACE (CATEGORY-BASED FORMAT)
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
                Category Billing &amp; Membership Savings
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
                      {tierConfig.displayName} ({membershipSharePct}% Share)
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
                    Badge Minimum:{" "}
                    <strong className="text-[#D9AD52]">
                      {formatCurrencyInr(minQualifyingPurchase)}
                    </strong>{" "}
                    · Membership Discount:{" "}
                    <strong className="text-[#D9AD52]">
                      {silverFirstPurchaseActive
                        ? "0% on 1st purchase (50% from 2nd qualifying purchase)"
                        : `${membershipSharePct}% of MANHAR Discount`}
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

          {/* Inactive Membership Warning Banner (6+ Months) */}
          {!isMembershipActive && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/45 bg-amber-50 p-3.5 text-xs text-amber-950"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Membership Inactive (More than 6 Calendar Months Without Qualifying Activity)
                </p>
                <p className="text-[11px] leading-relaxed">
                  Previous tier ({tierConfig.displayName}) and transaction
                  history are preserved, but active membership discounts (0%),
                  birthday benefits, badges, and 9th-purchase rewards are
                  disabled while inactive.
                </p>
              </div>
            </div>
          )}

          {/* First Silver Purchase Rule Banner (Authoritative Server History) */}
          {silverFirstPurchaseActive && (
            <div
              role="status"
              data-first-silver-purchase="true"
              className="flex items-start gap-2.5 rounded-xl border border-[#D9AD52]/65 bg-[#F3E8CE]/45 p-3.5 text-xs text-[#1C2321]"
            >
              <Sparkles className="mt-0.5 size-4 shrink-0 text-[#8B6418]" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#022B20]">
                  First Silver Qualifying Purchase · Membership Discount Excluded
                </p>
                <p className="text-[11px] leading-relaxed text-[#5B6662]">
                  The 50% Silver membership discount is excluded until the
                  customer completes their first qualifying purchase (starts from
                  the 2nd qualifying purchase). Manual MANHAR Discount, Offer
                  Discount, and Badge #1 still apply normally.
                </p>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {(billError || validationError || discountExceedsBill) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p className="leading-relaxed font-medium">
                {billError ||
                  validationError ||
                  `Total discount (${formatCurrencyInr(categoryPreview?.totalSavedInr ?? 0)}) cannot exceed Total Bill (${formatCurrencyInr(totalBillInr)}).`}
              </p>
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

            {/* 9-Position Progress Row: 8 Outer Badges + 9th Centre Reward */}
            <div className="grid grid-cols-9 gap-1.5 sm:gap-2">
              {Array.from({ length: threshold }, (_, idx) => idx + 1).map(
                (slot) => {
                  const earned = slot <= collected
                  return (
                    <div
                      key={slot}
                      className={cn(
                        "flex aspect-square items-center justify-center rounded-full border text-xs font-semibold transition-all",
                        earned
                          ? "border-[#063D2E] bg-[#063D2E] text-[#D9AD52]"
                          : "border-dashed border-[#D8D0BE] bg-white text-[#8A928E]"
                      )}
                    >
                      {earned ? (
                        <Check className="size-3.5" strokeWidth={2.7} />
                      ) : (
                        slot
                      )}
                    </div>
                  )
                }
              )}
              <div
                title={`9th Purchase Reward: ₹${ninthRewardCreditInr} Credit`}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-full border-2 text-xs font-bold transition-all",
                  isEligibleForNinthReward
                    ? "border-[#D9AD52] bg-[#D9AD52] text-[#022B20] shadow-xs"
                    : "border-dashed border-[#D9AD52] bg-[#F3E8CE]/55 text-[#8B6418]"
                )}
              >
                <Gift className="size-3.5" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-white px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <Award className="size-4 shrink-0 text-[#D9AD52]" />
                <span className="font-medium text-[#1C2321]">
                  {!isMembershipActive
                    ? "Membership inactive — active badge cycle paused"
                    : isEligibleForNinthReward
                      ? `9th-purchase ${formatCurrencyInr(ninthRewardCreditInr)} credit ready to redeem!`
                      : `${collected}/8 outer badges · ${remaining} more for 9th-purchase ${formatCurrencyInr(ninthRewardCreditInr)} credit`}
                </span>
              </div>
              <StatusBadge
                tone={
                  !isMembershipActive
                    ? "neutral"
                    : isEligibleForNinthReward
                      ? "gold"
                      : "forest"
                }
              >
                {!isMembershipActive
                  ? "Inactive"
                  : isEligibleForNinthReward
                    ? "9th Ready"
                    : `${remaining} left`}
              </StatusBadge>
            </div>
          </div>

          {/* 3a0. 9th-Purchase Reward Redemption Opt-In (When 8/8 Outer Badges Collected) */}
          {isEligibleForNinthReward && (
            <div className="space-y-2 rounded-2xl border-2 border-[#D9AD52] bg-[#F3E8CE]/45 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="size-4 text-[#8B6418]" />
                  <p className="text-xs font-bold tracking-wide text-[#022B20] uppercase">
                    9th-Purchase Reward Eligible ({tierConfig.displayName} ·{" "}
                    {formatCurrencyInr(ninthRewardCreditInr)} Credit)
                  </p>
                </div>
                <StatusBadge tone="gold">8/8 Outer Badges Complete</StatusBadge>
              </div>

              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#D9AD52]/65 bg-white p-3">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={effectiveNinthRewardToggle}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      const next = e.target.checked
                      setApplyNinthPurchaseReward(next)
                      if (next) {
                        setSelectedVoucherCode(null)
                        setApplyBirthdayBenefit(false)
                        setManharOfferDiscountInput("")
                        setOfferItemDiscountInput("")
                      }
                    }}
                    className="mt-0.5 size-4 rounded border-[#063D2E] accent-[#063D2E]"
                  />
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#1C2321]">
                      Redeem 9th-Purchase Reward: {tierConfig.rewardTitle}
                    </p>
                    <p className="text-[11px] text-[#5B6662]">
                      Applies up to {formatCurrencyInr(ninthRewardCreditInr)}{" "}
                      capped purchase credit on a minimum bill of{" "}
                      {formatCurrencyInr(minNinthPurchaseInr)} (customer pays
                      any balance above credit), records the 9th-purchase
                      reward, and resets the card to 0/8 for the next cycle.
                    </p>
                    {hasValidBillTotal &&
                      effectiveNinthRewardToggle &&
                      totalBillInr < minNinthPurchaseInr && (
                        <p className="pt-0.5 text-[11px] font-semibold text-destructive">
                          Minimum bill for {tierConfig.displayName} 9th reward
                          is {formatCurrencyInr(minNinthPurchaseInr)} (current{" "}
                          {formatCurrencyInr(totalBillInr)}).
                        </p>
                      )}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    effectiveNinthRewardToggle
                      ? "bg-[#063D2E] text-[#F8F5EC]"
                      : "bg-[#F8F5EC] text-[#5B6662]"
                  )}
                >
                  {effectiveNinthRewardToggle ? "Applied" : "Apply"}
                </span>
              </label>
            </div>
          )}

          {/* 3a. Eligible Birthday Benefit Selection */}
          {birthdayBenefit?.isEligibleNow && (
            <div className="space-y-2 rounded-2xl border-2 border-[#063D2E]/35 bg-[#E7F3EE]/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                      {birthdayBenefit.windowLabel} · Once per birthday year
                      (cannot be combined with an 8-badge voucher).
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

          {/* 3b. Available 8-Badge Reward Selection */}
          {eligibleVouchers.length > 0 && (
            <div className="space-y-2.5 rounded-2xl border-2 border-[#D9AD52]/70 bg-[#F3E8CE]/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="size-4 text-[#8B6418]" />
                  <p className="text-xs font-bold tracking-wide text-[#022B20] uppercase">
                    8-Badge Completion Reward Available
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
                            if (nextCode) {
                              setApplyBirthdayBenefit(false)
                              setManharOfferDiscountInput("")
                              setOfferItemDiscountInput("")
                            }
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
                  ? `Applying voucher ${selectedVoucher.voucherCode} resets badge progress to 0/${threshold} and disables manual offer discount on this bill to prevent double discounting.`
                  : "Leave unchecked if the customer wants to save this reward for a future visit."}
              </p>
            </div>
          )}

          {/* 4. Category-Based Purchase Breakdown Inputs (Exact 1–5 Order) */}
          <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold tracking-wide text-[#063D2E] uppercase">
                Purchase Breakdown
              </p>
              <span className="text-[11px] font-medium text-[#5B6662] tabular-nums">
                Total Bill = Regular + Offer
              </span>
            </div>

            {/* Required Manual Bill Number */}
            <div className="space-y-1.5">
              <Label
                htmlFor="bill-manual-number"
                className="text-xs font-medium text-[#1C2321]"
              >
                Bill Number <span className="text-destructive">*</span>
              </Label>
              <Input
                id="bill-manual-number"
                type="text"
                maxLength={64}
                required
                value={manualBillNumberInput}
                onChange={(e) => {
                  idempotencyKeyRef.current = ""
                  setManualBillNumberInput(e.target.value)
                  if (validationError) setValidationError(null)
                }}
                placeholder="Enter counter bill number (e.g. MNH-1042)"
                className="bg-white font-mono text-sm font-semibold"
              />
            </div>

            {/* Row 1: 1. Regular Items Amount (₹) | 2. MANHAR Discount (₹) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="bill-regular-items"
                  className="text-xs font-medium text-[#1C2321]"
                >
                  Regular Items Amount (₹)
                </Label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                  <Input
                    id="bill-regular-items"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={regularItemsInput}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      setRegularItemsInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    placeholder="e.g. 6500"
                    className="bg-white pl-8.5 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="bill-manhar-offer-discount"
                  className="text-xs font-medium text-[#1C2321]"
                >
                  MANHAR Discount (₹){" "}
                  <span className="font-normal text-[#7A847F]">(Manual)</span>
                </Label>
                <div className="relative">
                  <Tag className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#063D2E]" />
                  <Input
                    id="bill-manhar-offer-discount"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    disabled={anyCycleRewardSelected}
                    value={anyCycleRewardSelected ? "0" : manharOfferDiscountInput}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      setManharOfferDiscountInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    placeholder="e.g. 650"
                    className="bg-white pl-8.5 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Row 2: 3. Offer Items Amount (₹) | 4. Offer Discount (₹) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="bill-offer-items"
                  className="text-xs font-medium text-[#1C2321]"
                >
                  Offer Items Amount (₹)
                </Label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                  <Input
                    id="bill-offer-items"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={offerItemsInput}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      setOfferItemsInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    placeholder="e.g. 3000"
                    className="bg-white pl-8.5 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="bill-offer-item-discount"
                  className="text-xs font-medium text-[#1C2321]"
                >
                  Offer Discount (₹){" "}
                  <span className="font-normal text-[#7A847F]">
                    (Manual · Excluded from Membership %)
                  </span>
                </Label>
                <div className="relative">
                  <Tag className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                  <Input
                    id="bill-offer-item-discount"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    disabled={anyCycleRewardSelected}
                    value={anyCycleRewardSelected ? "0" : offerItemDiscountInput}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      setOfferItemDiscountInput(e.target.value)
                      if (validationError) setValidationError(null)
                    }}
                    placeholder="e.g. 0"
                    className="bg-white pl-8.5 text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Row 3: 5. Total Bill (Auto-Calculated) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#1C2321]">
                Total Bill (Auto-Calculated)
              </Label>
              <div className="flex h-10 items-center justify-between rounded-xl border border-[#D8D0BE] bg-[#EFEADE]/70 px-3.5 text-sm font-bold text-[#1C2321] tabular-nums">
                <span>{formatCurrencyInr(totalBillInr)}</span>
                <span className="text-[10px] font-medium text-[#5B6662]">
                  Regular + Offer
                </span>
              </div>
            </div>

            {/* Exchange Purchase Option (Not Eligible for Loyalty Badges) */}
            <div className="rounded-xl border border-[#E5DFCF] bg-white p-3">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <input
                    id="bill-exchange-purchase"
                    type="checkbox"
                    checked={isExchangePurchase}
                    onChange={(e) => {
                      idempotencyKeyRef.current = ""
                      setIsExchangePurchase(e.target.checked)
                    }}
                    className="mt-0.5 size-4 rounded border-[#063D2E] accent-[#063D2E]"
                  />
                  <div className="space-y-0.5 text-xs">
                    <p className="font-semibold text-[#1C2321]">
                      Exchange Purchase
                    </p>
                    <p className="text-[11px] text-[#5B6662]">
                      Record this bill as a garment exchange. Exchange purchases
                      are not eligible for loyalty badges and do not advance the
                      reward cycle.
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    isExchangePurchase
                      ? "bg-amber-100 text-amber-900"
                      : "bg-[#F8F5EC] text-[#5B6662]"
                  )}
                >
                  {isExchangePurchase ? "Exchange · No Badge" : "Regular"}
                </span>
              </label>
              {isExchangePurchase && (
                <div
                  role="status"
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-400/50 bg-amber-50 px-3 py-2 text-[11px] text-amber-950"
                >
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700" />
                  <span>
                    Exchange purchases are not eligible for loyalty badges. This
                    bill will be recorded normally with applicable discounts,
                    but no badge will be issued and badge progress will remain
                    at {collected}/{threshold}.
                  </span>
                </div>
              )}
            </div>

            {/* Badge qualification feedback */}
            {hasValidBillTotal ? (
              isExchangePurchase ? (
                <p className="text-[11px] font-semibold text-amber-800">
                  Exchange Purchase selected — bill will be recorded normally
                  with no loyalty badge issued.
                </p>
              ) : effectiveNinthRewardToggle ? (
                <p className="text-[11px] font-semibold text-[#8B6418]">
                  9th-purchase reward applied — cycle resets to 0/{threshold} on
                  confirmation.
                </p>
              ) : selectedVoucher ? (
                <p className="text-[11px] font-semibold text-[#8B6418]">
                  8-badge reward applied — cycle resets to 0/{threshold} on
                  confirmation.
                </p>
              ) : willEarnBadge ? (
                <p className="text-[11px] font-semibold text-[#063D2E]">
                  Qualifies for +1 {tierConfig.displayName} badge ({collected} →{" "}
                  {collected + 1}/{threshold}
                  {willCompleteCard
                    ? ` · Unlocks 9th-purchase ${tierConfig.rewardTitle}!`
                    : ""}
                  ).
                </p>
              ) : qualifiesForBadge && isCardFull ? (
                <p className="text-[11px] font-medium text-[#8B6418]">
                  Card is full ({collected}/{threshold}) — bill will be recorded
                  and existing reward stays available.
                </p>
              ) : (
                <p className="text-[11px] text-[#5B6662]">
                  Below {formatCurrencyInr(minQualifyingPurchase)} threshold —
                  bill will still be recorded with no badge.
                </p>
              )
            ) : (
              <p className="text-[11px] text-[#7A847F]">
                Enter Regular Items and/or Offer Items to compute Total Bill and
                automatic {tierConfig.displayName} ({membershipSharePct}%)
                membership savings.
              </p>
            )}
          </div>

          {/* 5. MAIN BILLING SUMMARY BOX (Primary Visual Focus: 4 Key Values) */}
          {billPreview && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border-2 border-[#063D2E] bg-white shadow-vastra-sm">
                <div className="border-b border-[#EFEADE] bg-[#F8F5EC] px-4 py-2">
                  <p className="text-[10px] font-bold tracking-[0.16em] text-[#063D2E] uppercase">
                    Customer Savings Summary
                  </p>
                </div>

                <div className="divide-y divide-[#EFEADE] px-4">
                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm font-semibold text-[#1C2321]">
                      1. Total Bill
                    </span>
                    <span className="font-serif text-xl font-bold text-[#1C2321] tabular-nums">
                      {formatCurrencyInr(billPreview.totalBillInr)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm font-semibold text-[#1C2321]">
                      2. MANHAR Discount
                    </span>
                    <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(billPreview.manharOfferDiscountInr)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm font-semibold text-[#1C2321]">
                      3. Membership Discount{" "}
                      <span className="text-xs font-normal text-[#5B6662]">
                        {silverFirstPurchaseActive
                          ? "(Silver 0% · 1st purchase)"
                          : `(${tierConfig.displayName} ${membershipSharePct}%)`}
                      </span>
                    </span>
                    <span className="font-serif text-lg font-bold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(billPreview.membershipDiscountInr)}
                    </span>
                  </div>
                </div>

                {/* Highlighted Total Saved Hero Band */}
                <div className="flex items-center justify-between border-t-2 border-[#D9AD52] bg-[#063D2E] px-4 py-3.5 text-[#F8F5EC]">
                  <div>
                    <p className="text-sm font-bold tracking-wide uppercase">
                      4. Total Saved
                    </p>
                    <p className="text-[10px] text-[#F8F5EC]/75">
                      {effectiveNinthRewardToggle
                        ? `9th-Purchase Reward (${tierConfig.rewardTitle})`
                        : selectedVoucher
                          ? `Loyalty Reward (${selectedVoucher.rewardName})`
                          : [
                              "MANHAR Discount + Membership",
                              billPreview.offerItemDiscountInr > 0
                                ? "Offer Discount"
                                : null,
                              billPreview.birthdayBenefitAmountInr > 0
                                ? "Birthday Benefit"
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" + ")}
                    </p>
                  </div>
                  <span className="font-serif text-2xl font-bold text-[#D9AD52] tabular-nums">
                    {formatCurrencyInr(billPreview.totalSavedInr)}
                  </span>
                </div>
              </div>

              {/* SECONDARY SUPPORTING INFORMATION (Smaller, Muted Grey Text) */}
              <div className="space-y-1 rounded-xl border border-[#EFEADE] bg-[#FAF8F2] px-4 py-3 text-[11px] text-[#7A847F]">
                <p className="mb-1 text-[10px] font-semibold tracking-wider text-[#8A928E] uppercase">
                  Detailed Breakdown
                </p>
                <div className="flex items-center justify-between">
                  <span>Regular Items Amount</span>
                  <span className="tabular-nums">
                    {formatCurrencyInr(billPreview.regularItemsAmountInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Offer Items Amount</span>
                  <span className="tabular-nums">
                    {formatCurrencyInr(billPreview.offerItemsAmountInr)}
                  </span>
                </div>
                {(billPreview.offerItemsAmountInr > 0 ||
                  billPreview.offerItemDiscountInr > 0) && (
                  <div className="flex items-center justify-between">
                    <span>Offer Discount</span>
                    <span className="tabular-nums">
                      -{formatCurrencyInr(billPreview.offerItemDiscountInr)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span>MANHAR Discount</span>
                  <span className="tabular-nums">
                    -{formatCurrencyInr(billPreview.manharOfferDiscountInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    Membership Discount ({tierConfig.displayName}{" "}
                    {membershipSharePct}%)
                  </span>
                  <span className="tabular-nums">
                    -{formatCurrencyInr(billPreview.membershipDiscountInr)}
                  </span>
                </div>
                {billPreview.birthdayBenefitAmountInr > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Birthday Benefit</span>
                    <span className="tabular-nums">
                      -{formatCurrencyInr(billPreview.birthdayBenefitAmountInr)}
                    </span>
                  </div>
                )}
                {effectiveNinthRewardToggle &&
                  billPreview.voucherDiscountAmountInr > 0 && (
                    <div className="flex items-center justify-between">
                      <span>9th-Purchase Reward ({tierConfig.rewardTitle})</span>
                      <span className="tabular-nums">
                        -{formatCurrencyInr(billPreview.voucherDiscountAmountInr)}
                      </span>
                    </div>
                  )}
                {selectedVoucher && billPreview.voucherDiscountAmountInr > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Loyalty Reward ({selectedVoucher.rewardName})</span>
                    <span className="tabular-nums">
                      -{formatCurrencyInr(billPreview.voucherDiscountAmountInr)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#E5DFCF] pt-1.5 font-medium text-[#5B6662]">
                  <span>Final Payable Amount</span>
                  <span className="tabular-nums">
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
            disabled={!billPreview || submitting}
            onClick={handleOpenConfirm}
            className="flex-1 rounded-xl"
          >
            <CheckCircle2 className="size-4 text-[#D9AD52]" />
            <span>
              {billPreview
                ? `OK / Confirm Bill · Payable ${formatCurrencyInr(billPreview.finalPayableAmountInr)}`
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
            ? "Confirm Bill & 8-Badge Reward"
            : "Confirm Customer Bill"
        }
        description="Verify the four primary totals and supporting breakdown before recording this bill permanently."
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
          {billPreview && (
            <>
              {/* 4 Primary Values */}
              <div className="overflow-hidden rounded-xl border-2 border-[#063D2E] bg-white">
                <div className="divide-y divide-[#EFEADE] px-3.5">
                  <div className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-[#1C2321]">
                      Total Bill
                    </span>
                    <span className="font-serif text-base font-bold text-[#1C2321] tabular-nums">
                      {formatCurrencyInr(billPreview.totalBillInr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-[#1C2321]">
                      MANHAR Discount
                    </span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(billPreview.manharOfferDiscountInr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-[#1C2321]">
                      Membership Discount ({tierConfig.displayName}{" "}
                      {membershipSharePct}%)
                    </span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(billPreview.membershipDiscountInr)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between bg-[#063D2E] px-3.5 py-2.5 text-[#F8F5EC]">
                  <span className="font-bold uppercase">Total Saved</span>
                  <span className="font-serif text-lg font-bold text-[#D9AD52] tabular-nums">
                    {formatCurrencyInr(billPreview.totalSavedInr)}
                  </span>
                </div>
              </div>

              {/* Muted Supporting Details */}
              <div className="space-y-1 rounded-xl border border-[#EFEADE] bg-[#FAF8F2] px-3.5 py-2.5 text-[11px] text-[#7A847F]">
                <div className="flex items-center justify-between">
                  <span>Bill Number</span>
                  <span className="font-mono font-semibold text-[#063D2E]">
                    {manualBillNumberInput.trim()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Customer</span>
                  <span className="text-[#5B6662]">
                    {customer.fullName} ({customer.customerId})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Regular Items</span>
                  <span className="tabular-nums">
                    {formatCurrencyInr(billPreview.regularItemsAmountInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Offer Items</span>
                  <span className="tabular-nums">
                    {formatCurrencyInr(billPreview.offerItemsAmountInr)}
                  </span>
                </div>
                {billPreview.offerItemDiscountInr > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Offer Discount</span>
                    <span className="tabular-nums">
                      -{formatCurrencyInr(billPreview.offerItemDiscountInr)}
                    </span>
                  </div>
                )}
                {billPreview.birthdayBenefitAmountInr > 0 && (
                  <div className="flex items-center justify-between">
                    <span>Birthday Benefit</span>
                    <span className="tabular-nums">
                      -{formatCurrencyInr(billPreview.birthdayBenefitAmountInr)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#E5DFCF] pt-1 font-medium text-[#5B6662]">
                  <span>Final Payable Amount</span>
                  <span className="tabular-nums">
                    {formatCurrencyInr(billPreview.finalPayableAmountInr)}
                  </span>
                </div>
                {isExchangePurchase && (
                  <div className="flex items-center justify-between text-amber-900">
                    <span className="font-medium">Bill Type</span>
                    <span className="font-semibold">
                      Exchange Purchase (No Badge Eligible)
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-0.5">
                  <span>Loyalty Outcome</span>
                  <span className="text-[#063D2E]">
                    {isExchangePurchase
                      ? "Exchange purchase — no badge issued"
                      : effectiveNinthRewardToggle
                        ? `Redeem 9th-purchase reward & reset to 0/${threshold}`
                        : selectedVoucher
                          ? `Redeem voucher & reset to 0/${threshold}`
                          : willEarnBadge
                            ? `+1 badge (${collected} → ${collected + 1}/${threshold})`
                            : qualifiesForBadge && isCardFull
                              ? "Card full (reward kept)"
                              : "No badge"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Staff</span>
                  <span>
                    {staffName} ({staffRole === "admin" ? "Admin" : "Staff"})
                  </span>
                </div>
              </div>
            </>
          )}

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
