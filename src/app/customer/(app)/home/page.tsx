"use client"

import * as React from "react"
import Link from "next/link"
import {
  Award,
  Bell,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  Megaphone,
  Sparkles,
} from "lucide-react"
import { LoyaltyStampCard } from "@/components/customer/loyalty-stamp-card"
import { PushPermissionBanner } from "@/components/customer/push-permission-banner"
import { VisitHistoryList } from "@/components/customer/visit-history-list"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { buttonVariants } from "@/components/ui/button"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import { useMounted } from "@/hooks/use-mounted"
import {
  useCustomerNotifications,
  useCustomerWallet,
} from "@/hooks/use-customer-wallet"
import { BRAND } from "@/constants/brand"
import { ROUTES } from "@/constants/routes"
import { getTierBadgeStyle } from "@/lib/membership-rules"
import { cn } from "@/lib/utils"

interface HomeContentItem {
  id: string
  contentType: "collection" | "announcement" | "banner"
  badge: string
  title: string
  subtitle: string | null
  summary: string
  accentTone: "forest" | "gold" | "ivory"
  imageUrl: string | null
}

function getTimeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good Morning"
  if (hour < 17) return "Good Afternoon"
  return "Good Evening"
}

export default function CustomerHomePage() {
  const mounted = useMounted()
  const { customer, isAuthenticated } = useCustomerAuth()
  const { loyaltyCard, rewards, visits, storeInfo } = useCustomerWallet()
  const { unreadCount } = useCustomerNotifications()

  const [homeContent, setHomeContent] = React.useState<{
    collections: HomeContentItem[]
    announcements: HomeContentItem[]
    banners: HomeContentItem[]
  }>({ collections: [], announcements: [], banners: [] })

  React.useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetch("/api/customer/home-content", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null
        return (await res.json().catch(() => null)) as {
          collections?: HomeContentItem[]
          announcements?: HomeContentItem[]
          banners?: HomeContentItem[]
        } | null
      })
      .then((data) => {
        if (cancelled || !data) return
        setHomeContent({
          collections: data.collections ?? [],
          announcements: data.announcements ?? [],
          banners: data.banners ?? [],
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const greeting = mounted ? getTimeGreeting() : "Welcome Back"
  const firstName = customer.name.split(" ")[0] ?? customer.name
  const availableRewards = rewards.filter((r) => r.status === "available")

  return (
    <div className="space-y-6">
      {/* Personalized Greeting */}
      <section className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            Namaste · {greeting}
          </p>
          <h1 className="mt-0.5 truncate font-serif text-2xl font-semibold text-[#1C2321]">
            {firstName}
          </h1>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
            getTierBadgeStyle(loyaltyCard.tier).badgeClass
          )}
        >
          <Sparkles className="size-3" />
          <span>{loyaltyCard.tier} Member</span>
        </span>
      </section>

      {/* Digital Loyalty Card Preview + Prominent CTA */}
      <section className="space-y-3">
        <LoyaltyStampCard card={loyaltyCard} compact />

        <Link
          href={ROUTES.customer.card}
          className={cn(
            buttonVariants({ variant: "gold", size: "lg" }),
            "h-12 w-full rounded-2xl text-sm shadow-vastra-sm"
          )}
        >
          <CreditCard className="size-4.5" />
          <span>Open My Loyalty Card &amp; QR</span>
          <ChevronRight className="ml-auto size-4" />
        </Link>
      </section>

      {/* Non-Intrusive Web Push Notification Permission Prompt */}
      <PushPermissionBanner />

      {/* Admin-Managed Promotional Banners */}
      {homeContent.banners.length > 0 && (
        <section className="space-y-2.5">
          {homeContent.banners.map((banner) => (
            <div
              key={banner.id}
              className="overflow-hidden rounded-2xl border border-[#D9AD52]/50 bg-[#063D2E] text-[#F8F5EC] shadow-vastra-sm"
            >
              {banner.imageUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={banner.imageUrl}
                  alt={banner.title}
                  className="max-h-36 w-full object-cover"
                />
              )}
              <div className="p-4">
                <span className="inline-flex rounded-full bg-[#022B20] px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#D9AD52] uppercase">
                  {banner.badge}
                </span>
                <h2 className="mt-1.5 font-serif text-base font-semibold">
                  {banner.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#F8F5EC]/80">
                  {banner.summary}
                </p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Available Rewards Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Available Rewards
            </h2>
            <p className="text-[11px] text-[#5B6662]">
              {availableRewards.length} unlocked with your{" "}
              {loyaltyCard.stampsCollected} stamps
            </p>
          </div>
          <Link
            href={ROUTES.customer.rewards}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#063D2E]"
          >
            All rewards
            <ChevronRight className="size-3.5" />
          </Link>
        </div>

        {availableRewards.length === 0 ? (
          <SurfaceCard tone="ivory" padding="sm">
            <p className="text-xs text-[#5B6662]">
              Collect {loyaltyCard.remainingStamps} more{" "}
              {loyaltyCard.remainingStamps === 1 ? "stamp" : "stamps"} to unlock{" "}
              <strong className="text-[#063D2E]">
                {loyaltyCard.rewardGoalTitle}
              </strong>
              .
            </p>
          </SurfaceCard>
        ) : (
          <div className="space-y-2.5">
            {availableRewards.slice(0, 2).map((reward) => (
              <Link
                key={reward.id}
                href={ROUTES.customer.rewards}
                className="flex items-center gap-3 rounded-2xl border border-[#D9AD52]/50 bg-white p-3.5 shadow-vastra-sm transition-all active:scale-[0.99]"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-[#D9AD52]">
                  <Award className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-sm font-semibold text-[#1C2321]">
                    {reward.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[#5B6662]">
                    {reward.expiryText}
                  </p>
                </div>
                <StatusBadge tone="gold" className="shrink-0">
                  Unlocked
                </StatusBadge>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Admin-Managed New Collection Highlights */}
      {homeContent.collections.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
                Curated in Store
              </p>
              <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
                New Collection Highlights
              </h2>
            </div>
            <Link
              href={ROUTES.customer.notifications}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#063D2E]"
            >
              <Bell className="size-3.5" />
              <span>{unreadCount > 0 ? `${unreadCount} New` : "Updates"}</span>
            </Link>
          </div>

          <div className="space-y-2.5">
            {homeContent.collections.map((collection) => (
              <div
                key={collection.id}
                className={cn(
                  "overflow-hidden rounded-2xl border shadow-vastra-sm",
                  collection.accentTone === "forest"
                    ? "border-[#063D2E] bg-[#063D2E] text-[#F8F5EC]"
                    : collection.accentTone === "gold"
                      ? "border-[#D9AD52]/50 bg-[#FDFBF7] text-[#1C2321]"
                      : "border-[#E5DFCF] bg-white text-[#1C2321]"
                )}
              >
                {collection.imageUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={collection.imageUrl}
                    alt={collection.title}
                    className="max-h-36 w-full object-cover"
                  />
                )}
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase",
                        collection.accentTone === "forest"
                          ? "bg-[#022B20] text-[#D9AD52]"
                          : "bg-[#F3E8CE] text-[#022B20]"
                      )}
                    >
                      {collection.badge}
                    </span>
                    {collection.subtitle && (
                      <span
                        className={cn(
                          "text-[10px] font-medium",
                          collection.accentTone === "forest"
                            ? "text-[#F8F5EC]/65"
                            : "text-[#7A847F]"
                        )}
                      >
                        {collection.subtitle}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 font-serif text-base font-semibold">
                    {collection.title}
                  </h3>
                  <p
                    className={cn(
                      "mt-1 text-xs leading-relaxed",
                      collection.accentTone === "forest"
                        ? "text-[#F8F5EC]/78"
                        : "text-[#5B6662]"
                    )}
                  >
                    {collection.summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Admin-Managed Store & Festival Announcements */}
      {homeContent.announcements.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Latest Announcements
            </h2>
            <Link
              href={ROUTES.customer.notifications}
              className="text-xs font-semibold text-[#063D2E]"
            >
              View all
            </Link>
          </div>

          <div className="space-y-2.5">
            {homeContent.announcements.map((ann) => (
              <SurfaceCard key={ann.id} tone="ivory" padding="sm">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8.5 shrink-0 items-center justify-center rounded-xl border border-[#E5DFCF] bg-white text-[#063D2E]">
                    <Megaphone className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold tracking-wider text-[#063D2E] uppercase">
                        {ann.badge}
                      </span>
                      {ann.subtitle && (
                        <span className="text-[10px] text-[#7A847F]">
                          {ann.subtitle}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#1C2321]">
                      {ann.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B6662]">
                      {ann.summary}
                    </p>
                  </div>
                </div>
              </SurfaceCard>
            ))}
          </div>
        </section>
      )}

      {/* Recent Store Visits */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
            Recent Store Visits
          </h2>
          <Link
            href={ROUTES.customer.profile}
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#063D2E]"
          >
            Full history
            <ChevronRight className="size-3.5" />
          </Link>
        </div>

        <VisitHistoryList visits={visits} limit={3} />
      </section>

      {/* Flagship Boutique Info (live from Neon store_settings) */}
      <SurfaceCard tone="white" padding="sm" className="space-y-2">
        <p className="text-[10px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
          Visit Our Flagship
        </p>
        <p className="font-serif text-base font-semibold text-[#1C2321]">
          {storeInfo?.storeTitle ?? BRAND.storeTitle}
        </p>
        <div className="space-y-1 text-xs text-[#5B6662]">
          <p className="flex items-center gap-2">
            <MapPin className="size-3.5 shrink-0 text-[#063D2E]" />
            <span>{storeInfo?.location ?? BRAND.storeLocation}</span>
          </p>
          <p className="flex items-center gap-2">
            <Clock className="size-3.5 shrink-0 text-[#063D2E]" />
            <span>{storeInfo?.hours ?? BRAND.storeHours}</span>
          </p>
        </div>
      </SurfaceCard>
    </div>
  )
}
