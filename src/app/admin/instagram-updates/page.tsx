import type { Metadata } from "next"
import { RequireAdminGuard } from "@/components/auth/server-route-guards"
import { AdminInstagramUpdatesView } from "@/components/admin/instagram/admin-instagram-updates-view"

export const metadata: Metadata = {
  title: "Instagram Updates",
}

export default function AdminInstagramUpdatesPage() {
  return (
    <RequireAdminGuard>
      <AdminInstagramUpdatesView />
    </RequireAdminGuard>
  )
}
