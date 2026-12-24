import { NextResponse } from "next/server"
import { z } from "zod"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_VIZAG_LOCATION_ID,
  type AdminWorkspaceScope,
} from "@/constants/businesses"
import { requireApiRoles } from "@/lib/server-auth"
import { resolveBusinessByCode } from "@/lib/business-scope"
import {
  ADMIN_BUSINESS_COOKIE_NAME,
  getAdminBusinessCookieOptions,
} from "@/lib/admin-business-cookie"

const switchContextSchema = z.object({
  scope: z
    .enum(["OVERALL", "MANHAR", "ATTACH_VIZAG", "ATTACH_BOBBILI"])
    .optional(),
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
})

/**
 * Authoritative Super Admin scope switcher endpoint.
 * Strictly requires `admin` (Super Admin) role — Location Managers, Staff, and
 * Customers are rejected with HTTP 403.
 */
export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = switchContextSchema.safeParse(body)
    if (!parsed.success || (!parsed.data.scope && !parsed.data.businessCode)) {
      return NextResponse.json(
        {
          error:
            "Invalid scope selection. Choose OVERALL, MANHAR, ATTACH_VIZAG, or ATTACH_BOBBILI.",
        },
        { status: 400 }
      )
    }

    const scope: AdminWorkspaceScope =
      parsed.data.scope ??
      (parsed.data.businessCode === "ATTACH" ? "ATTACH_VIZAG" : "MANHAR")

    if (!guard.context.allowedScopes.includes(scope)) {
      return NextResponse.json(
        { error: "You are not authorized to access this operational area." },
        { status: 403 }
      )
    }

    const targetBizCode =
      scope === "ATTACH_VIZAG" || scope === "ATTACH_BOBBILI"
        ? "ATTACH"
        : "MANHAR"
    const resolved = await resolveBusinessByCode(targetBizCode)
    const selectedLocation =
      scope === "ATTACH_VIZAG"
        ? (resolved.locations.find((l) => l.id === ATTACH_VIZAG_LOCATION_ID) ??
            null)
        : scope === "ATTACH_BOBBILI"
          ? (resolved.locations.find(
              (l) => l.id === ATTACH_BOBBILI_LOCATION_ID
            ) ?? null)
          : null

    const response = NextResponse.json({
      ok: true,
      activeScope: scope,
      isOverallOverview: scope === "OVERALL",
      business: resolved.business,
      locations: resolved.locations,
      selectedLocation,
      canSwitchBusiness: true,
      allowedBusinesses: guard.context.allowedBusinesses,
      allowedScopes: guard.context.allowedScopes,
    })

    response.cookies.set(
      ADMIN_BUSINESS_COOKIE_NAME,
      scope,
      getAdminBusinessCookieOptions()
    )

    return response
  } catch (error) {
    console.error("[POST /api/admin/business-context] Failed:", error)
    return NextResponse.json(
      { error: "Unable to switch workspace scope right now." },
      { status: 500 }
    )
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true })
  response.cookies.delete(ADMIN_BUSINESS_COOKIE_NAME)
  return response
}
