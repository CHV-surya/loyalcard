"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Award,
  Calendar,
  Clock,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Sparkles,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { ConfirmModal } from "@/components/shared/vastra-modal"
import { EditProfileModal } from "@/components/customer/edit-profile-modal"
import { PushSettingsCard } from "@/components/customer/push-settings-card"
import { VisitHistoryList } from "@/components/customer/visit-history-list"
import { useCustomerAuth } from "@/hooks/use-customer-auth"
import {
  useCustomerPreferences,
  useCustomerWallet,
} from "@/hooks/use-customer-wallet"
import { useStoreSettings } from "@/hooks/use-store-settings"
import { formatIsoDate } from "@/lib/customer-utils"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type { NotificationPreferences } from "@/types/loyalty"

const PREFERENCE_ITEMS: {
  key: keyof NotificationPreferences
  title: string
  description: string
}[] = [
  {
    key: "loyalty_updates",
    title: "Loyalty Updates",
    description: "Stamp credits and reward unlock milestones",
  },
  {
    key: "new_collections",
    title: "New Collections",
    description: "Seasonal handloom and festive weave drops",
  },
  {
    key: "special_invitations",
    title: "Special Invitations",
    description: "Private boutique previews and styling events",
  },
  {
    key: "birthday_gifts",
    title: "Birthday Gifts",
    description: "Annual birthday month privileges and surprises",
  },
  {
    key: "store_announcements",
    title: "Store Announcements",
    description: "Boutique hours and flagship updates",
  },
  {
    key: "proximity_offers",
    title: "Nearby Boutique Alerts (Future)",
    description: "Opt-in preference for future geofencing · GPS not active",
  },
]

