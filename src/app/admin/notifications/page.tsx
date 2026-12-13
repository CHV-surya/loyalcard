import type { Metadata } from "next"
import { AdminNotificationsOverview } from "@/components/admin/campaigns/admin-notifications-overview"
import { RequireAdminGuard } from "@/components/auth/server-route-guards"

export const metadata: Metadata = {
  title: "Notifications",
}

export default function AdminNotificationsPage() {
  return (
    <RequireAdminGuard>
      <AdminNotificationsOverview />
    </RequireAdminGuard>
  )
}
