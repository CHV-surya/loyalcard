import type { Metadata } from "next"
import { AttachPortalClient } from "@/components/customer/attach-portal-client"

export const metadata: Metadata = {
  title: "ATTACH · Member Login & Registration",
  description:
    "Sign in or register for the ATTACH digital loyalty card in Vizag or Bobbili.",
}

export default function AttachLoginPage() {
  return (
    <div className="min-h-screen bg-[#EFEADE]">
      <AttachPortalClient />
    </div>
  )
}
