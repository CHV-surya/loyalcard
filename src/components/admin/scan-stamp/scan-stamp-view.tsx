"use client"

import * as React from "react"
import Link from "next/link"
import { Smartphone, Sparkles, UserCheck } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { QrCameraScanner } from "@/components/admin/scan-stamp/qr-camera-scanner"
import { ManualMemberLookup } from "@/components/admin/scan-stamp/manual-member-lookup"
import { CustomerVerificationPanel } from "@/components/admin/scan-stamp/customer-verification-panel"
import { BillingHistoryTable } from "@/components/admin/scan-stamp/billing-history-table"
import { useCustomers } from "@/hooks/use-customers"
import { useBilling } from "@/hooks/use-billing"
import { useStoreAuth } from "@/hooks/use-auth"
import { useStoreSettings } from "@/hooks/use-store-settings"
import {
  parseManualMembershipInput,
  parseVastraQrPayload,
} from "@/lib/qr-utils"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { BirthdayBenefitEligibility } from "@/lib/manhar-benefits"
import type {
  ConfirmBillResult,
  EligibleVoucherSummary,
} from "@/types/billing"
import { cn } from "@/lib/utils"

type ConfirmedBillSuccess = Extract<ConfirmBillResult, { ok: true }>

export function ScanStampView() {
  const { user } = useStoreAuth()
  const { storeInfo } = useStoreSettings()
  const { customers } = useCustomers()
  const { bills, isLoading: billsLoading, validateQrOrMemberId, confirmBill } =
    useBilling()

  const [verifiedCustomerSnapshot, setVerifiedCustomerSnapshot] =
    React.useState<(typeof customers)[number] | null>(null)
  const [verifiedCustomerId, setVerifiedCustomerId] = React.useState<
    string | null
  >(null)
  const [eligibleVouchers, setEligibleVouchers] = React.useState<
    EligibleVoucherSummary[]
  >([])
  const [birthdayBenefit, setBirthdayBenefit] = React.useState<
    BirthdayBenefitEligibility | undefined
  >(undefined)
  const [
    isFirstSilverPurchaseDiscountExcluded,
    setIsFirstSilverPurchaseDiscountExcluded,
  ] = React.useState(false)
  const [verificationSource, setVerificationSource] = React.useState<
    "qr" | "manual" | null
  >(null)
  const [scanError, setScanError] = React.useState<string | null>(null)
  const [manualError, setManualError] = React.useState<string | null>(null)
  const [billError, setBillError] = React.useState<string | null>(null)
  const [lastBillResult, setLastBillResult] =
    React.useState<ConfirmedBillSuccess | null>(null)

  const verifiedCustomer = React.useMemo(
    () =>
      verifiedCustomerId
        ? customers.find((c) => c.id === verifiedCustomerId) ??
          verifiedCustomerSnapshot
        : null,
    [customers, verifiedCustomerId, verifiedCustomerSnapshot]
  )

  const resolveMemberOnServer = React.useCallback(
    async (rawPayload: string, source: "qr" | "manual") => {
      const res = await validateQrOrMemberId(rawPayload, source)
      if (!res.ok) {
        if (source === "qr") setScanError(res.error)
        else setManualError(res.error)
        setVerifiedCustomerId(null)
        setVerifiedCustomerSnapshot(null)
        setEligibleVouchers([])
        setIsFirstSilverPurchaseDiscountExcluded(false)
        setVerificationSource(null)
        setLastBillResult(null)
        vastraToast.error("Unknown member", res.error)
        return
      }

      setScanError(null)
      setManualError(null)
      setBillError(null)
      setLastBillResult(null)
      setVerifiedCustomerId(res.customer.id)
      setVerifiedCustomerSnapshot(res.customer)
      setEligibleVouchers(res.eligibleVouchers)
      setBirthdayBenefit(res.birthdayBenefit)
      setIsFirstSilverPurchaseDiscountExcluded(
        res.isFirstSilverPurchaseDiscountExcluded
      )
      setVerificationSource(source)

      vastraToast.success(
        `Member verified: ${res.customer.fullName}`,
        `${res.customer.customerId} · ${res.customer.tier} · ${res.customer.currentStamps}/${res.customer.stampsPerCard} badges${
          res.eligibleVouchers.length > 0
            ? ` · ${res.eligibleVouchers.length} reward available`
            : ""
        }`
      )
    },
    [validateQrOrMemberId]
  )

  const handleQrDecoded = React.useCallback(
    (rawPayload: string) => {
      setManualError(null)
      const parsed = parseVastraQrPayload(rawPayload)
      if (!parsed.valid) {
        setScanError(parsed.error)
        setVerifiedCustomerId(null)
        setVerifiedCustomerSnapshot(null)
        setEligibleVouchers([])
        setIsFirstSilverPurchaseDiscountExcluded(false)
        setVerificationSource(null)
        vastraToast.error("Invalid QR code", parsed.error)
        return
      }
      void resolveMemberOnServer(rawPayload, "qr")
    },
    [resolveMemberOnServer]
  )

  const handleManualLookup = React.useCallback(
    (rawInput: string) => {
      setScanError(null)
      const parsed = parseManualMembershipInput(rawInput)
      if (!parsed.valid) {
        setManualError(parsed.error)
        return
      }
      void resolveMemberOnServer(parsed.membershipId, "manual")
    },
    [resolveMemberOnServer]
  )

  const handleConfirmBill = React.useCallback(
    async (params: {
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
    }): Promise<ConfirmBillResult> => {
      if (!verifiedCustomer) {
        const errResult: ConfirmBillResult = {
          ok: false,
          code: "UNKNOWN_CUSTOMER",
          error: "Scan or verify a customer before confirming a bill.",
        }
        setBillError(errResult.error)
        return errResult
      }

      const result = await confirmBill({
        customerId: verifiedCustomer.id,
        manualBillNumber: params.manualBillNumber,
        regularItemsAmountInr: params.regularItemsAmountInr,
        offerItemsAmountInr: params.offerItemsAmountInr,
        originalAmountInr: params.originalAmountInr,
        manharOfferDiscountInr: params.manharOfferDiscountInr,
        offerItemDiscountInr: params.offerItemDiscountInr,
        applyVoucherCode: params.applyVoucherCode,
        applyNinthPurchaseReward: params.applyNinthPurchaseReward,
        applyBirthdayBenefit: params.applyBirthdayBenefit,
        isExchangePurchase: params.isExchangePurchase,
        source: verificationSource === "manual" ? "manual_lookup" : "qr_scan",
        idempotencyKey: params.idempotencyKey,
      })

      if (!result.ok) {
        setBillError(result.error)
        vastraToast.error("Bill could not be confirmed", result.error)
        return result
      }

      setBillError(null)
      setLastBillResult(result)
      setEligibleVouchers(result.eligibleVouchers)
      if (result.isFirstSilverPurchaseDiscountExcludedNext !== undefined) {
        setIsFirstSilverPurchaseDiscountExcluded(
          result.isFirstSilverPurchaseDiscountExcludedNext
        )
      }
      if (result.birthdayBenefit) {
        setBirthdayBenefit(result.birthdayBenefit)
      }
      setVerifiedCustomerSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentStamps: result.currentStamps,
              stampsPerCard: result.stampsPerCard,
              isEligibleForNinthReward:
                result.isEligibleForNinthReward ??
                result.currentStamps >= result.stampsPerCard,
              totalStampsEarned:
                prev.totalStampsEarned + (result.badgeEarned ? 1 : 0),
              totalRewardsRedeemed:
                prev.totalRewardsRedeemed + (result.rewardRedeemed ? 1 : 0),
              availableRewards: result.eligibleVouchers.length,
              totalVisits: prev.totalVisits + 1,
            }
          : prev
      )

      if (result.rewardRedeemed) {
        vastraToast.success(
          `Bill confirmed & reward redeemed (${result.bill.billCode})`,
          result.statusMessage
        )
      } else if (result.rewardJustCompleted) {
        vastraToast.success(
          `Card complete! Reward unlocked (${result.bill.billCode})`,
          result.statusMessage
        )
      } else if (result.badgeEarned) {
        const issuedCount = Math.max(1, storeInfo.stampsPerPurchase || 1)
        vastraToast.success(
          `Bill confirmed & +${issuedCount} ${issuedCount === 1 ? "badge" : "badges"} issued (${result.bill.billCode})`,
          result.statusMessage
        )
      } else {
        vastraToast.info(
          `Bill recorded (${result.bill.billCode})`,
          result.statusMessage
        )
      }

      return result
    },
    [verifiedCustomer, confirmBill, verificationSource, storeInfo.stampsPerPurchase]
  )

  const handleClearCustomer = () => {
    setVerifiedCustomerId(null)
    setVerifiedCustomerSnapshot(null)
    setEligibleVouchers([])
    setBirthdayBenefit(undefined)
    setIsFirstSilverPurchaseDiscountExcluded(false)
    setVerificationSource(null)
    setBillError(null)
    setLastBillResult(null)
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        eyebrow={`${storeInfo.storeTitle} · Billing & Loyalty Terminal`}
        title="Scan & Stamp"
        description="Scan a customer's MANHAR membership QR or enter their Membership ID to process a counter bill, automatically issue qualifying badges, and apply unlocked rewards."
        actions={
          <Link
            href={ROUTES.customer.card}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "rounded-xl"
            )}
          >
            <Smartphone className="size-3.5 text-[#063D2E]" />
            <span>Open Customer Card</span>
          </Link>
        }
      />

      {/* Active Rules & Operator Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] px-4 py-3 text-xs shadow-vastra-sm">
        <div className="flex flex-wrap items-center gap-3 text-[#1C2321]">
          <StatusBadge tone="gold">
            <Sparkles className="size-3" />
            <span>Auto Badge on Qualifying Bill</span>
          </StatusBadge>
          <span className="text-[#5B6662]">
            Silver <strong className="text-[#063D2E]">Min ₹1,000</strong> · Gold{" "}
            <strong className="text-[#063D2E]">Min ₹1,500</strong> · Platinum{" "}
            <strong className="text-[#063D2E]">Min ₹2,000</strong> ·{" "}
            <strong className="text-[#063D2E]">
              +{storeInfo.stampsPerPurchase}/bill
            </strong>{" "}
            ·{" "}
            <strong className="text-[#063D2E]">
              {storeInfo.stampsPerCard} Badges
            </strong>{" "}
            = Tier Reward · Cooldown {storeInfo.duplicateStampCooldownSeconds}s
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[#5B6662]">
          <UserCheck className="size-3.5 text-[#063D2E]" />
          <span>
            Operator:{" "}
            <strong className="text-[#1C2321]">{user.name}</strong> (
            {user.role === "admin" ? "Admin" : "Staff"})
          </span>
        </div>
      </div>

      {/* Main Counter Workspace: Scanner + Manual Fallback | Billing Panel */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-5">
          <QrCameraScanner
            onQrDecoded={handleQrDecoded}
            scanError={scanError}
            onClearError={() => setScanError(null)}
          />
          <ManualMemberLookup
            onSubmitMembershipId={handleManualLookup}
            manualError={manualError}
            onClearError={() => setManualError(null)}
          />
        </div>

        <div className="xl:col-span-7">
          <CustomerVerificationPanel
            key={verifiedCustomer?.id ?? "standby"}
            customer={verifiedCustomer}
            eligibleVouchers={eligibleVouchers}
            birthdayBenefit={birthdayBenefit}
            isFirstSilverPurchaseDiscountExcluded={
              isFirstSilverPurchaseDiscountExcluded
            }
            verificationSource={verificationSource}
            staffName={user.name}
            staffRole={user.role}
            lastBillResult={lastBillResult}
            billError={billError}
            onConfirmBill={handleConfirmBill}
            onResetForNewBill={() => setLastBillResult(null)}
            onClearCustomer={handleClearCustomer}
          />
        </div>
      </section>

      {/* Permanent Billing History Ledger */}
      <section aria-label="Recent Billing History">
        <BillingHistoryTable bills={bills} isLoading={billsLoading} />
      </section>
    </div>
  )
}
