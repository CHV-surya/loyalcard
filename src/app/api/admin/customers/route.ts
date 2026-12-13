import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
  storeSettings,
} from "@/db/schema"
import { requireApiRoles } from "@/lib/server-auth"
import {
  generateNextMembershipCode,
  normalizePhone,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit } from "@/lib/api-rate-limit"
import { mapCustomerToDto, uiGenderToDb } from "@/server/mappers"

const createCustomerBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid mobile number")
    .regex(/^\+?[0-9\s\-()]{10,20}$/, "Enter a valid phone number format"),
  email: z.string().trim().email("Enter a valid email address"),
  birthday: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Birthday must be YYYY-MM-DD"),
  gender: z
    .enum(["Female", "Male", "Non-binary", "Prefer not to say", ""])
    .optional(),
  address: z.string().trim().max(300).optional(),
  registrationDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

export async function GET(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  try {
    const url = new URL(request.url)
    const search = (url.searchParams.get("search") || "").trim().toLowerCase()
    const statusFilter = (url.searchParams.get("status") || "").trim().toLowerCase()

    const db = getDb()
    const [profiles, allStamps, allVouchers, allRedemptions] = await Promise.all([
      db.query.customerProfiles.findMany({
        where: eq(customerProfiles.isArchived, false),
        with: { loyaltyMembership: true },
        orderBy: [desc(customerProfiles.createdAt)],
      }),
      db.select().from(stampTransactions).orderBy(desc(stampTransactions.issuedAt)),
      db.select().from(rewardVouchers),
      db
        .select()
        .from(rewardRedemptions)
        .orderBy(desc(rewardRedemptions.redeemedAt)),
    ])

    const stampsByCust = new Map<string, (typeof allStamps)[number][]>()
    for (const s of allStamps) {
      const list = stampsByCust.get(s.customerId) ?? []
      list.push(s)
      stampsByCust.set(s.customerId, list)
    }

    const vouchersByCust = new Map<string, (typeof allVouchers)[number][]>()
    for (const v of allVouchers) {
      const list = vouchersByCust.get(v.customerId) ?? []
      list.push(v)
      vouchersByCust.set(v.customerId, list)
    }

    const redemptionsByCust = new Map<string, (typeof allRedemptions)[number][]>()
    for (const r of allRedemptions) {
      const list = redemptionsByCust.get(r.customerId) ?? []
      list.push(r)
      redemptionsByCust.set(r.customerId, list)
    }

    let customers = profiles.map((profile) =>
      mapCustomerToDto({
        profile,
        membership: profile.loyaltyMembership,
        stamps: stampsByCust.get(profile.id) ?? [],
        vouchers: vouchersByCust.get(profile.id) ?? [],
        redemptions: redemptionsByCust.get(profile.id) ?? [],
      })
    )

    if (search) {
      customers = customers.filter(
        (c) =>
          c.fullName.toLowerCase().includes(search) ||
          c.customerId.toLowerCase().includes(search) ||
          c.phone.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search)
      )
    }

    if (statusFilter && statusFilter !== "all") {
      customers = customers.filter((c) => c.status === statusFilter)
    }

    return NextResponse.json({ customers })
  } catch (error) {
    console.error("[GET /api/admin/customers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to load customers from database." },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const guard = await requireApiRoles(["admin", "staff"], request.headers)
  if (!guard.ok) return guard.response

  const rate = await checkApiRateLimit({
    key: `create-customer:${guard.context.user.id}`,
    limit: 40,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = createCustomerBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid customer registration payload.",
        },
        { status: 400 }
      )
    }

    const input = parsed.data
    const phoneNormalized = normalizePhone(input.phone)
    if (phoneNormalized.length < 10) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit mobile number.", field: "phone" },
        { status: 400 }
      )
    }

    const db = getDb()
    const [existingPhone] = await db
      .select({
        id: customerProfiles.id,
        fullName: customerProfiles.fullName,
      })
      .from(customerProfiles)
      .where(eq(customerProfiles.phoneNormalized, phoneNormalized))
      .limit(1)

    if (existingPhone) {
      return NextResponse.json(
        {
          field: "phone",
          error: `A customer with this phone number already exists (${existingPhone.fullName}).`,
        },
        { status: 409 }
      )
    }

    const [settings] = await db
      .select({ stampsPerCard: storeSettings.stampsPerCard })
      .from(storeSettings)
      .where(eq(storeSettings.storeKey, "vastra_flagship"))
      .limit(1)

    const membershipCode = await generateNextMembershipCode()
    const todayIso = input.registrationDate ?? new Date().toISOString().slice(0, 10)
    const stampsPerCard = settings?.stampsPerCard ?? 8

    const created = await db.transaction(async (tx) => {
      const [profile] = await tx
        .insert(customerProfiles)
        .values({
          fullName: input.fullName,
          phone: input.phone,
          phoneNormalized,
          email: input.email.toLowerCase(),
          birthday: input.birthday,
          gender: uiGenderToDb(input.gender),
          address: input.address || null,
          registrationDate: todayIso,
          lastVisitDate: todayIso,
          totalVisits: 1,
          status: "active",
        })
        .returning()

      const [membership] = await tx
        .insert(loyaltyMemberships)
        .values({
          customerId: profile.id,
          membershipCode,
          qrPayload: `vastra:member:${membershipCode}`,
          tier: "silver",
          status: "active",
          currentCycleNumber: 1,
          currentStamps: 0,
          stampsPerCard,
        })
        .returning()

      await tx.insert(notificationPreferences).values({
        customerId: profile.id,
      })

      return { profile, membership }
    })

    return NextResponse.json(
      {
        customer: mapCustomerToDto({
          profile: created.profile,
          membership: created.membership,
          stamps: [],
          vouchers: [],
          redemptions: [],
        }),
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[POST /api/admin/customers] Failed:", error)
    return NextResponse.json(
      { error: "Unable to register customer in database." },
      { status: 500 }
    )
  }
}
