import * as React from "react"
import type { Metadata } from "next"
import { CustomersManagementView } from "@/components/admin/customers/customers-management-view"

export const metadata: Metadata = {
  title: "Customers",
}

export default function AdminCustomersPage() {
  return (
    <React.Suspense
      fallback={
        <div className="py-12 text-center text-xs text-muted-foreground">
          Loading Customer Management…
        </div>
      }
    >
      <CustomersManagementView />
    </React.Suspense>
  )
}
