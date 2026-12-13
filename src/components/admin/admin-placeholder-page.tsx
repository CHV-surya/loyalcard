"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowRight, CheckCircle2, Lock } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { EmptyState } from "@/components/shared/empty-state"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import { cn } from "@/lib/utils"

interface AdminPlaceholderPageProps {
  title: string
  description: string
  icon: React.ReactNode
  plannedCapabilities: string[]
  adminOnly?: boolean
  primaryActionLabel?: string
}

export function AdminPlaceholderPage({
  title,
  description,
  icon,
  plannedCapabilities,
  adminOnly = false,
  primaryActionLabel,
}: AdminPlaceholderPageProps) {
  const { user } = useStoreAuth()
  const isStaffViewingAdminOnly = adminOnly && user.role === "staff"

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Phase 1 · Workspace Shell"
        title={title}
        description={description}
        actions={
          <>
            <StatusBadge tone="gold">Phase 1 Placeholder</StatusBadge>
            {primaryActionLabel && (
              <Button
                variant="default"
                size="sm"
                onClick={() =>
                  vastraToast.info(
                    `${primaryActionLabel} — Coming in Phase 2`,
                    "Phase 1 establishes the navigation, design system, and layouts."
                  )
                }
              >
                {primaryActionLabel}
              </Button>
            )}
          </>
        }
      />

      {isStaffViewingAdminOnly && (
        <SurfaceCard tone="ivory" padding="sm" className="border-[#D9AD52]/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#022B20]">
              <Lock className="size-4 text-[#B58A33]" />
              <span>
                You are currently previewing as <strong>Staff</strong>. In production,{" "}
                <strong>{title}</strong> will be restricted to <strong>Admin</strong> role.
              </span>
            </div>
            <StatusBadge tone="warning">Role-Aware Notice</StatusBadge>
          </div>
        </SurfaceCard>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <EmptyState
            icon={icon}
            badge="Ready for Phase 2 Integration"
            title={`${title} Module`}
            description={`This clean placeholder confirms routing, responsive layout, and MANHAR branding for ${title}. Business workflows and live data connections will be implemented in the next phase.`}
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href={ROUTES.customer.home}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  <span>Preview Customer App</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            }
          />
        </div>

        <div className="lg:col-span-4">
          <SurfaceCard tone="white" padding="md" className="h-full">
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                  Planned Scope
                </p>
                <h2 className="mt-1 font-serif text-lg font-semibold text-[#1C2321]">
                  Upcoming in {title}
                </h2>
              </div>

              <ul className="space-y-3">
                {plannedCapabilities.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-[#5B6662]">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#063D2E]" />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </SurfaceCard>
        </div>
      </div>
    </div>
  )
}
