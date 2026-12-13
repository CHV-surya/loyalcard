import { and, desc, eq } from "drizzle-orm"
import { getDb } from "@/db"
import {
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  stampTransactions,
} from "@/db/schema"

export const loyaltyRepository = {
  async listRewardDefinitions(onlyActive = false) {
    const db = getDb()
    return db
      .select()
      .from(rewardDefinitions)
      .where(onlyActive ? eq(rewardDefinitions.status, "active") : undefined)
      .orderBy(desc(rewardDefinitions.createdAt))
  },

  async listRecentStampTransactions(limit = 50) {
    const db = getDb()
    return db
      .select()
      .from(stampTransactions)
      .orderBy(desc(stampTransactions.issuedAt))
      .limit(limit)
  },

  async listCustomerVouchers(customerId: string) {
    const db = getDb()
    return db
      .select()
      .from(rewardVouchers)
      .where(eq(rewardVouchers.customerId, customerId))
      .orderBy(desc(rewardVouchers.createdAt))
  },

  async findVoucherByCode(voucherCode: string) {
    const db = getDb()
    return db.query.rewardVouchers.findFirst({
      where: eq(rewardVouchers.voucherCode, voucherCode.trim().toUpperCase()),
      with: {
        customer: true,
        membership: true,
        reward: true,
        redemption: true,
      },
    })
  },

  async findCustomerVoucherForCycle(
    customerId: string,
    rewardId: string,
    cycleNumber: number
  ) {
    const db = getDb()
    const [row] = await db
      .select()
      .from(rewardVouchers)
      .where(
        and(
          eq(rewardVouchers.customerId, customerId),
          eq(rewardVouchers.rewardId, rewardId),
          eq(rewardVouchers.cycleNumber, cycleNumber)
        )
      )
      .limit(1)
    return row ?? null
  },

  async listRecentRedemptions(limit = 50) {
    const db = getDb()
    return db
      .select()
      .from(rewardRedemptions)
      .orderBy(desc(rewardRedemptions.redeemedAt))
      .limit(limit)
  },
}
