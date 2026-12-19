import { z } from "zod"
import { toStoreCalendarDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"

export const storeLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Please enter a valid work email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters"),
})

export const storeSignupSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(80, "Full name is too long"),
    email: z
      .string()
      .trim()
      .min(1, "Email address is required")
      .email("Please enter a valid work email address"),
    role: z.enum(["admin", "staff"]),
    designation: z
      .string()
      .trim()
      .min(2, "Designation is required")
      .max(120, "Designation is too long"),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid phone number")
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email address is required")
    .email("Please enter a valid email address"),
})

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "New password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

export const customerLoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(4, "Enter your registered mobile number or email")
    .refine(
      (val) =>
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ||
        /^\+?[0-9\s-]{8,15}$/.test(val),
      "Enter a valid mobile number or email address"
    ),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters"),
})

/**
 * Validates a `YYYY-MM-DD` birthday string as a real calendar date that is not
 * in the future and not more than 120 years in the past.
 */
export function isValidBirthdayIso(value: string): boolean {
  const trimmed = value.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const dt = new Date(Date.UTC(year, month - 1, day))
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return false
  }
  const todayIso = toStoreCalendarDateIso(new Date(), DEFAULT_STORE_TIMEZONE)
  const currentYear = Number(todayIso.slice(0, 4))
  return trimmed <= todayIso && year >= currentYear - 120
}

export const birthdayIsoSchema = z
  .string()
  .trim()
  .min(1, "Please enter your date of birth")
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date of birth")
  .refine(isValidBirthdayIso, "Enter a valid date of birth (not in the future)")

export const customerSignupSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Please enter your full name")
    .max(80, "Name is too long"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid 10-digit mobile number")
    .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid mobile number"),
  birthday: birthdayIsoSchema,
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password is too long"),
})

export type StoreLoginValues = z.infer<typeof storeLoginSchema>
export type StoreSignupValues = z.infer<typeof storeSignupSchema>
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>
export type CustomerLoginValues = z.infer<typeof customerLoginSchema>
export type CustomerSignupValues = z.infer<typeof customerSignupSchema>
