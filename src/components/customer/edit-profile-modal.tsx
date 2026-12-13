"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Mail, MapPin, Phone, User } from "lucide-react"
import { VastraModal } from "@/components/shared/vastra-modal"
import { FormInput } from "@/components/shared/form-input"
import { Button } from "@/components/ui/button"
import { normalizePhone } from "@/lib/validations/customer"
import { REFERENCE_TODAY_ISO } from "@/lib/customer-utils"
import type { ProfileUpdatePayload } from "@/hooks/use-customer-auth"
import { vastraToast } from "@/lib/toast"

const customerProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name is too long"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid mobile number")
    .regex(/^\+?[0-9\s\-()]{10,18}$/, "Enter a valid mobile number format")
    .refine(
      (val) => {
        const len = normalizePhone(val).length
        return len >= 10 && len <= 15
      },
      "Mobile number must be 10 to 15 digits"
    ),
  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Enter a valid email address"),
  birthday: z
    .string()
    .min(1, "Birthday is required")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .refine((val) => val <= REFERENCE_TODAY_ISO, "Birthday cannot be in the future"),
  address: z.string().trim().max(240, "Address is too long").optional(),
})

type CustomerProfileFormValues = z.infer<typeof customerProfileSchema>

interface EditProfileModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialValues: ProfileUpdatePayload
  membershipId: string
  onSave: (
    payload: ProfileUpdatePayload
  ) =>
    | Promise<{ ok: true } | { ok: false; error: string }>
    | { ok: true }
    | { ok: false; error: string }
}

export function EditProfileModal({
  open,
  onOpenChange,
  initialValues,
  membershipId,
  onSave,
}: EditProfileModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CustomerProfileFormValues>({
    resolver: zodResolver(customerProfileSchema),
    defaultValues: initialValues,
  })

  React.useEffect(() => {
    if (open) {
      reset(initialValues)
    }
  }, [open, initialValues, reset])

  const [saving, setSaving] = React.useState(false)

  const onSubmit = async (values: CustomerProfileFormValues) => {
    setSaving(true)
    try {
      const res = await onSave({
        fullName: values.fullName,
        phone: values.phone,
        email: values.email,
        birthday: values.birthday,
        address: values.address ?? "",
      })

      if (!res.ok) {
        setError("phone", { message: res.error })
        vastraToast.error("Unable to update profile", res.error)
        return
      }

      vastraToast.success(
        "Profile updated",
        "Your VASTRA member details have been saved."
      )
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <VastraModal
      open={open}
      onOpenChange={onOpenChange}
      title="Edit Profile"
      description={`Update your personal details for membership ${membershipId}.`}
      className="max-h-[88vh] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-[#E5DFCF] bg-white p-5 shadow-vastra-lg sm:max-w-md sm:p-6"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
        <FormInput
          label="Full Name"
          leftIcon={<User className="size-4" />}
          error={errors.fullName?.message}
          required
          {...register("fullName")}
        />

        <FormInput
          label="Mobile Number"
          type="tel"
          leftIcon={<Phone className="size-4" />}
          error={errors.phone?.message}
          required
          {...register("phone")}
        />

        <FormInput
          label="Email Address"
          type="email"
          leftIcon={<Mail className="size-4" />}
          error={errors.email?.message}
          required
          {...register("email")}
        />

        <FormInput
          label="Birthday"
          type="date"
          max={REFERENCE_TODAY_ISO}
          error={errors.birthday?.message}
          required
          {...register("birthday")}
        />

        <FormInput
          label="Address (Optional)"
          placeholder="Neighborhood, city"
          leftIcon={<MapPin className="size-4" />}
          error={errors.address?.message}
          {...register("address")}
        />

        <div className="flex flex-col-reverse gap-2 pt-3 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </VastraModal>
  )
}
