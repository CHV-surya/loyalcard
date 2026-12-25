import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { hashPassword } from "better-auth/crypto"
import { auth } from "@/lib/auth"
import { getDb } from "@/db"
import { accounts, customerProfiles, loyaltyMemberships, users } from "@/db/schema"
import { isCustomerRole } from "@/lib/rbac"
import {
  resolveBusinessByCode,
  resolveLocationForBusiness,
} from "@/lib/business-scope"
import {
  computeInitials,
  copySetCookieHeaders,
  normalizePhone,
  verifyUserCredentialPassword,
} from "@/lib/server-auth-helpers"
import { checkApiRateLimit, getClientIp } from "@/lib/api-rate-limit"

const customerLoginBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(4, "Enter your registered mobile number or email"),
  password: z.string().min(1, "Password is required"),
  businessCode: z.enum(["MANHAR", "ATTACH"]).optional(),
  locationCode: z.string().trim().max(64).optional(),
})

export async function POST(request: Request) {
  const rate = await checkApiRateLimit({
    key: `customer-login:${getClientIp(request)}`,
    limit: 25,
    windowMs: 60_000,
  })
  if (!rate.ok) return rate.response

  try {
    const body = await request.json().catch(() => null)
    const parsed = customerLoginBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please enter your email or mobile number and password.",
        },
        { status: 400 }
      )
    }

    const identifier = parsed.data.identifier
    const password = parsed.data.password
    const isEmail = identifier.includes("@")
    const resolvedBiz = await resolveBusinessByCode(
      parsed.data.businessCode ?? "MANHAR"
    )
    const targetBusiness = resolvedBiz.business

    // ATTACH requires an explicit, valid location selection (Vizag or Bobbili)
    let selectedLocation = null
    if (targetBusiness.code === "ATTACH") {
      selectedLocation = await resolveLocationForBusiness(
        targetBusiness.id,
        parsed.data.locationCode
      )
      if (!selectedLocation) {
        return NextResponse.json(
          {
            error: "Please select your ATTACH location (Vizag or Bobbili).",
          },
          { status: 400 }
        )
      }
    }

    const db = getDb()

    let dbUser:
      | {
          id: string
          businessId: string
          email: string
          name: string
          fullName: string
          role: "admin" | "manager" | "staff" | "customer"
          avatarInitials: string
          isActive: boolean
          deletedAt: Date | null
        }
      | undefined

    if (isEmail) {
      const [found] = await db
        .select({
          id: users.id,
          businessId: users.businessId,
          email: users.email,
          name: users.name,
          fullName: users.fullName,
          role: users.role,
          avatarInitials: users.avatarInitials,
          isActive: users.isActive,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(
          and(
            eq(users.businessId, targetBusiness.id),
            eq(users.email, identifier.toLowerCase())
          )
        )
        .limit(1)
      dbUser = found
    } else {
      const normalized = normalizePhone(identifier)
      const [foundByUserPhone] = await db
        .select({
          id: users.id,
          businessId: users.businessId,
          email: users.email,
          name: users.name,
          fullName: users.fullName,
          role: users.role,
          avatarInitials: users.avatarInitials,
          isActive: users.isActive,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(
          and(
            eq(users.businessId, targetBusiness.id),
            eq(users.phoneNormalized, normalized)
          )
        )
        .limit(1)

      if (foundByUserPhone) {
        dbUser = foundByUserPhone
      } else {
        const [profileByPhone] = await db
          .select({ userId: customerProfiles.userId })
          .from(customerProfiles)
          .where(
            and(
              eq(customerProfiles.businessId, targetBusiness.id),
              eq(customerProfiles.phoneNormalized, normalized)
            )
          )
          .limit(1)

        if (profileByPhone?.userId) {
          const [linkedUser] = await db
            .select({
              id: users.id,
              businessId: users.businessId,
              email: users.email,
              name: users.name,
              fullName: users.fullName,
              role: users.role,
              avatarInitials: users.avatarInitials,
              isActive: users.isActive,
              deletedAt: users.deletedAt,
            })
            .from(users)
            .where(
              and(
                eq(users.id, profileByPhone.userId),
                eq(users.businessId, targetBusiness.id)
              )
            )
            .limit(1)
          dbUser = linkedUser
        }
      }
    }

    if (!dbUser || dbUser.deletedAt || dbUser.businessId !== targetBusiness.id) {
      if (!isEmail) {
        const normalized = normalizePhone(identifier)
        const [preApproved] = await db
          .select()
          .from(customerProfiles)
          .where(
            and(
              eq(customerProfiles.businessId, targetBusiness.id),
              eq(customerProfiles.phoneNormalized, normalized),
              eq(customerProfiles.isArchived, false)
            )
          )
          .limit(1)

        if (
          preApproved &&
          preApproved.userId === null &&
          preApproved.approvalStatus === "APPROVED"
        ) {
          // For ATTACH, enforce registered branch before provisioning credentials
          if (
            targetBusiness.code === "ATTACH" &&
            selectedLocation &&
            preApproved.locationId &&
            preApproved.locationId !== selectedLocation.id
          ) {
            const registeredLoc = resolvedBiz.locations.find(
              (l) => l.id === preApproved.locationId
            )
            const registeredLocName =
              registeredLoc?.shortName ||
              registeredLoc?.name ||
              "another location"
            return NextResponse.json(
              {
                error: `This ATTACH account is registered under ${registeredLocName}. Please select ${registeredLocName} to sign in.`,
              },
              { status: 403 }
            )
          }

          // Auto-provision credentials with default password `1111` for any legacy
          // unlinked Admin-approved profile so the customer signs in immediately.
          if (password === "1111") {
            const cleanEmail =
              preApproved.email?.trim().toLowerCase() ||
              (targetBusiness.code === "ATTACH"
                ? `member.${normalized}@mobile.attach.local`
                : `member.${normalized}@mobile.manhar.local`)
            const passwordHash = await hashPassword("1111")
            const now = new Date()

            const provisionedUser = await db.transaction(async (tx) => {
              const [newUser] = await tx
                .insert(users)
                .values({
                  businessId: targetBusiness.id,
                  name: preApproved.fullName,
                  fullName: preApproved.fullName,
                  email: cleanEmail,
                  emailVerified: true,
                  role: "customer",
                  accountType: "customer",
                  phoneNormalized: normalized,
                  avatarInitials: computeInitials(preApproved.fullName),
                  isActive: true,
                  createdAt: now,
                  updatedAt: now,
                })
                .returning({
                  id: users.id,
                  businessId: users.businessId,
                  email: users.email,
                  name: users.name,
                  fullName: users.fullName,
                  role: users.role,
                  avatarInitials: users.avatarInitials,
                  isActive: users.isActive,
                  deletedAt: users.deletedAt,
                })

              await tx.insert(accounts).values({
                userId: newUser.id,
                accountId: newUser.id,
                providerId: "credential",
                password: passwordHash,
                createdAt: now,
                updatedAt: now,
              })

              await tx
                .update(customerProfiles)
                .set({ userId: newUser.id, updatedAt: now })
                .where(eq(customerProfiles.id, preApproved.id))

              return newUser
            })

            dbUser = provisionedUser
          } else {
            return NextResponse.json(
              { error: "Invalid email/mobile number or password." },
              { status: 401 }
            )
          }
        }
      }
      if (!dbUser || dbUser.deletedAt || dbUser.businessId !== targetBusiness.id) {
        return NextResponse.json(
          { error: "Invalid email/mobile number or password." },
          { status: 401 }
        )
      }
    }

    if (!dbUser.isActive) {
      return NextResponse.json(
        {
          error: `Your account is no longer active. Please contact ${targetBusiness.displayName} for assistance.`,
        },
        { status: 403 }
      )
    }

    if (!isCustomerRole(dbUser.role)) {
      const passwordMatches = await verifyUserCredentialPassword(
        dbUser.id,
        password
      )
      if (!passwordMatches) {
        return NextResponse.json(
          { error: "Invalid email/mobile number or password." },
          { status: 401 }
        )
      }
      return NextResponse.json(
        {
          error:
            "Store Admin & Staff accounts must sign in through the Store Admin Portal.",
        },
        { status: 403 }
      )
    }

    const existingCustomerProfile = await db.query.customerProfiles.findFirst({
      where: and(
        eq(customerProfiles.userId, dbUser.id),
        eq(customerProfiles.businessId, targetBusiness.id)
      ),
      with: { location: true },
    })

    if (!existingCustomerProfile || existingCustomerProfile.isArchived) {
      return NextResponse.json(
        {
          error: `Your account is no longer active. Please contact ${targetBusiness.displayName} for assistance.`,
        },
        { status: 403 }
      )
    }

    // Strict location check for ATTACH: verify password first to avoid leaking account location
    if (
      targetBusiness.code === "ATTACH" &&
      selectedLocation &&
      existingCustomerProfile.locationId !== selectedLocation.id
    ) {
      const passwordMatches = await verifyUserCredentialPassword(
        dbUser.id,
        password
      )
      if (!passwordMatches) {
        return NextResponse.json(
          { error: "Invalid email/mobile number or password." },
          { status: 401 }
        )
      }
      const registeredLocName =
        existingCustomerProfile.location?.shortName ||
        existingCustomerProfile.location?.name ||
        "another location"
      return NextResponse.json(
        {
          error: `This ATTACH account is registered under ${registeredLocName}. Please select ${registeredLocName} to sign in.`,
        },
        { status: 403 }
      )
    }

    const authResponse = await auth.api.signInEmail({
      body: { email: dbUser.email, password },
      headers: request.headers,
      asResponse: true,
    })

    if (!authResponse.ok) {
      const errData = (await authResponse.json().catch(() => null)) as {
        message?: string
      } | null
      const status = authResponse.status === 429 ? 429 : 401
      return NextResponse.json(
        {
          error:
            status === 429
              ? "Too many sign-in attempts. Please wait a minute and try again."
              : errData?.message || "Invalid email/mobile number or password.",
        },
        { status }
      )
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, dbUser.id))

    const profile = await db.query.customerProfiles.findFirst({
      where: and(
        eq(customerProfiles.userId, dbUser.id),
        eq(customerProfiles.businessId, targetBusiness.id)
      ),
      with: { loyaltyMembership: true, location: true },
    })

    const membership =
      profile?.loyaltyMembership ??
      (profile
        ? (
            await db
              .select()
              .from(loyaltyMemberships)
              .where(eq(loyaltyMemberships.customerId, profile.id))
              .limit(1)
          )[0]
        : null)

    const response = NextResponse.json({
      authenticated: true,
      business: targetBusiness,
      locations: resolvedBiz.locations,
      user: {
        id: dbUser.id,
        businessId: targetBusiness.id,
        email: dbUser.email,
        name: dbUser.fullName || dbUser.name,
        role: dbUser.role,
        avatarInitials: dbUser.avatarInitials || "VS",
      },
      customerProfile: profile
        ? {
            id: profile.id,
            businessId: targetBusiness.id,
            locationId: profile.locationId ?? null,
            locationCode: profile.location?.code ?? null,
            locationName: profile.location?.name ?? null,
            locationShortName: profile.location?.shortName ?? null,
            fullName: profile.fullName,
            phone: profile.phone,
            email: profile.email,
            birthday: profile.birthday,
            address: profile.address,
            registrationDate: profile.registrationDate,
            registrationRequestedAt:
              profile.registrationRequestedAt.toISOString(),
            approvalStatus: profile.approvalStatus,
            approvedAt: profile.approvedAt
              ? profile.approvedAt.toISOString()
              : null,
            rejectedAt: profile.rejectedAt
              ? profile.rejectedAt.toISOString()
              : null,
            rejectionReason: profile.rejectionReason ?? null,
            membershipActivated: Boolean(
              membership && membership.status === "active"
            ),
            membershipCode: membership?.membershipCode ?? null,
            qrPayload: membership?.qrPayload ?? null,
            tier: membership?.tier ?? null,
            currentStamps: membership?.currentStamps ?? 0,
            stampsPerCard: membership?.stampsPerCard ?? 8,
          }
        : null,
    })

    copySetCookieHeaders(authResponse, response)
    return response
  } catch (error) {
    console.error("[POST /api/auth/customer/login] Failed:", error)
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    )
  }
}
