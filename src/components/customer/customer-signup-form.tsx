"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, Loader2, Lock, Mail, Phone, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import {
  customerSignupSchema,
  type CustomerSignupValues,
} from "@/lib/validations/auth"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"

export function CustomerSignupForm() {
  const router = useRouter()
  const { signup, isLoading } = useCustomerAuth()
  const [authError, setAuthError] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerSignupValues>({
    resolver: zodResolver(customerSignupSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  })

  const onSubmit = async (values: CustomerSignupValues) => {
    setAuthError(null)
    try {
      const customer = await signup({
        name: values.fullName,
        email: values.email,
        phone: values.phone,
        password: values.password,
      })
      vastraToast.success(
        `Welcome to MANHAR, ${customer.name}`,
        `Membership ${customer.memberCode} is now active.`
      )
      router.push(ROUTES.customer.home)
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
        label="Email Address"
        type="email"
        placeholder="ananya@example.com"
        autoComplete="email"
        leftIcon={<Mail className="size-4" />}
        error={errors.email?.message}
        required
        {...register("email")}
      />

      <FormInput
        label="Password"
        type="password"
        placeholder="At least 8 characters"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.password?.message}
        required
        {...register("password")}
      />

      <FormInput
        label="Confirm Password"
        type="password"
        placeholder="Re-enter your password"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.confirmPassword?.message}
        required
        {...register("confirmPassword")}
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
            <span>Join MANHAR Circle</span>
          )}
        </Button>
      </div>

      <p className="pt-1 text-center text-xs text-[#5B6662]">
        Already a member?{" "}
        <Link
          href={ROUTES.customer.login}
          className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  )
}
