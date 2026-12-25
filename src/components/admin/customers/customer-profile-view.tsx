"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  Award,
  Calendar,
  Check,
  Gift,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ReceiptText,
  ShoppingBag,
  Sparkles,
  Stamp,
  Store,
  Trash2,
  User,
  UserPlus,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button, buttonVariants } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { VastraModal } from "@/components/shared/vastra-modal"
import { BadgeBillSummaryCard } from "@/components/shared/badge-bill-summary-card"
import { CustomerFormModal } from "@/components/admin/customers/customer-form-modal"
import { DeleteCustomerModal } from "@/components/admin/customers/delete-customer-modal"
import { useCustomers } from "@/hooks/use-customers"
import { useStoreAuth } from "@/hooks/use-auth"
import {
  formatCurrencyInr,
  formatIsoDate,
  getCustomerInitials,
} from "@/lib/customer-utils"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  getTierBadgeStyle,
  normalizeTierCode,
} from "@/lib/membership-rules"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type {
  CustomerActivityType,
  CustomerStatus,
  StampTransaction as CustomerStampItem,
} from "@/types/customer"
import { cn } from "@/lib/utils"

interface CustomerProfileViewProps {
  customerId: string
}

const STATUS_BADGE: Record<
  CustomerStatus,
  { label: string; tone: "success" | "gold" | "neutral" }
> = {
  active: { label: "Active", tone: "success" },
  vip: { label: "VIP Patron", tone: "gold" },
  inactive: { label: "Inactive", tone: "neutral" },
}

const ACTIVITY_ICON: Record<CustomerActivityType, typeof Stamp> = {
  visit: Store,
  purchase: ShoppingBag,
  stamp: Stamp,
  reward: Gift,
  registration: UserPlus,
}

