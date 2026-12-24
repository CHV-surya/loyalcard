import type { Metadata } from "next"
import { StoreLoginScreen } from "@/components/auth/store-login-screen"

export const metadata: Metadata = {
  title: "Store Sign In",
}

export default function LoginPage() {
  return <StoreLoginScreen />
}
