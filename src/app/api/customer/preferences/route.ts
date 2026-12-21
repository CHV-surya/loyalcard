import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { mapPreferencesToDto } from "@/server/mappers"
import {
  getCustomerNotificationPreferenceRow,
  setCustomerNotificationsEnabled,
} from "@/server/services/notification-preferences.service"

const updatePrefsSchema = z.object({
  notifications_enabled: z.boolean(),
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
    const row = await getCustomerNotificationPreferenceRow(profile.id)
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
        { error: "Provide notifications_enabled boolean." },
        { status: 400 }
      )
    }

    const saved = await setCustomerNotificationsEnabled(
      profile.id,
      parsed.data.notifications_enabled
    )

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
