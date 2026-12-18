"use client"

import * as React from "react"
import Link from "next/link"
import { Award, Gift, ReceiptText, Search, Sparkles } from "lucide-react"
import { Input } from "@/components/ui/input"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { ROUTES } from "@/constants/routes"
import type { StoreBillRecord } from "@/types/billing"
import { cn } from "@/lib/utils"

interface BillingHistoryTableProps {
  bills: StoreBillRecord[]
  isLoading?: boolean
}

type BillFilter = "all" | "badge_earned" | "reward_applied" | "exchange" | "no_badge"

export function BillingHistoryTable({
  bills,
  isLoading = false,
}: BillingHistoryTableProps) {
  const [search, setSearch] = React.useState("")
  const [filter, setFilter] = React.useState<BillFilter>("all")

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return bills.filter((bill) => {
      if (filter === "badge_earned" && !bill.badgeEarned) return false
      if (filter === "reward_applied" && !bill.appliedVoucherCode) return false
      if (filter === "exchange" && !bill.isExchangePurchase) return false
      if (
        filter === "no_badge" &&
        (bill.badgeEarned || bill.appliedVoucherCode || bill.isExchangePurchase)
      )
        return false

      if (!q) return true
      return (
        (bill.manualBillNumber ?? "").toLowerCase().includes(q) ||
        bill.billCode.toLowerCase().includes(q) ||
        bill.customerName.toLowerCase().includes(q) ||
        bill.membershipId.toLowerCase().includes(q) ||
        bill.membershipTier.toLowerCase().includes(q) ||
        (bill.itemDescription ?? "").toLowerCase().includes(q) ||
        (bill.appliedVoucherCode ?? "").toLowerCase().includes(q) ||
        bill.staffName.toLowerCase().includes(q)
      )
    })
  }, [bills, search, filter])

  const filterChips: { key: BillFilter; label: string }[] = [
    { key: "all", label: `All Bills (${bills.length})` },
    {
      key: "badge_earned",
      label: `Badge Earned (${bills.filter((b) => b.badgeEarned).length})`,
    },
    {
      key: "reward_applied",
      label: `Reward Applied (${bills.filter((b) => Boolean(b.appliedVoucherCode)).length})`,
    },
    {
      key: "exchange",
      label: `Exchange (${bills.filter((b) => b.isExchangePurchase).length})`,
    },
    {
      key: "no_badge",
      label: `Below Threshold (${bills.filter((b) => !b.badgeEarned && !b.appliedVoucherCode && !b.isExchangePurchase).length})`,
    },
  ]

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Permanent Counter Ledger
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Recent Billing History
          </h2>
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#5B6662]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill ID, patron, voucher..."
            className="h-9 pl-8.5 text-xs"
          />
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {filterChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilter(chip.key)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              filter === chip.key
                ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/40 hover:text-[#1C2321]"
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {isLoading && bills.length === 0 ? (
        <div className="py-10 text-center text-xs text-[#5B6662]">
          Loading billing records from Neon PostgreSQL…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          icon={<ReceiptText className="size-5" />}
          title="No billing records found"
          description={
            bills.length === 0
              ? "Confirmed counter bills will appear here permanently with badge qualification and reward breakdown."
              : "No bills match your current search or filter criteria."
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <th className="pb-2.5 pr-3">Bill Number / Time</th>
                <th className="px-3 pb-2.5">Customer &amp; Tier</th>
                <th className="px-3 pb-2.5">Category Breakdown</th>
                <th className="px-3 pb-2.5 text-right">Total Bill</th>
                <th className="px-3 pb-2.5">Total Saved / Discounts</th>
                <th className="px-3 pb-2.5 text-right">Final Payable</th>
                <th className="px-3 pb-2.5 text-center">Badge</th>
                <th className="pb-2.5 pl-3 text-right">Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE]">
              {filtered.map((bill) => {
                const tierStyle = getTierBadgeStyle(bill.membershipTier)
                return (
                  <tr key={bill.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <p className="font-mono font-semibold text-[#063D2E]">
                        {bill.manualBillNumber || bill.billCode}
                      </p>
                      {bill.manualBillNumber && (
                        <p className="font-mono text-[10px] text-[#8A928E]">
                          {bill.billCode}
                        </p>
                      )}
                      <p className="text-[11px] text-[#7A847F]">
                        {formatIsoDate(bill.date)} · {bill.time}
                      </p>
                    </td>

                    <td className="px-3 py-3">
                      <Link
                        href={`${ROUTES.admin.customers}/${bill.customerId}`}
                        className="font-semibold text-[#1C2321] hover:text-[#063D2E] hover:underline"
                      >
                        {bill.customerName}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-[#5B6662]">
                          {bill.membershipId}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                            tierStyle.badgeClass
                          )}
                        >
                          <Award className="size-2.5" />
                          {bill.membershipTier}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-3 text-[#5B6662]">
                      <p className="text-[11px] font-medium text-[#1C2321] tabular-nums">
                        Reg {formatCurrencyInr(bill.regularItemsAmountInr)}
                      </p>
                      <p className="text-[10px] text-[#7A847F] tabular-nums">
                        Offer {formatCurrencyInr(bill.offerItemsAmountInr)}
                      </p>
                    </td>

                    <td className="px-3 py-3 text-right font-medium text-[#1C2321] tabular-nums">
                      {formatCurrencyInr(bill.originalAmountInr)}
                    </td>

                    <td className="px-3 py-3">
                      {bill.appliedVoucherCode ? (
                        <div>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#063D2E]">
                            <Gift className="size-3 text-[#B58A33]" />-
                            {formatCurrencyInr(bill.discountAmountInr)}
                          </span>
                          <p className="truncate text-[10px] text-[#5B6662]">
                            {bill.appliedRewardName} ·{" "}
                            <span className="font-mono">
                              {bill.appliedVoucherCode}
                            </span>
                          </p>
                        </div>
                      ) : bill.discountAmountInr > 0 ? (
                        <div>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#063D2E]">
                            <Sparkles className="size-3 text-[#B58A33]" />-
                            {formatCurrencyInr(bill.discountAmountInr)}
                          </span>
                          <p className="truncate text-[10px] text-[#5B6662] tabular-nums">
                            {[
                              bill.manharOfferDiscountInr > 0
                                ? `MANHAR ₹${bill.manharOfferDiscountInr}`
                                : null,
                              bill.manharMemberDiscountInr > 0
                                ? `Member ₹${bill.manharMemberDiscountInr}`
                                : null,
                              bill.offerItemDiscountInr > 0
                                ? `Offer ₹${bill.offerItemDiscountInr}`
                                : null,
                              bill.birthdayBenefitAmountInr > 0
                                ? `Birthday ₹${bill.birthdayBenefitAmountInr}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" + ")}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[#8A928E]">—</span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-right font-semibold text-[#063D2E] tabular-nums">
                      {formatCurrencyInr(bill.finalPayableAmountInr)}
                    </td>

                    <td className="px-3 py-3 text-center">
                      {bill.isExchangePurchase ? (
                        <StatusBadge tone="neutral">Exchange · No Badge</StatusBadge>
                      ) : bill.badgeEarned ? (
                        <StatusBadge tone="success">
                          <Sparkles className="size-3" />
                          <span>+1 Badge</span>
                        </StatusBadge>
                      ) : bill.appliedVoucherCode ? (
                        <StatusBadge tone="gold">Redeemed</StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">No Badge</StatusBadge>
                      )}
                    </td>

                    <td className="py-3 pl-3 text-right whitespace-nowrap text-[#5B6662]">
                      <p className="font-medium text-[#1C2321]">
                        {bill.staffName}
                      </p>
                      <p className="text-[10px] capitalize">{bill.staffRole}</p>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </SurfaceCard>
  )
}
