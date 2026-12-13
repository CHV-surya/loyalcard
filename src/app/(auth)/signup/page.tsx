import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { SignupForm } from "@/components/auth/signup-form"
import { ROUTES } from "@/constants/routes"

export const metadata: Metadata = {
  title: "Store Access Policy",
}

export default function SignupPage() {
  return (
    <AuthShell
      title="Store team access"
      subtitle="MANHAR Admin & Staff accounts are provisioned by your Store Administrator."
      footer={
        <>
          Already have store credentials?{" "}
          <Link
            href={ROUTES.auth.login}
            className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthShell>
  )
}
