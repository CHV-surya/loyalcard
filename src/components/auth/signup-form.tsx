"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight, ShieldCheck, Smartphone, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ROUTES } from "@/constants/routes"

/**
 * Public registration for Store Admin and Staff roles is intentionally disabled.
 * Store team accounts are provisioned exclusively by an authenticated Store Admin
 * inside `/admin/settings` or via the one-time server bootstrap CLI.
 */
export function SignupForm() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#D9AD52]/35 bg-[#F8F5EC] p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
            <ShieldCheck className="size-4" />
          </span>
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#1C2321]">
              Admin-Provisioned Store Access
            </p>
            <p className="text-xs leading-relaxed text-[#5B6662]">
              For store security, MANHAR Admin and Staff accounts cannot be
              created through public signup. Ask your Store Administrator to
              provision your team credentials from Store Settings.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        <Button
          size="lg"
          className="w-full"
          render={<Link href={ROUTES.auth.login} />}
        >
          <Users className="size-4" />
          <span>Sign In with Store Credentials</span>
          <ArrowRight className="size-4" />
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="w-full"
          render={<Link href={ROUTES.customer.signup} />}
        >
          <Smartphone className="size-4 text-[#063D2E]" />
          <span>Looking for Customer Registration?</span>
        </Button>
      </div>
    </div>
  )
}
