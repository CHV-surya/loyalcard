import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"
import { ROUTES } from "@/constants/routes"

export const metadata: Metadata = {
  title: "Reset Password",
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Create a new password"
      subtitle="Choose a strong password for your MANHAR store account."
      footer={
        <>
          Return to{" "}
          <Link
            href={ROUTES.auth.login}
            className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Sign In
          </Link>
        </>
      }
    >
      <ResetPasswordForm />
    </AuthShell>
  )
}
