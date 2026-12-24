import type { Metadata } from "next"
import { CustomerQrAccessView } from "@/components/admin/customer-qr/customer-qr-access-view"

export const metadata: Metadata = {
  title: "Customer QR Access",
}

export default function AdminCustomerQrPage() {
  return <CustomerQrAccessView />
}
