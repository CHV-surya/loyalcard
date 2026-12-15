import { z } from "zod"

const ALLOWED_INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "instagr.am",
  "www.instagr.am",
])

export function isValidInstagramUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 500) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") return false
    const host = parsed.hostname.toLowerCase()
    if (!ALLOWED_INSTAGRAM_HOSTS.has(host)) return false
    // Must point to a reel, post, or profile path (not bare root)
    const cleanPath = parsed.pathname.replace(/\/+$/, "")
    return cleanPath.length >= 2
  } catch {
    return false
  }
}

export const instagramUpdateFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Enter a short title or announcement (at least 2 characters)")
    .max(160, "Title must be 160 characters or fewer"),
  caption: z
    .string()
    .trim()
    .min(4, "Write a short note or Instagram caption (at least 4 characters)")
    .max(1500, "Caption must be 1500 characters or fewer"),
  instagramUrl: z
    .string()
    .trim()
    .min(1, "Paste the Instagram Reel or Post URL")
    .max(500, "URL is too long")
    .refine(
      isValidInstagramUrl,
      "Enter a valid https://instagram.com Reel or Post URL (e.g. https://www.instagram.com/reel/...)"
    ),
  contentType: z.enum(["reel", "post"]),
  thumbnailUrl: z
    .string()
    .trim()
    .refine(
      (val) =>
        !val || val.startsWith("https://") || val.startsWith("http://"),
      "Thumbnail must be an uploaded media URL"
    )
    .optional()
    .or(z.literal("")),
  videoPreviewUrl: z
    .string()
    .trim()
    .refine(
      (val) =>
        !val || val.startsWith("https://") || val.startsWith("http://"),
      "Video preview must be an uploaded media URL"
    )
    .optional()
    .or(z.literal("")),
  videoPreviewObjectKey: z.string().trim().max(255).optional().or(z.literal("")),
  videoPreviewDurationMs: z.number().int().min(500).max(3600).optional(),
  videoPreviewMimeType: z.string().trim().max(80).optional().or(z.literal("")),
  videoPreviewSizeBytes: z.number().int().min(1).max(4 * 1024 * 1024).optional(),
})

export const createInstagramUpdateApiSchema = instagramUpdateFormSchema.extend({
  action: z.enum(["draft", "publish"]).default("draft"),
})

export const updateInstagramUpdateApiSchema = instagramUpdateFormSchema

export type InstagramUpdateFormValues = z.infer<
  typeof instagramUpdateFormSchema
>
