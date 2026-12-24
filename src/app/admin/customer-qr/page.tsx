import * as React from "react"
import type { Metadata } from "next"
import { getVerifiedServerSession } from "@/lib/server-auth"
import { CustomerQrAccessView } from "@/components/admin/customer-qr/customer-qr-access-view"

export const metadata: Metadata = {
  title: "Customer QR Access",
}

async function CustomerQrContent() {
  const session = await getVerifiedServerSession()
  return (
    <CustomerQrAccessView
      initialRole={session?.user.role}
      initialBusinessCode={session?.business.code}
      initialActiveScope={session?.activeScope}
    />
  )
}

export default function AdminCustomerQrPage() {
  return (
    <React.Suspense
      fallback={
        <div className="py-12 text-center text-xs text-muted-foreground">
          Loading...
        </div>
      }
    >
      <CustomerQrContent />
    </React.Suspense>
  )
}
