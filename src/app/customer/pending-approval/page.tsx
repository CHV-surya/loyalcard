import * as React from "react"
import type { Metadata } from "next"
import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { sessions } from "@/db/schema"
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

  if (!profile) {
    // Customer account was archived/deleted while a session still existed —
    // invalidate the server session immediately and show inactive state instead
    // of a misleading Pending Approval screen.
    const db = getDb()
    await db.delete(sessions).where(eq(sessions.id, ctx.sessionId))
    return (
      <CustomerPendingApprovalView
        initialStatus={{
          customerId: "",
          fullName: ctx.user.name,
          phone: "",
          birthday: "",
          approvalStatus: "PENDING_APPROVAL",
          registrationRequestedAt: "",
          rejectionReason: null,
          accountInactive: true,
          businessCode: ctx.business.code,
          businessName: ctx.business.name,
          businessDisplayName: ctx.business.displayName,
          businessSubtitle: ctx.business.subtitle,
        }}
      />
    )
  }

  return (
    <CustomerPendingApprovalView
      initialStatus={{
        customerId: profile.id,
        fullName: profile.fullName,
        phone: profile.phone,
        birthday: profile.birthday,
        approvalStatus: profile.approvalStatus,
        registrationRequestedAt: profile.registrationRequestedAt,
        rejectionReason: profile.rejectionReason ?? null,
        accountInactive: false,
        businessCode: ctx.business.code,
        businessName: ctx.business.name,
        businessDisplayName: ctx.business.displayName,
        businessSubtitle: ctx.business.subtitle,
        locationShortName: profile.locationShortName ?? null,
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
