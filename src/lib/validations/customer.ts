import { z } from "zod"
import { birthdayIsoSchema } from "@/lib/validations/auth"

export const GENDER_OPTIONS = [
  "Female",
  "Male",
  "Non-binary",
  "Prefer not to say",
] as const

export const STATUS_OPTIONS = ["active", "vip", "inactive"] as const
export const TIER_OPTIONS = ["Silver", "Gold", "Platinum"] as const
export const DEFAULT_CUSTOMER_PASSWORD = "1111"

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  // Strip leading India country code 91 if 12 digits so +91 98801 44521 matches 9880144521
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2)
  }
  return digits
}

const phoneFieldSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid phone number")
  .regex(/^\+?[0-9\s\-()]{10,18}$/, "Enter a valid phone number format")
  .refine(
    (val) => {
      const len = normalizePhone(val).length
      return len >= 10 && len <= 15
    },
    "Phone number must contain 10 to 15 digits"
  )

/**
 * Simplified 5-field schema for direct Admin & Manager customer registration:
 * Full Name, Phone Number, Date of Birth, Bill Number, and Password (default: 1111).
 */
export const addCustomerFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name cannot exceed 80 characters"),
  phone: phoneFieldSchema,
  birthday: birthdayIsoSchema,
  billNumber: z
    .string()
    .trim()
    .min(1, "Bill number is required")
    .max(64, "Bill number cannot exceed 64 characters")
    .regex(
      /^[A-Za-z0-9][A-Za-z0-9\-/._\s]{0,63}$/,
      "Enter a valid bill number"
    ),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password cannot exceed 128 characters"),
})

export const customerFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name cannot exceed 80 characters"),
  phone: phoneFieldSchema,
  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Enter a valid email address"),
  birthday: birthdayIsoSchema,
  gender: z.union([z.enum(GENDER_OPTIONS), z.literal("")]).optional(),
  address: z
    .string()
    .trim()
    .max(240, "Address cannot exceed 240 characters")
    .optional(),
  status: z.enum(STATUS_OPTIONS),
  tier: z.enum(TIER_OPTIONS).optional(),
})

export type AddCustomerFormValues = z.infer<typeof addCustomerFormSchema>
export type CustomerFormValues = z.infer<typeof customerFormSchema>
