"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Cake,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Phone,
  ShieldCheck,
  User,
  XCircle,
} from "lucide-react"
import { VastraLogo } from "@/components/shared/vastra-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ROUTES } from "@/constants/routes"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import type { BusinessCode } from "@/constants/businesses"
import { formatCalendarDateLong } from "@/lib/customer-utils"
import { vastraToast } from "@/lib/toast"
import type {
  CustomerRegistrationStatusDto,
  RegistrationApprovalStatus,
} from "@/types/registration"

interface CustomerPendingApprovalViewProps {
  initialStatus: {
    customerId: string
    fullName: string
    phone: string
    birthday: string
    approvalStatus: RegistrationApprovalStatus
    registrationRequestedAt: string
    rejectionReason: string | null
    accountInactive?: boolean
    businessCode?: BusinessCode
    businessName?: string
    businessDisplayName?: string
    businessSubtitle?: string
    locationShortName?: string | null
  }
}

const POLL_INTERVAL_MS = 10_000

export function CustomerPendingApprovalView({
  initialStatus,
}: CustomerPendingApprovalViewProps) {
  const router = useRouter()
  const { refreshSession, logout } = useCustomerAuth()
  const brandCode = initialStatus.businessCode ?? "MANHAR"
  const brandName = initialStatus.businessName ?? "MANHAR"
  const brandDisplayName =
    initialStatus.businessDisplayName ?? "MANHAR Shopping Mall"
  const brandSubtitle = initialStatus.businessSubtitle ?? "Shopping Mall"
  const [statusData, setStatusData] = React.useState(initialStatus)
  const [accountInactive, setAccountInactive] = React.useState(
    Boolean(initialStatus.accountInactive)
  )
  const [isRedirecting, setIsRedirecting] = React.useState(false)
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)
  const redirectedRef = React.useRef(false)

  const handleApprovedTransition = React.useCallback(async () => {
    if (redirectedRef.current) return
    redirectedRef.current = true
    setIsRedirecting(true)
    vastraToast.success(
      "Registration Approved!",
      `Your ${brandName} Silver Membership is now active.`
    )
    await refreshSession().catch(() => {})
    router.replace(ROUTES.customer.home)
    router.refresh()
  }, [brandName, refreshSession, router])

  const pollRegistrationStatus = React.useCallback(async () => {
    if (redirectedRef.current) return
    try {
      const res = await fetch("/api/customer/registration-status", {
        credentials: "include",
        cache: "no-store",
      })
      if (res.status === 401 || res.status === 403) {
        setAccountInactive(true)
        return
      }
      if (!res.ok) return
      const payload = (await res.json().catch(() => null)) as
        | CustomerRegistrationStatusDto
        | null
      if (!payload?.authenticated) return

      setStatusData({
        customerId: payload.customerId,
        fullName: payload.fullName,
        phone: payload.phone,
        birthday: payload.birthday,
        approvalStatus: payload.approvalStatus,
        registrationRequestedAt: payload.registrationRequestedAt,
        rejectionReason: payload.rejectionReason,
      })

      if (payload.approvalStatus === "APPROVED") {
        await handleApprovedTransition()
      }
    } catch {
      // Keep polling silently on transient network interruption
    }
  }, [handleApprovedTransition])

  React.useEffect(() => {
    if (accountInactive) {
      return
    }
    if (statusData.approvalStatus === "APPROVED") {
      void handleApprovedTransition()
      return
    }
    if (statusData.approvalStatus === "REJECTED") {
      return
    }

    const timer = window.setInterval(() => {
      void pollRegistrationStatus()
    }, POLL_INTERVAL_MS)

    const onFocus = () => {
      void pollRegistrationStatus()
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void pollRegistrationStatus()
      }
    }

    window.addEventListener("focus", onFocus)
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [
    accountInactive,
    statusData.approvalStatus,
    pollRegistrationStatus,
    handleApprovedTransition,
  ])

  const isRejected = !accountInactive && statusData.approvalStatus === "REJECTED"
  const isApproved =
    !accountInactive && (statusData.approvalStatus === "APPROVED" || isRedirecting)

  const handleSignOut = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    try {
      await logout().catch(() => {})
      vastraToast.success("Signed out", `You have been logged out of ${brandName}.`)
      router.replace(
        brandCode === "ATTACH" ? "/login/attach" : ROUTES.customer.login
      )
      router.refresh()
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-[#F8F5EC]">
      {/* Header matching business branding */}
      <div className="bg-[#063D2E] px-5 pt-7 pb-11 text-[#F8F5EC]">
        <div className="flex items-center justify-between gap-3">
          <VastraLogo
            variant="light"
            size="sm"
            brandName={brandName}
            brandSubtitle={brandSubtitle}
          />
          <button
            type="button"
            data-testid="pending-approval-logout-btn"
            disabled={isLoggingOut}
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#D9AD52]/55 bg-[#022B20] px-3 py-1.5 text-xs font-semibold text-[#F8F5EC] shadow-xs transition-colors hover:border-[#D9AD52] hover:bg-[#0B4F3C] active:scale-95 disabled:opacity-60"
            aria-label={`Log out of your ${brandName} account`}
          >
            {isLoggingOut ? (
              <Loader2 className="size-3.5 animate-spin text-[#D9AD52]" />
            ) : (
              <LogOut className="size-3.5 text-[#D9AD52]" />
            )}
            <span>{isLoggingOut ? "Logging out…" : "Logout"}</span>
          </button>
        </div>
        <div className="mt-5 flex items-center gap-2">
          {accountInactive ? (
            <Badge
              data-testid="account-inactive-status-badge"
              className="border-amber-300/45 bg-amber-500/20 text-amber-100"
            >
              <AlertTriangle className="mr-1 size-3 text-[#D9AD52]" />
              Account Inactive
            </Badge>
          ) : isRejected ? (
            <Badge className="border-red-300/35 bg-red-500/20 text-red-100">
              <XCircle className="mr-1 size-3" />
              Registration Not Approved
            </Badge>
          ) : isApproved ? (
            <Badge className="border-[#D9AD52]/50 bg-[#D9AD52]/25 text-[#F8F5EC]">
              <CheckCircle2 className="mr-1 size-3 text-[#D9AD52]" />
              Approved
            </Badge>
          ) : (
            <Badge
              data-testid="pending-approval-status-badge"
              className="border-[#D9AD52]/45 bg-[#D9AD52]/20 text-[#F8F5EC]"
            >
              <Clock className="mr-1 size-3 text-[#D9AD52]" />
              Pending Approval
            </Badge>
          )}
        </div>
        <h1
          data-testid="pending-approval-heading"
          className="mt-3 font-serif text-2xl leading-snug font-semibold text-[#F8F5EC]"
        >
          {accountInactive
            ? "Account No Longer Active"
            : isRejected
              ? "Registration Not Approved"
              : isApproved
                ? "Registration Approved!"
                : "Registration Submitted Successfully!"}
        </h1>
      </div>

      {/* Content Card */}
      <div className="-mt-6 flex-1 rounded-t-[26px] bg-[#F8F5EC] px-5 pt-6 pb-8">
        <div className="rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-sm">
          {/* Waiting / Status Illustration */}
          <div className="mb-5 flex flex-col items-center text-center">
            <div
              className={
                accountInactive
                  ? "flex size-20 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-800"
                  : isRejected
                    ? "flex size-20 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-700"
                    : isApproved
                      ? "flex size-20 items-center justify-center rounded-full border border-[#063D2E]/20 bg-[#063D2E]/10 text-[#063D2E]"
                      : "relative flex size-20 items-center justify-center rounded-full border border-[#D9AD52]/45 bg-[#F8F5EC] text-[#063D2E]"
              }
            >
              {accountInactive ? (
                <AlertTriangle className="size-9" />
              ) : isRejected ? (
                <XCircle className="size-9" />
              ) : isApproved ? (
                <CheckCircle2 className="size-9 text-[#063D2E]" />
              ) : (
                <>
                  <ShieldCheck className="size-9 text-[#063D2E]" />
                  <span className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border-2 border-white bg-[#D9AD52] text-[#063D2E] shadow-sm">
                    <Clock className="size-3.5" />
                  </span>
                </>
              )}
            </div>
          </div>

          {accountInactive ? (
            <div className="space-y-4 text-center text-sm leading-relaxed text-[#1F2421]">
              <p
                data-testid="account-inactive-message"
                className="font-medium text-[#063D2E]"
              >
                Your account is no longer active. Please contact{" "}
                {brandDisplayName} for assistance.
              </p>
              <p className="text-xs text-muted-foreground">
                Your session has been ended. Tap Logout below to return to the
                customer sign-in screen.
              </p>
              <div className="pt-1">
                <Button
                  type="button"
                  size="lg"
                  disabled={isLoggingOut}
                  className="h-11 w-full rounded-xl bg-[#063D2E] text-[#F8F5EC] hover:bg-[#0B4F3C]"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="size-4 text-[#D9AD52]" />
                  <span>{isLoggingOut ? "Logging out…" : "Logout"}</span>
                </Button>
              </div>
            </div>
          ) : isRejected ? (
            <div className="space-y-3 text-center text-sm leading-relaxed text-[#1F2421]">
              <p className="font-medium text-[#063D2E]">
                Welcome to {brandDisplayName}
                {initialStatus.locationShortName
                  ? ` (${initialStatus.locationShortName})`
                  : ""}
                .
              </p>
              <p className="text-muted-foreground">
                Your registration request could not be approved by our store
                administrator. Access to your {brandName} customer account and
                loyalty card remains disabled.
              </p>
              {statusData.rejectionReason && (
                <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-left text-xs text-red-800">
                  <span className="font-semibold">Store Note: </span>
                  {statusData.rejectionReason}
                </div>
              )}
            </div>
          ) : isApproved ? (
            <div className="space-y-2 text-center text-sm leading-relaxed text-[#1F2421]">
              <p className="font-medium text-[#063D2E]">
                Your {brandName} customer account is now active!
              </p>
              <p className="text-xs text-muted-foreground">
                Redirecting you automatically to your {brandName} home screen…
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 text-center text-sm leading-relaxed text-[#1F2421]">
              <p className="font-medium text-[#063D2E]">
                Welcome to {brandDisplayName}
                {initialStatus.locationShortName
                  ? ` (${initialStatus.locationShortName})`
                  : ""}
                .
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Your registration has been successfully submitted and is
                currently waiting for Admin approval.
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Once your registration is approved, you will automatically
                receive access to your {brandName} customer account.
              </p>
            </div>
          )}

          {/* Submitted Customer Details (only when account is active in Pending/Rejected/Approved flow) */}
          {!accountInactive && (
            <div className="mt-5 space-y-2.5 rounded-xl border border-[#E5DFCF] bg-[#F8F5EC]/75 p-4 text-xs">
              <div className="flex items-center justify-between gap-3 border-b border-[#E5DFCF]/80 pb-2">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <User className="size-3.5 text-[#063D2E]/70" />
                  Customer Name
                </span>
                <span
                  data-testid="pending-customer-name"
                  className="text-right font-semibold text-[#1F2421]"
                >
                  {statusData.fullName}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-[#E5DFCF]/80 pb-2">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Phone className="size-3.5 text-[#063D2E]/70" />
                  Registered Mobile Number
                </span>
                <span
                  data-testid="pending-customer-phone"
                  className="text-right font-semibold text-[#1F2421]"
                >
                  {statusData.phone}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-[#E5DFCF]/80 pb-2">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Cake className="size-3.5 text-[#063D2E]/70" />
                  Birthday Date
                </span>
                <span
                  data-testid="pending-customer-birthday"
                  className="text-right font-semibold text-[#1F2421]"
                >
                  {formatCalendarDateLong(statusData.birthday)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <span className="text-muted-foreground">Status</span>
                {isRejected ? (
                  <Badge className="border-red-200 bg-red-100 text-red-800 hover:bg-red-100">
                    Rejected
                  </Badge>
                ) : isApproved ? (
                  <Badge className="border-[#063D2E]/20 bg-[#063D2E]/10 text-[#063D2E] hover:bg-[#063D2E]/10">
                    Approved
                  </Badge>
                ) : (
                  <Badge className="border-[#D9AD52]/50 bg-[#D9AD52]/20 text-[#6F4E0E] hover:bg-[#D9AD52]/20">
                    Pending Approval
                  </Badge>
                )}
              </div>
            </div>
          )}

          {!accountInactive && !isRejected && !isApproved && (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-[#D9AD52]/35 bg-[#D9AD52]/10 px-3.5 py-2.5 text-center text-xs font-medium text-[#063D2E]">
              <span className="size-2 animate-pulse rounded-full bg-[#D9AD52]" />
              <span>
                Please wait while our team verifies your registration.
              </span>
            </div>
          )}

          {!accountInactive && isRejected && (
            <div className="mt-5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={isLoggingOut}
                className="w-full rounded-xl border-[#E5DFCF]"
                onClick={() => void handleSignOut()}
              >
                <LogOut className="size-4" />
                <span>Sign Out & Return to Login</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
