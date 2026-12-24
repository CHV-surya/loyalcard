"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ExternalLink,
  Gift,
  IndianRupee,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Ticket,
  X,
} from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { RewardImageBadge } from "@/components/shared/reward-image-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  formatCurrencyInr,
  formatIsoDate,
  getCustomerInitials,
} from "@/lib/customer-utils"
import {
  calculateRewardRedemption,
  getTierBadgeStyle,
} from "@/lib/membership-rules"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import type { Customer } from "@/types/customer"
import type {
  RedeemVoucherResult,
  RewardDefinition,
  RewardRedemption,
  RewardVoucher,
} from "@/types/reward"

interface VoucherRedemptionPanelProps {
  vouchers: RewardVoucher[]
  staffName: string
  staffRole: "admin" | "manager" | "staff"
  lookupVoucher: (code: string) => Promise<{
    voucher: RewardVoucher | null
    customer: Customer | null
    definition: RewardDefinition | null
    isExpired: boolean
  }>
  onRedeemVoucher: (params: {
    voucherCode: string
    staffName: string
    staffRole: "admin" | "manager" | "staff"
    originalPurchaseAmountInr?: number
    notes?: string
  }) => Promise<RedeemVoucherResult>
}

export function VoucherRedemptionPanel({
  vouchers,
  staffName,
  staffRole,
  lookupVoucher,
  onRedeemVoucher,
}: VoucherRedemptionPanelProps) {
  const [codeInput, setCodeInput] = React.useState("")
  const [searchedCode, setSearchedCode] = React.useState("")
  const [purchaseAmountInput, setPurchaseAmountInput] = React.useState("")
  const [amountError, setAmountError] = React.useState<string | null>(null)
  const [notes, setNotes] = React.useState("")
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [lookingUp, setLookingUp] = React.useState(false)
  const [redeeming, setRedeeming] = React.useState(false)
  const [lookup, setLookup] = React.useState<{
    voucher: RewardVoucher | null
    customer: Customer | null
    definition: RewardDefinition | null
    isExpired: boolean
  } | null>(null)
  const [lastReceipt, setLastReceipt] = React.useState<RewardRedemption | null>(
    null
  )

  const eligibleQuickList = React.useMemo(
    () => vouchers.filter((v) => v.status === "eligible").slice(0, 5),
    [vouchers]
  )

  const runLookup = React.useCallback(
    async (cleaned: string) => {
      setLookingUp(true)
      setSearchedCode(cleaned)
      const result = await lookupVoucher(cleaned)
      setLookup(result)
      setLookingUp(false)
    },
    [lookupVoucher]
  )

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const cleaned = codeInput.trim().toUpperCase()
    if (!cleaned) return
    setLastReceipt(null)
    void runLookup(cleaned)
  }

  const handleQuickSelect = (voucherCode: string) => {
    setCodeInput(voucherCode)
    setLastReceipt(null)
    setNotes("")
    void runLookup(voucherCode)
  }

  const handleConfirmRedeem = async () => {
    if (!lookup?.voucher) return
    const parsedBill =
      purchaseAmountInput.trim() === ""
        ? undefined
        : Number.parseFloat(purchaseAmountInput.trim())
    setRedeeming(true)
    try {
      const res = await onRedeemVoucher({
        voucherCode: lookup.voucher.voucherCode,
        staffName,
        staffRole,
        originalPurchaseAmountInr:
          typeof parsedBill === "number" && !Number.isNaN(parsedBill)
            ? parsedBill
            : undefined,
        notes: notes.trim() || undefined,
      })
      setConfirmOpen(false)

      if (!res.ok) {
        vastraToast.error("Redemption blocked", res.error)
        return
      }

      setLastReceipt(res.redemption)
      setPurchaseAmountInput("")
      setAmountError(null)
      setNotes("")
      // Refresh verified voucher state from server
      await runLookup(res.redemption.voucherCode)
      vastraToast.success(
        res.cycleResetApplied
          ? "Reward redeemed & new badge cycle started"
          : "Reward voucher redeemed",
        `${res.redemption.redemptionId} · ${res.redemption.rewardName} for ${res.redemption.customerName}.`
      )
    } finally {
      setRedeeming(false)
    }
  }

  const voucher = lookup?.voucher ?? null
  const customer = lookup?.customer ?? null
  const definition = lookup?.definition ?? null
  const isExpired = lookup?.isExpired ?? false
  const isAlreadyRedeemed = voucher?.status === "redeemed"
  const isRedeemable =
    Boolean(voucher) &&
    Boolean(customer) &&
    voucher?.status === "eligible" &&
    !isExpired

  const requiresBillCalculation =
    voucher?.rewardTypeSnapshot === "percentage_discount" ||
    voucher?.rewardTypeSnapshot === "free_purchase_cap"

  const parsedBillAmount =
    purchaseAmountInput.trim() === ""
      ? undefined
      : Number.parseFloat(purchaseAmountInput.trim())

  const liveCalculation =
    voucher &&
    typeof parsedBillAmount === "number" &&
    !Number.isNaN(parsedBillAmount) &&
    parsedBillAmount > 0
      ? calculateRewardRedemption({
          originalPurchaseAmountInr: parsedBillAmount,
          rewardType: voucher.rewardTypeSnapshot ?? "catalogue",
          rewardPercent: voucher.rewardPercentSnapshot ?? null,
          rewardMaxValueInr: voucher.rewardMaxValueSnapshotInr ?? null,
        })
      : null

  const handleOpenRedeemConfirm = () => {
    if (requiresBillCalculation) {
      if (
        typeof parsedBillAmount !== "number" ||
        Number.isNaN(parsedBillAmount) ||
        parsedBillAmount <= 0
      ) {
        setAmountError(
          "Enter the customer's original purchase amount (above ₹0) to calculate discount & final payable."
        )
        return
      }
    }
    setAmountError(null)
    setConfirmOpen(true)
  }

  const willResetCycle = Boolean(
    voucher &&
      customer &&
      (voucher.resetsLoyaltyCycle ||
        voucher.requiredStamps >= (customer.stampsPerCard || 8))
  )

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Voucher Code Lookup */}
      <SurfaceCard tone="white" padding="md" className="space-y-4 xl:col-span-5">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Counter Redemption
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Verify Voucher Code
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            Enter the patron&apos;s unique MANHAR voucher code to verify eligibility before confirming redemption.
          </p>
        </div>

        <form onSubmit={handleSearch} className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#5B6662]" />
            <Input
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="e.g. VST-GIFT-1042-C1"
              aria-label="Enter voucher code"
              className="pl-10 pr-9 font-mono text-sm uppercase placeholder:font-sans placeholder:normal-case"
            />
            {codeInput && (
              <button
                type="button"
                onClick={() => {
                  setCodeInput("")
                  setSearchedCode("")
                  setLastReceipt(null)
                }}
                className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#5B6662] hover:text-[#1C2321]"
                aria-label="Clear voucher input"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={lookingUp}
            className="w-full rounded-xl"
          >
            <Ticket className="size-4 text-[#D9AD52]" />
            <span>
              {lookingUp ? "Verifying Voucher..." : "Lookup & Verify Voucher"}
            </span>
          </Button>
        </form>

        {/* Active Eligible Vouchers Quick-Select */}
        <div className="space-y-2 rounded-xl border border-dashed border-[#D8D0BE] bg-[#FDFBF7] p-3.5">
          <p className="text-[11px] font-semibold text-[#063D2E]">
            Currently Eligible Vouchers ({eligibleQuickList.length})
          </p>
          {eligibleQuickList.length === 0 ? (
            <p className="text-xs text-[#5B6662]">
              No pending eligible vouchers. Issue stamps on Scan & Stamp to unlock vouchers.
            </p>
          ) : (
            <div className="space-y-1.5">
              {eligibleQuickList.map((item) => (
                <button
                  key={item.voucherCode}
                  type="button"
                  onClick={() => handleQuickSelect(item.voucherCode)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E5DFCF] bg-white px-3 py-2 text-left text-xs transition-colors hover:border-[#063D2E]/40 hover:bg-[#F8F5EC]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#1C2321]">
                      {item.rewardName}
                    </p>
                    <p className="truncate text-[11px] text-[#5B6662]">
                      {item.customerName} ({item.membershipId})
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#063D2E]">
                    {item.voucherCode}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </SurfaceCard>

      {/* Right: Verification & Confirmation Panel */}
      <SurfaceCard
        tone="white"
        padding="md"
        className="flex flex-col justify-between gap-5 xl:col-span-7"
      >
        {!searchedCode ? (
          <EmptyState
            icon={<Ticket className="size-6" />}
            badge="In-Store Verification"
            title="Enter a Voucher Code to Begin"
            description="Verify patron identity, reward details, and expiry before confirming a single-use store redemption."
          />
        ) : !voucher ? (
          <EmptyState
            icon={<AlertTriangle className="size-6 text-destructive" />}
            badge="Voucher Not Found"
            title={`No Voucher Matches "${searchedCode}"`}
            description="Double-check the voucher code shown on the customer's MANHAR Rewards screen."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchedCode("")
                  setCodeInput("")
                }}
              >
                Try Another Code
              </Button>
            }
          />
        ) : (
          <>
            <div className="space-y-4">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                    Voucher Verification
                  </p>
                  <h3 className="mt-0.5 font-mono text-lg font-bold text-[#063D2E]">
                    {voucher.voucherCode}
                  </h3>
                </div>

                <StatusBadge
                  tone={
                    isRedeemable
                      ? "success"
                      : isAlreadyRedeemed
                        ? "gold"
                        : "warning"
                  }
                >
                  {isRedeemable
                    ? "Valid & Eligible"
                    : isAlreadyRedeemed
                      ? "Already Redeemed"
                      : "Expired"}
                </StatusBadge>
              </div>

              {/* Receipt Banner when just redeemed */}
              {lastReceipt && lastReceipt.voucherCode === voucher.voucherCode && (
                <div
                  role="status"
                  className="rounded-2xl border border-[#063D2E]/25 bg-[#E7F3EE] p-4 text-xs text-[#022B20]"
                >
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-4.5 shrink-0 text-[#063D2E]" />
                    <div className="space-y-1">
                      <p className="font-bold text-[#063D2E]">
                        Redemption Confirmed ({lastReceipt.redemptionId})
                      </p>
                      <p>
                        Redeemed by <strong>{lastReceipt.staffName}</strong> on{" "}
                        {formatIsoDate(lastReceipt.redeemedDate)} at{" "}
                        {lastReceipt.redeemedTime}.
                        {lastReceipt.cycleResetApplied &&
                          " Loyalty card has been reset to 0/8 for a fresh cycle while preserving all historical records."}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Already Redeemed / Expired Guard Banner */}
              {isAlreadyRedeemed &&
                lastReceipt?.voucherCode !== voucher.voucherCode && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <p>
                      <strong>Cannot reuse voucher.</strong> This code was
                      already redeemed on{" "}
                      {formatIsoDate(voucher.redeemedDate ?? "")} at{" "}
                      {voucher.redeemedTime ?? "—"} by{" "}
                      <strong>{voucher.redeemedByStaff ?? "store staff"}</strong>.
                    </p>
                  </div>
                )}

              {isExpired && !isAlreadyRedeemed && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive"
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <p>
                    This voucher expired on{" "}
                    <strong>{formatIsoDate(voucher.expiryDate)}</strong> and is
                    no longer valid for redemption.
                  </p>
                </div>
              )}

              {/* Customer Verification Strip */}
              {customer && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#D9AD52]/35 bg-[#063D2E] p-4 text-[#F8F5EC]">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar size="default" className="size-11 border border-[#D9AD52]">
                      <AvatarFallback className="bg-[#022B20] font-serif text-sm font-semibold text-[#D9AD52]">
                        {getCustomerInitials(customer.fullName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-serif text-base font-semibold">
                          {customer.fullName}
                        </p>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase",
                            getTierBadgeStyle(customer.tier).badgeClass
                          )}
                        >
                          <Award className="size-3" />
                          {customer.tier}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-[#F8F5EC]/75">
                        <span className="font-mono text-[#D9AD52]">
                          {customer.customerId}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3 text-[#D9AD52]" />
                          {customer.phone}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Link
                    href={`${ROUTES.admin.customers}/${customer.id}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#F8F5EC]/20 bg-[#022B20] px-2.5 py-1 text-[11px] font-medium text-[#F8F5EC] hover:border-[#D9AD52]"
                  >
                    <span>Profile</span>
                    <ExternalLink className="size-3 text-[#D9AD52]" />
                  </Link>
                </div>
              )}

              {/* Reward Details */}
              <div className="flex items-start gap-3.5 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
                <RewardImageBadge
                  preset={definition?.imagePreset ?? "gift-credit"}
                  customImageDataUrl={definition?.customImageDataUrl}
                  alt={voucher.rewardName}
                  size="sm"
                />
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-serif text-base font-semibold text-[#1C2321]">
                      {voucher.rewardName}
                    </h4>
                    <StatusBadge tone="gold">{voucher.rewardCategory}</StatusBadge>
                  </div>
                  <p className="text-[#5B6662]">
                    Required Stamps: <strong>{voucher.requiredStamps}</strong> ·
                    Issued {formatIsoDate(voucher.issuedDate)} · Expires{" "}
                    <strong>{formatIsoDate(voucher.expiryDate)}</strong>
                  </p>
                </div>
              </div>

              {/* Cycle Reset Notice */}
              {isRedeemable && willResetCycle && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#D9AD52]/55 bg-[#F3E8CE]/45 p-3.5 text-xs text-[#022B20]">
                  <RotateCcw className="mt-0.5 size-4 shrink-0 text-[#B58A33]" />
                  <p className="leading-relaxed">
                    <strong>Loyalty Cycle Reset:</strong> Confirming this
                    redemption will reset{" "}
                    <strong>{customer?.fullName}&apos;s</strong> card from{" "}
                    {customer?.currentStamps}/{customer?.stampsPerCard} to{" "}
                    <strong>0/{customer?.stampsPerCard}</strong> so they begin a
                    new cycle. All historical stamps and visits are preserved.
                  </p>
                </div>
              )}

              {/* Bill Calculation Input & Live Preview */}
              {isRedeemable && (
                <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="redemption-purchase-amount"
                      className="text-xs font-medium text-[#1C2321]"
                    >
                      Original Purchase Amount (₹){" "}
                      {requiresBillCalculation ? (
                        <span className="font-semibold text-destructive">*</span>
                      ) : (
                        <span className="font-normal text-[#7A847F]">
                          (Optional)
                        </span>
                      )}
                    </Label>
                    <div className="relative">
                      <IndianRupee className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
                      <Input
                        id="redemption-purchase-amount"
                        type="number"
                        min="1"
                        step="1"
                        value={purchaseAmountInput}
                        onChange={(e) => {
                          setPurchaseAmountInput(e.target.value)
                          if (amountError) setAmountError(null)
                        }}
                        placeholder="e.g. 1200"
                        className="bg-white pl-8.5 text-sm"
                      />
                    </div>
                    {amountError && (
                      <p className="text-[11px] font-medium text-destructive">
                        {amountError}
                      </p>
                    )}
                  </div>

                  {liveCalculation && (
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#D9AD52]/40 bg-white p-3 text-center text-xs tabular-nums">
                      <div>
                        <p className="text-[10px] text-[#7A847F] uppercase">
                          Original Bill
                        </p>
                        <p className="mt-0.5 font-semibold text-[#1C2321]">
                          {formatCurrencyInr(
                            liveCalculation.originalPurchaseAmountInr
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#7A847F] uppercase">
                          Reward Applied
                        </p>
                        <p className="mt-0.5 font-semibold text-[#063D2E]">
                          -
                          {formatCurrencyInr(
                            liveCalculation.discountOrRewardValueInr
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#7A847F] uppercase">
                          Final Payable
                        </p>
                        <p className="mt-0.5 font-bold text-[#063D2E]">
                          {formatCurrencyInr(
                            liveCalculation.finalPayableAmountInr
                          )}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="redemption-notes"
                      className="text-xs font-medium text-[#1C2321]"
                    >
                      Counter Note{" "}
                      <span className="font-normal text-[#7A847F]">
                        (Optional)
                      </span>
                    </Label>
                    <Input
                      id="redemption-notes"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Verified at billing counter"
                      className="bg-white text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Action Row */}
            <div className="flex flex-col gap-2.5 border-t border-[#EFEADE] pt-4 sm:flex-row">
              <Button
                type="button"
                variant="default"
                size="lg"
                disabled={!isRedeemable}
                onClick={handleOpenRedeemConfirm}
                className="flex-1 rounded-xl"
              >
                <ShieldCheck className="size-4 text-[#D9AD52]" />
                <span>
                  {isRedeemable
                    ? "Confirm Store Redemption"
                    : isAlreadyRedeemed
                      ? "Voucher Already Redeemed"
                      : "Voucher Not Eligible"}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => {
                  setCodeInput("")
                  setSearchedCode("")
                  setLastReceipt(null)
                }}
                className="rounded-xl"
              >
                Clear
              </Button>
            </div>
          </>
        )}
      </SurfaceCard>

      {/* Final Confirmation Modal */}
      <VastraModal
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Confirm Reward Redemption"
        description="Once confirmed, this voucher will be permanently marked as redeemed and cannot be reused."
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
              disabled={redeeming}
              onClick={() => void handleConfirmRedeem()}
            >
              {redeeming ? "Confirming..." : "Mark Redeemed"}
            </Button>
          </>
        }
      >
        {voucher && customer && (
          <div className="space-y-3 text-xs">
            <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Voucher Code</span>
                <span className="font-mono font-bold text-[#063D2E]">
                  {voucher.voucherCode}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Reward</span>
                <span className="font-semibold text-[#1C2321]">
                  {voucher.rewardName}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Patron</span>
                <span className="font-semibold text-[#1C2321]">
                  {customer.fullName} ({customer.customerId})
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-[#5B6662]">Staff Member</span>
                <span className="font-medium text-[#1C2321]">
                  {staffName} ({staffRole === "admin" ? "Admin" : "Staff"})
                </span>
              </div>
              {liveCalculation && (
                <>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#5B6662]">Original Purchase</span>
                    <span className="font-semibold text-[#1C2321] tabular-nums">
                      {formatCurrencyInr(
                        liveCalculation.originalPurchaseAmountInr
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="text-[#5B6662]">
                      Discount / Reward Value
                    </span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      -
                      {formatCurrencyInr(
                        liveCalculation.discountOrRewardValueInr
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-[#1C2321]">
                      Final Payable Amount
                    </span>
                    <span className="font-bold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(liveCalculation.finalPayableAmountInr)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {willResetCycle && (
              <div className="flex items-center gap-2 rounded-xl border border-[#D9AD52]/50 bg-[#F3E8CE]/60 p-3 text-[#022B20]">
                <Gift className="size-4 shrink-0 text-[#B58A33]" />
                <span>
                  This redemption will reset the patron&apos;s loyalty card to{" "}
                  <strong>0/{customer.stampsPerCard} stamps</strong>.
                </span>
              </div>
            )}
          </div>
        )}
      </VastraModal>
    </div>
  )
}
