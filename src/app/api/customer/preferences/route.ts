import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import { notificationPreferences } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { mapPreferencesToDto } from "@/server/mappers"

const updatePrefsSchema = z.object({
  new_collections: z.boolean().optional(),
  store_announcements: z.boolean().optional(),
  birthday_gifts: z.boolean().optional(),
  loyalty_updates: z.boolean().optional(),
  special_invitations: z.boolean().optional(),
  proximity_offers: z.boolean().optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const db = getDb()
    const [row] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.customerId, profile.id))
      .limit(1)

    return NextResponse.json({
      preferences: mapPreferencesToDto(row),
    })
  } catch (error) {
    console.error("[GET /api/customer/preferences] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load notification preferences." },
      { status: 500 }
    )
  }
}

export async function PATCH(request: Request) {
  const guard = await requireApiRoles(["customer"], request.headers)
  if (!guard.ok) return guard.response

  const profile = guard.context.customerProfile
  if (!profile) {
    return NextResponse.json(
      { error: "Customer profile not found." },
      { status: 404 }
    )
  }

  try {
    const body = await request.json().catch(() => null)
    const parsed = updatePrefsSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid notification preferences payload." },
        { status: 400 }
      )
    }

    const input = parsed.data
    const db = getDb()

    const updateSet: Partial<typeof notificationPreferences.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (input.new_collections !== undefined) {
      updateSet.newCollections = input.new_collections
    }
    if (input.store_announcements !== undefined) {
      updateSet.storeAnnouncements = input.store_announcements
    }
    if (input.birthday_gifts !== undefined) {
      updateSet.birthdayGifts = input.birthday_gifts
    }
    if (input.loyalty_updates !== undefined) {
      updateSet.loyaltyUpdates = input.loyalty_updates
    }
    if (input.special_invitations !== undefined) {
      updateSet.specialInvitations = input.special_invitations
    }
    if (input.proximity_offers !== undefined) {
      updateSet.proximityOffers = input.proximity_offers
    }

    const [saved] = await db
      .insert(notificationPreferences)
      .values({
        customerId: profile.id,
        newCollections: input.new_collections ?? true,
        storeAnnouncements: input.store_announcements ?? true,
        birthdayGifts: input.birthday_gifts ?? true,
        loyaltyUpdates: input.loyalty_updates ?? true,
        specialInvitations: input.special_invitations ?? true,
        proximityOffers: input.proximity_offers ?? false,
      })
      .onConflictDoUpdate({
        target: notificationPreferences.customerId,
        set: updateSet,
      })
      .returning()

    return NextResponse.json({
      preferences: mapPreferencesToDto(saved),
    })
  } catch (error) {
    console.error("[PATCH /api/customer/preferences] Failed:", error)
    return NextResponse.json(
      { error: "Unable to save notification preferences." },
      { status: 500 }
    )
  }
}
