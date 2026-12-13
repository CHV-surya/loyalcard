import type { Metadata } from "next"
import { CustomersManagementView } from "@/components/admin/customers/customers-management-view"

export const metadata: Metadata = {
  title: "Customers",
}

export default function AdminCustomersPage() {
  return <CustomersManagementView />
}
