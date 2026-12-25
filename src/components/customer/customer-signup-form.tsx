"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, Cake, Loader2, Lock, Phone, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import {
  customerSignupSchema,
  type CustomerSignupValues,
} from "@/lib/validations/auth"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import type { BusinessCode } from "@/constants/businesses"
import { ROUTES } from "@/constants/routes"
import { toStoreCalendarDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import { vastraToast } from "@/lib/toast"

interface CustomerSignupFormProps {
  businessCode?: BusinessCode
  locationCode?: string
  brandDisplayName?: string
  onSwitchToLogin?: () => void
}

export function CustomerSignupForm({
  businessCode = "MANHAR",
  locationCode,
  brandDisplayName,
  onSwitchToLogin,
}: CustomerSignupFormProps = {}) {
  const router = useRouter()
  const { signup, isLoading } = useCustomerAuth()
  const [authError, setAuthError] = React.useState<string | null>(null)
  const displayBrand =
    brandDisplayName ??
    (businessCode === "ATTACH" ? "ATTACH" : "MANHAR Shopping Mall")
  const shortBrand = businessCode === "ATTACH" ? "ATTACH" : "MANHAR"

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerSignupValues>({
    resolver: zodResolver(customerSignupSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      birthday: "",
      password: "",
    },
  })

  const onSubmit = async (values: CustomerSignupValues) => {
    setAuthError(null)
    if (businessCode === "ATTACH" && !locationCode) {
      const msg =
        "Please select your ATTACH location (Vizag or Bobbili) to register."
      setAuthError(msg)
      vastraToast.error("Select location", msg)
      return
    }
    try {
      const createdCustomer = await signup({
        name: values.fullName,
        phone: values.phone,
        birthday: values.birthday,
        password: values.password,
        businessCode,
        locationCode,
      })
      if (createdCustomer.approvalStatus === "APPROVED") {
        vastraToast.success(
          `Welcome to ${shortBrand}!`,
          "Your membership is active and ready to use."
        )
        router.push(ROUTES.customer.home)
        router.refresh()
        return
      }
      vastraToast.success(
        "Registration submitted",
        `Your ${displayBrand} registration is awaiting Admin approval.`
      )
      router.push(ROUTES.customer.pendingApproval)
      router.refresh()
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to create your membership account."
      setAuthError(message)
      vastraToast.error("Registration failed", message)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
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
        label="Full Name"
        placeholder="e.g. Ananya Sharma"
        autoComplete="name"
        leftIcon={<User className="size-4" />}
        error={errors.fullName?.message}
        required
        {...register("fullName")}
      />

      <FormInput
        label="Mobile Number"
        type="tel"
        placeholder="+91 98801 44521"
        autoComplete="tel"
        leftIcon={<Phone className="size-4" />}
        error={errors.phone?.message}
        required
        {...register("phone")}
      />

      <FormInput
        label="Date of Birth"
        type="date"
        min="1900-01-01"
        onFocus={(e) => {
          // Prevent picking future dates in Asia/Kolkata (also enforced server-side)
          e.currentTarget.max = toStoreCalendarDateIso(
            new Date(),
            DEFAULT_STORE_TIMEZONE
          )
        }}
        autoComplete="bday"
        leftIcon={<Cake className="size-4" />}
        hint={`Used to unlock your annual ${shortBrand} birthday benefit.`}
        error={errors.birthday?.message}
        required
        {...register("birthday")}
      />

      <FormInput
        label="Password"
        type="password"
        placeholder="At least 4 characters"
        autoComplete="new-password"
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
              <span>Creating your card...</span>
            </>
          ) : (
            <span>Create {shortBrand} Account</span>
          )}
        </Button>
      </div>

      <p className="pt-1 text-center text-xs text-[#5B6662]">
        Already a member?{" "}
        {onSwitchToLogin ? (
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="cursor-pointer font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Sign in
          </button>
        ) : (
          <Link
            href={ROUTES.customer.login}
            className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        )}
      </p>
    </form>
  )
}
