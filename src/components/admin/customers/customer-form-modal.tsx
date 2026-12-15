"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Calendar, Mail, MapPin, Phone, User } from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/shared/status-badge"
import {
  customerFormSchema,
  GENDER_OPTIONS,
  STATUS_OPTIONS,
  TIER_OPTIONS,
  type CustomerFormValues,
} from "@/lib/validations/customer"
import { formatIsoDate, REFERENCE_TODAY_ISO } from "@/lib/customer-utils"
import { DEFAULT_MEMBERSHIP_TIER_CONFIGS, tierLabelToCode } from "@/lib/membership-rules"
import { useStoreAuth } from "@/hooks/use-auth"
import type { Customer, CustomerGender, CustomerTier } from "@/types/customer"
import type { CustomerMutationResult } from "@/hooks/use-customers"
import { vastraToast } from "@/lib/toast"

interface CustomerFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "add" | "edit"
  customer?: Customer | null
  onSubmitAdd?: (values: {
    fullName: string
    phone: string
    email: string
    birthday: string
    gender?: CustomerGender | ""
    address?: string
    registrationDate: string
    tier?: CustomerTier
  }) => Promise<CustomerMutationResult> | CustomerMutationResult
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

export function CustomerFormModal({
  open,
  onOpenChange,
  mode,
  customer,
  onSubmitAdd,
  onSubmitEdit,
}: CustomerFormModalProps) {
  const { user: storeUser } = useStoreAuth()
  const isAdmin = storeUser.role === "admin"
  const isEdit = mode === "edit" && Boolean(customer)
  const registrationDate = isEdit && customer ? customer.registrationDate : REFERENCE_TODAY_ISO

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      birthday: "",
      gender: "",
      address: "",
      status: "active",
      tier: "Silver",
    },
  })

  React.useEffect(() => {
    if (!open) return
    if (isEdit && customer) {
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
    } else {
      reset({
        fullName: "",
        phone: "",
        email: "",
        birthday: "",
        gender: "",
        address: "",
        status: "active",
        tier: "Silver",
      })
    }
  }, [open, isEdit, customer, reset])

  const onSubmit = async (values: CustomerFormValues) => {
    let result: CustomerMutationResult | undefined

    if (isEdit && customer && onSubmitEdit) {
      result = await onSubmitEdit(customer.id, {
        fullName: values.fullName,
        phone: values.phone,
        email: values.email,
        birthday: values.birthday,
        gender: values.gender ?? "",
        address: values.address ?? "",
        status: values.status,
        tier: isAdmin ? (values.tier ?? customer.tier) : undefined,
      })
    } else if (onSubmitAdd) {
      result = await onSubmitAdd({
        fullName: values.fullName,
        phone: values.phone,
        email: values.email,
        birthday: values.birthday,
        gender: values.gender ?? "",
        address: values.address ?? "",
        registrationDate,
        tier: isAdmin ? (values.tier ?? "Silver") : "Silver",
      })
    }

    if (!result) return

    if (!result.ok) {
      if (result.field) {
        setError(result.field, { message: result.error })
      }
      vastraToast.error(
        isEdit ? "Could not update customer" : "Registration blocked",
        result.error
      )
      return
    }

    vastraToast.success(
      isEdit ? "Customer profile updated" : "Customer registered",
      isEdit
        ? `${result.customer.fullName} (${result.customer.customerId}) changes saved.`
        : `${result.customer.fullName} enrolled as ${result.customer.customerId}.`
    )
    onOpenChange(false)
  }

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit Customer Profile" : "Register New Customer"}
      description={
        isEdit
          ? "Update patron contact details and preferences. Customer ID and registration date are preserved."
          : "Enroll a new patron into the MANHAR Atelier Circle loyalty program."
      }
      className="max-h-[90vh] max-w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-6 shadow-vastra-lg sm:max-w-xl"
    >
      <form
        id="vastra-customer-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        {/* Preserved / Auto-populated Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5DFCF] bg-[#FDFBF7] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Calendar className="size-3.5 text-[#063D2E]" />
            <span className="text-[#5B6662]">Registration Date:</span>
            <strong className="font-semibold text-[#1C2321]">
              {formatIsoDate(registrationDate)}
            </strong>
          </div>
          {isEdit && customer ? (
            <StatusBadge tone="forest">{customer.customerId}</StatusBadge>
          ) : (
            <StatusBadge tone="gold">Auto ID Assigned</StatusBadge>
          )}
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
            max={REFERENCE_TODAY_ISO}
            error={errors.birthday?.message}
            required
            {...register("birthday")}
          />

          <div className="space-y-1.5">
            <Label
              htmlFor="customer-gender"
              className="text-[13px] font-medium text-[#1C2321]"
            >
              Gender <span className="text-xs font-normal text-[#7A847F]">(Optional)</span>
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

          {isEdit ? (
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
          ) : (
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium text-[#1C2321]">
                Registration Date
              </Label>
              <div className="flex h-10.5 items-center rounded-lg border border-[#E5DFCF] bg-[#F8F5EC] px-3.5 text-sm text-[#5B6662]">
                {formatIsoDate(registrationDate)} (Auto)
              </div>
            </div>
          )}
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
                  {tierLabel} — ₹{cfg.membershipFeeInr} fee · Purchase above ₹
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
            {isEdit ? "Save Changes" : "Register Customer"}
          </Button>
        </div>
      </form>
    </VastraModal>
  )
}
