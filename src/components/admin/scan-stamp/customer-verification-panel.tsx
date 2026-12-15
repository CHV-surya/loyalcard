"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ExternalLink,
  Gift,
  IndianRupee,
  Phone,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Stamp,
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
import { formatCurrencyInr, getCustomerInitials } from "@/lib/customer-utils"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  isQualifyingPurchase,
  normalizeTierCode,
} from "@/lib/membership-rules"
import type { Customer } from "@/types/customer"
import type { IssueStampResult, StampTransactionRecord } from "@/types/stamp"
import { cn } from "@/lib/utils"

interface CustomerVerificationPanelProps {
  customer: Customer | null
  verificationSource: "qr" | "manual" | null
  staffName: string
  staffRole: "admin" | "staff"
  lastIssuedTx: StampTransactionRecord | null
  issueError: string | null
  onIssueStamp: (params: {
    purchaseAmountInr?: number
    purchaseNote?: string
  }) => Promise<IssueStampResult> | IssueStampResult
  onClearCustomer: () => void
}

export function CustomerVerificationPanel({
  customer,
  verificationSource,
  staffName,
  staffRole,
  lastIssuedTx,
  issueError,
  onIssueStamp,
  onClearCustomer,
}: CustomerVerificationPanelProps) {
  const [purchaseAmount, setPurchaseAmount] = React.useState("")
  const [purchaseNote, setPurchaseNote] = React.useState("")
  const [amountError, setAmountError] = React.useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [issuing, setIssuing] = React.useState(false)

  if (!customer) {
    return (
      <SurfaceCard tone="white" padding="md" className="flex h-full flex-col justify-center">
        <EmptyState
          icon={<ScanLine className="size-6" />}
          badge="Step 1 · Identify Patron"
          title="Waiting for Customer Verification"
          description="Scan a patron's MANHAR QR pass using the camera or enter their Membership ID to verify loyalty status before issuing a stamp."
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
  const willCompleteCard = collected + 1 >= threshold
  const minQualifyingPurchase = tierConfig.minQualifyingPurchaseInr

  const parsedAmount =
    purchaseAmount.trim() === ""
      ? undefined
      : Number.parseFloat(purchaseAmount.trim())
  const amountQualifies =
    typeof parsedAmount === "number" &&
    isQualifyingPurchase(parsedAmount, minQualifyingPurchase)

  const handleOpenConfirm = () => {
    if (
      purchaseAmount.trim() === "" ||
      typeof parsedAmount !== "number" ||
      Number.isNaN(parsedAmount) ||
      parsedAmount <= 0
    ) {
      setAmountError(
        `Enter the customer's purchase amount (must be strictly above ₹${minQualifyingPurchase.toLocaleString("en-IN")} for ${tierConfig.displayName}).`
      )
      return
    }
    if (!isQualifyingPurchase(parsedAmount, minQualifyingPurchase)) {
      setAmountError(
        `₹${parsedAmount.toLocaleString("en-IN")} does not qualify for ${tierConfig.displayName}. Purchase must be strictly above ₹${minQualifyingPurchase.toLocaleString("en-IN")}.`
      )
      return
    }
    setAmountError(null)
    setConfirmOpen(true)
  }

  const handleConfirmIssue = async () => {
    setIssuing(true)
    try {
      const result = await onIssueStamp({
        purchaseAmountInr: parsedAmount,
        purchaseNote: purchaseNote.trim() || undefined,
      })
      setConfirmOpen(false)
      if (result.ok) {
        setPurchaseAmount("")
        setPurchaseNote("")
      }
    } finally {
      setIssuing(false)
    }
  }

  return (
    <>
      <SurfaceCard tone="white" padding="md" className="flex h-full flex-col justify-between gap-5">
        <div className="space-y-5">
          {/* Verification Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                Step 2 · Verify Patron
              </p>
              <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
                Customer Verification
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

          {/* Patron Identity Banner */}
          <div className="rounded-2xl border border-[#D9AD52]/40 bg-[#063D2E] p-4 text-[#F8F5EC]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <Avatar size="lg" className="size-12 shrink-0 border-2 border-[#D9AD52]">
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
                    Fee: ₹{tierConfig.membershipFeeInr.toLocaleString("en-IN")} ·
                    Qualifying Purchase:{" "}
                    <strong className="text-[#D9AD52]">
                      Above ₹
                      {minQualifyingPurchase.toLocaleString("en-IN")}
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

          {/* Success Confirmation Banner (when stamp just issued) */}
          {lastIssuedTx && lastIssuedTx.customerId === customer.id && (
            <div
              role="status"
              className="rounded-2xl border border-[#063D2E]/25 bg-[#E7F3EE] p-4 text-[#022B20]"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#063D2E]" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#063D2E]">
                      {lastIssuedTx.status === "card_completed"
                        ? `Stamp Issued — ${VASTRA_STAMP_RULES.completionRewardTitle} Unlocked!`
                        : `1 Stamp Successfully Issued`}
                    </p>
                    <span className="font-mono text-[11px] font-semibold text-[#063D2E]">
                      {lastIssuedTx.transactionId}
                    </span>
                  </div>
                  <p className="text-xs text-[#1C2321]">
                    Updated balance:{" "}
                    <strong>
                      {lastIssuedTx.newStamps} / {lastIssuedTx.stampsThreshold} stamps
                    </strong>
                    . Customer card, home screen, visit history, and loyalty notification are now synced.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Error Banner (e.g. duplicate cooldown or card full) */}
          {issueError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p className="leading-relaxed font-medium">{issueError}</p>
            </div>
          )}

          {/* Loyalty Progress & Eligibility */}
          <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#1C2321]">
                  Current Loyalty Progress
                </p>
                <p className="text-[11px] text-[#5B6662]">
                  {tierConfig.displayName} Rule: Purchase above ₹
                  {minQualifyingPurchase.toLocaleString("en-IN")} = 1 badge ·{" "}
                  {threshold} badges = {tierConfig.rewardTitle}
                </p>
              </div>
              <span className="font-serif text-lg font-semibold text-[#063D2E] tabular-nums">
                {collected} / {threshold}
              </span>
            </div>

            {/* 8-Slot Visual Stamp Grid */}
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

            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <div className="rounded-xl border border-[#EFEADE] bg-white p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">Collected</p>
                <p className="mt-0.5 font-semibold text-[#063D2E] tabular-nums">
                  {collected} stamps
                </p>
              </div>
              <div className="rounded-xl border border-[#EFEADE] bg-white p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">Remaining</p>
                <p className="mt-0.5 font-semibold text-[#1C2321] tabular-nums">
                  {remaining} left
                </p>
              </div>
              <div className="rounded-xl border border-[#EFEADE] bg-white p-2.5">
                <p className="text-[10px] text-[#7A847F] uppercase">Progress</p>
                <p className="mt-0.5 font-semibold text-[#B58A33] tabular-nums">
                  {progressPct}%
                </p>
              </div>
            </div>

            {/* Reward Eligibility Status */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-white px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Award className="size-4 shrink-0 text-[#D9AD52]" />
                <span className="font-medium text-[#1C2321]">
                  {isCardFull
                    ? `Eligible for ${tierConfig.rewardTitle}`
                    : `${customer.availableRewards} active perk${
                        customer.availableRewards === 1 ? "" : "s"
                      } · ${remaining} badge${remaining === 1 ? "" : "s"} to ${tierConfig.rewardTitle}`}
                </span>
              </div>
              <StatusBadge tone={isCardFull ? "gold" : "forest"}>
                {isCardFull ? "Card Full" : "Eligible"}
              </StatusBadge>
            </div>
          </div>

          {/* Qualifying Purchase Inputs */}
          {!isCardFull ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="stamp-purchase-amount"
                    className="text-xs font-medium text-[#1C2321]"
                  >
                    Purchase Amount (₹){" "}
                    <span className="font-semibold text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <IndianRupee className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                    <Input
                      id="stamp-purchase-amount"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={purchaseAmount}
                      onChange={(e) => {
                        setPurchaseAmount(e.target.value)
                        if (amountError) setAmountError(null)
                      }}
                      placeholder={`Above ₹${minQualifyingPurchase.toLocaleString("en-IN")}`}
                      className="pl-8.5 text-sm"
                    />
                  </div>
                  {amountError ? (
                    <p className="text-[11px] font-medium text-destructive">
                      {amountError}
                    </p>
                  ) : typeof parsedAmount === "number" &&
                    !Number.isNaN(parsedAmount) &&
                    parsedAmount > 0 ? (
                    amountQualifies ? (
                      <p className="text-[11px] font-semibold text-[#063D2E]">
                        Qualifies for 1 {tierConfig.displayName} badge (above ₹
                        {minQualifyingPurchase.toLocaleString("en-IN")}).
                      </p>
                    ) : (
                      <p className="text-[11px] font-medium text-destructive">
                        Does not qualify — must be strictly above ₹
                        {minQualifyingPurchase.toLocaleString("en-IN")} (₹
                        {minQualifyingPurchase.toLocaleString("en-IN")} does not
                        qualify).
                      </p>
                    )
                  ) : (
                    <p className="text-[11px] text-[#7A847F]">
                      Required: strictly above ₹
                      {minQualifyingPurchase.toLocaleString("en-IN")} for{" "}
                      {tierConfig.displayName}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="stamp-purchase-note"
                    className="text-xs font-medium text-[#1C2321]"
                  >
                    Garment / Note{" "}
                    <span className="font-normal text-[#7A847F]">(Optional)</span>
                  </Label>
                  <div className="relative">
                    <ReceiptText className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                    <Input
                      id="stamp-purchase-note"
                      type="text"
                      maxLength={100}
                      value={purchaseNote}
                      onChange={(e) => setPurchaseNote(e.target.value)}
                      placeholder="e.g. Handwoven Linen Kurta"
                      className="pl-8.5 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#D9AD52]/60 bg-[#F3E8CE]/45 p-3.5 text-xs text-[#022B20]">
              <Gift className="mt-0.5 size-4 shrink-0 text-[#B58A33]" />
              <p className="leading-relaxed">
                <strong>Maximum badges reached ({threshold}/{threshold}).</strong>{" "}
                {customer.fullName} has unlocked{" "}
                <strong>{tierConfig.rewardTitle}</strong>.{" "}
                <Link
                  href={ROUTES.admin.rewards}
                  className="font-semibold text-[#063D2E] underline underline-offset-4"
                >
                  Redeem their voucher on the Rewards page
                </Link>{" "}
                to start a fresh {threshold}-badge cycle.
              </p>
            </div>
          )}
        </div>

        {/* Bottom Primary Action Row */}
        <div className="flex flex-col gap-2.5 border-t border-[#EFEADE] pt-4 sm:flex-row">
          <Button
            type="button"
            variant="default"
            size="lg"
            disabled={isCardFull}
            onClick={handleOpenConfirm}
            className="flex-1 rounded-xl"
          >
            <Stamp className="size-4 text-[#D9AD52]" />
            <span>
              {isCardFull
                ? "Card Full (8 / 8 Stamps)"
                : `Issue 1 Stamp (${collected} → ${collected + 1}/${threshold})`}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onClearCustomer}
            className="rounded-xl"
          >
            Scan Next
          </Button>
        </div>
      </SurfaceCard>

      {/* Explicit Confirmation Modal (Prevents Accidental Duplicate Stamping) */}
      <VastraModal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm Stamp Issuance"
        description="Verify patron identity and purchase details before recording this stamp transaction."
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={issuing}
              onClick={() => void handleConfirmIssue()}
            >
              {issuing ? "Issuing..." : "Confirm & Issue Stamp"}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5">
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Patron</span>
              <span className="font-semibold text-[#1C2321]">
                {customer.fullName} ({customer.customerId})
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Stamp Update</span>
              <span className="font-semibold text-[#063D2E] tabular-nums">
                {collected}/{threshold} → {collected + 1}/{threshold} (+1 stamp)
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="text-[#5B6662]">Staff Responsible</span>
              <span className="font-medium text-[#1C2321]">
                {staffName} ({staffRole === "admin" ? "Admin" : "Staff"})
              </span>
            </div>
            {typeof parsedAmount === "number" && !Number.isNaN(parsedAmount) && (
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Purchase Amount</span>
                <span className="font-semibold text-[#1C2321] tabular-nums">
                  {formatCurrencyInr(parsedAmount)}
                </span>
              </div>
            )}
            {purchaseNote.trim() && (
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Purchase Note</span>
                <span className="max-w-[200px] truncate font-medium text-[#1C2321]">
                  {purchaseNote.trim()}
                </span>
              </div>
            )}
          </div>

          {willCompleteCard && (
            <div className="flex items-center gap-2 rounded-xl border border-[#D9AD52]/50 bg-[#F3E8CE]/60 p-3 text-[#022B20]">
              <Gift className="size-4 shrink-0 text-[#B58A33]" />
              <span>
                This badge completes the {threshold}-badge{" "}
                {tierConfig.displayName} card and unlocks{" "}
                <strong>{tierConfig.rewardTitle}</strong>!
              </span>
            </div>
          )}
        </div>
      </VastraModal>
    </>
  )
}
