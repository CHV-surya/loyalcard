import type { Metadata } from "next"
import { ScanStampView } from "@/components/admin/scan-stamp/scan-stamp-view"

export const metadata: Metadata = {
  title: "Scan & Stamp",
}

export default function AdminScanStampPage() {
  return <ScanStampView />
}
