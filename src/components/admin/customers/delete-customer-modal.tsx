"use client"

import * as React from "react"
import { AlertTriangle } from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { Button } from "@/components/ui/button"
import type { Customer } from "@/types/customer"

interface DeleteCustomerModalProps {
  customer: Customer | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirmDelete: (customer: Customer) => void
}

export function DeleteCustomerModal({
  customer,
  open,
  onOpenChange,
  onConfirmDelete,
}: DeleteCustomerModalProps) {
  if (!customer) return null

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title="Permanently Delete Customer Account?"
      description="This action cannot be undone. The customer's login account, active sessions, profile, membership card, and pending requests will be permanently deleted."
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            data-testid="confirm-permanent-delete-customer-btn"
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() => {
              onConfirmDelete(customer)
              onOpenChange(false)
            }}
          >
            Permanently Delete
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/5 p-3.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold">
              Permanent deletion cannot be undone.
            </p>
            <p>
              Deleting <strong>{customer.fullName}</strong> will permanently
              remove their authentication credentials, invalidate all active
              sessions immediately, delete their personal profile, membership
              card ({customer.currentStamps}/{customer.stampsPerCard} badges),
              and any pending registration or upgrade requests. Required
              historical billing snapshots will be preserved in anonymized form.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-semibold text-[#1C2321]">{customer.fullName}</p>
            <p className="text-[#5B6662]">{customer.phone}</p>
          </div>
          <span className="rounded-lg border border-[#E5DFCF] bg-white px-2.5 py-1 font-mono font-semibold text-[#063D2E]">
            {customer.customerId}
          </span>
        </div>
      </div>
    </VastraModal>
  )
}
