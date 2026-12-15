import * as React from "react"
import { CustomerTopBar } from "@/components/customer/customer-top-bar"
import { CustomerBottomNav } from "@/components/customer/customer-bottom-nav"
import { RequireCustomerGuard } from "@/components/auth/server-route-guards"
import { CustomerNotificationsProvider } from "@/hooks/use-customer-wallet"

export default function CustomerAppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <RequireCustomerGuard>
      <CustomerNotificationsProvider>
        <div className="flex flex-1 flex-col bg-[#F8F5EC]">
          <CustomerTopBar />
          <main className="flex-1 overflow-y-auto px-4 pt-4 pb-6">{children}</main>
          <CustomerBottomNav />
        </div>
      </CustomerNotificationsProvider>
    </RequireCustomerGuard>
  )
}
