"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertCircle,
  Award,
  Calendar,
  ExternalLink,
  FileSearch,
  Loader2,
  Phone,
  ReceiptText,
  RefreshCw,
  Search,
  Sparkles,
  User,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/shared/page-header"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { ROUTES } from "@/constants/routes"
import { useStoreAuth } from "@/hooks/use-auth"
import { appendAdminLocationQuery } from "@/hooks/use-admin-location-filter"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import type { SearchBillResultDto } from "@/types/billing"
import { cn } from "@/lib/utils"

export function SearchBillView() {
  const { business } = useStoreAuth()
  const [query, setQuery] = React.useState("")
  const [searchedQuery, setSearchedQuery] = React.useState<string | null>(null)
  const [bill, setBill] = React.useState<SearchBillResultDto | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) {
      setError("Please enter an exact Bill Number to search.")
      return
    }

    setLoading(true)
    setError(null)
    setSearchedQuery(trimmed)
    try {
      const res = await fetch(
        appendAdminLocationQuery(
          `/api/admin/billing/search?billNumber=${encodeURIComponent(trimmed)}`
        ),
        {
          credentials: "include",
          cache: "no-store",
        }
      )
      const data = (await res.json().catch(() => null)) as {
        found?: boolean
        bill?: SearchBillResultDto | null
        error?: string
      } | null

      if (!res.ok) {
        setBill(null)
        setError(data?.error || "Unable to search bill records right now.")
        return
      }

      setBill(data?.found && data.bill ? data.bill : null)
    } catch {
      setBill(null)
      setError("Network error while searching bill records.")
    } finally {
      setLoading(false)
    }
  }

  const handleReset = () => {
    setQuery("")
    setSearchedQuery(null)
    setBill(null)
    setError(null)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Counter Audit & Verification"
        title="Search Bill"
        description="Look up any recorded MANHAR transaction by its exact Bill Number and view the original immutable stored breakdown."
      />

      {/* Search Form */}
      <SurfaceCard tone="white" padding="md" className="space-y-4">
        <form
          onSubmit={(e) => void handleSearch(e)}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#5B6662]" />
            <Input
              id="search-bill-number-input"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (error) setError(null)
              }}
              placeholder="Enter exact Bill Number (e.g. MNH-1042 or historical BILL-...)"
              className="h-11 bg-[#FDFBF7] pl-10 font-mono text-sm"
              autoComplete="off"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={loading}
              className="h-11 rounded-xl px-6"
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Searching…</span>
                </>
              ) : (
                <>
                  <FileSearch className="size-4 text-[#D9AD52]" />
                  <span>Search Bill</span>
                </>
              )}
            </Button>
            {(query || searchedQuery) && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handleReset}
                className="h-11 rounded-xl"
              >
                Clear
              </Button>
            )}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </SurfaceCard>

      {/* Initial State / No Result / Original Stored Bill Display */}
      {!searchedQuery && !loading ? (
        <SurfaceCard tone="white" padding="lg">
          <EmptyState
            icon={<ReceiptText className="size-6" />}
            title="Enter a Bill Number to Inspect Transaction"
            description="Search using the exact counter Bill Number entered at billing (or a historical system bill code). All figures are retrieved verbatim from the permanent ledger without recalculation."
          />
        </SurfaceCard>
      ) : !loading && searchedQuery && !bill && !error ? (
        <SurfaceCard tone="white" padding="lg">
          <EmptyState
            icon={<FileSearch className="size-6" />}
            title={`No bill found for "${searchedQuery}"`}
            description="Verify the exact Bill Number (including any prefix or dashes) and try again."
            action={
              <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                <RefreshCw className="size-3.5" />
                <span>Search Another Bill</span>
              </Button>
            }
          />
        </SurfaceCard>
      ) : bill ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Customer, Tier, Badge & Exchange Status */}
          <SurfaceCard
            tone="white"
            padding="md"
            className="space-y-4 lg:col-span-5"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#EFEADE] pb-3">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                  Original Stored Bill
                </p>
                <h2 className="mt-0.5 font-mono text-xl font-bold text-[#1C2321]">
                  {bill.displayBillNumber}
                </h2>
                {bill.manualBillNumber && bill.billCode !== bill.manualBillNumber && (
                  <p className="mt-0.5 font-mono text-[11px] text-[#7A847F]">
                    Ref: {bill.billCode}
                  </p>
                )}
                {bill.isHistoricalWithoutManualNumber && (
                  <p className="mt-0.5 text-[11px] text-[#7A847F]">
                    Historical record (prior to manual bill numbering)
                  </p>
                )}
              </div>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold",
                  getTierBadgeStyle(bill.membershipTier).badgeClass
                )}
              >
                <Award className="size-3.5" />
                <span>{bill.membershipTier}</span>
              </span>
            </div>

            <dl className="divide-y divide-[#EFEADE] text-xs">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="inline-flex items-center gap-1.5 text-[#5B6662]">
                  <User className="size-3.5 text-[#063D2E]" />
                  <span>Customer Name</span>
                </dt>
                <dd className="text-right font-semibold text-[#1C2321]">
                  <Link
                    href={`${ROUTES.admin.customers}/${bill.customerId}`}
                    className="inline-flex items-center gap-1 text-[#063D2E] hover:underline"
                  >
                    <span>{bill.customerName}</span>
                    <ExternalLink className="size-3" />
                  </Link>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="inline-flex items-center gap-1.5 text-[#5B6662]">
                  <Phone className="size-3.5 text-[#063D2E]" />
                  <span>Customer Mobile</span>
                </dt>
                <dd className="font-mono font-semibold text-[#1C2321]">
                  {bill.customerPhone}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-[#5B6662]">Membership ID</dt>
                <dd className="font-mono font-semibold text-[#063D2E]">
                  {bill.membershipId}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="inline-flex items-center gap-1.5 text-[#5B6662]">
                  <Calendar className="size-3.5 text-[#063D2E]" />
                  <span>Purchase Date</span>
                </dt>
                <dd className="font-semibold text-[#1C2321]">
                  {formatIsoDate(bill.purchaseDate)} · {bill.purchaseTime}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-[#5B6662]">Membership Tier</dt>
                <dd className="font-semibold text-[#1C2321]">
                  {bill.membershipTier} ({bill.membershipBenefitSharePercent}% Share)
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-[#5B6662]">Exchange Purchase Status</dt>
                <dd>
                  {bill.isExchangePurchase ? (
                    <StatusBadge tone="gold">
                      Exchange Purchase (No Badge)
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Regular Purchase</StatusBadge>
                  )}
                </dd>
              </div>

              <div className="space-y-1.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#5B6662]">Badge Information</dt>
                  <dd>
                    {bill.badgeInfo.badgeEarned ? (
                      bill.badgeInfo.isExpired ? (
                        <StatusBadge tone="neutral">
                          +1 Badge (Expired)
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="success">
                          <Sparkles className="size-3" />
                          <span>+1 Badge Earned (Active)</span>
                        </StatusBadge>
                      )
                    ) : bill.appliedVoucherCode ? (
                      <StatusBadge tone="gold">
                        Reward Redeemed ({bill.appliedVoucherCode})
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">No Badge Issued</StatusBadge>
                    )}
                  </dd>
                </div>
                {bill.badgeInfo.badgeEarned && bill.badgeInfo.earnedDateIso && (
                  <p className="text-right text-[11px] text-[#5B6662]">
                    Earned {formatIsoDate(bill.badgeInfo.earnedDateIso)} ·{" "}
                    {bill.badgeInfo.isExpired ? "Expired" : "Expires"}{" "}
                    {bill.badgeInfo.expiryDateIso
                      ? formatIsoDate(bill.badgeInfo.expiryDateIso)
                      : "—"}
                    {bill.badgeInfo.cycleNumber
                      ? ` · Cycle #${bill.badgeInfo.cycleNumber}`
                      : ""}
                  </p>
                )}
              </div>

              {(bill.transactionLocationShortName ||
                bill.customerHomeLocationShortName) && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-[#5B6662]">Location Attribution</dt>
                  <dd className="flex flex-wrap items-center justify-end gap-1.5">
                    {bill.customerHomeLocationShortName && (
                      <StatusBadge tone="neutral">
                        Home: {bill.customerHomeLocationShortName}
                      </StatusBadge>
                    )}
                    {bill.transactionLocationShortName && (
                      <StatusBadge tone={bill.isCrossLocation ? "gold" : "forest"}>
                        Purchased at: {bill.transactionLocationShortName}
                      </StatusBadge>
                    )}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-[#5B6662]">Processed By</dt>
                <dd className="font-medium text-[#1C2321]">
                  {bill.staffName}{" "}
                  <span className="text-[#7A847F] capitalize">
                    ({bill.staffRole})
                  </span>
                </dd>
              </div>
            </dl>
          </SurfaceCard>

          {/* Right Column: Original Stored Financial Breakdown (Zero Recalculation) */}
          <SurfaceCard
            tone="white"
            padding="md"
            className="space-y-4 lg:col-span-7"
          >
            <div>
              <p className="text-[10px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                Immutable Historical Snapshot
              </p>
              <h2 className="mt-0.5 font-serif text-lg font-semibold text-[#1C2321]">
                Bill &amp; Savings Breakdown
              </h2>
            </div>

            <div className="overflow-hidden rounded-2xl border-2 border-[#063D2E] bg-white">
              <div className="divide-y divide-[#EFEADE] px-4 text-sm">
                <div className="flex items-center justify-between py-3">
                  <span className="text-[#5B6662]">Regular Items Amount</span>
                  <span className="font-semibold text-[#1C2321] tabular-nums">
                    {formatCurrencyInr(bill.regularItemsAmountInr)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-3">
                  <span className="text-[#5B6662]">{business.name} Discount</span>
                  <span className="font-semibold text-[#063D2E] tabular-nums">
                    {formatCurrencyInr(bill.manharOfferDiscountInr)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-3">
                  <span className="text-[#5B6662]">Offer Items Amount</span>
                  <span className="font-semibold text-[#1C2321] tabular-nums">
                    {formatCurrencyInr(bill.offerItemsAmountInr)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-3">
                  <span className="text-[#5B6662]">Offer Discount</span>
                  <span className="font-semibold text-[#063D2E] tabular-nums">
                    {formatCurrencyInr(bill.offerItemDiscountInr)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-3">
                  <span className="text-[#5B6662]">
                    Membership Discount{" "}
                    <span className="text-xs text-[#7A847F]">
                      ({bill.membershipTier} {bill.membershipBenefitSharePercent}%)
                    </span>
                  </span>
                  <span className="font-semibold text-[#063D2E] tabular-nums">
                    {formatCurrencyInr(bill.membershipDiscountInr)}
                  </span>
                </div>

                {bill.birthdayBenefitApplied && bill.birthdayBenefitAmountInr > 0 && (
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5B6662]">Birthday Benefit</span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(bill.birthdayBenefitAmountInr)}
                    </span>
                  </div>
                )}

                {bill.voucherDiscountAmountInr > 0 && (
                  <div className="flex items-center justify-between py-3">
                    <span className="text-[#5B6662]">
                      Reward Credit ({bill.appliedRewardName || bill.appliedVoucherCode})
                    </span>
                    <span className="font-semibold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(bill.voucherDiscountAmountInr)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between py-3.5 font-semibold text-[#1C2321]">
                  <span>Total Bill</span>
                  <span className="font-serif text-xl font-bold tabular-nums">
                    {formatCurrencyInr(bill.totalBillInr)}
                  </span>
                </div>
              </div>

              {/* Total Saved + Final Payable Hero Footer */}
              <div className="space-y-2 border-t-2 border-[#D9AD52] bg-[#063D2E] px-4 py-3.5 text-[#F8F5EC]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold tracking-wide text-[#D9AD52] uppercase">
                    Total Saved
                  </span>
                  <span className="font-serif text-2xl font-bold text-[#D9AD52] tabular-nums">
                    {formatCurrencyInr(bill.totalSavedInr)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[#F8F5EC]/15 pt-2">
                  <span className="text-sm font-semibold text-[#F8F5EC]">
                    Final Payable
                  </span>
                  <span className="font-serif text-xl font-bold text-[#F8F5EC] tabular-nums">
                    {formatCurrencyInr(bill.finalPayableAmountInr)}
                  </span>
                </div>
              </div>
            </div>
          </SurfaceCard>
        </div>
      ) : null}
    </div>
  )
}
