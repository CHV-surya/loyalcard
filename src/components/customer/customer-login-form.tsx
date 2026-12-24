"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, Loader2, Lock, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import {
  customerLoginSchema,
  type CustomerLoginValues,
} from "@/lib/validations/auth"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import type { BusinessCode } from "@/constants/businesses"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"

function resolveSafeCustomerNextPath(): string {
  if (typeof window === "undefined") return ROUTES.customer.home
  const nextParam = new URLSearchParams(window.location.search).get("next")
  if (
    nextParam &&
    nextParam.startsWith("/customer/") &&
    !nextParam.startsWith("//") &&
    nextParam !== ROUTES.customer.login &&
    nextParam !== ROUTES.customer.signup
  ) {
    return nextParam
  }
  return ROUTES.customer.home
}

interface CustomerLoginFormProps {
  businessCode?: BusinessCode
  locationCode?: string
  brandDisplayName?: string
  onSwitchToSignup?: () => void
}

export function CustomerLoginForm({
  businessCode = "MANHAR",
  locationCode,
  brandDisplayName,
  onSwitchToSignup,
}: CustomerLoginFormProps = {}) {
  const router = useRouter()
  const { login, isLoading } = useCustomerAuth()
  const [authError, setAuthError] = React.useState<string | null>(null)
  const displayBrand =
    brandDisplayName ??
    (businessCode === "ATTACH" ? "ATTACH" : "MANHAR Shopping Mall")
  const shortBrand = businessCode === "ATTACH" ? "ATTACH" : "MANHAR"

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerLoginValues>({
    resolver: zodResolver(customerLoginSchema),
    defaultValues: {
      identifier: "",
      password: "",
    },
  })

  const onSubmit = async (values: CustomerLoginValues) => {
    setAuthError(null)
    if (businessCode === "ATTACH" && !locationCode) {
      const msg = "Please select your ATTACH location (Vizag or Bobbili) first."
      setAuthError(msg)
      vastraToast.error("Select location", msg)
      return
    }
    try {
      const customer = await login(values.identifier, values.password, {
        businessCode,
        locationCode,
      })
      if (customer.approvalStatus && customer.approvalStatus !== "APPROVED") {
        vastraToast.info(
          customer.approvalStatus === "REJECTED"
            ? "Registration not approved"
            : "Pending Admin Approval",
          customer.approvalStatus === "REJECTED"
            ? "Please check your registration status details."
            : `Your registration is waiting for ${shortBrand} Admin approval.`
        )
        router.push(ROUTES.customer.pendingApproval)
        router.refresh()
        return
      }
      vastraToast.success(
        `Welcome back, ${customer.name}`,
        `Your ${shortBrand} loyalty card is ready.`
      )
      router.push(resolveSafeCustomerNextPath())
      router.refresh()
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Invalid mobile number/email or password."
      setAuthError(message)
      vastraToast.error("Sign in failed", message)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {authError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{authError}</span>
        </div>
      )}

      <FormInput
        label="Mobile Number or Email"
        placeholder="+91 98801 44521 or name@example.com"
        autoComplete="username"
        leftIcon={<Smartphone className="size-4" />}
        error={errors.identifier?.message}
        required
        {...register("identifier")}
      />

      <FormInput
        label="Password"
        type="password"
        placeholder="Enter your password"
        autoComplete="current-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.password?.message}
        required
        {...register("password")}
      />

      <div className="pt-2">
        <Button
          type="submit"
          size="lg"
          className="h-12 w-full rounded-xl"
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Opening your card...</span>
            </>
          ) : (
            <span>Sign In</span>
          )}
        </Button>
      </div>

      <p className="pt-2 text-center text-xs text-[#5B6662]">
        New to {displayBrand}?{" "}
        {onSwitchToSignup ? (
          <button
            type="button"
            onClick={onSwitchToSignup}
            className="cursor-pointer font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Create an account
          </button>
        ) : (
          <Link
            href={ROUTES.customer.signup}
            className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        )}
      </p>
    </form>
  )
}
