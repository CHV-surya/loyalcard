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
import { StampTransactionsTable } from "@/components/admin/scan-stamp/stamp-transactions-table"
import { useCustomers } from "@/hooks/use-customers"
import { useStampTransactions } from "@/hooks/use-stamp-transactions"
import { useStoreAuth } from "@/hooks/use-auth"
import {
  parseManualMembershipInput,
  parseVastraQrPayload,
} from "@/lib/qr-utils"
import { VASTRA_STAMP_RULES } from "@/constants/loyalty-rules"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { IssueStampResult, StampTransactionRecord } from "@/types/stamp"
import { cn } from "@/lib/utils"

export function ScanStampView() {
  const { user } = useStoreAuth()
  const { customers } = useCustomers()
  const { transactions, issueStamp, validateQrOrMemberId } =
    useStampTransactions()

  const [verifiedCustomerSnapshot, setVerifiedCustomerSnapshot] =
    React.useState<(typeof customers)[number] | null>(null)
  const [verifiedCustomerId, setVerifiedCustomerId] = React.useState<
    string | null
  >(null)
  const [verificationSource, setVerificationSource] = React.useState<
    "qr" | "manual" | null
  >(null)
  const [scanError, setScanError] = React.useState<string | null>(null)
  const [manualError, setManualError] = React.useState<string | null>(null)
  const [issueError, setIssueError] = React.useState<string | null>(null)
  const [lastIssuedTx, setLastIssuedTx] =
    React.useState<StampTransactionRecord | null>(null)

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
        setVerificationSource(null)
        setLastIssuedTx(null)
        vastraToast.error("Unknown member", res.error)
        return
      }

      setScanError(null)
      setManualError(null)
      setIssueError(null)
      setLastIssuedTx(null)
      setVerifiedCustomerId(res.customer.id)
      setVerifiedCustomerSnapshot(res.customer)
      setVerificationSource(source)

      vastraToast.success(
        `Member verified: ${res.customer.fullName}`,
        `${res.customer.customerId} · ${res.customer.currentStamps}/${res.customer.stampsPerCard} stamps collected.`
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

  const handleIssueStamp = React.useCallback(
    async (params: {
      purchaseAmountInr?: number
      purchaseNote?: string
    }): Promise<IssueStampResult> => {
      if (!verifiedCustomer) {
        const errResult: IssueStampResult = {
          ok: false,
          code: "UNKNOWN_CUSTOMER",
          error: "Scan or verify a customer before issuing a stamp.",
        }
        setIssueError(errResult.error)
        return errResult
      }

      const result = await issueStamp({
        customerId: verifiedCustomer.id,
        staffName: user.name,
        staffRole: user.role,
        purchaseAmountInr: params.purchaseAmountInr,
        purchaseNote: params.purchaseNote,
        source: verificationSource === "manual" ? "manual_lookup" : "qr_scan",
      })

      if (!result.ok) {
        setIssueError(result.error)
        vastraToast.error("Stamp issuance blocked", result.error)
        return result
      }

      setIssueError(null)
      setLastIssuedTx(result.transaction)
      setVerifiedCustomerSnapshot((prev) =>
        prev
          ? {
              ...prev,
              currentStamps: result.transaction.newStamps,
              totalStampsEarned:
                prev.totalStampsEarned + result.transaction.stampsIssued,
              totalVisits: prev.totalVisits + 1,
            }
          : prev
      )
      vastraToast.success(
        result.rewardJustCompleted
          ? `Card complete! ${VASTRA_STAMP_RULES.completionRewardTitle} unlocked`
          : `1 stamp issued to ${result.transaction.customerName}`,
        `${result.transaction.transactionId} · Balance: ${result.transaction.newStamps}/${result.transaction.stampsThreshold} stamps.`
      )
      return result
    },
    [verifiedCustomer, issueStamp, user.name, user.role, verificationSource]
  )

  const handleClearCustomer = () => {
    setVerifiedCustomerId(null)
    setVerifiedCustomerSnapshot(null)
    setVerificationSource(null)
    setIssueError(null)
    setLastIssuedTx(null)
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        eyebrow={`${BRAND.name} Flagship Counter · Loyalty Terminal`}
        title="Scan & Stamp"
        description="Scan a customer's VASTRA membership QR or enter their Membership ID to verify loyalty status and issue a purchase stamp."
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
            <span>
              {VASTRA_STAMP_RULES.stampsPerQualifyingPurchase} Purchase ={" "}
              {VASTRA_STAMP_RULES.stampsPerQualifyingPurchase} Stamp
            </span>
          </StatusBadge>
          <span className="text-[#5B6662]">
            {VASTRA_STAMP_RULES.defaultStampsThreshold} stamps unlock{" "}
            <strong className="text-[#063D2E]">
              {VASTRA_STAMP_RULES.completionRewardTitle}
            </strong>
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

      {/* Main Counter Workspace: Scanner + Manual Fallback | Verification Panel */}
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
            verificationSource={verificationSource}
            staffName={user.name}
            staffRole={user.role}
            lastIssuedTx={lastIssuedTx}
            issueError={issueError}
            onIssueStamp={handleIssueStamp}
            onClearCustomer={handleClearCustomer}
          />
        </div>
      </section>

      {/* Recent Stamp Transactions Ledger */}
      <section aria-label="Recent Stamp Transactions">
        <StampTransactionsTable transactions={transactions} />
      </section>
    </div>
  )
}
