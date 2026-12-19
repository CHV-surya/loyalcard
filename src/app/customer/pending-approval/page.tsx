import * as React from "react"
import type { Metadata } from "next"
import { requireCustomerPendingSession } from "@/lib/server-auth"
import { CustomerPendingApprovalView } from "@/components/customer/customer-pending-approval-view"

export const metadata: Metadata = {
  title: "Registration Pending Approval",
}

function PendingLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8F5EC] p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="size-8 animate-spin rounded-full border-2 border-[#063D2E]/20 border-t-[#063D2E]" />
        <p className="text-xs font-medium tracking-wider text-[#063D2E]/70 uppercase">
          Loading registration status…
        </p>
      </div>
    </div>
  )
}

async function PendingApprovalResolver() {
  const ctx = await requireCustomerPendingSession()
  const profile = ctx.customerProfile

  return (
    <CustomerPendingApprovalView
      initialStatus={{
        customerId: profile?.id ?? "",
        fullName: profile?.fullName ?? ctx.user.name,
        phone: profile?.phone ?? "",
        birthday: profile?.birthday ?? "",
        approvalStatus: profile?.approvalStatus ?? "PENDING_APPROVAL",
        registrationRequestedAt:
          profile?.registrationRequestedAt ?? new Date().toISOString(),
        rejectionReason: profile?.rejectionReason ?? null,
      }}
    />
  )
}

export default function CustomerPendingApprovalPage() {
  return (
    <React.Suspense fallback={<PendingLoadingFallback />}>
      <PendingApprovalResolver />
    </React.Suspense>
  )
}
