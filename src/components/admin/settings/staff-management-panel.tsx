"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlertCircle,
  Briefcase,
  Crown,
  Loader2,
  Lock,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
  UserCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { SurfaceCard } from "@/components/shared/surface-card"
import { StatusBadge } from "@/components/shared/status-badge"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { RoleSelector } from "@/components/auth/role-selector"
import {
  storeSignupSchema,
  type StoreSignupValues,
} from "@/lib/validations/auth"
import { useStoreAuth } from "@/hooks/use-auth"
import { vastraToast } from "@/lib/toast"

interface StaffListItem {
  id: string
  userId: string
  fullName: string
  email: string
  role: "admin" | "staff"
  roleLabel?: string
  designation: string
  phone: string | null
  avatarInitials: string
  joinedAt: string
  isActive: boolean
  lastLoginAt?: string | null
}

export function StaffManagementPanel() {
  const { user: currentUser } = useStoreAuth()
  const [staff, setStaff] = React.useState<StaffListItem[]>([])
  const [togglingId, setTogglingId] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [modalOpen, setModalOpen] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    control,
    reset,
    formState: { errors },
  } = useForm<StoreSignupValues>({
    resolver: zodResolver(storeSignupSchema),
    defaultValues: {
      fullName: "",
      email: "",
      role: "staff",
      designation: "Store Style Associate",
      phone: "",
      password: "",
      confirmPassword: "",
    },
  })

  const selectedRole = useWatch({ control, name: "role" })

  const loadStaffRecords = React.useCallback(async (): Promise<{
    records: StaffListItem[] | null
    error: string | null
  }> => {
    try {
      const res = await fetch("/api/admin/staff", { credentials: "include" })
      const data = (await res.json().catch(() => null)) as {
        staff?: StaffListItem[]
        error?: string
      } | null
      if (!res.ok) {
        return {
          records: null,
          error: data?.error || "Unable to load store team directory.",
        }
      }
      return { records: data?.staff ?? [], error: null }
    } catch (error) {
      return {
        records: null,
        error:
          error instanceof Error
            ? error.message
            : "Unable to load store team directory.",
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

  const handleToggleActive = async (member: StaffListItem) => {
    setTogglingId(member.id)
    try {
      const nextActive = !member.isActive
      const res = await fetch(`/api/admin/staff/${encodeURIComponent(member.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isActive: nextActive }),
      })
      const data = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      if (!res.ok) {
        vastraToast.error(
          "Update blocked",
          data?.error || "Unable to change staff account status."
        )
        return
      }
      setStaff((prev) =>
        prev.map((s) =>
          s.id === member.id ? { ...s, isActive: nextActive } : s
        )
      )
      vastraToast.success(
        nextActive ? "Staff account reactivated" : "Staff account deactivated",
        nextActive
          ? `${member.fullName} can now sign in again.`
          : `${member.fullName}'s access and active sessions were immediately revoked.`
      )
    } finally {
      setTogglingId(null)
    }
  }

  const onSubmit = async (values: StoreSignupValues) => {
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fullName: values.fullName,
          email: values.email,
          role: values.role,
          designation: values.designation,
          phone: values.phone || "",
          password: values.password,
        }),
      })

      const data = (await res.json().catch(() => null)) as {
        staffMember?: StaffListItem
        error?: string
      } | null

      if (!res.ok || !data?.staffMember) {
        const message = data?.error || "Unable to create team account."
        setSubmitError(message)
        vastraToast.error("Provisioning failed", message)
        return
      }

      setStaff((prev) => [data.staffMember!, ...prev])
      vastraToast.success(
        "Team account provisioned",
        `${data.staffMember.fullName} (${data.staffMember.role}) can now sign in.`
      )
      reset()
      setModalOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SurfaceCard padding="lg" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-[#063D2E]" />
            <h2 className="font-serif text-lg font-semibold text-[#1C2321]">
              Store Team & Role Access
            </h2>
          </div>
          <p className="text-xs text-[#5B6662]">
            Provision Staff and Admin accounts directly in Neon PostgreSQL.
            Public team signup is disabled.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={loading}
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setSubmitError(null)
              setModalOpen(true)
            }}
          >
            <Plus className="size-4" />
            <span>Add Team Member</span>
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-xs text-[#5B6662]">
          <Loader2 className="mr-2 size-4 animate-spin text-[#063D2E]" />
          <span>Loading store team accounts...</span>
        </div>
      ) : staff.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DFD7C4] bg-[#F8F5EC]/60 p-6 text-center text-xs text-[#5B6662]">
          No store team profiles found yet. Use &ldquo;Add Team Member&rdquo; to
          provision a Staff account.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#EFEADE]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F5EC] text-[11px] font-semibold tracking-wider text-[#5B6662] uppercase">
              <tr>
                <th className="px-4 py-3">Team Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEADE] bg-white">
              {staff.map((member) => {
                const isSelf = member.userId === currentUser.id
                return (
                <tr key={member.id} className="hover:bg-[#FDFBF7]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#063D2E] text-[11px] font-semibold text-[#D9AD52]">
                        {member.avatarInitials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#1C2321]">
                          {member.fullName}
                        </p>
                        <p className="truncate text-[11px] text-[#5B6662]">
                          {member.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      tone={member.role === "admin" ? "gold" : "forest"}
                    >
                      {member.role === "admin" ? (
                        <Crown className="size-3" />
                      ) : (
                        <UserCheck className="size-3" />
                      )}
                      <span className="uppercase">{member.role}</span>
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-[#1C2321]">
                    {member.designation}
                  </td>
                  <td className="px-4 py-3 text-[#5B6662]">
                    {member.joinedAt}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={member.isActive ? "success" : "neutral"}>
                      {member.isActive ? "Active" : "Deactivated"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isSelf ? (
                      <span className="text-[11px] text-[#7A847F]">Current</span>
                    ) : (
                      <Button
                        type="button"
                        variant={member.isActive ? "outline" : "default"}
                        size="xs"
                        disabled={togglingId === member.id}
                        onClick={() => void handleToggleActive(member)}
                      >
                        {togglingId === member.id
                          ? "Updating..."
                          : member.isActive
                            ? "Deactivate"
                            : "Reactivate"}
                      </Button>
                    )}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <VastraModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Provision Store Team Member"
        description="Create a server-verified Admin or Staff account for MANHAR Flagship."
        className="max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-md"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <RoleSelector
            label="Assign Server Role"
            value={selectedRole}
            onChange={(role) => {
              setValue("role", role, { shouldValidate: true })
              setValue(
                "designation",
                role === "admin"
                  ? "Store Administrator"
                  : "Store Style Associate",
                { shouldValidate: true }
              )
            }}
          />

          <FormInput
            label="Full Name"
            placeholder="e.g. Rohan Kulkarni"
            leftIcon={<User className="size-4" />}
            error={errors.fullName?.message}
            required
            {...register("fullName")}
          />

          <FormInput
            label="Work Email"
            type="email"
            placeholder="rohan@manharatelier.in"
            leftIcon={<Mail className="size-4" />}
            error={errors.email?.message}
            required
            {...register("email")}
          />

          <FormInput
            label="Designation"
            placeholder="Store Style Associate"
            leftIcon={<Briefcase className="size-4" />}
            error={errors.designation?.message}
            required
            {...register("designation")}
          />

          <FormInput
            label="Phone (Optional)"
            type="tel"
            placeholder="+91 98450 11223"
            leftIcon={<Phone className="size-4" />}
            error={errors.phone?.message}
            {...register("phone")}
          />

          <FormInput
            label="Temporary Password"
            type="password"
            placeholder="Min 8 chars, 1 uppercase, 1 number"
            leftIcon={<Lock className="size-4" />}
            error={errors.password?.message}
            required
            {...register("password")}
          />

          <FormInput
            label="Confirm Password"
            type="password"
            placeholder="Re-enter password"
            leftIcon={<Lock className="size-4" />}
            error={errors.confirmPassword?.message}
            required
            {...register("confirmPassword")}
          />

          <div className="flex justify-end gap-2 pt-2">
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
                  <span>Provisioning...</span>
                </>
              ) : (
                <span>Create Account</span>
              )}
            </Button>
          </div>
        </form>
      </VastraModal>
    </SurfaceCard>
  )
}
