import type { Metadata } from "next"
import { AdminRewardsView } from "@/components/admin/rewards/admin-rewards-view"

export const metadata: Metadata = {
  title: "Rewards",
}

export default function AdminRewardsPage() {
  return <AdminRewardsView />
}
