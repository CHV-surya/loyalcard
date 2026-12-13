import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { LoginForm } from "@/components/auth/login-form"
import { ROUTES } from "@/constants/routes"

export const metadata: Metadata = {
  title: "Store Sign In",
}

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access the VASTRA Store Admin dashboard."
      footer={
        <>
          New team member?{" "}
          <Link
            href={ROUTES.auth.signup}
            className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  )
}
