"use client"

import * as React from "react"
import { authClient } from "@/lib/auth-client"
import { isCustomerRole } from "@/lib/rbac"
import { formatIsoDate, getCustomerInitials } from "@/lib/customer-utils"
import {
  BUSINESS_PRESETS,
  type BusinessCode,
  type BusinessIdentity,
} from "@/constants/businesses"
import type { CustomerUser } from "@/types/auth"
import type { Customer } from "@/types/customer"

interface ServerCustomerProfile {
  id: string
  businessId?: string
  locationId?: string | null
  locationCode?: string | null
  locationName?: string | null
  locationShortName?: string | null
  fullName: string
  phone: string
  email: string
  birthday: string
  address: string | null
  registrationDate: string
  registrationRequestedAt?: string
  approvalStatus?: "PENDING_APPROVAL" | "APPROVED" | "REJECTED"
  approvedAt?: string | null
  rejectedAt?: string | null
  rejectionReason?: string | null
  membershipActivated?: boolean
  membershipCode: string | null
  qrPayload: string | null
  tier: "silver" | "gold" | "platinum" | "royal" | null
  currentStamps: number
  stampsPerCard: number
}

interface SessionProfileResponse {
  authenticated: boolean
  business?: BusinessIdentity
  user?: {
    id: string
    email: string
    name: string
    role: "admin" | "staff" | "customer"
    avatarInitials: string
  }
  customerProfile?: ServerCustomerProfile | null
  error?: string
}

function toDisplayTier(
  tier: "silver" | "gold" | "platinum" | "royal" | string | undefined
): "Silver" | "Gold" | "Platinum" {
  if (
    tier === "platinum" ||
    tier === "Platinum" ||
    tier === "royal" ||
    tier === "Royal"
  ) {
    return "Platinum"
  }
  if (tier === "gold" || tier === "Gold") return "Gold"
  return "Silver"
}

const UNAUTHENTICATED_CUSTOMER: CustomerUser = {
  id: "",
  memberCode: "VST-0000",
  name: "MANHAR Member",
  email: "",
  phone: "",
  tier: "Silver",
  avatarInitials: "VS",
  memberSince: "",
}

function mapServerProfileToCustomerUser(
  profile: ServerCustomerProfile,
  business?: BusinessIdentity | null
): CustomerUser {
  const biz = business ?? BUSINESS_PRESETS.MANHAR
  return {
    id: profile.id,
    memberCode: profile.membershipCode ?? "VST-PENDING",
    name: profile.fullName,
    email: profile.email,
    phone: profile.phone,
    tier: toDisplayTier(profile.tier ?? undefined),
    avatarInitials: getCustomerInitials(profile.fullName),
    memberSince: formatIsoDate(profile.registrationDate),
    birthday: profile.birthday,
    preferredStyle: "Handloom Silks & Festive Pret",
    approvalStatus: profile.approvalStatus,
    rejectionReason: profile.rejectionReason ?? null,
    membershipActivated: profile.membershipActivated,
    businessCode: biz.code,
    businessName: biz.name,
    businessDisplayName: biz.displayName,
    businessSubtitle: biz.subtitle,
    locationId: profile.locationId ?? null,
    locationCode: profile.locationCode ?? null,
    locationName: profile.locationName ?? null,
    locationShortName: profile.locationShortName ?? null,
  }
}

function mapServerProfileToCustomerRecord(
  profile: ServerCustomerProfile
): Customer {
  return {
    id: profile.id,
    customerId: profile.membershipCode ?? "VST-PENDING",
    fullName: profile.fullName,
    phone: profile.phone,
    email: profile.email,
    birthday: profile.birthday,
    address: profile.address ?? undefined,
    registrationDate: profile.registrationDate,
    lastVisitDate: profile.registrationDate,
    totalVisits: 1,
    currentStamps: profile.currentStamps,
    stampsPerCard: profile.stampsPerCard,
    totalStampsEarned: profile.currentStamps,
    availableRewards: 0,
    totalRewardsRedeemed: 0,
    tier: toDisplayTier(profile.tier ?? undefined),
    status: "active",
    purchases: [],
    stampHistory: [],
    rewardHistory: [],
    activities: [],
  }
}

