"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, Lock, Mail, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import { storeLoginSchema, type StoreLoginValues } from "@/lib/validations/auth"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"

function resolveSafeAdminNextPath(): string {
  if (typeof window === "undefined") return ROUTES.admin.dashboard
  const nextParam = new URLSearchParams(window.location.search).get("next")
  if (
    nextParam &&
    nextParam.startsWith("/admin") &&
    !nextParam.startsWith("//")
  ) {
    return nextParam
  }
  return ROUTES.admin.dashboard
}

export function LoginForm() {
  const router = useRouter()
  const { login } = useStoreAuth()
  const [submitting, setSubmitting] = React.useState(false)
  const [authError, setAuthError] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<StoreLoginValues>({
    resolver: zodResolver(storeLoginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  })

  const onSubmit = async (values: StoreLoginValues) => {
    setAuthError(null)
    setSubmitting(true)
    try {
      const user = await login({
        email: values.email,
        password: values.password,
      })
      const activeBizName = user.business?.name ?? "Store"
      vastraToast.success(
        `Welcome back, ${user.name}`,
        `Signed in to ${activeBizName} ${user.role === "admin" ? "Unified Admin Portal" : "Store Portal"}.`
      )
      router.push(resolveSafeAdminNextPath())
      router.refresh()
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please verify your credentials."
      setAuthError(message)
      vastraToast.error("Sign in failed", message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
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
        label="Username or Work Email"
        type="text"
        placeholder="Enter username or work email"
        autoComplete="username"
        leftIcon={<Mail className="size-4" />}
        error={errors.email?.message}
        required
        {...register("email")}
      />

      <div className="space-y-1.5">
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
        <div className="flex justify-end">
          <Link
            href={ROUTES.auth.forgotPassword}
            className="text-xs font-medium text-[#142B4A] underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
      </div>

      <Button
        type="submit"
        size="lg"
        className="w-full bg-[#142B4A] text-white hover:bg-[#0D1F36]"
        disabled={submitting}
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Verifying credentials...</span>
          </>
        ) : (
          <span>Sign In to Admin Portal</span>
        )}
      </Button>

      <p className="text-center text-[11px] text-[#687386]">
        Authorized Admins can switch between MANHAR and ATTACH directly inside
        the portal without logging in again.
      </p>
    </form>
  )
}
