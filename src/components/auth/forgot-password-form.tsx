"use client"

import * as React from "react"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AlertCircle, CheckCircle2, Loader2, Mail } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { FormInput } from "@/components/shared/form-input"
import {
  forgotPasswordSchema,
  type ForgotPasswordValues,
} from "@/lib/validations/auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"

export function ForgotPasswordForm() {
  const [submittedEmail, setSubmittedEmail] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const [serverError, setServerError] = React.useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  })

  const onSubmit = async (values: ForgotPasswordValues) => {
    setSubmitting(true)
    setServerError(null)
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: values.email }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
      } | null

      if (!res.ok) {
        const msg =
          data?.error || "Unable to send password reset instructions."
        setServerError(msg)
        vastraToast.error("Password reset unavailable", msg)
        return
      }

      setSubmittedEmail(values.email)
      vastraToast.success(
        "Reset request processed",
        "If an account exists for that email, recovery instructions have been sent."
      )
    } catch {
      const msg = "Network error while requesting password reset."
      setServerError(msg)
      vastraToast.error("Request failed", msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (submittedEmail) {
    return (
      <div className="space-y-5 text-center">
        <div className="mx-auto flex size-13 items-center justify-center rounded-2xl bg-[#E8EFF8] text-[#142B4A]">
          <CheckCircle2 className="size-6" />
        </div>

        <div className="space-y-1.5">
          <h2 className="font-serif text-xl font-semibold text-[#202833]">
            Check your inbox
          </h2>
          <p className="text-sm leading-relaxed text-[#687386]">
            If an account is registered for{" "}
            <span className="font-medium text-[#202833]">{submittedEmail}</span>,
            a secure password reset link has been emailed. The link expires in
            30 minutes.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-2">
          <Link
            href={ROUTES.auth.login}
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "w-full bg-[#142B4A] text-white hover:bg-[#0D1F36]"
            )}
          >
            Return to Sign In
          </Link>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSubmittedEmail(null)}
          >
            Try another email
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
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
        label="Registered Email Address"
        type="email"
        placeholder="name@company.in"
        autoComplete="email"
        leftIcon={<Mail className="size-4" />}
        error={errors.email?.message}
        required
        {...register("email")}
      />

      <Button
        type="submit"
        size="lg"
        className="w-full bg-[#142B4A] text-white hover:bg-[#0D1F36]"
        disabled={submitting}
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Sending instructions...</span>
          </>
        ) : (
          <span>Send Reset Link</span>
        )}
      </Button>
    </form>
  )
}