export interface ProfileUpdatePayload {
  fullName: string
  phone: string
  email: string
  birthday: string
  address?: string
}

interface CustomerAuthContextValue {
  customer: CustomerUser
  business: BusinessIdentity
  customerRecord: Customer | undefined
  isAuthenticated: boolean
  isLoading: boolean
  login: (
    identifier: string,
    password: string,
    options?: { businessCode?: BusinessCode; locationCode?: string }
  ) => Promise<CustomerUser>
  signup: (params: {
    name: string
    email?: string
    phone: string
    birthday?: string
    password: string
    businessCode?: BusinessCode
    locationCode?: string
  }) => Promise<CustomerUser>
  updateProfile: (
    payload: ProfileUpdatePayload
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  refreshSession: () => Promise<void>
  logout: () => Promise<void>
}

const CustomerAuthContext = React.createContext<CustomerAuthContextValue | null>(
  null
)

export function CustomerAuthProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const {
    data: sessionData,
    isPending: isSessionPending,
    refetch: refetchBetterAuthSession,
  } = authClient.useSession()

  const [serverProfile, setServerProfile] =
    React.useState<ServerCustomerProfile | null>(null)
  const [serverBusiness, setServerBusiness] =
    React.useState<BusinessIdentity | null>(null)
  const [isMutating, setIsMutating] = React.useState(false)

  const sessionUser = sessionData?.user
  const sessionUserId = sessionUser?.id ?? null
  const sessionRole = (sessionUser as { role?: string } | undefined)?.role
  const hasCustomerSession = Boolean(
    sessionUserId && isCustomerRole(sessionRole)
  )

