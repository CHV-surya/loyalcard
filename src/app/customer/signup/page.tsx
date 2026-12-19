import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { CustomerSignupForm } from "@/components/customer/customer-signup-form"
import { ROUTES } from "@/constants/routes"

export const metadata: Metadata = {
  title: "Create Account",
}

export default function CustomerSignupPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#F8F5EC]">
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
          Join MANHAR Shopping Mall
        </h1>
        <p className="mt-1 text-xs text-[#F8F5EC]/75">
          Submit your registration for MANHAR Shopping Mall Admin verification.
        </p>
      </div>

      <div className="-mt-5 flex-1 rounded-t-[26px] bg-[#F8F5EC] px-5 pt-6 pb-8">
        <div className="rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-sm">
          <CustomerSignupForm />
        </div>
      </div>
    </div>
  )
}