export function CustomerProfileView({ customerId }: CustomerProfileViewProps) {
  const router = useRouter()
  const { user } = useStoreAuth()
  const { getCustomerById, isLoading, error, refresh, updateCustomer, deleteCustomer } =
    useCustomers()
  const customer = getCustomerById(customerId)

  const [editOpen, setEditOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [badgeStatusFilter, setBadgeStatusFilter] = React.useState<
    "all" | "active" | "expired"
  >("all")
  const [inspectedBadge, setInspectedBadge] =
    React.useState<CustomerStampItem | null>(null)

  if (isLoading && !customer) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-xs text-[#5B6662]">
        Loading...
      </div>
    )
  }

  if (error && !customer) {
    return (
      <div className="space-y-4">
        <Link
          href={ROUTES.admin.customers}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#063D2E] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Customers</span>
        </Link>
        <EmptyState
          icon={<User className="size-6" />}
          title="Unable to load customer"
          description={error}
          action={
            <Button size="sm" onClick={() => void refresh()}>
              Retry
            </Button>
          }
        />
      </div>
    )
  }

  if (!customer) {
    return (
      <div className="space-y-6">
        <Link
          href={ROUTES.admin.customers}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#063D2E] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Customers</span>
        </Link>

        <EmptyState
          icon={<User className="size-6" />}
          title="Customer not found"
          description="This customer profile may have been deleted or does not exist in your current MANHAR workspace."
          action={
            <Link
              href={ROUTES.admin.customers}
              className={cn(buttonVariants({ variant: "default", size: "sm" }))}
            >
              Return to Customer Directory
            </Link>
          }
        />
      </div>
    )
  }

  const badge = STATUS_BADGE[customer.status]
  const remainingStamps = Math.max(
    0,
    customer.stampsPerCard - customer.currentStamps
  )
  const cardProgressPct = Math.round(
    (customer.currentStamps / customer.stampsPerCard) * 100
  )

  const handleConfirmDelete = async () => {
    const res = await deleteCustomer(customer.id)
    if (res.ok) {
      vastraToast.success(
        "Customer permanently deleted",
        `${customer.fullName} (${customer.customerId}) and their account credentials were permanently deleted.`
      )
      router.push(ROUTES.admin.customers)
    } else if (res.alreadyDeleted) {
      vastraToast.info(
        "Already deleted",
        res.error || "This customer account was already permanently deleted."
      )
      router.push(ROUTES.admin.customers)
    } else {
      vastraToast.error(
        "Deletion failed",
        res.error || "Unable to permanently delete customer account."
      )
    }
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={ROUTES.admin.customers}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#063D2E] transition-colors hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Customer Directory</span>
        </Link>

        {user.role !== "manager" && (
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(true)}
              className="rounded-xl"
            >
              <Pencil className="size-3.5 text-[#063D2E]" />
              <span>Edit Customer</span>
            </Button>
            {user.role === "admin" && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setDeleteOpen(true)}
                className="rounded-xl"
              >
                <Trash2 className="size-3.5" />
                <span>Delete</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Hero Member Banner */}
      <SurfaceCard tone="forest" padding="lg" className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-3 rounded-2xl border border-[#D9AD52]/20"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar size="lg" className="size-16 border-2 border-[#D9AD52]">
              <AvatarFallback className="bg-[#022B20] font-serif text-xl font-semibold text-[#D9AD52]">
                {getCustomerInitials(customer.fullName)}
              </AvatarFallback>
            </Avatar>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-serif text-2xl font-semibold text-[#F8F5EC] sm:text-3xl">
                  {customer.fullName}
                </h1>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#F8F5EC]/75">
                <span className="font-mono font-semibold text-[#D9AD52]">
                  {customer.customerId}
                </span>
                <span>{customer.tier} Circle</span>
                {customer.locationShortName && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#D9AD52]/40 bg-black/20 px-2 py-0.5 text-[11px] font-semibold text-[#D9AD52]">
                    Home Location: {customer.locationShortName}
                  </span>
                )}
                <span>Member since {formatIsoDate(customer.registrationDate)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-5 border-t border-[#F8F5EC]/15 pt-4 sm:border-t-0 sm:pt-0">
            <div className="text-left sm:text-right">
              <p className="text-[10px] tracking-wider text-[#F8F5EC]/60 uppercase">
                Total Visits
              </p>
              <p className="font-serif text-2xl font-semibold text-[#F8F5EC] tabular-nums">
                {customer.totalVisits}
              </p>
            </div>
            <div className="h-9 w-px bg-[#F8F5EC]/15" />
            <div className="text-left sm:text-right">
              <p className="text-[10px] tracking-wider text-[#F8F5EC]/60 uppercase">
                Last Visit
              </p>
              <p className="mt-1 text-sm font-semibold text-[#D9AD52]">
                {formatIsoDate(customer.lastVisitDate)}
              </p>
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Personal Information + Loyalty Information */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Personal Information */}
        <SurfaceCard tone="white" padding="md" className="space-y-4 lg:col-span-5">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
              Patron Profile
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
              Personal Information
            </h2>
          </div>

          <dl className="divide-y divide-[#EFEADE] text-sm">
            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <User className="size-3.5 text-[#063D2E]" />
                Full Name
              </dt>
              <dd className="text-right text-xs font-semibold text-[#1C2321]">
                {customer.fullName}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <Sparkles className="size-3.5 text-[#063D2E]" />
                Customer ID
              </dt>
              <dd className="font-mono text-xs font-semibold text-[#063D2E]">
                {customer.customerId}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <Phone className="size-3.5 text-[#063D2E]" />
                Phone Number
              </dt>
              <dd className="text-right text-xs font-semibold text-[#1C2321]">
                {customer.phone}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <Mail className="size-3.5 text-[#063D2E]" />
                Email Address
              </dt>
              <dd className="max-w-[220px] truncate text-right text-xs font-semibold text-[#1C2321]">
                {customer.email}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <Calendar className="size-3.5 text-[#063D2E]" />
                Birthday
              </dt>
              <dd className="text-right text-xs font-semibold text-[#1C2321]">
                {formatIsoDate(customer.birthday)}
              </dd>
            </div>

            <div className="flex items-start justify-between gap-3 py-3">
              <dt className="inline-flex items-center gap-2 text-xs text-[#5B6662]">
                <Calendar className="size-3.5 text-[#063D2E]" />
                Registered On
              </dt>
              <dd className="text-right text-xs font-semibold text-[#1C2321]">
                {formatIsoDate(customer.registrationDate)}
              </dd>
            </div>

            {customer.gender && (
              <div className="flex items-start justify-between gap-3 py-3">
                <dt className="text-xs text-[#5B6662]">Gender</dt>
                <dd className="text-right text-xs font-semibold text-[#1C2321]">
                  {customer.gender}
                </dd>
              </div>
            )}

            {customer.address && (
              <div className="flex items-start justify-between gap-3 py-3">
                <dt className="inline-flex shrink-0 items-center gap-2 text-xs text-[#5B6662]">
                  <MapPin className="size-3.5 text-[#063D2E]" />
                  Address
                </dt>
                <dd className="max-w-[230px] text-right text-xs leading-relaxed font-medium text-[#1C2321]">
                  {customer.address}
                </dd>
              </div>
            )}
          </dl>
        </SurfaceCard>

        {/* Loyalty Information */}
        <SurfaceCard
          tone="white"
          padding="md"
          className="flex flex-col justify-between gap-5 lg:col-span-7"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
                MANHAR Atelier Circle
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl font-semibold text-[#1C2321]">
                  Loyalty Information
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                    getTierBadgeStyle(customer.tier).badgeClass
                  )}
                >
                  <Award className="size-3" />
                  <span>{customer.tier} Membership</span>
                </span>
              </div>
            </div>
            <StatusBadge tone="gold">
              {customer.availableRewards} Available{" "}
              {customer.availableRewards === 1 ? "Reward" : "Rewards"}
            </StatusBadge>
          </div>

          {/* Membership Tier Fee, Qualifying Purchase & Reward Summary */}
          {(() => {
            const tierCfg =
              customer.membershipTier ??
              DEFAULT_MEMBERSHIP_TIER_CONFIGS[normalizeTierCode(customer.tier)]
            return (
              <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#D9AD52]/40 bg-[#F8F5EC] p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                    Membership Fee
                  </p>
                  <p className="mt-0.5 font-semibold text-[#1C2321]">
                    {formatCurrencyInr(tierCfg.membershipFeeInr)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                    Qualifying Purchase
                  </p>
                  <p className="mt-0.5 font-semibold text-[#063D2E]">
                    Min {formatCurrencyInr(tierCfg.minQualifyingPurchaseInr)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-[#5B6662] uppercase">
                    Reward After {tierCfg.badgesRequired} Badges
                  </p>
                  <p className="mt-0.5 font-semibold text-[#1C2321]">
                    {tierCfg.rewardTitle}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-[#063D2E]">
                    Min 9th bill: {formatCurrencyInr(tierCfg.minNinthPurchaseInr)}
                  </p>
                </div>
              </div>
            )
          })()}

          {/* 4 Loyalty Metric Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
              <p className="text-[11px] text-[#5B6662]">Active Badges</p>
              <p className="mt-1 font-serif text-2xl font-semibold text-[#063D2E] tabular-nums">
                {customer.currentStamps}/{customer.stampsPerCard}
              </p>
              {(customer.expiredStampsCount ?? 0) > 0 && (
                <p className="mt-0.5 text-[10px] font-medium text-amber-800">
                  {customer.expiredStampsCount} expired in current cycle
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
              <p className="text-[11px] text-[#5B6662]">Lifetime Stamps</p>
              <p className="mt-1 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {customer.totalStampsEarned}
              </p>
            </div>
            <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
              <p className="text-[11px] text-[#5B6662]">Rewards Redeemed</p>
              <p className="mt-1 font-serif text-2xl font-semibold text-[#1C2321] tabular-nums">
                {customer.totalRewardsRedeemed}
              </p>
            </div>
            <div className="rounded-xl border border-[#EFEADE] bg-[#FDFBF7] p-3.5">
              <p className="text-[11px] text-[#5B6662]">Card Completion</p>
              <p className="mt-1 font-serif text-2xl font-semibold text-[#B58A33] tabular-nums">
                {cardProgressPct}%
              </p>
            </div>
          </div>

          {/* Visual 9-Position Card Progress (8 Outer Badges + 9th Reward) */}
          <div className="space-y-3 rounded-2xl border border-[#E5DFCF] bg-[#FDFBF7] p-4">
            {customer.isMembershipActive === false && (
              <div className="rounded-xl border border-amber-400/60 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                Membership Inactive (6+ calendar months without qualifying
                activity). Previous tier ({customer.tier}) and full history are
                preserved.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#1C2321]">
                9-Position Loyalty Progress (8 Outer + 9th Reward)
              </span>
              <span className="font-medium text-[#063D2E]">
                {customer.isMembershipActive === false
                  ? "Inactive · Benefits paused"
                  : remainingStamps === 0
                    ? `9th-purchase ${customer.membershipTier?.rewardTitle ?? "reward"} ready!`
                    : `${remainingStamps} more qualifying ${
                        remainingStamps === 1 ? "purchase" : "purchases"
                      } for 9th-purchase reward`}
              </span>
            </div>

            <div className="grid grid-cols-9 gap-1.5 sm:gap-2">
              {Array.from(
                { length: customer.stampsPerCard },
                (_, idx) => idx + 1
              ).map((slot) => {
                const earned = slot <= customer.currentStamps
                return (
                  <div
                    key={slot}
                    className={cn(
                      "flex aspect-square items-center justify-center rounded-full border text-xs font-semibold",
                      earned
                        ? "border-[#063D2E] bg-[#063D2E] text-[#D9AD52]"
                        : "border-dashed border-[#D8D0BE] bg-white text-[#8A928E]"
                    )}
                    title={earned ? `Badge ${slot} earned` : `Badge ${slot} pending`}
                  >
                    {earned ? <Check className="size-4" strokeWidth={2.5} /> : slot}
                  </div>
                )
              })}
              <div
                className={cn(
                  "flex aspect-square items-center justify-center rounded-full border-2 text-xs font-bold",
                  customer.isEligibleForNinthReward
                    ? "border-[#D9AD52] bg-[#D9AD52] text-[#022B20]"
                    : "border-dashed border-[#D9AD52] bg-[#F3E8CE]/60 text-[#8B6418]"
                )}
                title={`9th Purchase Reward: ${customer.membershipTier?.rewardTitle ?? "Free Credit"}`}
              >
                <Gift className="size-4" />
              </div>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5DFCF]">
              <div
                className="h-full rounded-full bg-[#D9AD52] transition-all duration-300"
                style={{ width: `${cardProgressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <Link
              href={ROUTES.admin.scanStamp}
              className="font-semibold text-[#063D2E] underline-offset-4 hover:underline"
            >
              Process Bill &amp; Redeem Reward in Scan &amp; Stamp →
            </Link>
          </div>
        </SurfaceCard>
      </div>

      {/* Customer Activity Section */}
      <SurfaceCard tone="white" padding="md" className="space-y-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
            Patron History
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
            Customer Activity
          </h2>
        </div>

        <Tabs defaultValue="timeline" className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-xl bg-[#F8F5EC] p-1">
            <TabsTrigger
              value="timeline"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
            >
              Visits & Timeline ({customer.activities.length})
            </TabsTrigger>
            <TabsTrigger
              value="billing"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
            >
              Billing History ({customer.bills?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger
              value="purchases"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
            >
              Purchase History ({customer.purchases.length})
            </TabsTrigger>
            <TabsTrigger
              value="stamps"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
            >
              Stamp History ({customer.stampHistory.length})
            </TabsTrigger>
            <TabsTrigger
              value="rewards"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold data-active:bg-[#063D2E] data-active:text-[#F8F5EC]"
            >
              Reward Redemptions ({customer.rewardHistory.length})
            </TabsTrigger>
          </TabsList>

          {/* Timeline & Store Visits */}
          <TabsContent value="timeline">
            {customer.activities.length === 0 ? (
              <EmptyState
                compact
                icon={<Store className="size-5" />}
                title="No recorded visits yet"
                description="Store check-ins and boutique milestones for this patron will appear here."
              />
            ) : (
              <div className="divide-y divide-[#EFEADE]">
                {customer.activities.map((item) => {
                  const Icon = ACTIVITY_ICON[item.type]
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-4 py-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F8F5EC] text-[#063D2E]">
                          <Icon className="size-4" />
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#1C2321]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[#5B6662]">
                            {item.description}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-xs text-[#5B6662]">
                        <p className="font-medium text-[#1C2321]">
                          {formatIsoDate(item.date)}
                        </p>
                        <p className="text-[11px]">{item.time}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </TabsContent>

          {/* Billing History (Permanent Store Bills) */}
          <TabsContent value="billing">
            {(customer.bills?.length ?? 0) === 0 ? (
              <EmptyState
                compact
                icon={<ReceiptText className="size-5" />}
                title="No counter bills recorded yet"
                description="Every confirmed counter bill — including non-qualifying purchases and reward redemptions — will appear here permanently."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                      <th className="pb-2.5 pr-3">Bill Number / Date</th>
                      <th className="px-3 pb-2.5">Tier</th>
                      <th className="px-3 pb-2.5">Item Description</th>
                      <th className="px-3 pb-2.5 text-right">Original</th>
                      <th className="px-3 pb-2.5">Reward / Discount</th>
                      <th className="px-3 pb-2.5 text-right">Final Payable</th>
                      <th className="px-3 pb-2.5 text-center">Badge</th>
                      <th className="pb-2.5 pl-3 text-right">Staff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEADE]">
                    {(customer.bills ?? []).map((b) => (
                      <tr key={b.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <p className="font-mono font-semibold text-[#063D2E]">
                            {b.manualBillNumber || b.billCode}
                          </p>
                          {b.manualBillNumber && (
                            <p className="font-mono text-[10px] text-[#8A928E]">
                              {b.billCode}
                            </p>
                          )}
                          <p className="text-[11px] text-[#7A847F]">
                            {formatIsoDate(b.date)} · {b.time}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              getTierBadgeStyle(b.membershipTier).badgeClass
                            )}
                          >
                            {b.membershipTier}
                          </span>
                        </td>
                        <td className="max-w-[180px] truncate px-3 py-3 font-medium text-[#1C2321]">
                          {b.itemDescription || "Boutique Purchase"}
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-[#1C2321] tabular-nums">
                          {formatCurrencyInr(b.originalAmountInr)}
                        </td>
                        <td className="px-3 py-3">
                          {b.appliedVoucherCode ? (
                            <div>
                              <span className="font-semibold text-[#063D2E]">
                                -{formatCurrencyInr(b.discountAmountInr)}
                              </span>
                              <p className="text-[10px] text-[#5B6662]">
                                {b.appliedRewardName} ({b.appliedVoucherCode})
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#8A928E]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-[#063D2E] tabular-nums">
                          {formatCurrencyInr(b.finalPayableAmountInr)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {b.isExchangePurchase ? (
                            <StatusBadge tone="neutral">
                              Exchange · No Badge
                            </StatusBadge>
                          ) : b.badgeEarned ? (
                            <StatusBadge tone="success">+1 Badge</StatusBadge>
                          ) : b.appliedVoucherCode ? (
                            <StatusBadge tone="gold">Redeemed</StatusBadge>
                          ) : (
                            <StatusBadge tone="neutral">No Badge</StatusBadge>
                          )}
                        </td>
                        <td className="py-3 pl-3 text-right text-[#5B6662]">
                          {b.staffName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>

          {/* Purchase History */}
          <TabsContent value="purchases">
            {customer.purchases.length === 0 ? (
              <EmptyState
                compact
                icon={<ShoppingBag className="size-5" />}
                title="No purchases recorded"
                description="Boutique invoices and garment purchases will appear here once recorded."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                      <th className="pb-2.5 pr-3">Invoice</th>
                      <th className="px-3 pb-2.5">Date</th>
                      <th className="px-3 pb-2.5">Garments / Items</th>
                      <th className="px-3 pb-2.5">Category</th>
                      <th className="px-3 pb-2.5 text-right">Amount</th>
                      <th className="pb-2.5 pl-3 text-right">Stamps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEADE]">
                    {customer.purchases.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 pr-3 font-mono text-xs font-semibold text-[#063D2E]">
                          {p.invoiceNumber}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-xs text-[#5B6662]">
                          {formatIsoDate(p.date)}
                        </td>
                        <td className="px-3 py-3 text-xs font-medium text-[#1C2321]">
                          {p.itemsSummary}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge tone="neutral">{p.category}</StatusBadge>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-[#1C2321] tabular-nums">
                          {formatCurrencyInr(p.amountInr)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <StatusBadge tone="success">
                            +{p.stampsEarned}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>

          {/* Stamp / Badge Collection History with Active & Expired Inspection */}
          <TabsContent value="stamps" className="space-y-3">
            {customer.stampHistory.length === 0 ? (
              <EmptyState
                compact
                icon={<Stamp className="size-5" />}
                title="No badge transactions yet"
                description="Every badge credited to this patron's card — along with earned date, 1-year expiry date, and associated bill — will be logged here."
              />
            ) : (
              <>
                {(() => {
                  const activeCount = customer.stampHistory.filter(
                    (st) => st.isCurrentCycle !== false && !st.isExpired
                  ).length
                  const expiredCount = customer.stampHistory.filter(
                    (st) => Boolean(st.isExpired)
                  ).length
                  const filteredStamps = customer.stampHistory.filter((st) => {
                    if (badgeStatusFilter === "active") {
                      return st.isCurrentCycle !== false && !st.isExpired
                    }
                    if (badgeStatusFilter === "expired") {
                      return Boolean(st.isExpired)
                    }
                    return true
                  })

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              {
                                key: "all",
                                label: `All Badges (${customer.stampHistory.length})`,
                              },
                              {
                                key: "active",
                                label: `Active (${activeCount})`,
                              },
                              {
                                key: "expired",
                                label: `Expired (${expiredCount})`,
                              },
                            ] as const
                          ).map((chip) => (
                            <button
                              key={chip.key}
                              type="button"
                              onClick={() => setBadgeStatusFilter(chip.key)}
                              className={cn(
                                "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                                badgeStatusFilter === chip.key
                                  ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                                  : "border-[#E5DFCF] bg-[#FDFBF7] text-[#5B6662] hover:border-[#063D2E]/40 hover:text-[#1C2321]"
                              )}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                        <span className="text-[11px] text-[#7A847F]">
                          Each badge is valid for 1 calendar year (Asia/Kolkata)
                        </span>
                      </div>

                      {filteredStamps.length === 0 ? (
                        <EmptyState
                          compact
                          icon={<Stamp className="size-5" />}
                          title={`No ${badgeStatusFilter} badges`}
                          description="Switch the filter above to inspect other badge records."
                        />
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[720px] text-left text-sm">
                            <thead>
                              <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                                <th className="pb-2.5 pr-3">Earned Date</th>
                                <th className="px-3 pb-2.5">Expiry Date</th>
                                <th className="px-3 pb-2.5">Status</th>
                                <th className="px-3 pb-2.5">Associated Bill</th>
                                <th className="px-3 pb-2.5">Location</th>
                                <th className="px-3 pb-2.5">Associate</th>
                                <th className="px-3 pb-2.5 text-center">
                                  Cycle
                                </th>
                                <th className="pb-2.5 pl-3 text-right">
                                  Badges
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EFEADE]">
                              {filteredStamps.map((st) => {
                                const isExpired = Boolean(st.isExpired)
                                const isPriorCycle = st.isCurrentCycle === false
                                return (
                                  <tr
                                    key={st.id}
                                    className="hover:bg-[#FDFBF7]"
                                  >
                                    <td className="py-3 pr-3 whitespace-nowrap text-xs font-medium text-[#1C2321]">
                                      {formatIsoDate(
                                        st.earnedDateIso ?? st.date
                                      )}
                                    </td>
                                    <td className="px-3 py-3 whitespace-nowrap text-xs text-[#5B6662]">
                                      {st.expiryDateIso
                                        ? formatIsoDate(st.expiryDateIso)
                                        : "—"}
                                    </td>
                                    <td className="px-3 py-3 whitespace-nowrap">
                                      {isPriorCycle ? (
                                        <StatusBadge tone="gold">
                                          Redeemed Cycle
                                        </StatusBadge>
                                      ) : isExpired ? (
                                        <StatusBadge tone="neutral">
                                          Expired
                                        </StatusBadge>
                                      ) : (
                                        <StatusBadge tone="success">
                                          Active
                                        </StatusBadge>
                                      )}
                                    </td>
                                    <td className="px-3 py-3 text-xs">
                                      {st.billSummary ? (
                                        <button
                                          type="button"
                                          onClick={() => setInspectedBadge(st)}
                                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#063D2E]/25 bg-[#F8F5EC] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#063D2E] transition-colors hover:bg-[#063D2E] hover:text-[#F8F5EC]"
                                        >
                                          <ReceiptText className="size-3" />
                                          <span>{st.billSummary.billCode}</span>
                                        </button>
                                      ) : st.billCode ? (
                                        <span className="font-mono text-[11px] text-[#5B6662]">
                                          {st.billCode}
                                        </span>
                                      ) : (
                                        <span className="text-[#8A928E]">
                                          —
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3 py-3 text-xs">
                                      {st.transactionLocationShortName ? (
                                        <div className="flex flex-col gap-0.5">
                                          <span className="font-semibold text-[#1C2321]">
                                            {st.transactionLocationShortName}
                                          </span>
                                          {st.isCrossLocation &&
                                            st.customerHomeLocationShortName && (
                                              <span className="inline-flex w-fit rounded-full bg-[#F3E8CE] px-1.5 py-0.5 text-[10px] font-semibold text-[#6F4E0E]">
                                                Cross-Location (Home:{" "}
                                                {st.customerHomeLocationShortName})
                                              </span>
                                            )}
                                        </div>
                                      ) : (
                                        <span className="text-[#8A928E]">—</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-3 text-xs text-[#5B6662]">
                                      {st.staffName}
                                    </td>
                                    <td className="px-3 py-3 text-center text-xs text-[#5B6662] tabular-nums">
                                      {st.cycleNumber
                                        ? `#${st.cycleNumber}`
                                        : "—"}
                                    </td>
                                    <td className="py-3 pl-3 text-right">
                                      <StatusBadge
                                        tone={
                                          isExpired ? "neutral" : "success"
                                        }
                                      >
                                        +{st.stampsDelta}
                                      </StatusBadge>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )
                })()}
              </>
            )}
          </TabsContent>

          {/* Reward Redemptions */}
          <TabsContent value="rewards">
            {customer.rewardHistory.length === 0 ? (
              <EmptyState
                compact
                icon={<Award className="size-5" />}
                title="No rewards redeemed yet"
                description="Completed reward redemptions and voucher codes for this member will appear here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E5DFCF] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                      <th className="pb-2.5 pr-3">Date</th>
                      <th className="px-3 pb-2.5">Reward</th>
                      <th className="px-3 pb-2.5">Voucher Code</th>
                      <th className="px-3 pb-2.5">Bill Breakdown</th>
                      <th className="px-3 pb-2.5">Staff Member</th>
                      <th className="px-3 pb-2.5 text-center">Stamps Used</th>
                      <th className="pb-2.5 pl-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEADE]">
                    {customer.rewardHistory.map((rw) => (
                      <tr key={rw.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 pr-3 whitespace-nowrap text-xs text-[#5B6662]">
                          {formatIsoDate(rw.date)}
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold text-[#1C2321]">
                          {rw.rewardName}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#063D2E]">
                          {rw.voucherCode}
                        </td>
                        <td className="px-3 py-3 text-xs text-[#5B6662] tabular-nums">
                          {rw.originalPurchaseAmountInr !== undefined ? (
                            <span>
                              Bill{" "}
                              {formatCurrencyInr(rw.originalPurchaseAmountInr)}{" "}
                              · Off{" "}
                              <strong className="text-[#063D2E]">
                                {formatCurrencyInr(
                                  rw.discountOrRewardValueInr ?? 0
                                )}
                              </strong>{" "}
                              · Paid{" "}
                              <strong className="text-[#1C2321]">
                                {formatCurrencyInr(
                                  rw.finalPayableAmountInr ?? 0
                                )}
                              </strong>
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-[#5B6662]">
                          {rw.staffName ?? "MANHAR Staff"}
                        </td>
                        <td className="px-3 py-3 text-center text-xs font-medium text-[#5B6662] tabular-nums">
                          {rw.stampsUsed}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <StatusBadge
                            tone={rw.status === "redeemed" ? "gold" : "neutral"}
                          >
                            {rw.status === "redeemed" ? "Redeemed" : "Expired"}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </SurfaceCard>

      {/* Edit Modal */}
      <CustomerFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        customer={customer}
        onSubmitEdit={updateCustomer}
      />

      {/* Delete Modal — Super Admin Only */}
      {user.role === "admin" && (
        <DeleteCustomerModal
          customer={customer}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onConfirmDelete={handleConfirmDelete}
        />
      )}

      {/* Admin Badge & Associated Bill Inspection Modal */}
      <VastraModal
        open={Boolean(inspectedBadge)}
        onOpenChange={(open) => {
          if (!open) setInspectedBadge(null)
        }}
        title={
          inspectedBadge?.isExpired
            ? "Expired Badge · Associated Bill"
            : "Active Badge · Associated Bill"
        }
        description={
          inspectedBadge
            ? `Earned ${formatIsoDate(inspectedBadge.earnedDateIso ?? inspectedBadge.date)} · ${
                inspectedBadge.isExpired ? "Expired" : "Expires"
              } ${
                inspectedBadge.expiryDateIso
                  ? formatIsoDate(inspectedBadge.expiryDateIso)
                  : "—"
              } · Processed by ${inspectedBadge.staffName}`
            : undefined
        }
        footer={
          <Button
            type="button"
            variant="outline"
            onClick={() => setInspectedBadge(null)}
          >
            Close
          </Button>
        }
      >
        {inspectedBadge && (
          <div className="space-y-3">
            {inspectedBadge.isExpired && (
              <div className="rounded-xl border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                This badge expired after 1 calendar year and is excluded from
                the customer&apos;s active 8-badge reward progress.
              </div>
            )}
            <BadgeBillSummaryCard
              bill={inspectedBadge.billSummary}
              badgeSource={inspectedBadge.source}
            />
          </div>
        )}
      </VastraModal>
    </div>
  )
}
