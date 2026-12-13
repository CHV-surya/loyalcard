import { z } from "zod"

export const REWARD_CATEGORIES = [
  "Signature Apparel",
  "Atelier Voucher",
  "Bespoke Service",
  "VIP Preview",
] as const

export const REWARD_AVAILABILITIES = [
  "always",
  "limited",
  "seasonal",
] as const

export const REWARD_IMAGE_PRESETS = [
  "linen-shirt",
  "gift-credit",
  "bespoke-tailoring",
  "handloom-preview",
  "styling-session",
  "custom",
] as const

export const rewardDefinitionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Reward name must be at least 3 characters")
    .max(80, "Reward name cannot exceed 80 characters"),
  subtitle: z
    .string()
    .trim()
    .min(4, "Short subtitle is required")
    .max(120, "Subtitle is too long"),
  description: z
    .string()
    .trim()
    .min(10, "Please provide a clear reward description")
    .max(400, "Description cannot exceed 400 characters"),
  category: z.enum(REWARD_CATEGORIES),
  requiredStamps: z
    .number()
    .int("Required stamps must be a whole number")
    .min(1, "At least 1 stamp is required")
    .max(24, "Maximum 24 stamps per reward"),
  validityDays: z
    .number()
    .int("Validity must be a whole number of days")
    .min(7, "Minimum validity is 7 days")
    .max(365, "Maximum validity is 365 days"),
  availability: z.enum(REWARD_AVAILABILITIES),
  resetsLoyaltyCycle: z.boolean(),
  status: z.enum(["active", "inactive"]),
  imagePreset: z.enum(REWARD_IMAGE_PRESETS),
  termsText: z
    .string()
    .trim()
    .min(5, "Include at least one redemption term"),
})

export type RewardFormValues = z.infer<typeof rewardDefinitionSchema>
