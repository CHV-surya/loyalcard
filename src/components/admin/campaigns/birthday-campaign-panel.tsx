"use client"

import * as React from "react"
import Link from "next/link"
import { Cake, CheckCircle2, Gift, Save, Sparkles } from "lucide-react"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { EmptyState } from "@/components/shared/empty-state"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import {
  formatBirthday,
  formatIsoDate,
  getCustomerInitials,
} from "@/lib/customer-utils"
import {
  getDaysUntilBirthday,
  isBirthdayUpcomingOrCurrentMonth,
} from "@/lib/campaign-utils"
import { ROUTES } from "@/constants/routes"
import { vastraToast } from "@/lib/toast"
import type {
  BirthdayCampaignConfig,
  BirthdayGrantRecord,
} from "@/types/campaign"
import type { Customer } from "@/types/customer"

interface BirthdayCampaignPanelProps {
  customers: Customer[]
  config: BirthdayCampaignConfig
  grants: BirthdayGrantRecord[]
  staffName: string
  onSaveConfig: (
    next: BirthdayCampaignConfig
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  onSendBirthdayReward: (params: {
    customer: Customer
    staffName: string
    birthdayYear?: number
  }) => Promise<
    | {
        ok: true
        grant: BirthdayGrantRecord
        bonusStampAwarded: boolean
        skippedNotificationByPref: boolean
      }
    | { ok: false; error: string }
  >
}

export function BirthdayCampaignPanel({
  customers,
  config,
  grants,
  staffName,
  onSaveConfig,
  onSendBirthdayReward,
}: BirthdayCampaignPanelProps) {
  const [draft, setDraft] = React.useState<BirthdayCampaignConfig>(config)
  const [showAllBirthdays, setShowAllBirthdays] = React.useState(false)

  const birthdayCandidates = React.useMemo(() => {
    const list = customers
      .filter((c) => Boolean(c.birthday))
      .map((c) => ({
        customer: c,
        daysUntil: getDaysUntilBirthday(c.birthday) ?? 999,
        inWindow: isBirthdayUpcomingOrCurrentMonth(
          c.birthday,
          draft.daysAheadWindow
        ),
        grant2026: grants.find(
          (g) => g.customerId === c.id && g.birthdayYear === 2026
        ),
      }))
      .sort((a, b) => a.daysUntil - b.daysUntil)

    return showAllBirthdays ? list : list.filter((item) => item.inWindow)
  }, [customers, draft.daysAheadWindow, grants, showAllBirthdays])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await onSaveConfig(draft)
    if (!res.ok) {
      vastraToast.error("Unable to save settings", res.error)
      return
    }
    vastraToast.success(
      "Birthday campaign settings saved",
      draft.grantBonusStamp
        ? "Birthday greetings include +1 optional bonus stamp."
        : "Birthday greetings configured without bonus stamp."
    )
  }

