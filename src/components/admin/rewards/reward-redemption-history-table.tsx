"use client"

import * as React from "react"
import Link from "next/link"
import { Award, RotateCcw, Search, X } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { Input } from "@/components/ui/input"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { ROUTES } from "@/constants/routes"
import type { RewardRedemption } from "@/types/reward"
import { cn } from "@/lib/utils"

interface RewardRedemptionHistoryTableProps {
  redemptions: RewardRedemption[]
}

export function RewardRedemptionHistoryTable({
  redemptions,
}: RewardRedemptionHistoryTableProps) {
  const [query, setQuery] = React.useState("")
  const normalized = query.trim().toLowerCase()

  const filtered = redemptions.filter((r) => {
    if (!normalized) return true
    return (
      r.redemptionId.toLowerCase().includes(normalized) ||
      r.voucherCode.toLowerCase().includes(normalized) ||
      r.rewardName.toLowerCase().includes(normalized) ||
      r.customerName.toLowerCase().includes(normalized) ||
      r.membershipId.toLowerCase().includes(normalized) ||
      r.staffName.toLowerCase().includes(normalized)
    )
  })

  return (
    <SurfaceCard tone="white" padding="md" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Redemption Audit Log
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Reward Redemption History
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6662]">
            Preserved history of all redeemed MANHAR vouchers and staff verifications
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5B6662]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search voucher, patron, staff..."
            aria-label="Search reward redemptions"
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

      {filtered.length === 0 ? (
        <EmptyState
          compact
          icon={<Award className="size-5" />}
          title="No matching redemption records"
          description="Completed voucher redemptions will appear permanently in this audit table."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                <th className="pb-2.5 pr-3">Redemption ID</th>
                <th className="px-3 pb-2.5">Reward &amp; Voucher</th>
                <th className="px-3 pb-2.5">Customer</th>
                <th className="px-3 pb-2.5">Bill Breakdown</th>
                <th className="px-3 pb-2.5">Date &amp; Time</th>
                <th className="px-3 pb-2.5">Staff Member</th>
                <th className="pb-2.5 pl-3 text-right">Cycle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE]">
              {filtered.map((item) => (
                <tr key={item.redemptionId} className="hover:bg-[#FDFBF7]">
                  <td className="py-3.5 pr-3 whitespace-nowrap font-mono text-xs font-semibold text-[#063D2E]">
                    {item.redemptionId}
                  </td>

                  <td className="px-3 py-3.5">
                    <p className="font-semibold text-[#1C2321]">
                      {item.rewardName}
                    </p>
                    <p className="font-mono text-[11px] text-[#063D2E]">
                      {item.voucherCode}
                    </p>
                  </td>

                  <td className="px-3 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`${ROUTES.admin.customers}/${item.customerId}`}
                        className="font-semibold text-[#1C2321] hover:text-[#063D2E] hover:underline"
                      >
                        {item.customerName}
                      </Link>
                      {item.membershipTierSnapshot && (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                            getTierBadgeStyle(item.membershipTierSnapshot)
                              .badgeClass
                          )}
                        >
                          {item.membershipTierSnapshot}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-[#5B6662]">
                      {item.membershipId}
                    </p>
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap text-xs">
                    {item.originalPurchaseAmountInr !== undefined ? (
                      <div className="space-y-0.5 tabular-nums">
                        <p className="text-[#5B6662]">
                          Bill:{" "}
                          <span className="font-medium text-[#1C2321]">
                            {formatCurrencyInr(item.originalPurchaseAmountInr)}
                          </span>
                        </p>
                        <p className="text-[#063D2E]">
                          Reward:{" "}
                          <span className="font-semibold">
                            -
                            {formatCurrencyInr(
                              item.discountOrRewardValueInr ?? 0
                            )}
                          </span>
                        </p>
                        <p className="font-semibold text-[#1C2321]">
                          Payable:{" "}
                          {formatCurrencyInr(item.finalPayableAmountInr ?? 0)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-[#7A847F]">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3.5 whitespace-nowrap text-xs text-[#5B6662]">
                    <p className="font-medium text-[#1C2321]">
                      {formatIsoDate(item.redeemedDate)}
                    </p>
                    <p className="text-[11px]">{item.redeemedTime}</p>
                  </td>

                  <td className="px-3 py-3.5">
                    <p className="text-xs font-medium text-[#1C2321]">
                      {item.staffName}
                    </p>
                    <p className="text-[11px] text-[#7A847F] capitalize">
                      {item.staffRole}
                    </p>
                  </td>

                  <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                    {item.cycleResetApplied ? (
                      <StatusBadge tone="gold">
                        <RotateCcw className="size-3" />
                        <span>Card Reset</span>
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="success">Redeemed</StatusBadge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SurfaceCard>
  )
}
