import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { z } from "zod"
import { storeRepository } from "@/server/repositories/store.repository"
import { storeSettingsService } from "@/server/services/store-settings.service"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"

const updateStoreSettingsSchema = z.object({
  tagline: z.string().trim().min(2).max(160).optional(),
  storeTitle: z.string().trim().min(2).max(160).optional(),
  location: z.string().trim().min(2).max(255).optional(),
  hours: z.string().trim().min(2).max(160).optional(),
  supportPhone: z.string().trim().min(6).max(40).optional(),
  supportEmail: z.string().trim().email().max(160).optional(),
  stampsPerPurchase: z.number().int().min(1).max(4).optional(),
  stampsPerCard: z.number().int().min(2).max(20).optional(),
  completionRewardTitle: z.string().trim().min(2).max(160).optional(),
  duplicateStampCooldownSeconds: z.number().int().min(0).max(600).optional(),
  manharDiscountPercent: z.number().min(0).max(100).optional(),
  storeTimezone: z.string().trim().min(3).max(64).optional(),
  birthdayBenefitMode: z.enum(["capped_credit", "discount"]).optional(),
  silverBirthdayBenefitInr: z.number().int().min(0).max(100000).optional(),
  goldBirthdayBenefitInr: z.number().int().min(0).max(100000).optional(),
  platinumBirthdayBenefitInr: z.number().int().min(0).max(100000).optional(),
  phonepeQrImageUrl: z
    .string()
    .trim()
    .refine(
      (val) =>
        !val || val.startsWith("https://") || val.startsWith("http://"),
      "PhonePe QR must be an uploaded media URL"
    )
    .optional()
    .or(z.literal("")),
  adminWhatsappNumber: z
    .string()
    .trim()
    .min(8, "Enter a valid WhatsApp phone number")
    .max(32)
    .optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(
    ["admin", "manager", "staff", "customer"],
    request.headers
  )
  if (!guard.ok) return guard.response

  try {
    const settings = await storeSettingsService.getStoreSettings(
      undefined,
      guard.context.business.id
    )

    return NextResponse.json(
      { settings, business: guard.context.business },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[GET /api/store/settings] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load store configuration from database." },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `store-settings:${guard.context.user.id}`,
    limit: 20,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = updateStoreSettingsSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid store settings payload.",
        },
        { status: 400 }
      )
    }

    const {
      manharDiscountPercent,
      phonepeQrImageUrl,
      ...rest
    } = parsed.data

    const updated = await storeRepository.upsertSettings({
      ...rest,
      ...(manharDiscountPercent !== undefined
        ? { manharDiscountPercent: manharDiscountPercent.toFixed(2) }
        : {}),
      ...(phonepeQrImageUrl !== undefined
        ? { phonepeQrImageUrl: phonepeQrImageUrl || null }
        : {}),
      businessId: guard.context.business.id,
      storeKey: guard.context.business.storeKey,
      updatedByUserId: guard.context.user.id,
    })

    // Invalidate server-side settings cache + Next.js caches across admin & customer layouts
    storeSettingsService.invalidateCache(guard.context.business.id)
    revalidatePath("/", "layout")

    return NextResponse.json(
      {
        settings: storeSettingsService.mapRowToDto(updated),
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("[PATCH /api/store/settings] Failed:", error)
    return NextResponse.json(
      { error: "Unable to update store settings." },
      { status: 500 }
    )
  }
}
