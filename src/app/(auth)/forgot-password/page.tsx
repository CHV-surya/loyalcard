import type { Metadata } from "next"
import { StoreForgotPasswordScreen } from "@/components/auth/store-forgot-password-screen"

export const metadata: Metadata = {
  title: "Forgot Password",
}

export default function ForgotPasswordPage() {
  return <StoreForgotPasswordScreen />
}
