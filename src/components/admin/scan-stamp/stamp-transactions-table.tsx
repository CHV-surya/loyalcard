"use client"

import * as React from "react"
import Link from "next/link"
import { History, Search, X } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import { ROUTES } from "@/constants/routes"
import type {
  StampTransactionRecord,
  StampTransactionStatus,
} from "@/types/stamp"
import { cn } from "@/lib/utils"

interface StampTransactionsTableProps {
  transactions: StampTransactionRecord[]
}

const STATUS_OPTIONS: {
  value: "all" | StampTransactionStatus
  label: string
}[] = [
  { value: "all", label: "All Transactions" },
  { value: "completed", label: "Completed" },
  { value: "card_completed", label: "Card Completed" },
]

const STATUS_BADGE_MAP: Record<
  StampTransactionStatus,
  { label: string; tone: "success" | "gold" | "neutral" }
> = {
  completed: { label: "Completed", tone: "success" },
  card_completed: { label: "Card Completed", tone: "gold" },
  rejected: { label: "Rejected", tone: "neutral" },
}

export function StampTransactionsTable({
  transactions,
}: StampTransactionsTableProps) {
  const [query, setQuery] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | StampTransactionStatus
  >("all")

  const normalized = query.trim().toLowerCase()

  const filtered = transactions.filter((tx) => {
    if (statusFilter !== "all" && tx.status !== statusFilter) return false
    if (normalized) {
      return (
        tx.transactionId.toLowerCase().includes(normalized) ||
        tx.customerName.toLowerCase().includes(normalized) ||
        tx.membershipId.toLowerCase().includes(normalized) ||
        tx.staffName.toLowerCase().includes(normalized) ||
        (tx.purchaseNote?.toLowerCase().includes(normalized) ?? false)
      )
    }
    return true
  })

  const hasFilters = statusFilter !== "all" || query.trim().length > 0

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Audit Ledger
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Recent Stamp Transactions
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            Immutable counter log of issued stamps, staff attribution, and card milestones
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5B6662]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search TXN ID, patron, staff..."
            aria-label="Search stamp transactions"
            className="h-9.5 pl-9 pr-8 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#5B6662] hover:text-[#1C2321]"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                    : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/35 hover:text-[#063D2E]"
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <span className="text-xs text-[#5B6662] tabular-nums">
          <strong className="text-[#1C2321]">{filtered.length}</strong> of{" "}
          {transactions.length} records
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          compact
          icon={<History className="size-5" />}
          title="No matching transactions"
          description="No stamp transactions matched your current filter or search term."
          action={
            hasFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("")
                  setStatusFilter("all")
                }}
              >
                Reset Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <th className="pb-2.5 pr-3">Transaction ID</th>
                <th className="px-3 pb-2.5">Customer</th>
                <th className="px-3 pb-2.5">Date & Time</th>
                <th className="px-3 pb-2.5 text-center">Stamps</th>
                <th className="px-3 pb-2.5">Staff Member</th>
                <th className="px-3 pb-2.5 text-right">Purchase</th>
                <th className="pb-2.5 pl-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE]">
              {filtered.map((tx) => {
                const badge = STATUS_BADGE_MAP[tx.status]
                return (
                  <tr
                    key={tx.transactionId}
                    className="transition-colors hover:bg-[#FDFBF7]"
                  >
                    <td className="py-3.5 pr-3 whitespace-nowrap">
                      <span className="font-mono text-xs font-semibold text-[#063D2E]">
                        {tx.transactionId}
                      </span>
                      <p className="font-mono text-[10px] text-[#7A847F]">
                        {tx.invoiceNumber}
                      </p>
                    </td>

                    <td className="px-3 py-3.5">
                      <Link
                        href={`${ROUTES.admin.customers}/${tx.customerId}`}
                        className="font-semibold text-[#1C2321] transition-colors hover:text-[#063D2E] hover:underline"
                      >
                        {tx.customerName}
                      </Link>
                      <p className="font-mono text-[11px] text-[#5B6662]">
                        {tx.membershipId}
                      </p>
                    </td>

                    <td className="px-3 py-3.5 whitespace-nowrap text-xs text-[#5B6662]">
                      <p className="font-medium text-[#1C2321]">
                        {formatIsoDate(tx.date)}
                      </p>
                      <p className="text-[11px]">{tx.time}</p>
                    </td>

                    <td className="px-3 py-3.5 text-center whitespace-nowrap">
                      <StatusBadge tone="success">+{tx.stampsIssued}</StatusBadge>
                      <p className="mt-1 text-[10px] font-medium text-[#5B6662] tabular-nums">
                        {tx.previousStamps} → {tx.newStamps}/{tx.stampsThreshold}
                      </p>
                    </td>

                    <td className="px-3 py-3.5">
                      <p className="text-xs font-medium text-[#1C2321]">
                        {tx.staffName}
                      </p>
                      <p className="text-[11px] text-[#7A847F] capitalize">
                        {tx.staffRole}
                      </p>
                    </td>

                    <td className="px-3 py-3.5 text-right whitespace-nowrap">
                      <p className="text-xs font-semibold text-[#1C2321] tabular-nums">
                        {typeof tx.purchaseAmountInr === "number" &&
                        tx.purchaseAmountInr > 0
                          ? formatCurrencyInr(tx.purchaseAmountInr)
                          : "—"}
                      </p>
                      {tx.purchaseNote && (
                        <p className="max-w-[160px] truncate text-[10px] text-[#7A847F]">
                          {tx.purchaseNote}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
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
