import type { Metadata } from "next"
import { RequireStoreGuard } from "@/components/auth/server-route-guards"
import { SearchBillView } from "@/components/admin/search-bill/search-bill-view"

export const metadata: Metadata = {
  title: "Search Bill",
}

export default function AdminSearchBillPage() {
  return (
    <RequireStoreGuard>
      <SearchBillView />
    </RequireStoreGuard>
  )
}
