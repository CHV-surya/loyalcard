"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, ChevronDown, Loader2, Lock, UserCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import { storeLoginSchema, type StoreLoginValues } from "@/lib/validations/auth"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import { STORE_LOGIN_ACCOUNT_OPTIONS } from "@/constants/store-login-accounts"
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
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<StoreLoginValues>({
    resolver: zodResolver(storeLoginSchema),
    defaultValues: {
      accountKey: "super_admin",
      password: "",
    },
  })

  const selectedKey = useWatch({ control, name: "accountKey" })
  const selectedOption = STORE_LOGIN_ACCOUNT_OPTIONS.find(
    (opt) => opt.key === selectedKey
  )

  const onSubmit = async (values: StoreLoginValues) => {
    setAuthError(null)
    setSubmitting(true)
    try {
      const user = await login({
        accountKey: values.accountKey,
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

      {/* Account Dropdown Selector */}
      <div className="space-y-1.5">
        <label
          htmlFor="accountKey"
          className="block text-xs font-semibold tracking-wide text-[#202833]"
        >
          Account <span className="text-destructive">*</span>
        </label>
        <div className="relative">
          <span
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#687386]"
            aria-hidden="true"
          >
            <UserCheck className="size-4" />
          </span>
          <select
            id="accountKey"
            data-testid="admin-login-account-select"
            className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-[#D8DEE6] bg-white pr-10 pl-10 text-sm font-medium text-[#202833] shadow-xs transition-colors focus:border-[#142B4A] focus:ring-2 focus:ring-[#142B4A]/15 focus:outline-none"
            {...register("accountKey")}
          >
            {STORE_LOGIN_ACCOUNT_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
          <span
            className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[#687386]"
            aria-hidden="true"
          >
            <ChevronDown className="size-4" />
          </span>
        </div>
        {selectedOption && (
          <p className="text-[11px] text-[#687386]">
            {selectedOption.roleSummary}
          </p>
        )}
        {errors.accountKey?.message && (
          <p className="text-xs text-destructive">{errors.accountKey.message}</p>
        )}
      </div>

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
            <span>Verifying...</span>
          </>
        ) : (
          <span>Sign In to Admin Portal</span>
        )}
      </Button>

      <p className="text-center text-[11px] text-[#687386]">
        Select your assigned Admin or Manager account and enter your password to
        continue.
      </p>
    </form>
  )
}
