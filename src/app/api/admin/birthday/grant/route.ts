import { NextResponse } from "next/server"
import { z } from "zod"
import { requireApiRoles } from "@/lib/server-auth"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { mapBirthdayGrantToDto } from "@/server/mappers"
import { campaignsService } from "@/server/services/campaigns.service"

const grantBirthdaySchema = z.object({
  customerId: z.string().uuid("Valid customer ID is required"),
  birthdayYear: z
    .number()
    .int()
    .min(2024)
    .max(2100)
    .default(new Date().getUTCFullYear()),
})

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `birthday-grant:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = grantBirthdaySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            parsed.error.issues[0]?.message ?? "Invalid birthday grant payload.",
        },
        { status: 400 }
      )
    }

    const result = await campaignsService.grantBirthdayRewardAtomic({
      businessId: guard.context.business.id,
      customerId: parsed.data.customerId,
      birthdayYear: parsed.data.birthdayYear,
      staffUserId: guard.context.user.id,
      staffName: guard.context.user.name,
      staffRole: "admin",
    })

    return NextResponse.json(
      {
        ok: true,
        grant: mapBirthdayGrantToDto({
          grant: result.grant,
          customerName: result.customer.fullName,
          membershipCode: result.membership.membershipCode,
        }),
        bonusStampAwarded: result.bonusStampAwarded,
        skippedNotificationByPref: result.skippedNotificationByPref,
      },
      { status: 201 }
    )
  } catch (error) {
    const msg = error instanceof Error ? error.message : ""
    if (msg.startsWith("DUPLICATE_BIRTHDAY_GRANT:")) {
      const date = msg.split(":")[1] ?? "earlier this year"
      return NextResponse.json(
        {
          ok: false,
          error: `Birthday reward was already granted for this patron in that birthday year (${date}). Duplicate birthday grants are blocked.`,
        },
        { status: 409 }
      )
    }
    if (msg === "CUSTOMER_NOT_FOUND" || msg === "MEMBERSHIP_NOT_FOUND") {
      return NextResponse.json(
        { ok: false, error: "Customer record not found." },
        { status: 404 }
      )
    }
    console.error("[POST /api/admin/birthday/grant] Failed:", error)
    return NextResponse.json(
      { ok: false, error: "Unable to grant birthday reward." },
      { status: 500 }
    )
  }
}
