"use client"

import * as React from "react"
import { notifyCustomersRefresh } from "@/hooks/use-customers"
import { notifyRewardsRefresh } from "@/hooks/use-rewards"
import type {
  BirthdayCampaignConfig,
  BirthdayGrantRecord,
  Campaign,
  CampaignStatus,
  CreateCampaignInput,
} from "@/types/campaign"
import type { Customer } from "@/types/customer"
import type { CustomerNotification } from "@/types/loyalty"

const CAMPAIGNS_SYNC_EVENT = "vastra:api-campaigns-refresh"

export function notifyCampaignsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CAMPAIGNS_SYNC_EVENT))
  }
}

const DEFAULT_BIRTHDAY_CONFIG: BirthdayCampaignConfig = {
  enabled: true,
  title: "Happy Birthday from MANHAR Atelier!",
  message:
    "Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style.",
  rewardHighlight: "Complimentary Silk Care Gift + Optional 1 Bonus Stamp",
  grantBonusStamp: true,
  daysAheadWindow: 35,
}

export function useCampaigns() {
  const [campaigns, setCampaigns] = React.useState<Campaign[]>([])
  const [birthdayConfig, setBirthdayConfig] =
    React.useState<BirthdayCampaignConfig>(DEFAULT_BIRTHDAY_CONFIG)
  const [birthdayGrants, setBirthdayGrants] = React.useState<
    BirthdayGrantRecord[]
  >([])
  const [notifications, setNotifications] = React.useState<
    CustomerNotification[]
  >([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  const fetchAll = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/campaigns", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        campaigns?: Campaign[]
        birthdayConfig?: BirthdayCampaignConfig
        birthdayGrants?: BirthdayGrantRecord[]
        notifications?: CustomerNotification[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          data: null,
          err: data?.error || "Unable to load campaigns from database.",
        }
      }
      return {
        data: {
          campaigns: data?.campaigns ?? [],
          birthdayConfig: data?.birthdayConfig ?? DEFAULT_BIRTHDAY_CONFIG,
          birthdayGrants: data?.birthdayGrants ?? [],
          notifications: data?.notifications ?? [],
        },
        err: null,
      }
    } catch {
      return {
        data: null,
        err: "Network error while loading campaigns from database.",
      }
    }
  }, [])

  const refresh = React.useCallback(async () => {
    setIsLoading(true)
    setError(null)
    const { data, err } = await fetchAll()
    if (err) setError(err)
    else if (data) {
      setCampaigns(data.campaigns)
      setBirthdayConfig(data.birthdayConfig)
      setBirthdayGrants(data.birthdayGrants)
      setNotifications(data.notifications)
    }
    setIsLoading(false)
  }, [fetchAll])

  React.useEffect(() => {
    let cancelled = false
    fetchAll().then(({ data, err }) => {
      if (cancelled) return
      if (err) setError(err)
      else if (data) {
        setCampaigns(data.campaigns)
        setBirthdayConfig(data.birthdayConfig)
        setBirthdayGrants(data.birthdayGrants)
        setNotifications(data.notifications)
      }
      setIsLoading(false)
    })

    const onSync = () => {
      fetchAll().then(({ data, err }) => {
        if (cancelled) return
        if (err) setError(err)
        else if (data) {
          setError(null)
          setCampaigns(data.campaigns)
          setBirthdayConfig(data.birthdayConfig)
          setBirthdayGrants(data.birthdayGrants)
          setNotifications(data.notifications)
        }
      })
    }

    window.addEventListener(CAMPAIGNS_SYNC_EVENT, onSync)
    return () => {
      cancelled = true
      window.removeEventListener(CAMPAIGNS_SYNC_EVENT, onSync)
    }
  }, [fetchAll])

  const createCampaign = React.useCallback(
    async (
      input: CreateCampaignInput
    ): Promise<
      | {
          ok: true
          campaign: Campaign
          notificationsCreated: number
          skippedByPreferences: number
        }
      | { ok: false; error: string }
    > => {
      try {
        const res = await fetch("/api/admin/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        })
        const data = (await res.json().catch(() => null)) as {
          campaign?: Campaign
          notificationsCreated?: number
          skippedByPreferences?: number
          error?: string
        } | null
        if (!res.ok || !data?.campaign) {
          return {
            ok: false,
            error: data?.error || "Unable to create campaign.",
          }
        }
        notifyCampaignsRefresh()
        return {
          ok: true,
          campaign: data.campaign,
          notificationsCreated: data.notificationsCreated ?? 0,
          skippedByPreferences: data.skippedByPreferences ?? 0,
        }
      } catch {
        return { ok: false, error: "Network error while creating campaign." }
      }
    },
    []
  )

  const updateCampaign = React.useCallback(
    async (
      id: string,
      input: CreateCampaignInput
    ): Promise<
      | {
          ok: true
          campaign: Campaign
          notificationsCreated: number
          skippedByPreferences: number
        }
      | { ok: false; error: string }
    > => {
      try {
        const res = await fetch(`/api/admin/campaigns/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(input),
        })
        const data = (await res.json().catch(() => null)) as {
          campaign?: Campaign
          notificationsCreated?: number
          skippedByPreferences?: number
          error?: string
        } | null
        if (!res.ok || !data?.campaign) {
          return {
            ok: false,
            error: data?.error || "Unable to update campaign.",
          }
        }
        notifyCampaignsRefresh()
        return {
          ok: true,
          campaign: data.campaign,
          notificationsCreated: data.notificationsCreated ?? 0,
          skippedByPreferences: data.skippedByPreferences ?? 0,
        }
      } catch {
        return { ok: false, error: "Network error while updating campaign." }
      }
    },
    []
  )

  const setCampaignStatus = React.useCallback(
    async (
      id: string,
      nextStatus: CampaignStatus
    ): Promise<
      | {
          ok: true
          campaign: Campaign
          notificationsCreated: number
          skippedByPreferences: number
        }
      | { ok: false; error: string }
    > => {
      try {
        const res = await fetch(`/api/admin/campaigns/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status: nextStatus }),
        })
        const data = (await res.json().catch(() => null)) as {
          campaign?: Campaign
          notificationsCreated?: number
          skippedByPreferences?: number
          error?: string
        } | null
        if (!res.ok || !data?.campaign) {
          return {
            ok: false,
            error: data?.error || "Unable to update campaign status.",
          }
        }
        notifyCampaignsRefresh()
        return {
          ok: true,
          campaign: data.campaign,
          notificationsCreated: data.notificationsCreated ?? 0,
          skippedByPreferences: data.skippedByPreferences ?? 0,
        }
      } catch {
        return {
          ok: false,
          error: "Network error while changing campaign status.",
        }
      }
    },
    []
  )

  const updateBirthdayConfig = React.useCallback(
    async (
      next: BirthdayCampaignConfig
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch("/api/admin/birthday/config", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(next),
        })
        const data = (await res.json().catch(() => null)) as {
          birthdayConfig?: BirthdayCampaignConfig
          error?: string
        } | null
        if (!res.ok || !data?.birthdayConfig) {
          return {
            ok: false,
            error: data?.error || "Unable to save birthday configuration.",
          }
        }
        setBirthdayConfig(data.birthdayConfig)
        notifyCampaignsRefresh()
        return { ok: true }
      } catch {
        return {
          ok: false,
          error: "Network error while saving birthday configuration.",
        }
      }
    },
    []
  )

  const sendBirthdayRewardToCustomer = React.useCallback(
    async (params: {
      customer: Customer
      staffName?: string
      birthdayYear?: number
    }): Promise<
      | {
          ok: true
          grant: BirthdayGrantRecord
          bonusStampAwarded: boolean
          skippedNotificationByPref: boolean
        }
      | { ok: false; error: string }
    > => {
      try {
        const year = params.birthdayYear ?? new Date().getFullYear()
        const res = await fetch("/api/admin/birthday/grant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            customerId: params.customer.id,
            birthdayYear: year,
          }),
        })
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          grant?: BirthdayGrantRecord
          bonusStampAwarded?: boolean
          skippedNotificationByPref?: boolean
          error?: string
        } | null

        if (!res.ok || !data?.ok || !data.grant) {
          return {
            ok: false,
            error: data?.error || "Unable to send birthday reward.",
          }
        }

        notifyCampaignsRefresh()
        notifyCustomersRefresh()
        notifyRewardsRefresh()
        return {
          ok: true,
          grant: data.grant,
          bonusStampAwarded: Boolean(data.bonusStampAwarded),
          skippedNotificationByPref: Boolean(data.skippedNotificationByPref),
        }
      } catch {
        return {
          ok: false,
          error: "Network error while granting birthday reward.",
        }
      }
    },
    []
  )

  return {
    campaigns,
    birthdayConfig,
    birthdayGrants,
    notifications,
    isLoading,
    error,
    refresh,
    createCampaign,
    updateCampaign,
    setCampaignStatus,
    updateBirthdayConfig,
    sendBirthdayRewardToCustomer,
  }
}
