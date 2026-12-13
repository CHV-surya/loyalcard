import type { Metadata } from "next"
import { RequireAdminGuard } from "@/components/auth/server-route-guards"
import { AdminReportsView } from "@/components/admin/reports/admin-reports-view"

export const metadata: Metadata = {
  title: "Reports",
}

export default function AdminReportsPage() {
  return (
    <RequireAdminGuard>
      <AdminReportsView />
    </RequireAdminGuard>
  )
}
