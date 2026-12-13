import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { CustomerLoginForm } from "@/components/customer/customer-login-form"
import { ROUTES } from "@/constants/routes"

export const metadata: Metadata = {
  title: "Member Sign In",
}

export default function CustomerLoginPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#F8F5EC]">
      {/* Compact Forest Green Top Banner */}
      <div className="bg-[#063D2E] px-5 pt-6 pb-10 text-[#F8F5EC]">
        <Link
          href={ROUTES.customer.welcome}
          className="mb-5 inline-flex size-9 items-center justify-center rounded-full border border-[#F8F5EC]/20 bg-[#022B20] text-[#F8F5EC] transition-colors hover:border-[#D9AD52]"
          aria-label="Back to Welcome"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <VastraLogo variant="light" size="sm" />
        <h1 className="mt-4 font-serif text-2xl font-semibold">
          Welcome back
        </h1>
        <p className="mt-1 text-xs text-[#F8F5EC]/75">
          Sign in to view your stamps, loyalty card, and boutique rewards.
        </p>
      </div>

      {/* Elevated Form Card */}
      <div className="-mt-5 flex-1 rounded-t-[26px] bg-[#F8F5EC] px-5 pt-6 pb-8">
        <div className="rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-sm">
          <CustomerLoginForm />
        </div>
        <p className="mt-5 text-center text-[11px] text-[#5B6662]">
          Mock customer sign-in active for Phase 1 preview.
        </p>
      </div>
    </div>
  )
}
