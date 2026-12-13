"use client"

import * as React from "react"
import Link from "next/link"
import { Bell, CheckCircle2, MailOpen, Megaphone, Plus } from "lucide-react"
import { PageHeader } from "@/components/shared/page-header"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { useAdminNotifications } from "@/hooks/use-customer-wallet"
import { useCustomers } from "@/hooks/use-customers"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { cn } from "@/lib/utils"

export function AdminNotificationsOverview() {
  const { notifications } = useAdminNotifications()
  const { customers } = useCustomers()

  const readCount = notifications.filter((n) => n.read).length
  const unreadCount = notifications.length - readCount
  const readPct =
    notifications.length > 0
      ? Math.round((readCount / notifications.length) * 100)
      : 0

  const customerMap = React.useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${BRAND.name} Flagship · In-App Notification Log`}
        title="Notifications Centre"
        description="Unified audit log of all in-app stamp, reward, birthday, and campaign notifications persisted in Neon PostgreSQL."
        actions={
          <Link
            href={ROUTES.admin.campaigns}
            className={cn(
              buttonVariants({ variant: "default", size: "default" }),
              "rounded-xl"
            )}
          >
            <Plus className="size-4" />
            <span>Create Campaign</span>
          </Link>
        }
      />

      {/* In-App Metrics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SurfaceCard tone="white" padding="md">
          <p className="text-xs text-[#5B6662]">In-App Notifications Created</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-[#1C2321] tabular-nums">
            {notifications.length}
          </p>
        </SurfaceCard>
        <SurfaceCard tone="white" padding="md">
          <p className="text-xs text-[#5B6662]">Read in Customer App</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-[#063D2E] tabular-nums">
            {readCount}{" "}
            <span className="font-sans text-sm font-medium text-[#5B6662]">
              ({readPct}%)
            </span>
          </p>
        </SurfaceCard>
        <SurfaceCard tone="white" padding="md">
          <p className="text-xs text-[#5B6662]">Unread in Customer App</p>
          <p className="mt-1 font-serif text-3xl font-semibold text-[#B58A33] tabular-nums">
            {unreadCount}
          </p>
        </SurfaceCard>
      </div>

      {/* Unified Notification Feed Table */}
      <SurfaceCard tone="white" padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#1C2321]">
              All In-App Notifications
            </h2>
            <p className="text-xs text-[#5B6662]">
              Persisted in Neon PostgreSQL and delivered in-app to the Customer Notification Centre
            </p>
          </div>
          <Link
            href={ROUTES.admin.campaigns}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#063D2E] hover:underline"
          >
            <Megaphone className="size-3.5" />
            <span>Manage Campaigns</span>
          </Link>
        </div>

        {notifications.length === 0 ? (
          <EmptyState
            compact
            icon={<Bell className="size-5" />}
            title="No notifications created yet"
            description="Launch a campaign or issue a stamp to generate customer in-app notifications."
          />
        ) : (
          <div className="divide-y divide-[#EFEADE]">
            {notifications.slice(0, 25).map((item) => {
              const targetCustomer = item.customerId
                ? customerMap.get(item.customerId)
                : undefined
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone="neutral">
                        {item.campaignCategoryLabel ?? item.category.replace("_", " ")}
                      </StatusBadge>
                      {targetCustomer && (
                        <span className="text-xs font-medium text-[#063D2E]">
                          {targetCustomer.fullName} ({targetCustomer.customerId})
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#1C2321]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#5B6662]">{item.preview}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 text-xs">
                    <span className="text-[#7A847F]">{item.timestamp}</span>
                    {item.read ? (
                      <StatusBadge tone="success">
                        <CheckCircle2 className="size-3" />
                        <span>Read</span>
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="gold">
                        <MailOpen className="size-3" />
                        <span>Unread</span>
                      </StatusBadge>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </SurfaceCard>
    </div>
  )
}