export default function CustomerProfilePage() {
  const router = useRouter()
  const { customer, customerRecord, updateProfile, logout } = useCustomerAuth()
  const { visits, customerRedemptions, storeInfo: walletStoreInfo } =
    useCustomerWallet()
  const { storeInfo: publicStoreInfo } = useStoreSettings()
  const activeStoreInfo = walletStoreInfo ?? publicStoreInfo
  const { preferences, updatePreference } = useCustomerPreferences()

  const [editOpen, setEditOpen] = React.useState(false)
  const [confirmSignOut, setConfirmSignOut] = React.useState(false)

  const handleSignOut = async () => {
    await logout()
    vastraToast.success("Signed out", "See you soon at MANHAR.")
    router.push(ROUTES.customer.welcome)
    router.refresh()
  }

  return (
    <div className="space-y-5">
      {/* Member Identity Banner */}
      <SurfaceCard tone="forest" padding="md" className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-2.5 rounded-xl border border-[#D9AD52]/20"
          aria-hidden="true"
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <Avatar size="lg" className="size-14 shrink-0 border-2 border-[#D9AD52]">
            <AvatarFallback className="bg-[#022B20] font-serif text-lg font-semibold text-[#D9AD52]">
              {customer.avatarInitials}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-xl font-semibold text-[#F8F5EC]">
              {customer.name}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-[#D9AD52]">
              {customer.memberCode}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge tone="gold">
                <Sparkles className="size-3" />
                <span>{customer.tier} Tier</span>
              </StatusBadge>
              <span className="text-[11px] text-[#F8F5EC]/70">
                Member since {customer.memberSince}
              </span>
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Personal Information + Edit Button */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-semibold text-[#1C2321]">
            Personal Information
          </h2>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setEditOpen(true)}
            className="rounded-lg"
          >
            <Pencil className="size-3 text-[#063D2E]" />
            <span>Edit Profile</span>
          </Button>
        </div>

        <SurfaceCard padding="none" className="divide-y divide-[#EFEADE]">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <Phone className="size-4 shrink-0 text-[#063D2E]" />
            <div className="min-w-0">
              <p className="text-[11px] text-[#5B6662]">Mobile Number</p>
              <p className="text-xs font-semibold text-[#1C2321]">
                {customer.phone}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 px-4 py-3.5">
            <Mail className="size-4 shrink-0 text-[#063D2E]" />
            <div className="min-w-0">
              <p className="text-[11px] text-[#5B6662]">Email Address</p>
              <p className="truncate text-xs font-semibold text-[#1C2321]">
                {customer.email && !customer.email.endsWith("@mobile.manhar.local")
                  ? customer.email
                  : "Not added"}
              </p>
            </div>
          </div>

          {customer.birthday && (
            <div className="flex items-center gap-3 px-4 py-3.5">
              <Calendar className="size-4 shrink-0 text-[#063D2E]" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#5B6662]">Birthday</p>
                <p className="text-xs font-semibold text-[#1C2321]">
                  {formatIsoDate(customer.birthday)}
                </p>
              </div>
            </div>
          )}

          {customerRecord?.address && (
            <div className="flex items-start gap-3 px-4 py-3.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-[#063D2E]" />
              <div className="min-w-0">
                <p className="text-[11px] text-[#5B6662]">Address</p>
                <p className="text-xs leading-relaxed font-semibold text-[#1C2321]">
                  {customerRecord.address}
                </p>
              </div>
            </div>
          )}
        </SurfaceCard>
      </section>

      {/* Customer Visit History */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-semibold text-[#1C2321]">
            Visit History
          </h2>
          <span className="text-[11px] font-medium text-[#5B6662]">
            {visits.length} {visits.length === 1 ? "visit" : "visits"}
          </span>
        </div>
        <VisitHistoryList visits={visits} />
      </section>

      {/* Reward Redemption History */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-base font-semibold text-[#1C2321]">
            Reward Redemption History
          </h2>
          <span className="text-[11px] font-medium text-[#5B6662]">
            {customerRedemptions.length} redeemed
          </span>
        </div>
        {customerRedemptions.length === 0 ? (
          <SurfaceCard tone="ivory" padding="sm">
            <p className="text-xs text-[#5B6662]">
              No rewards redeemed yet. Redeemed vouchers and staff verifications will appear here.
            </p>
          </SurfaceCard>
        ) : (
          <SurfaceCard padding="none" className="divide-y divide-[#EFEADE]">
            {customerRedemptions.map((item) => (
              <div
                key={item.redemptionId}
                className="flex items-start justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F3E8CE] text-[#022B20]">
                    <Award className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#1C2321]">
                      {item.rewardName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#063D2E]">
                      {item.voucherCode}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5B6662]">
                      {formatIsoDate(item.redeemedDate)} · Verified by {item.staffName}
                    </p>
                  </div>
                </div>
                <StatusBadge tone="gold" className="shrink-0">
                  Redeemed
                </StatusBadge>
              </div>
            ))}
          </SurfaceCard>
        )}
      </section>

      {/* Device Web Push Controls & iOS Setup Guide */}
      <PushSettingsCard />

      {/* Notification Preferences */}
      <section className="space-y-2.5">
        <h2 className="font-serif text-base font-semibold text-[#1C2321]">
          Notification Preferences
        </h2>
        <SurfaceCard padding="none" className="divide-y divide-[#EFEADE]">
          {PREFERENCE_ITEMS.map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1C2321]">
                  {item.title}
                </p>
                <p className="text-[11px] text-[#5B6662]">{item.description}</p>
              </div>
              <Switch
                checked={Boolean(preferences[item.key])}
                onCheckedChange={(checked) => {
                  void updatePreference(item.key, checked).then((res) => {
                    if (res.ok) {
                      vastraToast.info(
                        `${item.title} ${checked ? "enabled" : "paused"}`
                      )
                    } else {
                      vastraToast.error(
                        "Unable to save preference",
                        res.error || "Please try again."
                      )
                    }
                  })
                }}
                aria-label={`Toggle ${item.title}`}
              />
            </div>
          ))}
        </SurfaceCard>
      </section>

      {/* Boutique Concierge */}
      <SurfaceCard tone="ivory" padding="sm" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold tracking-[0.18em] text-[#063D2E] uppercase">
            Boutique Concierge
          </p>
          <span className="text-[11px] font-medium text-[#5B6662]">
            {activeStoreInfo.storeTitle}
          </span>
        </div>
        <p className="flex items-start gap-2 text-xs text-[#5B6662]">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#063D2E]" />
          <span>{activeStoreInfo.location}</span>
        </p>
        <p className="flex items-center gap-2 text-xs text-[#5B6662]">
          <Clock className="size-3.5 shrink-0 text-[#063D2E]" />
          <span>{activeStoreInfo.hours}</span>
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs font-medium text-[#1C2321]">
          <a
            href={`tel:${activeStoreInfo.supportPhone.replace(/[^+\d]/g, "")}`}
            className="inline-flex items-center gap-1.5 text-[#063D2E] underline-offset-2 hover:underline"
          >
            <Phone className="size-3.5 shrink-0" />
            <span>{activeStoreInfo.supportPhone}</span>
          </a>
          <span className="text-[#D8D0BE]">·</span>
          <a
            href={`mailto:${activeStoreInfo.supportEmail}`}
            className="inline-flex items-center gap-1.5 text-[#063D2E] underline-offset-2 hover:underline"
          >
            <Mail className="size-3.5 shrink-0" />
            <span>{activeStoreInfo.supportEmail}</span>
          </a>
        </div>
      </SurfaceCard>

      {/* Logout Button */}
      <Button
        variant="outline"
        size="lg"
        className="h-12 w-full rounded-xl border-destructive/25 text-destructive hover:bg-destructive/5 hover:text-destructive"
        onClick={() => setConfirmSignOut(true)}
      >
        <LogOut className="size-4" />
        <span>Log Out</span>
      </Button>

      {/* Edit Profile Modal */}
      <EditProfileModal
        open={editOpen}
        onOpenChange={setEditOpen}
        membershipId={customer.memberCode}
        initialValues={{
          fullName: customer.name,
          phone: customer.phone,
          email: customer.email,
          birthday: customer.birthday ?? "1992-11-14",
          address: customerRecord?.address ?? "",
        }}
        onSave={updateProfile}
      />

      {/* Sign Out Confirmation Modal */}
      <ConfirmModal
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title="Log out of MANHAR Shopping Mall?"
        description="You can sign back in anytime with your registered mobile number or email."
        confirmLabel="Log Out"
        variant="destructive"
        onConfirm={handleSignOut}
      />
    </div>
  )
}
