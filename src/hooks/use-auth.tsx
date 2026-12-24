"use client"

import * as React from "react"
import { authClient } from "@/lib/auth-client"
import { isStoreRole } from "@/lib/rbac"
import type { StoreRole, StoreUser } from "@/types/auth"
import {
  BUSINESS_PRESETS,
  type AdminWorkspaceScope,
  type BusinessCode,
  type BusinessIdentity,
  type BusinessLocationSummary,
} from "@/constants/businesses"
import { resetActiveAdminLocationFilter } from "@/hooks/use-admin-location-filter"
import { notifyStoreSettingsRefresh } from "@/hooks/use-store-settings"

export const ADMIN_BUSINESS_CHANGE_EVENT = "manhar:admin-business-change"

interface SessionProfilePayload {
  authenticated: boolean
  activeScope?: AdminWorkspaceScope
  isOverallOverview?: boolean
  business?: BusinessIdentity
  locations?: BusinessLocationSummary[]
  assignedLocation?: BusinessLocationSummary | null
  selectedLocation?: BusinessLocationSummary | null
  canSwitchBusiness?: boolean
  allowedBusinesses?: BusinessCode[]
  allowedScopes?: AdminWorkspaceScope[]
  user?: {
    id: string
    email: string
    name: string
    role: "admin" | "manager" | "staff" | "customer"
    avatarInitials: string
  }
  staffProfile?: {
    id: string
    locationId?: string | null
    locationShortName?: string | null
    designation: string
    phone: string | null
    joinedAt: string
    roleCode: "admin" | "manager" | "staff"
  } | null
}

const UNAUTHENTICATED_STORE_USER: StoreUser = {
  id: "",
  name: "Store Team",
  email: "",
  role: "staff",
  designation: "Store Associate",
  avatarInitials: "ST",
  joinedAt: "",
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "ST"
  )
}

interface StoreAuthContextValue {
  user: StoreUser
  activeScope: AdminWorkspaceScope
  isOverallOverview: boolean
  business: BusinessIdentity
  locations: BusinessLocationSummary[]
  assignedLocation: BusinessLocationSummary | null
  selectedLocation: BusinessLocationSummary | null
  canSwitchBusiness: boolean
  allowedBusinesses: BusinessCode[]
  allowedScopes: AdminWorkspaceScope[]
  isAuthenticated: boolean
  isLoading: boolean
  isSwitchingBusiness: boolean
  login: (params: {
    accountKey?: string
    email?: string
    password: string
  }) => Promise<StoreUser>
  switchScope: (scope: AdminWorkspaceScope) => Promise<{
    activeScope: AdminWorkspaceScope
    business: BusinessIdentity
    selectedLocation: BusinessLocationSummary | null
  }>
  switchBusiness: (businessCode: BusinessCode) => Promise<BusinessIdentity>
  logout: () => Promise<void>
  refreshSession: () => Promise<void>
}

const StoreAuthContext = React.createContext<StoreAuthContextValue | null>(null)

