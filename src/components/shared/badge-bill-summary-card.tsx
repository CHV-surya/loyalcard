"use client"

import * as React from "react"
import { ReceiptText } from "lucide-react"
import { formatCurrencyInr, formatIsoDate } from "@/lib/customer-utils"
import type { BadgeBillSummary } from "@/types/loyalty"

interface BadgeBillSummaryCardProps {
  bill: BadgeBillSummary | null | undefined
  badgeSource?: string
  invoiceNumber?: string
  businessName?: string
}

/**
 * Compact, mobile-friendly Bill Summary displaying the exact persisted
 * counter bill associated with a badge. Never invents or fabricates missing values.
 */
export function BadgeBillSummaryCard({
  bill,
  badgeSource,
  invoiceNumber,
  businessName = "MANHAR",
}: BadgeBillSummaryCardProps) {
  const brand = businessName.trim() || "MANHAR"
  if (!bill) {
    if (badgeSource === "REGISTRATION_APPROVAL" && invoiceNumber) {
      return (
        <div className="overflow-hidden rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-[#EFEADE] bg-[#F8F5EC] px-3.5 py-2.5">
            <span className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
              First Purchase Bill Number
            </span>
            <span className="font-mono text-xs font-bold text-[#063D2E]">
              {invoiceNumber}
            </span>
          </div>
          <div className="flex items-start gap-2.5 p-3.5 text-[#5B6662]">
            <ReceiptText className="mt-0.5 size-4 shrink-0 text-[#063D2E]" />
            <p className="leading-relaxed">
              Your 1st loyalty badge was awarded against First Purchase Bill{" "}
              <strong className="font-mono text-[#1C2321]">
                {invoiceNumber}
              </strong>{" "}
              upon registration approval. Itemized billing details will appear
              automatically once recorded in the {brand} billing ledger.
            </p>
          </div>
        </div>
      )
    }
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] p-3.5 text-xs text-[#5B6662]">
        <ReceiptText className="mt-0.5 size-4 shrink-0 text-[#063D2E]" />
        <p className="leading-relaxed">
          {badgeSource === "REGISTRATION_APPROVAL"
            ? `Awarded automatically as your 1st loyalty badge when ${brand} Admin approved your registration. No purchase bill or payment is linked to this approval badge.`
            : "No counter bill record is linked to this historical badge."}
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5DFCF] bg-white shadow-vastra-sm">
      {/* Compact Header: Bill Number & Purchase Date */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EFEADE] bg-[#F8F5EC] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
            Bill Number
          </p>
          <p className="truncate font-mono text-xs font-bold text-[#063D2E]">
            {bill.billCode}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
            Purchase Date
          </p>
          <p className="text-xs font-semibold text-[#1C2321]">
            {formatIsoDate(bill.purchaseDate)}
          </p>
        </div>
      </div>

      {/* Category & Discount Line Items */}
      <div className="divide-y divide-[#F3EFE4] px-3.5 text-xs">
        <div className="flex items-center justify-between py-2">
          <span className="text-[#5B6662]">Regular Items Amount</span>
          <span className="font-medium text-[#1C2321] tabular-nums">
            {formatCurrencyInr(bill.regularItemsAmountInr)}
          </span>
        </div>

        <div className="flex items-center justify-between py-2">
          <span className="text-[#5B6662]">{brand} Discount</span>
          <span className="font-medium text-[#063D2E] tabular-nums">
            {formatCurrencyInr(bill.manharOfferDiscountInr)}
          </span>
        </div>

        <div className="flex items-center justify-between py-2">
          <span className="text-[#5B6662]">Offer Items Amount</span>
          <span className="font-medium text-[#1C2321] tabular-nums">
            {formatCurrencyInr(bill.offerItemsAmountInr)}
          </span>
        </div>

        <div className="flex items-center justify-between py-2">
          <span className="text-[#5B6662]">Offer Discount</span>
          <span className="font-medium text-[#063D2E] tabular-nums">
            {formatCurrencyInr(bill.offerItemDiscountInr)}
          </span>
        </div>

        <div className="flex items-center justify-between py-2">
          <span className="text-[#5B6662]">Membership Discount</span>
          <span className="font-medium text-[#063D2E] tabular-nums">
            {formatCurrencyInr(bill.membershipDiscountInr)}
          </span>
        </div>

        <div className="flex items-center justify-between py-2.5 font-semibold text-[#1C2321]">
          <span>Total Bill</span>
          <span className="font-serif text-sm font-bold tabular-nums">
            {formatCurrencyInr(bill.totalBillInr)}
          </span>
        </div>
      </div>

      {/* Highlighted Total Saved & Final Payable */}
      <div className="space-y-1.5 border-t border-[#D9AD52]/50 bg-[#063D2E] px-3.5 py-3 text-[#F8F5EC]">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold tracking-wide text-[#D9AD52] uppercase">
            Total Saved
          </span>
          <span className="font-serif text-base font-bold text-[#D9AD52] tabular-nums">
            {formatCurrencyInr(bill.totalSavedInr)}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-[#F8F5EC]/15 pt-1.5 text-xs">
          <span className="font-medium text-[#F8F5EC]/85">
            Final Payable Amount
          </span>
          <span className="font-serif text-sm font-bold text-[#F8F5EC] tabular-nums">
            {formatCurrencyInr(bill.finalPayableAmountInr)}
          </span>
        </div>
      </div>
    </div>
  )
}
