"use client"

import * as React from "react"
import { authClient } from "@/lib/auth-client"
import { isStoreRole } from "@/lib/rbac"
import type { StoreRole, StoreUser } from "@/types/auth"

interface SessionProfilePayload {
  authenticated: boolean
  user?: {
    id: string
    email: string
    name: string
    role: "admin" | "staff" | "customer"
    avatarInitials: string
  }
  staffProfile?: {
    id: string
    designation: string
    phone: string | null
    joinedAt: string
    roleCode: "admin" | "staff"
  } | null
}

const UNAUTHENTICATED_STORE_USER: StoreUser = {
  id: "",
  name: "MANHAR Team",
  email: "",
  role: "staff",
  designation: "Store Associate",
  avatarInitials: "VS",
  joinedAt: "",
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "VS"
  )
}

interface StoreAuthContextValue {
  user: StoreUser
  isAuthenticated: boolean
  isLoading: boolean
  login: (params: { email: string; password: string }) => Promise<StoreUser>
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

  const sessionUser = sessionData?.user
  const sessionUserId = sessionUser?.id ?? null
  const sessionUserRole = (sessionUser as { role?: string } | undefined)?.role
  const hasStoreSession = Boolean(sessionUserId && isStoreRole(sessionUserRole))

  // Hydrate enriched staff metadata (designation, joinedAt) from verified server endpoint
  React.useEffect(() => {
    if (!hasStoreSession || !sessionUserId) {
      return
    }

    let cancelled = false
    fetch("/api/auth/session-profile", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return null
        return (await res.json()) as SessionProfilePayload
      })
      .then((data) => {
        if (cancelled || !data?.authenticated || !data.user) return
        if (!isStoreRole(data.user.role)) return
        setProfileOverride({
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
          designation:
            data.staffProfile?.designation ??
            (data.user.role === "admin"
              ? "Store Administrator"
              : "Store Style Associate"),
          avatarInitials:
            data.user.avatarInitials || getInitials(data.user.name),
          joinedAt: data.staffProfile?.joinedAt ?? "",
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
      "MANHAR Team"

    return {
      id: sessionUser.id,
      name: displayName,
      email: sessionUser.email,
      role,
      designation:
        role === "admin" ? "Store Administrator" : "Store Style Associate",
      avatarInitials:
        (sessionUser as { avatarInitials?: string }).avatarInitials ||
        getInitials(displayName),
      joinedAt: "",
    }
  }, [hasStoreSession, sessionUser, sessionUserRole, profileOverride])

  const refreshSession = React.useCallback(async () => {
    await refetchBetterAuthSession()
  }, [refetchBetterAuthSession])

  const login = React.useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      setIsMutating(true)
      try {
        const res = await fetch("/api/auth/store/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
          }),
        })

        const data = (await res.json().catch(() => null)) as
          | (SessionProfilePayload & { error?: string })
          | null

        if (!res.ok || !data?.authenticated || !data.user) {
          throw new Error(data?.error || "Invalid email or password.")
        }

        if (!isStoreRole(data.user.role)) {
          throw new Error("Store Admin or Staff account required.")
        }

        const nextUser: StoreUser = {
          id: data.user.id,
          name: data.user.name,
          email: data.user.email,
          role: data.user.role,
          designation:
            data.staffProfile?.designation ??
            (data.user.role === "admin"
              ? "Store Administrator"
              : "Store Style Associate"),
          avatarInitials:
            data.user.avatarInitials || getInitials(data.user.name),
          joinedAt: data.staffProfile?.joinedAt ?? "",
        }

        setProfileOverride(nextUser)
        await refetchBetterAuthSession()
        return nextUser
      } finally {
        setIsMutating(false)
      }
    },
    [refetchBetterAuthSession]
  )

  const logout = React.useCallback(async () => {
    setIsMutating(true)
    try {
      await authClient.signOut()
      setProfileOverride(null)
      await refetchBetterAuthSession()
    } finally {
      setIsMutating(false)
    }
  }, [refetchBetterAuthSession])

  return (
    <StoreAuthContext.Provider
      value={{
        user,
        isAuthenticated: hasStoreSession,
        isLoading: isMutating || isSessionPending,
        login,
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
