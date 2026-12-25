"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Building2,
  Calendar,
  Lock,
  Mail,
  MapPin,
  Phone,
  ReceiptText,
  User,
} from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/shared/status-badge"
import {
  addCustomerFormSchema,
  customerFormSchema,
  DEFAULT_CUSTOMER_PASSWORD,
  GENDER_OPTIONS,
  STATUS_OPTIONS,
  TIER_OPTIONS,
  type AddCustomerFormValues,
  type CustomerFormValues,
} from "@/lib/validations/customer"
import { formatIsoDate } from "@/lib/customer-utils"
import { toStoreCalendarDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import {
  DEFAULT_MEMBERSHIP_TIER_CONFIGS,
  tierLabelToCode,
} from "@/lib/membership-rules"
import { useStoreAuth } from "@/hooks/use-auth"
import { ROUTES } from "@/constants/routes"
import type {
  CreateCustomerInput,
  Customer,
  CustomerGender,
  CustomerTier,
} from "@/types/customer"
import type { CustomerMutationResult } from "@/hooks/use-customers"
import { vastraToast } from "@/lib/toast"

type TargetBranchKey = "MANHAR" | "ATTACH_VIZAG" | "ATTACH_BOBBILI"

interface CustomerFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "add" | "edit"
  customer?: Customer | null
  onSubmitAdd?: (
    values: CreateCustomerInput
  ) => Promise<CustomerMutationResult> | CustomerMutationResult
  onSubmitEdit?: (
    id: string,
    values: {
      fullName: string
      phone: string
      email: string
      birthday: string
      gender?: CustomerGender | ""
      address?: string
      status: "active" | "vip" | "inactive"
      tier?: CustomerTier
    }
  ) => Promise<CustomerMutationResult> | CustomerMutationResult
}

