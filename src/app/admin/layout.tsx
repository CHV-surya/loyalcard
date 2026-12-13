import * as React from "react"
import type { Metadata } from "next"
import { AdminShell } from "@/components/admin/admin-shell"
import { RequireStoreGuard } from "@/components/auth/server-route-guards"

export const metadata: Metadata = {
  title: {
    default: "Store Admin",
    template: "%s · Store Admin | VASTRA",
  },
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <RequireStoreGuard>
      <AdminShell>{children}</AdminShell>
    </RequireStoreGuard>
  )
}
