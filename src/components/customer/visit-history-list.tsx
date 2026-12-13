import * as React from "react"
import { ShoppingBag, Stamp } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { formatCurrencyInr } from "@/lib/customer-utils"
import type { CustomerVisit } from "@/types/loyalty"

interface VisitHistoryListProps {
  visits: CustomerVisit[]
  limit?: number
}

export function VisitHistoryList({ visits, limit }: VisitHistoryListProps) {
  const visible = typeof limit === "number" ? visits.slice(0, limit) : visits

  if (visible.length === 0) {
    return (
      <EmptyState
        compact
        icon={<ShoppingBag className="size-5" />}
        title="No store visits yet"
        description="Your boutique visits, purchase summaries, and earned stamps will appear here."
      />
    )
  }

  return (
    <SurfaceCard padding="none" className="divide-y divide-[#EFEADE]">
      {visible.map((visit) => (
        <div
          key={visit.id}
          className="flex items-start justify-between gap-3 px-4 py-3.5"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F8F5EC] text-[#063D2E]">
              {visit.stampsEarned > 0 ? (
                <Stamp className="size-4" />
              ) : (
                <ShoppingBag className="size-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-snug text-[#1C2321]">
                {visit.purchaseSummary}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5B6662]">
                {visit.date} · {visit.category}
              </p>
              {typeof visit.amountInr === "number" && (
                <p className="mt-1 text-[11px] font-medium text-[#063D2E] tabular-nums">
                  {formatCurrencyInr(visit.amountInr)}
                  {visit.invoiceNumber ? ` · ${visit.invoiceNumber}` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0">
            {visit.stampsEarned > 0 ? (
              <StatusBadge tone="success">
                +{visit.stampsEarned}{" "}
                {visit.stampsEarned === 1 ? "Stamp" : "Stamps"}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Visit</StatusBadge>
            )}
          </div>
        </div>
      ))}
    </SurfaceCard>
  )
}