function AddCustomerModalForm({
  open,
  onOpenChange,
  onSubmitAdd,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmitAdd?: (
    values: CreateCustomerInput
  ) => Promise<CustomerMutationResult> | CustomerMutationResult
}) {
  const router = useRouter()
  const { user: storeUser, business, activeScope, assignedLocation } =
    useStoreAuth()
  const isSuperAdmin = storeUser.role === "admin"
  const todayIso = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)

  const defaultBranch: TargetBranchKey =
    activeScope === "ATTACH_VIZAG"
      ? "ATTACH_VIZAG"
      : activeScope === "ATTACH_BOBBILI"
        ? "ATTACH_BOBBILI"
        : "MANHAR"

  const [branchOverride, setBranchOverride] =
    React.useState<TargetBranchKey | null>(null)
  const selectedBranch = branchOverride ?? defaultBranch

  const handleModalOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setBranchOverride(null)
    }
    onOpenChange(nextOpen)
  }

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AddCustomerFormValues>({
    resolver: zodResolver(addCustomerFormSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      birthday: "",
      billNumber: "",
      password: DEFAULT_CUSTOMER_PASSWORD,
    },
  })

  React.useEffect(() => {
    if (!open) return
    reset({
      fullName: "",
      phone: "",
      birthday: "",
      billNumber: "",
      password: DEFAULT_CUSTOMER_PASSWORD,
    })
  }, [open, reset])

  const onSubmit = async (values: AddCustomerFormValues) => {
    if (!onSubmitAdd) return

    const branchPayload: Pick<
      CreateCustomerInput,
      "businessCode" | "locationCode"
    > = isSuperAdmin
      ? selectedBranch === "ATTACH_VIZAG"
        ? { businessCode: "ATTACH", locationCode: "VIZAG" }
        : selectedBranch === "ATTACH_BOBBILI"
          ? { businessCode: "ATTACH", locationCode: "BOBBILI" }
          : { businessCode: "MANHAR" }
      : {}

    const result = await onSubmitAdd({
      fullName: values.fullName.trim(),
      phone: values.phone.trim(),
      birthday: values.birthday,
      billNumber: values.billNumber.trim(),
      password: values.password,
      registrationDate: todayIso,
      ...branchPayload,
    })

    if (!result.ok) {
      if (result.authExpired) {
        vastraToast.error(
          "Session expired",
          result.error || "Session expired. Please log in again."
        )
        handleModalOpenChange(false)
        router.push(`${ROUTES.auth.login}?next=${encodeURIComponent(ROUTES.admin.customers)}`)
        return
      }
      if (result.field === "phone" || result.field === "billNumber") {
        setError(result.field, { message: result.error })
      }
      vastraToast.error("Registration blocked", result.error)
      return
    }

    vastraToast.success(
      "Customer registered",
      `${result.customer.fullName} enrolled as ${result.customer.customerId} with 1/${result.customer.stampsPerCard} badge credited.`
    )
    handleModalOpenChange(false)
  }

  const managerAssignedLabel =
    business.code === "ATTACH"
      ? `ATTACH · ${assignedLocation?.code === "BOBBILI" ? "Bobbili" : "Visakhapatnam"}`
      : "MANHAR"

  return (
    <VastraModal
      open={open}
      onOpenChange={handleModalOpenChange}
      title="Register New Customer"
      description="Register an approved customer with their first-purchase bill number and automatically credit badge 1 of 8."
      className="max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-xl"
    >
      <form
        id="vastra-customer-add-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        {/* Auto-populated Registration Date & Scope Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Calendar className="size-3.5 text-[#063D2E]" />
            <span className="text-[#5B6662]">Registration Date:</span>
            <strong className="font-semibold text-[#1C2321]">
              {formatIsoDate(todayIso)}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            {!isSuperAdmin && (
              <StatusBadge tone="forest">{managerAssignedLabel}</StatusBadge>
            )}
            <StatusBadge tone="gold">1 / 8 Badge Auto-Awarded</StatusBadge>
          </div>
        </div>

        {/* Super Admin Business & Home Location Selector */}
        {isSuperAdmin && (
          <div className="space-y-1.5">
            <Label
              htmlFor="add-customer-branch"
              className="flex items-center gap-1.5 text-[13px] font-medium text-[#1C2321]"
            >
              <Building2 className="size-3.5 text-[#063D2E]" />
              <span>Business &amp; Location</span>
            </Label>
            <select
              id="add-customer-branch"
              data-testid="add-customer-branch-select"
              value={selectedBranch}
              onChange={(e) =>
                setBranchOverride(e.target.value as TargetBranchKey)
              }
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs transition-colors outline-none hover:border-[#063D2E]/35 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              <option value="MANHAR">MANHAR (MANHAR Shopping Mall)</option>
              <option value="ATTACH_VIZAG">
                ATTACH · Visakhapatnam (Vizag)
              </option>
              <option value="ATTACH_BOBBILI">ATTACH · Bobbili</option>
            </select>
          </div>
        )}

        {/* Row 1: Full Name + Phone Number | Row 2: Date of Birth + Bill Number */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Full Name"
            placeholder="e.g. Aanya Deshmukh"
            leftIcon={<User className="size-4" />}
            error={errors.fullName?.message}
            required
            {...register("fullName")}
          />

          <FormInput
            label="Phone Number"
            type="tel"
            placeholder="+91 98450 00000"
            leftIcon={<Phone className="size-4" />}
            error={errors.phone?.message}
            required
            {...register("phone")}
          />

          <FormInput
            label="Date of Birth"
            type="date"
            max={todayIso}
            error={errors.birthday?.message}
            required
            {...register("birthday")}
          />

          <FormInput
            label="Bill Number"
            placeholder="e.g. INV-1045"
            leftIcon={<ReceiptText className="size-4" />}
            error={errors.billNumber?.message}
            required
            {...register("billNumber")}
          />
        </div>

        {/* Password Field (prefilled with default 1111, editable with built-in show/hide) */}
        <FormInput
          label="Password"
          type="password"
          placeholder="1111"
          autoComplete="new-password"
          leftIcon={<Lock className="size-4" />}
          hint="Default customer login password is 1111 (editable; use the eye icon to show/hide)."
          error={errors.password?.message}
          required
          {...register("password")}
        />

        <div className="-mx-6 -mb-6 mt-4 flex flex-col-reverse gap-2 rounded-b-2xl border-t border-[#E5DFCF] bg-[#FDFBF7] px-6 py-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleModalOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting}
            data-testid="register-customer-submit-btn"
          >
            {isSubmitting ? "Processing..." : "Register Customer"}
          </Button>
        </div>
      </form>
    </VastraModal>
  )
}

function EditCustomerModalForm({
  open,
  onOpenChange,
  customer,
  onSubmitEdit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer: Customer
  onSubmitEdit?: CustomerFormModalProps["onSubmitEdit"]
}) {
  const { user: storeUser } = useStoreAuth()
  const isAdmin = storeUser.role === "admin"
  const todayIso = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      fullName: customer.fullName,
      phone: customer.phone,
      email: customer.email,
      birthday: customer.birthday,
      gender: customer.gender ?? "",
      address: customer.address ?? "",
      status: customer.status,
      tier: customer.tier,
    },
  })

  React.useEffect(() => {
    if (!open) return
    reset({
      fullName: customer.fullName,
      phone: customer.phone,
      email: customer.email,
      birthday: customer.birthday,
      gender: customer.gender ?? "",
      address: customer.address ?? "",
      status: customer.status,
      tier: customer.tier,
    })
  }, [open, customer, reset])

  const onSubmit = async (values: CustomerFormValues) => {
    if (!onSubmitEdit) return
    const result = await onSubmitEdit(customer.id, {
      fullName: values.fullName,
      phone: values.phone,
      email: values.email,
      birthday: values.birthday,
      gender: values.gender ?? "",
      address: values.address ?? "",
      status: values.status,
      tier: isAdmin ? (values.tier ?? customer.tier) : undefined,
    })

    if (!result.ok) {
      if (result.field === "phone" || result.field === "email") {
        setError(result.field, { message: result.error })
      }
      vastraToast.error("Could not update customer", result.error)
      return
    }

    vastraToast.success(
      "Customer profile updated",
      `${result.customer.fullName} (${result.customer.customerId}) changes saved.`
    )
    onOpenChange(false)
  }

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Customer Profile"
      description="Update patron contact details and preferences. Customer ID and registration date are preserved."
      className="max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-xl"
    >
      <form
        id="vastra-customer-edit-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Calendar className="size-3.5 text-[#063D2E]" />
            <span className="text-[#5B6662]">Registration Date:</span>
            <strong className="font-semibold text-[#1C2321]">
              {formatIsoDate(customer.registrationDate)}
            </strong>
          </div>
          <StatusBadge tone="forest">{customer.customerId}</StatusBadge>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput
            label="Full Name"
            placeholder="e.g. Aanya Deshmukh"
            leftIcon={<User className="size-4" />}
            error={errors.fullName?.message}
            required
            {...register("fullName")}
          />

          <FormInput
            label="Phone Number"
            type="tel"
            placeholder="+91 98450 00000"
            leftIcon={<Phone className="size-4" />}
            error={errors.phone?.message}
            required
            {...register("phone")}
          />

          <FormInput
            label="Email Address"
            type="email"
            placeholder="patron@example.com"
            leftIcon={<Mail className="size-4" />}
            error={errors.email?.message}
            required
            {...register("email")}
          />

          <FormInput
            label="Date of Birth"
            type="date"
            max={todayIso}
            error={errors.birthday?.message}
            required
            {...register("birthday")}
          />

          <div className="space-y-1.5">
            <Label
              htmlFor="customer-gender"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Gender{" "}
              <span className="text-xs font-normal text-[#7A847F]">
                (Optional)
              </span>
            </Label>
            <select
              id="customer-gender"
              {...register("gender")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs transition-colors outline-none hover:border-[#063D2E]/35 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              <option value="">Select gender</option>
              {GENDER_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="customer-status"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Member Status
            </Label>
            <select
              id="customer-status"
              {...register("status")}
              className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs transition-colors outline-none hover:border-[#063D2E]/35 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15"
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status === "vip"
                    ? "VIP"
                    : status.charAt(0).toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="customer-tier"
            className="text-[13px] font-medium text-[#1C2321]"
          >
            Membership Category{" "}
            {!isAdmin && (
              <span className="text-xs font-normal text-[#7A847F]">
                (Admin Only)
              </span>
            )}
          </Label>
          <select
            id="customer-tier"
            disabled={!isAdmin}
            {...register("tier")}
            className="h-10.5 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs transition-colors outline-none hover:border-[#063D2E]/35 focus-visible:border-[#063D2E] focus-visible:ring-3 focus-visible:ring-[#063D2E]/15 disabled:cursor-not-allowed disabled:bg-[#F8F5EC] disabled:text-[#5B6662]"
          >
            {TIER_OPTIONS.map((tierLabel) => {
              const cfg =
                DEFAULT_MEMBERSHIP_TIER_CONFIGS[tierLabelToCode(tierLabel)]
              return (
                <option key={tierLabel} value={tierLabel}>
                  {tierLabel} — ₹{cfg.membershipFeeInr} fee · Min purchase ₹
                  {cfg.minQualifyingPurchaseInr.toLocaleString("en-IN")} ·{" "}
                  {cfg.rewardTitle}
                </option>
              )
            })}
          </select>
        </div>

        <FormInput
          label="Address (Optional)"
          placeholder="Street, neighborhood, city"
          leftIcon={<MapPin className="size-4" />}
          error={errors.address?.message}
          {...register("address")}
        />

        <div className="-mx-6 -mb-6 mt-4 flex flex-col-reverse gap-2 rounded-b-2xl border-t border-[#E5DFCF] bg-[#FDFBF7] px-6 py-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Processing..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </VastraModal>
  )
}

export function CustomerFormModal({
  open,
  onOpenChange,
  mode,
  customer,
  onSubmitAdd,
  onSubmitEdit,
}: CustomerFormModalProps) {
  if (mode === "edit" && customer) {
    return (
      <EditCustomerModalForm
        open={open}
        onOpenChange={onOpenChange}
        customer={customer}
        onSubmitEdit={onSubmitEdit}
      />
    )
  }

  return (
    <AddCustomerModalForm
      open={open}
      onOpenChange={onOpenChange}
      onSubmitAdd={onSubmitAdd}
    />
  )
}
