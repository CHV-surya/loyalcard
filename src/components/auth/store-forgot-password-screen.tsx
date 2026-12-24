import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { ROUTES } from "@/constants/routes"

export function StoreForgotPasswordScreen() {
  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your work email and we will send recovery instructions."
      footer={
        <>
          Remembered your password?{" "}
          <Link
            href={ROUTES.auth.login}
            className="font-semibold text-[#142B4A] underline-offset-4 hover:underline"
          >
            Back to Sign In
          </Link>
        </>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  )
}
