import type { Metadata } from "next"
import { AdminCampaignsView } from "@/components/admin/campaigns/admin-campaigns-view"
import { RequireAdminGuard } from "@/components/auth/server-route-guards"

export const metadata: Metadata = {
  title: "Campaigns",
}

export default function AdminCampaignsPage() {
  return (
    <RequireAdminGuard>
      <AdminCampaignsView />
    </RequireAdminGuard>
  )
}
