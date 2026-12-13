"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, CheckCircle2, Loader2, Lock } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import {
  resetPasswordSchema,
  type ResetPasswordValues,
} from "@/lib/validations/auth"
import { authClient } from "@/lib/auth-client"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"

export function ResetPasswordForm() {
  const router = useRouter()
  const [submitting, setSubmitting] = React.useState(false)
  const [completed, setCompleted] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  })

  const onSubmit = async (values: ResetPasswordValues) => {
    setServerError(null)
    const token =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("token")
        : null

    if (!token) {
      const msg =
        "Missing or invalid password reset token. Please request a fresh reset link."
      setServerError(msg)
      vastraToast.error("Reset link invalid", msg)
      return
    }

    setSubmitting(true)
    try {
      const res = await authClient.resetPassword({
        newPassword: values.password,
        token,
      })

      if (res.error) {
        const msg =
          res.error.message ||
          "This reset link has expired or already been used."
        setServerError(msg)
        vastraToast.error("Password reset failed", msg)
        return
      }

      setCompleted(true)
      vastraToast.success(
        "Password updated",
        "You can now sign in with your new credentials."
      )
    } catch {
      const msg = "Network error while resetting password."
      setServerError(msg)
      vastraToast.error("Password reset failed", msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (completed) {
    return (
      <div className="space-y-5 text-center">
        <div className="mx-auto flex size-13 items-center justify-center rounded-2xl bg-[#E7F3EE] text-[#063D2E]">
          <CheckCircle2 className="size-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-serif text-xl font-semibold text-[#1C2321]">
            Password successfully reset
          </h2>
          <p className="text-sm text-[#5B6662]">
            Your MANHAR credentials have been updated. Return to sign in.
          </p>
        </div>
        <Button
          size="lg"
          className="w-full"
          onClick={() => router.push(ROUTES.auth.login)}
        >
          Return to Sign In
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <FormInput
        label="New Password"
        type="password"
        placeholder="Min 8 chars, 1 uppercase, 1 number"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.password?.message}
        required
        {...register("password")}
      />

      <FormInput
        label="Confirm New Password"
        type="password"
        placeholder="Re-enter your new password"
        autoComplete="new-password"
        leftIcon={<Lock className="size-4" />}
        error={errors.confirmPassword?.message}
        required
        {...register("confirmPassword")}
      />

      <Button
        type="submit"
        size="lg"
        className="mt-2 w-full"
        disabled={submitting}
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Updating password...</span>
          </>
        ) : (
          <span>Update Password</span>
        )}
      </Button>

      <div className="text-center">
        <Link
          href={ROUTES.auth.forgotPassword}
          className={cn(
            buttonVariants({ variant: "link", size: "xs" }),
            "text-xs text-[#063D2E]"
          )}
        >
          Need a new reset link?
        </Link>
      </div>
    </form>
  )
}
