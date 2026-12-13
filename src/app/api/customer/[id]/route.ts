import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { getDb } from "@/db"
import { customerProfiles } from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import { isCustomerRole } from "@/lib/rbac"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireApiRoles(
    ["customer", "admin", "staff"],
    request.headers
  )
  if (!guard.ok) return guard.response

  const { id } = await context.params

  // Strict anti-IDOR check: a customer may ONLY access their own customer profile ID.
  if (isCustomerRole(guard.context.user.role)) {
    const ownProfileId = guard.context.customerProfile?.id
    if (!ownProfileId || ownProfileId !== id) {
      return NextResponse.json(
        { error: "Forbidden: you may only access your own customer profile." },
        { status: 403 }
      )
    }
    return NextResponse.json({ customerProfile: guard.context.customerProfile })
  }

  // Store Admin / Staff lookup by UUID
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 })
  }

  const db = getDb()
  const profile = await db.query.customerProfiles.findFirst({
    where: eq(customerProfiles.id, id),
    with: { loyaltyMembership: true },
  })

  if (!profile || profile.isArchived) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 })
  }

  return NextResponse.json({
    customerProfile: {
      id: profile.id,
      fullName: profile.fullName,
      phone: profile.phone,
      email: profile.email,
      birthday: profile.birthday,
      address: profile.address,
      registrationDate: profile.registrationDate,
      status: profile.status,
      totalVisits: profile.totalVisits,
      membershipCode: profile.loyaltyMembership?.membershipCode ?? null,
      tier: profile.loyaltyMembership?.tier ?? "silver",
      currentStamps: profile.loyaltyMembership?.currentStamps ?? 0,
      stampsPerCard: profile.loyaltyMembership?.stampsPerCard ?? 8,
    },
  })
}
