import * as React from "react"
import {
  requireAdminSession,
  requireCustomerSession,
  requireStoreSession,
} from "@/lib/server-auth"

function GuardLoadingFallback({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={
        compact
          ? "flex min-h-[240px] items-center justify-center p-6"
          : "flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6"
      }
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="size-8 animate-spin rounded-full border-2 border-[#142B4A]/20 border-t-[#142B4A]" />
        <p className="text-xs font-medium tracking-wider text-[#687386] uppercase">
          Verifying...
        </p>
      </div>
    </div>
  )
}

async function StoreSessionGate({ children }: { children: React.ReactNode }) {
  await requireStoreSession()
  return <>{children}</>
}

async function AdminSessionGate({ children }: { children: React.ReactNode }) {
  await requireAdminSession()
  return <>{children}</>
}

async function CustomerSessionGate({
  children,
}: {
  children: React.ReactNode
}) {
  await requireCustomerSession()
  return <>{children}</>
}

export function RequireStoreGuard({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <React.Suspense fallback={<GuardLoadingFallback />}>
      <StoreSessionGate>{children}</StoreSessionGate>
    </React.Suspense>
  )
}

export function RequireAdminGuard({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <React.Suspense fallback={<GuardLoadingFallback compact />}>
      <AdminSessionGate>{children}</AdminSessionGate>
    </React.Suspense>
  )
}

export function RequireCustomerGuard({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <React.Suspense fallback={<GuardLoadingFallback />}>
      <CustomerSessionGate>{children}</CustomerSessionGate>
    </React.Suspense>
  )
}
