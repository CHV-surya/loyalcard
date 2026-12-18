import { NextResponse } from "next/server"
import { eq, or } from "drizzle-orm"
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
  computeInitials,
  copySetCookieHeaders,
  generateNextMembershipCode,
  normalizePhone,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"
import { isValidBirthdayIso } from "@/lib/validations/auth"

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
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(4, "Password must be at least 4 characters")
    .max(128, "Password is too long"),
  birthday: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format")
    .refine(
      isValidBirthdayIso,
      "Enter a valid date of birth (not in the future)"
    )
    .optional(),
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
    const providedBirthday = parsed.data.birthday
    // Legacy fallback only for API clients that omit birthday (the signup UI requires it)
    const birthday = providedBirthday ?? "1995-01-01"

    if (phoneNormalized.length < 10) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      )
    }

    // Email is no longer required at registration; synthesize a deterministic internal
    // credential email for Better Auth while still preserving real emails when provided.
    const providedEmail = parsed.data.email?.trim().toLowerCase() || ""
    const email = providedEmail || `member.${phoneNormalized}@mobile.manhar.local`

    const db = getDb()

    // 1. Prevent duplicate user accounts by normalized mobile number (and email when provided)
    const existingUsers = await db
      .select({
        id: users.id,
        email: users.email,
        phoneNormalized: users.phoneNormalized,
      })
      .from(users)
      .where(
        or(
          eq(users.email, email),
          eq(users.phoneNormalized, phoneNormalized)
        )
      )
      .limit(2)

    if (existingUsers.some((u) => u.phoneNormalized === phoneNormalized)) {
      return NextResponse.json(
        {
          error:
            "An account with this mobile number already exists. Please sign in instead.",
        },
        { status: 409 }
      )
    }

    if (providedEmail && existingUsers.some((u) => u.email.toLowerCase() === providedEmail)) {
      return NextResponse.json(
        {
          error:
            "An account with this email address already exists. Please sign in instead.",
        },
        { status: 409 }
      )
    }

    // 2. Check existing customer profile by phone/email for membership preservation
    const existingProfiles = await db
      .select()
      .from(customerProfiles)
      .where(
        or(
          eq(customerProfiles.phoneNormalized, phoneNormalized),
          eq(customerProfiles.email, email)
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

    // 3. Create Better Auth user + credential account + DB session cookie.
    // Note: databaseHooks.user.create.before unconditionally enforces role="customer".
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

    // 4. Link existing unlinked customer_profile or create a new profile + loyalty membership
    try {
      const today = new Date().toISOString().slice(0, 10)
      const nextCode = unlinkedProfile
        ? null
        : await generateNextMembershipCode()

      const linkedData = await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            phoneNormalized,
            fullName,
            name: fullName,
            avatarInitials: computeInitials(fullName),
            lastLoginAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(users.id, createdUserId))

        if (unlinkedProfile) {
          const [updatedProfile] = await tx
            .update(customerProfiles)
            .set({
              userId: createdUserId,
              fullName,
              email: providedEmail || unlinkedProfile.email || email,
              phone,
              phoneNormalized,
              ...(providedBirthday ? { birthday: providedBirthday } : {}),
              updatedAt: new Date(),
            })
            .where(eq(customerProfiles.id, unlinkedProfile.id))
            .returning()

          const [existingMembership] = await tx
            .select()
            .from(loyaltyMemberships)
            .where(eq(loyaltyMemberships.customerId, updatedProfile.id))
            .limit(1)

          const membership =
            existingMembership ??
            (
              await tx
                .insert(loyaltyMemberships)
                .values({
                  customerId: updatedProfile.id,
                  membershipCode: await generateNextMembershipCode(),
                  qrPayload: `vastra:member:${await generateNextMembershipCode()}`,
                  stampsPerCard: 8,
                })
                .returning()
            )[0]

          await tx
            .insert(notificationPreferences)
            .values({ customerId: updatedProfile.id })
            .onConflictDoNothing({ target: notificationPreferences.customerId })

          return { profile: updatedProfile, membership }
        }

        const membershipCode = nextCode ?? (await generateNextMembershipCode())
        const [newProfile] = await tx
          .insert(customerProfiles)
          .values({
            userId: createdUserId,
            fullName,
            phone,
            phoneNormalized,
            email,
            birthday,
            registrationDate: today,
            lastVisitDate: today,
            totalVisits: 1,
            status: "active",
          })
          .returning()

        const [newMembership] = await tx
          .insert(loyaltyMemberships)
          .values({
            customerId: newProfile.id,
            membershipCode,
            qrPayload: `vastra:member:${membershipCode}`,
            tier: "silver",
            status: "active",
            currentCycleNumber: 1,
            currentStamps: 0,
            stampsPerCard: 8,
          })
          .returning()

        await tx.insert(notificationPreferences).values({
          customerId: newProfile.id,
        })

        return { profile: newProfile, membership: newMembership }
      })

      const response = NextResponse.json(
        {
          authenticated: true,
          user: {
            id: createdUserId,
            email,
            name: fullName,
            role: "customer" as const,
            avatarInitials: computeInitials(fullName),
          },
          customerProfile: {
            id: linkedData.profile.id,
            fullName: linkedData.profile.fullName,
            phone: linkedData.profile.phone,
            email: linkedData.profile.email,
            birthday: linkedData.profile.birthday,
            address: linkedData.profile.address,
            registrationDate: linkedData.profile.registrationDate,
            membershipCode: linkedData.membership.membershipCode,
            qrPayload: linkedData.membership.qrPayload,
            tier: linkedData.membership.tier,
            currentStamps: linkedData.membership.currentStamps,
            stampsPerCard: linkedData.membership.stampsPerCard,
          },
        },
        { status: 201 }
      )

      copySetCookieHeaders(authResponse, response)
      return response
    } catch (txError) {
      // Roll back the Better Auth user if profile creation failed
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
