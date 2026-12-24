"use client"

import * as React from "react"
import {
  AlertCircle,
  Briefcase,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
  UserCheck,
  UserCog,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { useStoreAuth } from "@/hooks/use-auth"
import { vastraToast } from "@/lib/toast"

interface StaffListItem {
  id: string
  userId: string
  businessId: string
  businessCode: "MANHAR" | "ATTACH"
  businessName: string
  locationId: string | null
  locationCode: string | null
  locationName: string | null
  locationShortName: string | null
  username: string
  fullName: string
  email: string
  role: "admin" | "manager" | "staff"
  roleLabel?: string
  designation: string
  phone: string | null
  avatarInitials: string
  joinedAt: string
  isActive: boolean
  createdByUserId: string | null
  createdByName: string | null
  createdAt: string
  lastLoginAt?: string | null
}

export function StaffManagementPanel() {
  const { user: currentUser } = useStoreAuth()
  const [staff, setStaff] = React.useState<StaffListItem[]>([])
  const [togglingId, setTogglingId] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  // Create Manager / Team Member modal state
  const [modalOpen, setModalOpen] = React.useState(false)
  const [fullName, setFullName] = React.useState("")
  const [username, setUsername] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [role, setRole] = React.useState<"manager" | "staff" | "admin">("manager")
  const [businessCode, setBusinessCode] = React.useState<"ATTACH" | "MANHAR">("MANHAR")
  const [locationCode, setLocationCode] = React.useState<"MANHAR" | "VIZAG" | "BOBBILI">("MANHAR")
  const [designation, setDesignation] = React.useState("")
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)

  // Reset Password modal state
  const [resetTarget, setResetTarget] = React.useState<StaffListItem | null>(null)
  const [resetPasswordInput, setResetPasswordInput] = React.useState("")
  const [resetting, setResetting] = React.useState(false)

  const loadStaffRecords = React.useCallback(async (): Promise<{
    records: StaffListItem[] | null
    error: string | null
  }> => {
    try {
      const res = await fetch("/api/admin/staff", {
        credentials: "include",
        cache: "no-store",
      })
      const data = (await res.json().catch(() => null)) as {
        staff?: StaffListItem[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          records: null,
          error: data?.error || "Unable to load manager and team directory.",
        }
      }
      return { records: data?.staff ?? [], error: null }
    } catch (error) {
      return {
        records: null,
        error:
          error instanceof Error
            ? error.message
            : "Unable to load manager and team directory.",
      }
    }
  }, [])

  const handleRefresh = React.useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const { records, error } = await loadStaffRecords()
    if (error) {
      setLoadError(error)
    } else if (records) {
      setStaff(records)
    }
    setLoading(false)
  }, [loadStaffRecords])

  React.useEffect(() => {
    let cancelled = false
    loadStaffRecords().then(({ records, error }) => {
      if (cancelled) return
      if (error) {
        setLoadError(error)
      } else if (records) {
        setStaff(records)
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [loadStaffRecords])

  const resetCreateForm = (defaultBiz: "MANHAR" | "ATTACH" = "MANHAR") => {
    setFullName("")
    setUsername("")
    setPhone("")
    setEmail("")
    setPassword("")
    setRole("manager")
    setBusinessCode(defaultBiz)
    setLocationCode(defaultBiz === "MANHAR" ? "MANHAR" : "VIZAG")
    setDesignation("")
    setSubmitError(null)
  }

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError(null)

    if (fullName.trim().length < 2) {
      setSubmitError("Full name must be at least 2 characters.")
      return
    }
    if (!username.trim() && !phone.trim() && !email.trim()) {
      setSubmitError("Enter a username, mobile number, or work email.")
      return
    }
    if (password.length < 4) {
      setSubmitError("Password must be at least 4 characters.")
      return
    }

    setSubmitting(true)
    try {
      const effectiveBusiness = businessCode
      const effectiveLocation =
        effectiveBusiness === "MANHAR"
          ? "MANHAR"
          : locationCode === "BOBBILI"
            ? "BOBBILI"
            : "VIZAG"
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          password,
          role,
          businessCode: effectiveBusiness,
          locationCode:
            role === "manager" || effectiveBusiness === "ATTACH"
              ? effectiveLocation
              : undefined,
          designation: designation.trim() || undefined,
        }),
      })

      const data = (await res.json().catch(() => null)) as {
        staffMember?: StaffListItem
        error?: string
      } | null

      if (!res.ok || !data?.staffMember) {
        setSubmitError(data?.error || "Unable to create account.")
        return
      }

      const roleLabel =
        role === "manager"
          ? effectiveBusiness === "MANHAR"
            ? "MANHAR Manager"
            : `ATTACH ${effectiveLocation === "VIZAG" ? "Vizag" : "Bobbili"} Manager`
          : role === "admin"
            ? "Super Admin"
            : "Store Staff"

      vastraToast.success(
        `${roleLabel} created`,
        `${data.staffMember.fullName} can now sign in to the unified portal.`
      )
      setModalOpen(false)
      resetCreateForm()
      await handleRefresh()
    } catch {
      setSubmitError("Network error while creating account.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleActive = async (member: StaffListItem) => {
    setTogglingId(member.id)
    try {
      const nextActive = !member.isActive
      const res = await fetch(
        `/api/admin/staff/${encodeURIComponent(member.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ isActive: nextActive }),
        }
      )
      const data = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Unable to update account status",
          data?.error || "Please try again."
        )
        return
      }
      setStaff((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, isActive: nextActive } : m
        )
      )
      vastraToast.success(
        nextActive ? "Account activated" : "Account deactivated",
        nextActive
          ? `${member.fullName} can now sign in again.`
          : `${member.fullName}'s sessions were revoked immediately.`
      )
    } finally {
      setTogglingId(null)
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetTarget) return
    if (resetPasswordInput.length < 4) {
      vastraToast.error("Password too short", "Enter at least 4 characters.")
      return
    }
    setResetting(true)
    try {
      const res = await fetch(
        `/api/admin/staff/${encodeURIComponent(resetTarget.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ newPassword: resetPasswordInput }),
        }
      )
      const data = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Reset failed",
          data?.error || "Unable to reset password."
        )
        return
      }
      vastraToast.success(
        "Password updated",
        `${resetTarget.fullName}'s password has been reset and previous sessions were cleared.`
      )
      setResetTarget(null)
      setResetPasswordInput("")
    } finally {
      setResetting(false)
    }
  }

  const managers = staff.filter((s) => s.role === "manager")
  const manharManagers = managers.filter((m) => m.businessCode === "MANHAR")
  const attachManagers = managers.filter((m) => m.businessCode === "ATTACH")
  const otherAccounts = staff.filter((s) => s.role !== "manager")

  const renderManagerRow = (m: StaffListItem) => (
    <div
      key={m.id}
      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-sm text-[#1C2321]">
            {m.fullName}
          </span>
          <StatusBadge tone={m.businessCode === "MANHAR" ? "forest" : "gold"}>
            <MapPin className="size-3" />
            <span>
              {m.businessCode === "MANHAR"
                ? "MANHAR"
                : `ATTACH · ${m.locationShortName ?? "Unassigned"}`}
            </span>
          </StatusBadge>
          <StatusBadge tone={m.isActive ? "success" : "neutral"}>
            {m.isActive ? "Active" : "Deactivated"}
          </StatusBadge>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B6662]">
          <span>
            Login: <strong>{m.username}</strong>
          </span>
          {m.phone && <span>Phone: {m.phone}</span>}
          {!m.email.endsWith(".local") && <span>Email: {m.email}</span>}
        </div>

        <p className="text-[11px] text-[#7A847F]">
          Role: {m.businessCode === "MANHAR" ? "MANHAR Manager" : "Location Manager"}{" "}
          · User ID: <span className="font-mono">{m.userId.slice(0, 8)}</span>
          {m.createdByName ? ` · Created by ${m.createdByName}` : ""} · Created{" "}
          {new Date(m.createdAt).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => {
            setResetTarget(m)
            setResetPasswordInput("")
          }}
          className="rounded-lg"
        >
          <KeyRound className="size-3" />
          <span>Reset Password</span>
        </Button>
        <Button
          type="button"
          variant={m.isActive ? "outline" : "default"}
          size="xs"
          disabled={togglingId === m.id}
          onClick={() => void handleToggleActive(m)}
          className="rounded-lg"
        >
          {togglingId === m.id ? (
            <Loader2 className="size-3 animate-spin" />
          ) : m.isActive ? (
            "Deactivate"
          ) : (
            "Activate"
          )}
        </Button>
      </div>
    </div>
  )

  return (
    <div id="managers" className="scroll-mt-24 space-y-5">
      <SurfaceCard padding="md" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <UserCog className="size-4 text-[#063D2E]" />
              <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
                Location Managers &amp; Store Access Hierarchy
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#5B6662]">
              Super Admin controls global MANHAR &amp; ATTACH access and assigns
              Managers to MANHAR, ATTACH Visakhapatnam (Vizag), or ATTACH
              Bobbili.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={loading}
              className="rounded-xl"
            >
              <RefreshCw className="size-3.5" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                resetCreateForm()
                setModalOpen(true)
              }}
              data-testid="create-manager-button"
              className="rounded-xl"
            >
              <Plus className="size-3.5" />
              <span>Create Manager</span>
            </Button>
          </div>
        </div>

        {loadError && (
          <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-[#5B6662]">
            <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
            <span>Loading...</span>
          </div>
        ) : (
          <div className="space-y-5">
            {/* MANHAR Managers */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                  MANHAR Managers ({manharManagers.length})
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    resetCreateForm("MANHAR")
                    setModalOpen(true)
                  }}
                  className="rounded-lg"
                >
                  <Plus className="size-3" />
                  <span>Add MANHAR Manager</span>
                </Button>
              </div>

              {manharManagers.length === 0 ? (
                <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed border-[#E5DFCF] bg-[#FDFBF7] px-4 py-5 text-center sm:flex-row sm:text-left">
                  <div className="text-xs text-[#5B6662]">
                    <p className="font-semibold text-[#1C2321]">
                      No MANHAR Manager account configured yet
                    </p>
                    <p className="mt-0.5">
                      Create a MANHAR Manager account here so it appears in this
                      list and can sign in via the{" "}
                      <strong>MANHAR Manager</strong> login option.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => {
                      resetCreateForm("MANHAR")
                      setModalOpen(true)
                    }}
                    className="shrink-0 rounded-lg"
                  >
                    <Plus className="size-3.5" />
                    <span>Create MANHAR Manager</span>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-white">
                  {manharManagers.map(renderManagerRow)}
                </div>
              )}
            </div>

            {/* ATTACH Location Managers */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                  ATTACH Location Managers ({attachManagers.length})
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    resetCreateForm("ATTACH")
                    setModalOpen(true)
                  }}
                  className="rounded-lg"
                >
                  <Plus className="size-3" />
                  <span>Add ATTACH Manager</span>
                </Button>
              </div>

              {attachManagers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5DFCF] bg-[#FDFBF7] px-4 py-6 text-center text-xs text-[#5B6662]">
                  No ATTACH Location Managers created yet. Click{" "}
                  <strong>Add ATTACH Manager</strong> to assign a Visakhapatnam
                  (Vizag) or Bobbili Manager.
                </div>
              ) : (
                <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-white">
                  {attachManagers.map(renderManagerRow)}
                </div>
              )}
            </div>

            {/* Super Admins & Store Staff */}
            {otherAccounts.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
                  Super Administrators &amp; Store Staff ({otherAccounts.length})
                </p>
                <div className="divide-y divide-[#EFEADE] rounded-xl border border-[#E5DFCF] bg-white">
                  {otherAccounts.map((member) => {
                    const isSelf = member.userId === currentUser.id
                    return (
                      <div
                        key={member.id}
                        className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#063D2E] text-xs font-semibold text-[#D9AD52]">
                            {member.avatarInitials}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-[#1C2321]">
                                {member.fullName}
                              </p>
                              <StatusBadge
                                tone={member.role === "admin" ? "forest" : "neutral"}
                              >
                                {member.role === "admin" ? (
                                  <Crown className="size-3" />
                                ) : (
                                  <UserCheck className="size-3" />
                                )}
                                <span>
                                  {member.role === "admin"
                                    ? "Super Admin"
                                    : "Store Staff"}
                                </span>
                              </StatusBadge>
                              {!member.isActive && (
                                <StatusBadge tone="neutral">
                                  Deactivated
                                </StatusBadge>
                              )}
                            </div>
                            <p className="truncate text-xs text-[#5B6662]">
                              {member.designation} · {member.email}
                            </p>
                          </div>
                        </div>

                        {!isSelf && (
                          <div className="flex shrink-0 items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setResetTarget(member)
                                setResetPasswordInput("")
                              }}
                              className="rounded-lg"
                            >
                              <KeyRound className="size-3" />
                              <span>Reset Password</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={togglingId === member.id}
                              onClick={() => void handleToggleActive(member)}
                              className="rounded-lg"
                            >
                              {member.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </SurfaceCard>

      {/* Create Manager / Team Account Modal */}
      <VastraModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Create Manager Account"
        description="Provision a server-verified Manager assigned to MANHAR or an ATTACH location (Visakhapatnam or Bobbili)."
      >
        <form onSubmit={(e) => void handleCreateAccount(e)} className="space-y-4">
          {submitError && (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Role Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#1C2321]">Role</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { code: "manager", label: "Manager" },
                  { code: "staff", label: "Store Staff" },
                  { code: "admin", label: "Super Admin" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setRole(opt.code)}
                  className={
                    role === opt.code
                      ? "cursor-pointer rounded-xl border-2 border-[#063D2E] bg-[#063D2E] px-2.5 py-2 text-xs font-semibold text-white"
                      : "cursor-pointer rounded-xl border border-[#E5DFCF] bg-white px-2.5 py-2 text-xs font-medium text-[#5B6662]"
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Business & Assigned Location */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#1C2321]">
                Business
              </label>
              <select
                data-testid="manager-business-select"
                value={businessCode}
                onChange={(e) => {
                  const nextBiz =
                    e.target.value === "MANHAR" ? "MANHAR" : "ATTACH"
                  setBusinessCode(nextBiz)
                  setLocationCode(nextBiz === "MANHAR" ? "MANHAR" : "VIZAG")
                }}
                className="h-10 w-full rounded-xl border border-[#E5DFCF] bg-white px-3 text-sm text-[#1C2321]"
              >
                <option value="MANHAR">MANHAR</option>
                <option value="ATTACH">ATTACH</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#1C2321]">
                Assigned Location
              </label>
              {businessCode === "MANHAR" ? (
                <select
                  data-testid="manager-location-select"
                  value="MANHAR"
                  onChange={() => setLocationCode("MANHAR")}
                  className="h-10 w-full rounded-xl border border-[#E5DFCF] bg-white px-3 text-sm text-[#1C2321]"
                >
                  <option value="MANHAR">MANHAR</option>
                </select>
              ) : (
                <select
                  data-testid="manager-location-select"
                  value={locationCode === "BOBBILI" ? "BOBBILI" : "VIZAG"}
                  onChange={(e) =>
                    setLocationCode(
                      e.target.value === "BOBBILI" ? "BOBBILI" : "VIZAG"
                    )
                  }
                  className="h-10 w-full rounded-xl border border-[#E5DFCF] bg-white px-3 text-sm text-[#1C2321]"
                >
                  <option value="VIZAG">Visakhapatnam (Vizag)</option>
                  <option value="BOBBILI">Bobbili</option>
                </select>
              )}
            </div>
          </div>

          <FormInput
            label="Full Name"
            placeholder="e.g. Rajesh Kumar"
            leftIcon={<User className="size-4" />}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormInput
              label="Login Username"
              placeholder="e.g. vizag_mgr"
              leftIcon={<ShieldCheck className="size-4" />}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <FormInput
              label="Mobile Number"
              placeholder="e.g. 9876543210"
              leftIcon={<Phone className="size-4" />}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormInput
              label="Work Email (Optional)"
              type="email"
              placeholder="manager@attach.in"
              leftIcon={<Mail className="size-4" />}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <FormInput
              label="Designation (Optional)"
              placeholder={
                role === "manager"
                  ? businessCode === "MANHAR"
                    ? "MANHAR Manager"
                    : `ATTACH ${locationCode === "VIZAG" ? "Vizag" : "Bobbili"} Manager`
                  : "Store Associate"
              }
              leftIcon={<Briefcase className="size-4" />}
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
            />
          </div>

          <FormInput
            label="Password"
            type="password"
            placeholder="Minimum 4 characters"
            leftIcon={<Lock className="size-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Creating…</span>
                </>
              ) : (
                <span>Create Account</span>
              )}
            </Button>
          </div>
        </form>
      </VastraModal>

      {/* Reset Password Modal */}
      <VastraModal
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null)
        }}
        title={`Reset Password · ${resetTarget?.fullName ?? ""}`}
        description="Set a new password and immediately sign out any active sessions for this account."
      >
        <form onSubmit={(e) => void handleResetPassword(e)} className="space-y-4">
          <FormInput
            label="New Password"
            type="password"
            placeholder="Minimum 4 characters"
            leftIcon={<KeyRound className="size-4" />}
            value={resetPasswordInput}
            onChange={(e) => setResetPasswordInput(e.target.value)}
            required
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={resetting}>
              {resetting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Updating…</span>
                </>
              ) : (
                <span>Update Password</span>
              )}
            </Button>
          </div>
        </form>
      </VastraModal>
    </div>
  )
}
