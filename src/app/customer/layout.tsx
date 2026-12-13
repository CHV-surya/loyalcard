import * as React from "react"
import type { Metadata } from "next"
import { CustomerMobileShell } from "@/components/customer/customer-mobile-shell"

export const metadata: Metadata = {
  title: {
    default: "VASTRA Member App",
    template: "%s · VASTRA Circle",
  },
}

export default function CustomerRootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <CustomerMobileShell>{children}</CustomerMobileShell>
}