  const handleTrigger = async (customer: Customer) => {
    const res = await onSendBirthdayReward({
      customer,
      staffName,
      birthdayYear: 2026,
    })

    if (!res.ok) {
      vastraToast.error("Birthday reward blocked", res.error)
      return
    }

    vastraToast.success(
      `Birthday gift sent to ${customer.fullName}`,
      res.bonusStampAwarded
        ? "Birthday notification + 1 bonus stamp credited (duplicate-protected for 2026)."
        : res.skippedNotificationByPref
          ? "Recorded for 2026 (patron opted out of Birthday Gift notifications)."
          : "Birthday notification created in customer notification centre."
    )
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Configuration Form */}
      <SurfaceCard tone="white" padding="md" className="space-y-4 xl:col-span-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
              Automated Milestone
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
              Birthday Campaign Settings
            </h2>
          </div>
          <Switch
            checked={draft.enabled}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, enabled: checked }))
            }
            aria-label="Enable birthday campaign"
          />
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="bday-title" className="text-xs font-medium">
              Birthday Notification Title
            </Label>
            <Input
              id="bday-title"
              value={draft.title}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, title: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bday-message" className="text-xs font-medium">
              Birthday Message
            </Label>
            <textarea
              id="bday-message"
              rows={3}
              value={draft.message}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, message: e.target.value }))
              }
              className="w-full rounded-lg border border-input bg-white px-3.5 py-2 text-xs leading-relaxed text-foreground shadow-xs outline-none focus-visible:border-[#063D2E]"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bday-reward" className="text-xs font-medium">
              Birthday Privilege Highlight
            </Label>
            <Input
              id="bday-reward"
              value={draft.rewardHighlight}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  rewardHighlight: e.target.value,
                }))
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-3">
            <div>
              <p className="text-xs font-semibold text-[#1C2321]">
                Include Optional +1 Bonus Stamp
              </p>
              <p className="text-[11px] text-[#5B6662]">
                Credits 1 birthday stamp (respects 8-stamp limit; preserves history)
              </p>
            </div>
            <Switch
              checked={draft.grantBonusStamp}
              onCheckedChange={(checked) =>
                setDraft((prev) => ({ ...prev, grantBonusStamp: checked }))
              }
              aria-label="Grant optional birthday bonus stamp"
            />
          </div>

          <Button type="submit" size="default" className="w-full rounded-xl">
            <Save className="size-4 text-[#D9AD52]" />
            <span>Save Birthday Configuration</span>
          </Button>
        </form>
      </SurfaceCard>

      {/* Right: Eligible Birthday Customers List */}
      <SurfaceCard tone="white" padding="md" className="space-y-4 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#063D2E] uppercase">
              Patron Birthdays · 2026 Cycle
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#1C2321]">
              Upcoming &amp; Eligible Birthdays
            </h2>
          </div>

          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setShowAllBirthdays((prev) => !prev)}
          >
            {showAllBirthdays
              ? "Show Upcoming Only"
              : `View All (${customers.length})`}
          </Button>
        </div>

        {birthdayCandidates.length === 0 ? (
          <EmptyState
            compact
            icon={<Cake className="size-5" />}
            title="No birthdays in the current window"
            description="Toggle 'View All' to preview upcoming patron birthdays across the year."
          />
        ) : (
          <div className="divide-y divide-[#EFEADE]">
            {birthdayCandidates.map(({ customer, daysUntil, grant2026 }) => (
              <div
                key={customer.id}
                className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar size="sm" className="size-9.5 shrink-0">
                    <AvatarFallback className="bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
                      {getCustomerInitials(customer.fullName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <Link
                      href={`${ROUTES.admin.customers}/${customer.id}`}
                      className="truncate text-sm font-semibold text-[#1C2321] hover:text-[#063D2E] hover:underline"
                    >
                      {customer.fullName}
                    </Link>
                    <p className="text-xs text-[#5B6662]">
                      <span className="font-mono text-[#063D2E]">
                        {customer.customerId}
                      </span>{" "}
                      · Birthday: <strong>{formatBirthday(customer.birthday)}</strong>{" "}
                      ({daysUntil === 0 ? "Today!" : `in ${daysUntil}d`})
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {grant2026 ? (
                    <StatusBadge tone="gold">
                      <CheckCircle2 className="size-3" />
                      <span>Sent {formatIsoDate(grant2026.sentDate)}</span>
                    </StatusBadge>
                  ) : (
                    <Button
                      type="button"
                      size="xs"
                      disabled={!draft.enabled}
                      onClick={() => handleTrigger(customer)}
                      className="rounded-lg"
                    >
                      <Gift className="size-3 text-[#D9AD52]" />
                      <span>
                        {draft.grantBonusStamp
                          ? "Send Gift +1 Stamp"
                          : "Send Birthday Gift"}
                      </span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl bg-[#FDFBF7] px-3.5 py-2.5 text-[11px] text-[#5B6662]">
          <Sparkles className="size-3.5 shrink-0 text-[#B58A33]" />
          <span>
            Duplicate safeguard active: each patron can receive at most one
            birthday reward per calendar year (2026).
          </span>
        </div>
      </SurfaceCard>
    </div>
  )
}
