import { config } from "dotenv"
import { eq, sql } from "drizzle-orm"
import { createDbClient } from "./client"
import {
  birthdayRewardGrants,
  customerProfiles,
  loyaltyMemberships,
  notificationPreferences,
  rewardDefinitions,
  rewardRedemptions,
  rewardVouchers,
  roles,
  stampTransactions,
  storeSettings,
} from "./schema"

config({ path: ".env.local" })
config({ path: ".env" })

async function expectConstraintError(
  label: string,
  fn: () => Promise<unknown>
): Promise<void> {
  try {
    await fn()
    throw new Error(`Expected constraint failure for: ${label}, but succeeded`)
  } catch (err) {
    if (
      err instanceof Error &&
      err.message.startsWith("Expected constraint failure")
    ) {
      throw err
    }
    console.log(`  [PASS] Constraint enforced: ${label}`)
  }
}

async function main() {
  const { pool, db } = createDbClient()
  const runSuffix = Date.now().toString().slice(-5)

  try {
    console.log("1. Checking Neon PostgreSQL connectivity...")
    const ping = await db.execute<{ now: string }>(sql`SELECT NOW()::text AS now`)
    const tablesRes = await db.execute<{ table_name: string }>(
      sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
    )
    console.log(`  [PASS] Connected at ${ping.rows[0]?.now}`)
    console.log(
      `  [PASS] Found ${tablesRes.rows.length} public tables: ${tablesRes.rows
        .map((r) => r.table_name)
        .join(", ")}`
    )

    console.log("\n2. Testing CRUD + ACID Transaction + Business Constraints...")
    let testRoleId: string | null = null
    let testSettingsId: string | null = null
    let testCustomerId: string | null = null
    let testMembershipId: string | null = null
    let testRewardId: string | null = null
    let testVoucherId: string | null = null
    let testRedemptionId: string | null = null
    let testStampTxId: string | null = null
    let testBirthdayGrantId: string | null = null

    try {
      // CREATE: Role & Store Settings
      const [role] = await db
        .insert(roles)
        .values({
          code: "admin",
          name: "Store Admin",
          description: "Full VASTRA store owner permissions",
          permissions: ["*"],
        })
        .onConflictDoNothing()
        .returning()
      testRoleId = role?.id ?? null

      const [settings] = await db
        .insert(storeSettings)
        .values({
          storeKey: `vastra_verify_${runSuffix}`,
          stampsPerCard: 8,
        })
        .onConflictDoNothing({ target: storeSettings.businessId })
        .returning()
      testSettingsId = settings?.id ?? null

      // CREATE inside ACID transaction: Customer + Loyalty Membership + Preferences
      const created = await db.transaction(async (tx) => {
        const [customer] = await tx
          .insert(customerProfiles)
          .values({
            fullName: "Smoke Test Patron",
            phone: `+91 90000 ${runSuffix}`,
            phoneNormalized: `90000${runSuffix}`,
            email: `smoke.${runSuffix}@vastra.test`,
            birthday: "1993-08-15",
            registrationDate: "2026-12-13",
            lastVisitDate: "2026-12-13",
            totalVisits: 1,
          })
          .returning()

        const code = `VST-T${runSuffix}`
        const [membership] = await tx
          .insert(loyaltyMemberships)
          .values({
            customerId: customer.id,
            membershipCode: code,
            qrPayload: `vastra:member:${code}`,
            currentStamps: 7,
            stampsPerCard: 8,
            lifetimeStampsEarned: 7,
          })
          .returning()

        await tx.insert(notificationPreferences).values({
          customerId: customer.id,
        })

        return { customer, membership }
      })

      testCustomerId = created.customer.id
      testMembershipId = created.membership.id
      console.log(`  [PASS] INSERT customer + membership (${created.membership.membershipCode})`)

      // READ relational query
      const fetched = await db.query.customerProfiles.findFirst({
        where: eq(customerProfiles.id, testCustomerId),
        with: {
          loyaltyMembership: true,
          notificationPreferences: true,
        },
      })
      if (!fetched?.loyaltyMembership || !fetched?.notificationPreferences) {
        throw new Error("Relational READ failed to hydrate membership/preferences")
      }
      console.log(`  [PASS] READ relational customer profile (${fetched.fullName})`)

      // UPDATE customer & membership stamp count
      const [updatedMembership] = await db
        .update(loyaltyMemberships)
        .set({ currentStamps: 8, lifetimeStampsEarned: 8, updatedAt: new Date() })
        .where(eq(loyaltyMemberships.id, testMembershipId))
        .returning()
      if (updatedMembership.currentStamps !== 8) {
        throw new Error("UPDATE failed on loyalty_memberships")
      }
      console.log("  [PASS] UPDATE loyalty membership stamp balance (7 -> 8)")

      // CONSTRAINT 1: Stamps cannot exceed stamps_per_card (CHECK constraint)
      await expectConstraintError("stamps <= stamps_per_card", () =>
        db
          .update(loyaltyMemberships)
          .set({ currentStamps: 9 })
          .where(eq(loyaltyMemberships.id, testMembershipId!))
      )

      // CONSTRAINT 2: Unique membership code
      await expectConstraintError("unique membership_code", () =>
        db.insert(loyaltyMemberships).values({
          customerId: testCustomerId!,
          membershipCode: created.membership.membershipCode,
          qrPayload: `vastra:member:${created.membership.membershipCode}-dup`,
        })
      )

      // CREATE Stamp Transaction + Reward Definition + Voucher + Redemption
      const [stampTx] = await db
        .insert(stampTransactions)
        .values({
          transactionCode: `TXN-VERIFY-${runSuffix}`,
          customerId: testCustomerId,
          membershipId: testMembershipId,
          membershipCodeSnapshot: created.membership.membershipCode,
          customerNameSnapshot: created.customer.fullName,
          cycleNumber: 1,
          stampsIssued: 1,
          previousStamps: 7,
          newStamps: 8,
          stampsThresholdSnapshot: 8,
          status: "card_completed",
          staffNameSnapshot: "Meera Deshmukh",
          staffRoleSnapshot: "admin",
          purchaseAmountInr: "6500.00",
          purchaseNote: "Verification Purchase",
        })
        .returning()
      testStampTxId = stampTx.id

      const [reward] = await db
        .insert(rewardDefinitions)
        .values({
          slug: `verify-shirt-${runSuffix}`,
          name: "1 Free Signature Linen Shirt",
          subtitle: "Verification reward",
          description: "Verification reward record",
          category: "signature_apparel",
          requiredStamps: 8,
          validityDays: 60,
          resetsLoyaltyCycle: true,
        })
        .returning()
      testRewardId = reward.id

      const [voucher] = await db
        .insert(rewardVouchers)
        .values({
          voucherCode: `VST-VER-${runSuffix}`,
          rewardId: testRewardId,
          customerId: testCustomerId,
          membershipId: testMembershipId,
          cycleNumber: 1,
          rewardNameSnapshot: reward.name,
          rewardCategorySnapshot: reward.category,
          requiredStampsSnapshot: reward.requiredStamps,
          resetsLoyaltyCycleSnapshot: true,
          issuedDate: "2026-12-13",
          expiryDate: "2027-02-11",
        })
        .returning()
      testVoucherId = voucher.id

      // CONSTRAINT 3: Duplicate voucher for same (customer, reward, cycle)
      await expectConstraintError("unique voucher per (customer, reward, cycle)", () =>
        db.insert(rewardVouchers).values({
          voucherCode: `VST-VER-DUP-${runSuffix}`,
          rewardId: testRewardId!,
          customerId: testCustomerId!,
          membershipId: testMembershipId!,
          cycleNumber: 1,
          rewardNameSnapshot: reward.name,
          rewardCategorySnapshot: reward.category,
          requiredStampsSnapshot: reward.requiredStamps,
          resetsLoyaltyCycleSnapshot: true,
          issuedDate: "2026-12-13",
          expiryDate: "2027-02-11",
        })
      )

      const [redemption] = await db
        .insert(rewardRedemptions)
        .values({
          redemptionCode: `RDM-VER-${runSuffix}`,
          voucherId: testVoucherId,
          voucherCodeSnapshot: voucher.voucherCode,
          rewardId: testRewardId,
          rewardNameSnapshot: reward.name,
          customerId: testCustomerId,
          membershipId: testMembershipId,
          membershipCodeSnapshot: created.membership.membershipCode,
          customerNameSnapshot: created.customer.fullName,
          stampsUsedSnapshot: 8,
          cycleNumber: 1,
          cycleResetApplied: true,
          staffNameSnapshot: "Meera Deshmukh",
          staffRoleSnapshot: "admin",
        })
        .returning()
      testRedemptionId = redemption.id

      // CONSTRAINT 4: Voucher cannot be redeemed twice
      await expectConstraintError("voucher single-redemption UNIQUE(voucher_id)", () =>
        db.insert(rewardRedemptions).values({
          redemptionCode: `RDM-VER-DUP-${runSuffix}`,
          voucherId: testVoucherId!,
          voucherCodeSnapshot: voucher.voucherCode,
          rewardId: testRewardId!,
          rewardNameSnapshot: reward.name,
          customerId: testCustomerId!,
          membershipId: testMembershipId!,
          membershipCodeSnapshot: created.membership.membershipCode,
          customerNameSnapshot: created.customer.fullName,
          stampsUsedSnapshot: 8,
          cycleNumber: 1,
          cycleResetApplied: true,
          staffNameSnapshot: "Meera Deshmukh",
          staffRoleSnapshot: "admin",
        })
      )

      // CONSTRAINT 5: Birthday grant unique per (customer, birthday_year)
      const [bday] = await db
        .insert(birthdayRewardGrants)
        .values({
          customerId: testCustomerId,
          membershipId: testMembershipId,
          birthdayYear: 2026,
          bonusStampAwarded: false,
          staffNameSnapshot: "Meera Deshmukh",
        })
        .returning()
      testBirthdayGrantId = bday.id

      await expectConstraintError("unique birthday grant per (customer, year)", () =>
        db.insert(birthdayRewardGrants).values({
          customerId: testCustomerId!,
          membershipId: testMembershipId!,
          birthdayYear: 2026,
          bonusStampAwarded: false,
          staffNameSnapshot: "Meera Deshmukh",
        })
      )
    } finally {
      // DELETE cleanup in reverse FK dependency order so dev DB stays completely clean
      if (testBirthdayGrantId) {
        await db
          .delete(birthdayRewardGrants)
          .where(eq(birthdayRewardGrants.id, testBirthdayGrantId))
      }
      if (testRedemptionId) {
        await db
          .delete(rewardRedemptions)
          .where(eq(rewardRedemptions.id, testRedemptionId))
      }
      if (testVoucherId) {
        await db
          .delete(rewardVouchers)
          .where(eq(rewardVouchers.id, testVoucherId))
      }
      if (testRewardId) {
        await db
          .delete(rewardDefinitions)
          .where(eq(rewardDefinitions.id, testRewardId))
      }
      if (testStampTxId) {
        await db
          .delete(stampTransactions)
          .where(eq(stampTransactions.id, testStampTxId))
      }
      if (testCustomerId) {
        await db
          .delete(notificationPreferences)
          .where(eq(notificationPreferences.customerId, testCustomerId))
      }
      if (testMembershipId) {
        await db
          .delete(loyaltyMemberships)
          .where(eq(loyaltyMemberships.id, testMembershipId))
      }
      if (testCustomerId) {
        await db
          .delete(customerProfiles)
          .where(eq(customerProfiles.id, testCustomerId))
      }
      if (testSettingsId) {
        await db
          .delete(storeSettings)
          .where(eq(storeSettings.id, testSettingsId))
      }
      if (testRoleId) {
        await db.delete(roles).where(eq(roles.id, testRoleId))
      }
      console.log("  [PASS] DELETE cleanup completed cleanly")
    }

    console.log("\nAll Neon PostgreSQL Phase 8A verification checks passed.")
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error("Verification failed:", err)
  process.exit(1)
})
