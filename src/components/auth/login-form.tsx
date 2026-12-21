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
  const { login, isLoading } = useStoreAuth()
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
    try {
      const user = await login({
        email: values.email,
        password: values.password,
      })
      vastraToast.success(
        `Welcome back, ${user.name}`,
        `Signed in as MANHAR ${user.role === "admin" ? "Store Admin" : "Store Staff"}.`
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
        placeholder="manhar or name@manharatelier.in"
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
            className="text-xs font-medium text-[#063D2E] underline-offset-4 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
        {isLoading ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Verifying credentials...</span>
          </>
        ) : (
          <span>Sign In to Store Portal</span>
        )}
      </Button>

      <p className="text-center text-[11px] text-[#5B6662]">
        Your Store Admin or Staff permissions are automatically verified from
        your MANHAR account.
      </p>
    </form>
  )
}
