import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  birthdayRewardGrants,
  campaigns,
  customerNotifications,
} from "@/db/schema"

export const campaignsRepository = {
  async listCampaigns() {
    const db = getDb()
    return db.query.campaigns.findMany({
      with: {
        audiences: true,
      },
      orderBy: [desc(campaigns.createdAt)],
    })
  },

  async listCustomerNotifications(customerId: string, limit = 50) {
    const db = getDb()
    return db
      .select()
      .from(customerNotifications)
      .where(eq(customerNotifications.customerId, customerId))
      .orderBy(desc(customerNotifications.createdAt))
      .limit(limit)
  },

  async findBirthdayGrant(customerId: string, birthdayYear: number) {
    const db = getDb()
    const [grant] = await db
      .select()
      .from(birthdayRewardGrants)
      .where(
        and(
          eq(birthdayRewardGrants.customerId, customerId),
          eq(birthdayRewardGrants.birthdayYear, birthdayYear)
        )
      )
      .limit(1)
    return grant ?? null
  },
}