export function StoreAuthProvider({ children }: { children: React.ReactNode }) {
  const {
    data: sessionData,
    isPending: isSessionPending,
    refetch: refetchBetterAuthSession,
  } = authClient.useSession()

  const [profileOverride, setProfileOverride] =
    React.useState<StoreUser | null>(null)
  const [isMutating, setIsMutating] = React.useState(false)
  const [isSwitchingBusiness, setIsSwitchingBusiness] = React.useState(false)

  const sessionUser = sessionData?.user
  const sessionUserId = sessionUser?.id ?? null
  const sessionUserRole = (sessionUser as { role?: string } | undefined)?.role
  const hasStoreSession = Boolean(sessionUserId && isStoreRole(sessionUserRole))

  React.useEffect(() => {
    if (!hasStoreSession || !sessionUserId) {
      return
    }

    let cancelled = false
    fetch("/api/auth/session-profile", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null
        return (await res.json()) as SessionProfilePayload
      })
      .then((data) => {
        if (cancelled || !data?.authenticated || !data.user) return
        if (!isStoreRole(data.user.role)) return
        const resolvedBusiness = data.business ?? BUSINESS_PRESETS.MANHAR
        const resolvedScope: AdminWorkspaceScope =
          data.activeScope ??
          (resolvedBusiness.code === "ATTACH" ? "ATTACH_VIZAG" : "MANHAR")
        setProfileOverride({
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
          designation:
            data.staffProfile?.designation ??
            (data.user.role === "admin"
              ? "Super Administrator"
              : data.user.role === "manager"
                ? "Location Manager"
                : "Store Style Associate"),
          avatarInitials:
            data.user.avatarInitials || getInitials(data.user.name),
          joinedAt: data.staffProfile?.joinedAt ?? "",
          activeScope: resolvedScope,
          isOverallOverview: Boolean(data.isOverallOverview),
          business: resolvedBusiness,
          locations: data.locations ?? [],
          assignedLocation: data.assignedLocation ?? null,
          selectedLocation: data.selectedLocation ?? null,
          canSwitchBusiness:
            data.canSwitchBusiness ?? data.user.role === "admin",
          allowedBusinesses:
            data.allowedBusinesses ??
            (data.user.role === "admin"
              ? ["MANHAR", "ATTACH"]
              : [resolvedBusiness.code]),
          allowedScopes:
            data.allowedScopes ??
            (data.user.role === "admin"
              ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
              : [resolvedScope]),
        })
      })
      .catch(() => {
        // Keep base Better Auth session data if auxiliary fetch fails
      })

    return () => {
      cancelled = true
    }
  }, [hasStoreSession, sessionUserId])

  const user: StoreUser = React.useMemo(() => {
    if (!hasStoreSession || !sessionUser) {
      return UNAUTHENTICATED_STORE_USER
    }

    if (profileOverride && profileOverride.id === sessionUser.id) {
      return profileOverride
    }

    const role = sessionUserRole as StoreRole
    const displayName =
      (sessionUser as { fullName?: string }).fullName ||
      sessionUser.name ||
      "Store Team"

    return {
      id: sessionUser.id,
      name: displayName,
      email: sessionUser.email,
      role,
      designation:
        role === "admin"
          ? "Super Administrator"
          : role === "manager"
            ? "Location Manager"
            : "Store Style Associate",
      avatarInitials:
        (sessionUser as { avatarInitials?: string }).avatarInitials ||
        getInitials(displayName),
      joinedAt: "",
      activeScope: role === "admin" ? "OVERALL" : "MANHAR",
      isOverallOverview: role === "admin",
      canSwitchBusiness: role === "admin",
      allowedBusinesses:
        role === "admin" ? ["MANHAR", "ATTACH"] : ["MANHAR"],
      allowedScopes:
        role === "admin"
          ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
          : ["MANHAR"],
    }
  }, [hasStoreSession, sessionUser, sessionUserRole, profileOverride])

  const refreshSession = React.useCallback(async () => {
    await refetchBetterAuthSession()
  }, [refetchBetterAuthSession])

  const login = React.useCallback(
    async ({
      accountKey,
      email,
      password,
    }: {
      accountKey?: string
      email?: string
      password: string
    }) => {
      setIsMutating(true)
      try {
        resetActiveAdminLocationFilter()
        const res = await fetch("/api/auth/store/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            ...(accountKey ? { accountKey } : {}),
            ...(email ? { email: email.trim().toLowerCase() } : {}),
            password,
          }),
        })

        const data = (await res.json().catch(() => null)) as
          | (SessionProfilePayload & { error?: string })
          | null

        if (!res.ok || !data?.authenticated || !data.user) {
          throw new Error(data?.error || "Invalid username/email or password.")
        }

        if (!isStoreRole(data.user.role)) {
          throw new Error("Store Admin, Manager, or Staff account required.")
        }

        const resolvedBusiness = data.business ?? BUSINESS_PRESETS.MANHAR
        const resolvedScope: AdminWorkspaceScope =
          data.activeScope ??
          (data.user.role === "admin"
            ? "OVERALL"
            : resolvedBusiness.code === "ATTACH"
              ? "ATTACH_VIZAG"
              : "MANHAR")

        const nextUser: StoreUser = {
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
          designation:
            data.staffProfile?.designation ??
            (data.user.role === "admin"
              ? "Super Administrator"
              : data.user.role === "manager"
                ? "Location Manager"
                : "Store Style Associate"),
          avatarInitials:
            data.user.avatarInitials || getInitials(data.user.name),
          joinedAt: data.staffProfile?.joinedAt ?? "",
          activeScope: resolvedScope,
          isOverallOverview: Boolean(data.isOverallOverview),
          business: resolvedBusiness,
          locations: data.locations ?? [],
          assignedLocation: data.assignedLocation ?? null,
          selectedLocation: data.selectedLocation ?? null,
          canSwitchBusiness:
            data.canSwitchBusiness ?? data.user.role === "admin",
          allowedBusinesses:
            data.allowedBusinesses ??
            (data.user.role === "admin"
              ? ["MANHAR", "ATTACH"]
              : [resolvedBusiness.code]),
          allowedScopes:
            data.allowedScopes ??
            (data.user.role === "admin"
              ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
              : [resolvedScope]),
        }

        setProfileOverride(nextUser)
        await refetchBetterAuthSession()
        notifyStoreSettingsRefresh()
        return nextUser
      } finally {
        setIsMutating(false)
      }
    },
    [refetchBetterAuthSession]
  )

  const switchScope = React.useCallback(
    async (scope: AdminWorkspaceScope) => {
      setIsSwitchingBusiness(true)
      try {
        resetActiveAdminLocationFilter()

        const res = await fetch("/api/admin/business-context", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ scope }),
        })

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean
          activeScope?: AdminWorkspaceScope
          isOverallOverview?: boolean
          business?: BusinessIdentity
          locations?: BusinessLocationSummary[]
          selectedLocation?: BusinessLocationSummary | null
          canSwitchBusiness?: boolean
          allowedBusinesses?: BusinessCode[]
          allowedScopes?: AdminWorkspaceScope[]
          error?: string
        } | null

        if (!res.ok || !data?.ok || !data.business) {
          throw new Error(data?.error || "Unable to switch workspace scope.")
        }

        const nextScope = data.activeScope ?? scope
        const nextBusiness = data.business
        const nextLocations = data.locations ?? []
        const nextSelectedLoc = data.selectedLocation ?? null

        setProfileOverride((prev) => ({
          ...(prev ?? user),
          activeScope: nextScope,
          isOverallOverview: Boolean(data.isOverallOverview),
          business: nextBusiness,
          locations: nextLocations,
          selectedLocation: nextSelectedLoc,
          canSwitchBusiness: data.canSwitchBusiness ?? true,
          allowedBusinesses: data.allowedBusinesses ?? ["MANHAR", "ATTACH"],
          allowedScopes: data.allowedScopes ?? [
            "OVERALL",
            "MANHAR",
            "ATTACH_VIZAG",
            "ATTACH_BOBBILI",
          ],
        }))

        notifyStoreSettingsRefresh()
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(ADMIN_BUSINESS_CHANGE_EVENT))
          window.dispatchEvent(new Event("vastra:api-customers-refresh"))
          window.dispatchEvent(new Event("vastra:api-bills-refresh"))
          window.dispatchEvent(new Event("vastra:api-rewards-refresh"))
          window.dispatchEvent(new Event("vastra:api-stamps-refresh"))
          window.dispatchEvent(new Event("manhar:admin-registrations-refresh"))
          window.dispatchEvent(new Event("manhar:admin-upgrades-refresh"))
        }

        return {
          activeScope: nextScope,
          business: nextBusiness,
          selectedLocation: nextSelectedLoc,
        }
      } finally {
        setIsSwitchingBusiness(false)
      }
    },
    [user]
  )

  const switchBusiness = React.useCallback(
    async (businessCode: BusinessCode): Promise<BusinessIdentity> => {
      const targetScope: AdminWorkspaceScope =
        businessCode === "ATTACH" ? "ATTACH_VIZAG" : "MANHAR"
      const res = await switchScope(targetScope)
      return res.business
    },
    [switchScope]
  )

  const logout = React.useCallback(async () => {
    setIsMutating(true)
    try {
      resetActiveAdminLocationFilter()
      await fetch("/api/admin/business-context", {
        method: "DELETE",
        credentials: "include",
      }).catch(() => {})
      await authClient.signOut()
      setProfileOverride(null)
      await refetchBetterAuthSession()
    } finally {
      setIsMutating(false)
    }
  }, [refetchBetterAuthSession])

  const business = user.business ?? BUSINESS_PRESETS.MANHAR
  const locations = user.locations ?? []
  const activeScope: AdminWorkspaceScope =
    user.activeScope ??
    (business.code === "ATTACH" ? "ATTACH_VIZAG" : "MANHAR")
  const isOverallOverview =
    user.isOverallOverview ?? activeScope === "OVERALL"
  const assignedLocation = user.assignedLocation ?? null
  const selectedLocation = user.selectedLocation ?? assignedLocation ?? null
  const canSwitchBusiness =
    hasStoreSession && (user.canSwitchBusiness ?? user.role === "admin")
  const allowedBusinesses: BusinessCode[] =
    user.allowedBusinesses ??
    (canSwitchBusiness ? ["MANHAR", "ATTACH"] : [business.code])
  const allowedScopes: AdminWorkspaceScope[] =
    user.allowedScopes ??
    (canSwitchBusiness
      ? ["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"]
      : [activeScope])

  return (
    <StoreAuthContext.Provider
      value={{
        user,
        activeScope,
        isOverallOverview,
        business,
        locations,
        assignedLocation,
        selectedLocation,
        canSwitchBusiness,
        allowedBusinesses,
        allowedScopes,
        isAuthenticated: hasStoreSession,
        isLoading: isMutating || isSessionPending,
        isSwitchingBusiness,
        login,
        switchScope,
        switchBusiness,
        logout,
        refreshSession,
      }}
    >
      {children}
    </StoreAuthContext.Provider>
  )
}

export function useStoreAuth() {
  const ctx = React.useContext(StoreAuthContext)
  if (!ctx) {
    throw new Error("useStoreAuth must be used within a StoreAuthProvider")
  }
  return ctx
}
