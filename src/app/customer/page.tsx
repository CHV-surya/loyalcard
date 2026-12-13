import type { Metadata } from "next"
import { WelcomeSplash } from "@/components/customer/welcome-splash"

export const metadata: Metadata = {
  title: "Welcome",
}

export default function CustomerWelcomePage() {
  return <WelcomeSplash />
}
