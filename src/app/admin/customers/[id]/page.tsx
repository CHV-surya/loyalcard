import * as React from "react"
import type { Metadata } from "next"
import { CustomerProfileView } from "@/components/admin/customers/customer-profile-view"
import { LoadingState } from "@/components/shared/loading-state"

export const metadata: Metadata = {
  title: "Customer Profile",
}

async function CustomerProfileResolver({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <CustomerProfileView customerId={id} />
}

export default function AdminCustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  return (
    <React.Suspense
      fallback={
        <LoadingState
          title="Loading customer profile..."
          description="Retrieving MANHAR patron details and activity."
        />
      }
    >
      <CustomerProfileResolver params={params} />
    </React.Suspense>
  )
}
