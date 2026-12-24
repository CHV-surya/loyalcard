import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { LoginForm } from "@/components/auth/login-form"
import { ROUTES } from "@/constants/routes"

export function StoreLoginScreen() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in once to manage MANHAR and ATTACH from the unified Admin Portal."
      footer={
        <>
          New team member?{" "}
          <Link
            href={ROUTES.auth.signup}
            className="font-semibold text-[#142B4A] underline-offset-4 hover:underline"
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
