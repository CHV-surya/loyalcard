import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
} from "@/db/schema"

export type CustomerProfileRow = typeof customerProfiles.$inferSelect
export type LoyaltyMembershipRow = typeof loyaltyMemberships.$inferSelect

export interface CreateCustomerWithMembershipParams {
  fullName: string
  phone: string
  phoneNormalized: string
  email: string
  birthday: string
  gender?: "female" | "male" | "non_binary" | "prefer_not_to_say" | null
  address?: string | null
  registrationDate: string
  membershipCode: string
  stampsPerCard?: number
}

export const customersRepository = {
  async listActive() {
    const db = getDb()
    return db.query.customerProfiles.findMany({
      where: and(
        eq(customerProfiles.isArchived, false),
        eq(customerProfiles.approvalStatus, "APPROVED")
      ),
      with: {
        loyaltyMembership: true,
        notificationPreferences: true,
      },
      orderBy: [desc(customerProfiles.createdAt)],
    })
  },

  async findById(customerId: string) {
    const db = getDb()
    return db.query.customerProfiles.findFirst({
      where: eq(customerProfiles.id, customerId),
      with: {
        loyaltyMembership: true,
        notificationPreferences: true,
      },
    })
  },

  async findByMembershipCode(membershipCode: string) {
    const db = getDb()
    return db.query.loyaltyMemberships.findFirst({
      where: eq(loyaltyMemberships.membershipCode, membershipCode.toUpperCase()),
      with: {
        customer: {
          with: {
            notificationPreferences: true,
          },
        },
      },
    })
  },

  async createWithMembership(params: CreateCustomerWithMembershipParams) {
    const db = getDb()
    return db.transaction(async (tx) => {
      const [customer] = await tx
        .insert(customerProfiles)
        .values({
          fullName: params.fullName,
          phone: params.phone,
          phoneNormalized: params.phoneNormalized,
          email: params.email.toLowerCase(),
          birthday: params.birthday,
          gender: params.gender ?? null,
          address: params.address ?? null,
          registrationDate: params.registrationDate,
          lastVisitDate: params.registrationDate,
          totalVisits: 1,
        })
        .returning()

      const code = params.membershipCode.toUpperCase()
      const [membership] = await tx
        .insert(loyaltyMemberships)
        .values({
          customerId: customer.id,
          membershipCode: code,
          qrPayload: `vastra:member:${code}`,
          stampsPerCard: params.stampsPerCard ?? 8,
        })
        .returning()

      const [preferences] = await tx
        .insert(notificationPreferences)
        .values({
          customerId: customer.id,
        })
        .returning()

      return { customer, membership, preferences }
    })
  },

  async updateProfile(
    customerId: string,
    updates: Partial<
      Pick<
        typeof customerProfiles.$inferInsert,
        "fullName" | "phone" | "phoneNormalized" | "email" | "birthday" | "gender" | "address" | "status"
      >
    >
  ): Promise<CustomerProfileRow | null> {
    const db = getDb()
    const [updated] = await db
      .update(customerProfiles)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(customerProfiles.id, customerId))
      .returning()
    return updated ?? null
  },

  /**
   * Soft-archives a customer record rather than hard-deleting,
   * preserving immutable historical stamp and redemption audit trails.
   */
  async archive(customerId: string): Promise<CustomerProfileRow | null> {
    const db = getDb()
    const [archived] = await db
      .update(customerProfiles)
      .set({
        isArchived: true,
        archivedAt: new Date(),
        status: "inactive",
        updatedAt: new Date(),
      })
      .where(eq(customerProfiles.id, customerId))
      .returning()
    return archived ?? null
  },
}
