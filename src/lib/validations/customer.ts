import { z } from "zod"

export const GENDER_OPTIONS = [
  "Female",
  "Male",
  "Non-binary",
  "Prefer not to say",
] as const

export const STATUS_OPTIONS = ["active", "vip", "inactive"] as const
export const TIER_OPTIONS = ["Silver", "Gold", "Platinum"] as const

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  // Strip leading India country code 91 if 12 digits so +91 98801 44521 matches 9880144521
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2)
  }
  return digits
}

export const customerFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name cannot exceed 80 characters"),
  phone: z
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
    ),
  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Enter a valid email address"),
  birthday: z
    .string()
    .min(1, "Date of birth is required")
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .refine((val) => val <= "2026-12-13", "Date of birth cannot be in the future"),
  gender: z.union([z.enum(GENDER_OPTIONS), z.literal("")]).optional(),
  address: z
    .string()
    .trim()
    .max(240, "Address cannot exceed 240 characters")
    .optional(),
  status: z.enum(STATUS_OPTIONS),
  tier: z.enum(TIER_OPTIONS).optional(),
})

export type CustomerFormValues = z.infer<typeof customerFormSchema>
