import { eq, inArray } from "drizzle-orm"
import { getDb } from "../client"
import { loyaltyMemberships, stampTransactions } from "../schema"

/**
 * Verification-only helper: seeds `count` active (non-expired) qualifying regular
 * badges into a test customer's current loyalty cycle so Silver members satisfy the
 * 4-active-badge membership upgrade unlock rule. Never used by application code.
 */
export async function seedActiveBadgesForTest(
  customerId: string,
  count = 4
): Promise<() => Promise<void>> {
  const db = getDb()
  const [membership] = await db
    .select()
    .from(loyaltyMemberships)
    .where(eq(loyaltyMemberships.customerId, customerId))
    .limit(1)
  if (!membership) {
    throw new Error(`seedActiveBadgesForTest: membership not found for ${customerId}`)
  }

  const start = membership.currentStamps
  const perCard = membership.stampsPerCard || 8
  const target = Math.min(perCard, start + count)
  const now = Date.now()
  const seededIds: string[] = []

  for (let pos = start; pos < target; pos += 1) {
    const issuedAt = new Date(now - (target - pos) * 60_000)
    const expiry = new Date(issuedAt)
    expiry.setUTCFullYear(expiry.getUTCFullYear() + 1)
    const [row] = await db.insert(stampTransactions).values({
      transactionCode: `TST-${customerId.slice(0, 6)}-${now.toString(36)}-${pos}`.slice(0, 32),
      customerId,
      membershipId: membership.id,
      membershipCodeSnapshot: membership.membershipCode,
      customerNameSnapshot: "Verification Seed",
      cycleNumber: membership.currentCycleNumber,
      stampsIssued: 1,
      previousStamps: pos,
      newStamps: pos + 1,
      stampsThresholdSnapshot: perCard,
      membershipTierSnapshot: membership.tier,
      source: "qr_scan",
      status: pos + 1 >= perCard ? "card_completed" : "completed",
      staffNameSnapshot: "Verification Seed",
      staffRoleSnapshot: "staff",
      purchaseAmountInr: "2500.00",
      purchaseNote: "Verification seed badge",
      issuedAt,
      expiryDate: expiry.toISOString().slice(0, 10),
    }).returning({ id: stampTransactions.id })
    seededIds.push(row.id)
  }

  await db
    .update(loyaltyMemberships)
    .set({ currentStamps: target, updatedAt: new Date() })
    .where(eq(loyaltyMemberships.id, membership.id))

  /** Removes only the seeded verification badges and restores prior progress. */
  return async () => {
    if (seededIds.length > 0) {
      await db
        .delete(stampTransactions)
        .where(inArray(stampTransactions.id, seededIds))
    }
    await db
      .update(loyaltyMemberships)
      .set({ currentStamps: start, updatedAt: new Date() })
      .where(eq(loyaltyMemberships.id, membership.id))
  }
}