  React.useEffect(() => {
    if (!hasCustomerSession || !sessionUserId) {
      return
    }

    let cancelled = false
    fetch("/api/auth/session-profile", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null
        return (await res.json()) as SessionProfileResponse
      })
      .then((data) => {
        if (cancelled || !data?.authenticated || !data.customerProfile) return
        setServerProfile(data.customerProfile)
        if (data.business) setServerBusiness(data.business)
      })
      .catch(() => {
        // Keep base Better Auth session identity on transient error
      })

    return () => {
      cancelled = true
    }
  }, [hasCustomerSession, sessionUserId])

  const customerRecord: Customer | undefined = React.useMemo(() => {
    if (!hasCustomerSession || !serverProfile) return undefined
    return mapServerProfileToCustomerRecord(serverProfile)
  }, [hasCustomerSession, serverProfile])

  const customer: CustomerUser = React.useMemo(() => {
    if (!hasCustomerSession || !sessionUser) {
      return UNAUTHENTICATED_CUSTOMER
    }
    if (serverProfile) {
      return mapServerProfileToCustomerUser(serverProfile, serverBusiness)
    }
    const name =
      (sessionUser as { fullName?: string }).fullName ||
      sessionUser.name ||
      "MANHAR Member"
    return {
      id: sessionUser.id,
      memberCode: "VST-SYNC",
      name,
      email: sessionUser.email,
      phone: "",
      tier: "Silver",
      avatarInitials:
        (sessionUser as { avatarInitials?: string }).avatarInitials ||
        getCustomerInitials(name),
      memberSince: "",
    }
  }, [hasCustomerSession, sessionUser, serverProfile, serverBusiness])

  const login = React.useCallback(
    async (
      identifier: string,
      password: string,
      options?: { businessCode?: BusinessCode; locationCode?: string }
    ) => {
      setIsMutating(true)
      try {
        const res = await fetch("/api/auth/customer/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            identifier: identifier.trim(),
            password,
            ...(options?.businessCode
              ? { businessCode: options.businessCode }
              : {}),
            ...(options?.locationCode
              ? { locationCode: options.locationCode }
              : {}),
          }),
        })

        const data = (await res.json().catch(() => null)) as
          | SessionProfileResponse
          | null

        if (!res.ok || !data?.authenticated) {
          throw new Error(
            data?.error || "Invalid mobile number/email or password."
          )
        }

        if (data.business) {
          setServerBusiness(data.business)
        }
        if (data.customerProfile) {
          setServerProfile(data.customerProfile)
        }

        await refetchBetterAuthSession()

        return data.customerProfile
          ? mapServerProfileToCustomerUser(data.customerProfile, data.business)
          : {
              ...UNAUTHENTICATED_CUSTOMER,
              id: data.user?.id ?? "",
              name: data.user?.name ?? "Member",
              email: data.user?.email ?? "",
              avatarInitials: data.user?.avatarInitials ?? "VS",
            }
      } finally {
        setIsMutating(false)
      }
    },
    [refetchBetterAuthSession]
  )

  const signup = React.useCallback(
    async ({
      name,
      email,
      phone,
      birthday,
      password,
      businessCode,
      locationCode,
    }: {
      name: string
      email?: string
      phone: string
      birthday?: string
      password: string
      businessCode?: BusinessCode
      locationCode?: string
    }) => {
      setIsMutating(true)
      try {
        const res = await fetch("/api/auth/customer/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            fullName: name.trim(),
            ...(email?.trim() ? { email: email.trim().toLowerCase() } : {}),
            phone: phone.trim(),
            ...(birthday?.trim() ? { birthday: birthday.trim() } : {}),
            password,
            ...(businessCode ? { businessCode } : {}),
            ...(locationCode ? { locationCode } : {}),
          }),
        })

        const data = (await res.json().catch(() => null)) as
          | SessionProfileResponse
          | null

        if (!res.ok || !data?.authenticated || !data.customerProfile) {
          throw new Error(
            data?.error || "Unable to create your MANHAR membership account."
          )
        }

        if (data.business) {
          setServerBusiness(data.business)
        }
        setServerProfile(data.customerProfile)
        await refetchBetterAuthSession()
        return mapServerProfileToCustomerUser(
          data.customerProfile,
          data.business
        )
      } finally {
        setIsMutating(false)
      }
    },
    [refetchBetterAuthSession]
  )

  const updateProfile = React.useCallback(
    async (
      payload: ProfileUpdatePayload
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch("/api/customer/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            fullName: payload.fullName,
            phone: payload.phone,
            birthday: payload.birthday,
            address: payload.address || null,
          }),
        })

        const data = (await res.json().catch(() => null)) as {
          customerProfile?: ServerCustomerProfile
          error?: string
        } | null

        if (!res.ok || !data?.customerProfile) {
          return {
            ok: false,
            error: data?.error || "Unable to update your profile right now.",
          }
        }

        setServerProfile(data.customerProfile)
        await refetchBetterAuthSession()
        return { ok: true }
      } catch {
        return {
          ok: false,
          error: "Network error while saving profile changes.",
        }
      }
    },
    [refetchBetterAuthSession]
  )

  const refreshSession = React.useCallback(async () => {
    await refetchBetterAuthSession()
    try {
      const res = await fetch("/api/auth/session-profile", {
        credentials: "include",
        cache: "no-store",
      })
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as
          | SessionProfileResponse
          | null
        if (data?.authenticated && data.customerProfile) {
          setServerProfile(data.customerProfile)
          if (data.business) setServerBusiness(data.business)
        }
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [refetchBetterAuthSession])

  const logout = React.useCallback(async () => {
    setIsMutating(true)
    try {
      await authClient.signOut()
      setServerProfile(null)
      setServerBusiness(null)
      await refetchBetterAuthSession()
    } finally {
      setIsMutating(false)
    }
  }, [refetchBetterAuthSession])

  const business = serverBusiness ?? BUSINESS_PRESETS.MANHAR

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        business,
        customerRecord,
        isAuthenticated: hasCustomerSession,
        isLoading: isMutating || isSessionPending,
        login,
        signup,
        updateProfile,
        refreshSession,
        logout,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  )
}

export function useCustomerAuth() {
  const ctx = React.useContext(CustomerAuthContext)
  if (!ctx) {
    throw new Error(
      "useCustomerAuth must be used within a CustomerAuthProvider"
    )
  }
  return ctx
}
