import { NextResponse } from "next/server"
import { and, eq, or } from "drizzle-orm"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  users,
} from "@/db/schema"
import {
  resolveBusinessByCode,
  resolveLocationForBusiness,
} from "@/lib/business-scope"
import {
  computeInitials,
  copySetCookieHeaders,
  generateNextMembershipCode,
  normalizePhone,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"
import { toStoreCalendarDateIso } from "@/lib/badge-expiry"
import { DEFAULT_STORE_TIMEZONE } from "@/lib/manhar-benefits"
import { birthdayIsoSchema } from "@/lib/validations/auth"

const customerSignupBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Please enter your full name")
    .max(120, "Name is too long"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid 10-digit mobile number")
    .regex(/^\+?[0-9\s-]{10,15}$/, "Enter a valid mobile number"),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password is too long"),
  birthday: birthdayIsoSchema,
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
  locationCode: z.string().trim().max(64).optional(),
})

export async function POST(request: Request) {
  const rate = await checkApiRateLimit({
    key: `customer-signup:${getClientIp(request)}`,
    limit: 15,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = customerSignupBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please check your registration details.",
        },
        { status: 400 }
      )
    }

    const fullName = parsed.data.fullName
    const phone = parsed.data.phone
    const phoneNormalized = normalizePhone(phone)
    const password = parsed.data.password
    const birthday = parsed.data.birthday

    if (phoneNormalized.length < 10) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      )
    }

    const resolvedBiz = await resolveBusinessByCode(
      parsed.data.businessCode ?? "MANHAR"
    )
    const targetBusiness = resolvedBiz.business

    let selectedLocation = null
    if (targetBusiness.code === "ATTACH") {
      selectedLocation = await resolveLocationForBusiness(
        targetBusiness.id,
        parsed.data.locationCode
      )
      if (!selectedLocation) {
        return NextResponse.json(
          {
            error:
              "Please select your ATTACH location (Vizag or Bobbili) to register.",
          },
          { status: 400 }
        )
      }
    }

    // Deterministic internal credential email scoped per business so the same mobile
    // number can register independently in MANHAR and ATTACH.
    const email =
      targetBusiness.code === "ATTACH"
        ? `member.${phoneNormalized}@mobile.attach.local`
        : `member.${phoneNormalized}@mobile.manhar.local`

    const db = getDb()

    // 1. Prevent duplicate user accounts within the SAME business
    const existingUsers = await db
      .select({
        id: users.id,
        email: users.email,
        phoneNormalized: users.phoneNormalized,
      })
      .from(users)
      .where(
        and(
          eq(users.businessId, targetBusiness.id),
          or(
            eq(users.email, email),
            eq(users.phoneNormalized, phoneNormalized)
          )
        )
      )
      .limit(2)

    if (existingUsers.length > 0) {
      return NextResponse.json(
        {
          error: `An account with this mobile number already exists in ${targetBusiness.displayName}. Please sign in instead.`,
        },
        { status: 409 }
      )
    }

    // 2. Check existing customer profile within the SAME business
    const existingProfiles = await db
      .select()
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.businessId, targetBusiness.id),
          or(
            eq(customerProfiles.phoneNormalized, phoneNormalized),
            eq(customerProfiles.email, email)
          )
        )
      )
      .limit(2)

    const linkedConflict = existingProfiles.find((p) => p.userId !== null)
    if (linkedConflict) {
      return NextResponse.json(
        {
          error:
            "This membership is already linked to a registered account. Please sign in.",
        },
        { status: 409 }
      )
    }

    const unlinkedProfile = existingProfiles.find((p) => p.userId === null)

    // Preserve pre-registered ATTACH home location if Admin/Manager created this customer
    if (
      unlinkedProfile &&
      targetBusiness.code === "ATTACH" &&
      unlinkedProfile.locationId &&
      selectedLocation &&
      unlinkedProfile.locationId !== selectedLocation.id
    ) {
      const homeLoc = resolvedBiz.locations.find(
        (loc) => loc.id === unlinkedProfile.locationId
      )
      const homeLocName = homeLoc?.shortName || homeLoc?.name || "your registered branch"
      return NextResponse.json(
        {
          error: `Your ATTACH membership is registered under ${homeLocName}. Please select ${homeLocName} to activate your account.`,
        },
        { status: 403 }
      )
    }

    // 3. Create Better Auth user + credential account + DB session cookie.
    const authResponse = await auth.api.signUpEmail({
      body: {
        name: fullName,
        email,
        password,
      },
      headers: request.headers,
      asResponse: true,
    })

    if (!authResponse.ok) {
      const errData = (await authResponse.json().catch(() => null)) as {
        message?: string
      } | null
      const status =
        authResponse.status === 429
          ? 429
          : authResponse.status === 422 || authResponse.status === 409
            ? 409
            : 400
      return NextResponse.json(
        {
          error:
            status === 429
              ? "Too many registration attempts. Please wait a minute and try again."
              : errData?.message || "Unable to complete registration.",
        },
        { status }
      )
    }

    const authPayload = (await authResponse.json().catch(() => null)) as {
      user?: { id: string; email: string; name: string }
    } | null

    const createdUserId = authPayload?.user?.id
    if (!createdUserId) {
      return NextResponse.json(
        { error: "Unable to initialize customer account." },
        { status: 500 }
      )
    }

    // 4. Bind user & customer profile to businessId (+ locationId for ATTACH)
    try {
      const now = new Date()
      const today = toStoreCalendarDateIso(now, DEFAULT_STORE_TIMEZONE)

      const linkedData = await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            businessId: targetBusiness.id,
            phoneNormalized,
            fullName,
            name: fullName,
            avatarInitials: computeInitials(fullName),
            lastLoginAt: now,
            updatedAt: now,
          })
          .where(eq(users.id, createdUserId))

        if (unlinkedProfile) {
          const [updatedProfile] = await tx
            .update(customerProfiles)
            .set({
              userId: createdUserId,
              businessId: targetBusiness.id,
              locationId: unlinkedProfile.locationId ?? selectedLocation?.id ?? null,
              fullName: unlinkedProfile.fullName || fullName,
              email: unlinkedProfile.email || email,
              phone,
              phoneNormalized,
              birthday: unlinkedProfile.birthday || birthday,
              updatedAt: now,
            })
            .where(eq(customerProfiles.id, unlinkedProfile.id))
            .returning()

          let membership: typeof loyaltyMemberships.$inferSelect | null = null
          if (updatedProfile.approvalStatus === "APPROVED") {
            const [existingMembership] = await tx
              .select()
              .from(loyaltyMemberships)
              .where(eq(loyaltyMemberships.customerId, updatedProfile.id))
              .limit(1)

            if (existingMembership) {
              membership = existingMembership
            } else {
              const generatedCode = await generateNextMembershipCode()
              membership = (
                await tx
                  .insert(loyaltyMemberships)
                  .values({
                    businessId: targetBusiness.id,
                    locationId: updatedProfile.locationId,
                    customerId: updatedProfile.id,
                    membershipCode: generatedCode,
                    qrPayload: `vastra:member:${generatedCode}`,
                    stampsPerCard: 8,
                  })
                  .returning()
              )[0]
            }
          }

          await tx
            .insert(notificationPreferences)
            .values({ customerId: updatedProfile.id })
            .onConflictDoNothing({ target: notificationPreferences.customerId })

          return { profile: updatedProfile, membership }
        }

        const [newProfile] = await tx
          .insert(customerProfiles)
          .values({
            businessId: targetBusiness.id,
            locationId: selectedLocation?.id ?? null,
            userId: createdUserId,
            fullName,
            phone,
            phoneNormalized,
            email,
            birthday,
            registrationDate: today,
            registrationRequestedAt: now,
            approvalStatus: "PENDING_APPROVAL",
            lastVisitDate: null,
            totalVisits: 0,
            status: "inactive",
          })
          .returning()

        await tx
          .insert(notificationPreferences)
          .values({
            customerId: newProfile.id,
          })
          .onConflictDoNothing({ target: notificationPreferences.customerId })

        return { profile: newProfile, membership: null }
      })

      const response = NextResponse.json(
        {
          authenticated: true,
          business: targetBusiness,
          locations: resolvedBiz.locations,
          user: {
            id: createdUserId,
            businessId: targetBusiness.id,
            email,
            name: fullName,
            role: "customer" as const,
            avatarInitials: computeInitials(fullName),
          },
          customerProfile: {
            id: linkedData.profile.id,
            businessId: targetBusiness.id,
            locationId: selectedLocation?.id ?? null,
            locationCode: selectedLocation?.code ?? null,
            locationName: selectedLocation?.name ?? null,
            locationShortName: selectedLocation?.shortName ?? null,
            fullName: linkedData.profile.fullName,
            phone: linkedData.profile.phone,
            email: linkedData.profile.email,
            birthday: linkedData.profile.birthday,
            address: linkedData.profile.address,
            registrationDate: linkedData.profile.registrationDate,
            registrationRequestedAt:
              linkedData.profile.registrationRequestedAt.toISOString(),
            approvalStatus: linkedData.profile.approvalStatus,
            approvedAt: linkedData.profile.approvedAt
              ? linkedData.profile.approvedAt.toISOString()
              : null,
            rejectedAt: linkedData.profile.rejectedAt
              ? linkedData.profile.rejectedAt.toISOString()
              : null,
            rejectionReason: linkedData.profile.rejectionReason ?? null,
            membershipActivated: Boolean(
              linkedData.membership && linkedData.membership.status === "active"
            ),
            membershipCode: linkedData.membership?.membershipCode ?? null,
            qrPayload: linkedData.membership?.qrPayload ?? null,
            tier: linkedData.membership?.tier ?? null,
            currentStamps: linkedData.membership?.currentStamps ?? 0,
            stampsPerCard: linkedData.membership?.stampsPerCard ?? 8,
          },
        },
        { status: 201 }
      )

      copySetCookieHeaders(authResponse, response)
      return response
    } catch (txError) {
      await db.delete(users).where(eq(users.id, createdUserId)).catch(() => {})
      throw txError
    }
  } catch (error) {
    console.error("[POST /api/auth/customer/signup] Failed:", error)
    return NextResponse.json(
      { error: "Unable to create your membership account. Please try again." },
      { status: 500 }
    )
  }
}
