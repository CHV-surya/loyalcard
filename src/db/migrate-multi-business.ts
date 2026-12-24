/**
 * Non-destructive, idempotent Multi-Business Migration & Seed Script.
 *
 * Adds MANHAR + ATTACH businesses, ATTACH locations (Vizag, Bobbili),
 * business_id / location_id foreign keys and business-scoped unique indexes,
 * plus ATTACH independent Store Settings, Membership Tier Configs,
 * canonical Reward Definitions, and ATTACH Admin user.
 */
import { config } from "dotenv"
config({ path: ".env.local" })
config({ path: ".env" })

import { and, eq, sql } from "drizzle-orm"
import {
  ATTACH_BOBBILI_LOCATION_ID,
  ATTACH_BUSINESS_ID,
  ATTACH_VIZAG_LOCATION_ID,
  MANHAR_BUSINESS_ID,
} from "@/constants/businesses"
import { DEFAULT_MEMBERSHIP_TIER_CONFIGS } from "@/lib/membership-rules"

async function main() {
  const { getDb } = await import("./client")
  const {
    accounts,
    businesses,
    businessLocations,
    membershipTierConfigs,
    rewardDefinitions,
    roles,
    staffProfiles,
    storeSettings,
    users,
  } = await import("./schema")
  const { auth } = await import("../lib/auth")

  const db = getDb()

  console.log("1. Creating businesses and business_locations tables...")
  await db.execute(
    sql.raw(`
      CREATE TABLE IF NOT EXISTS "businesses" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "code" varchar(32) NOT NULL,
        "name" varchar(120) NOT NULL,
        "display_name" varchar(160) NOT NULL,
        "subtitle" varchar(120) DEFAULT '' NOT NULL,
        "is_active" boolean DEFAULT true NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "businesses_code_uidx" ON "businesses" ("code");

      CREATE TABLE IF NOT EXISTS "business_locations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE RESTRICT,
        "code" varchar(32) NOT NULL,
        "name" varchar(120) NOT NULL,
        "short_name" varchar(64) NOT NULL,
        "is_active" boolean DEFAULT true NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "updated_at" timestamp with time zone DEFAULT now() NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "business_locations_business_code_uidx" ON "business_locations" ("business_id", "code");
      CREATE INDEX IF NOT EXISTS "business_locations_business_id_idx" ON "business_locations" ("business_id");
    `)
  )

  console.log("2. Seeding MANHAR, ATTACH, Vizag, and Bobbili...")
  await db
    .insert(businesses)
    .values([
      {
        id: MANHAR_BUSINESS_ID,
        code: "MANHAR",
        name: "MANHAR",
        displayName: "MANHAR Shopping Mall",
        subtitle: "Shopping Mall",
        isActive: true,
      },
      {
        id: ATTACH_BUSINESS_ID,
        code: "ATTACH",
        name: "ATTACH",
        displayName: "ATTACH",
        subtitle: "Loyalty Club",
        isActive: true,
      },
    ])
    .onConflictDoNothing({ target: businesses.code })

  await db
    .insert(businessLocations)
    .values([
      {
        id: ATTACH_VIZAG_LOCATION_ID,
        businessId: ATTACH_BUSINESS_ID,
        code: "VIZAG",
        name: "Vizag (Visakhapatnam)",
        shortName: "Vizag",
        isActive: true,
      },
      {
        id: ATTACH_BOBBILI_LOCATION_ID,
        businessId: ATTACH_BUSINESS_ID,
        code: "BOBBILI",
        name: "Bobbili",
        shortName: "Bobbili",
        isActive: true,
      },
    ])
    .onConflictDoNothing({
      target: [businessLocations.businessId, businessLocations.code],
    })

  console.log("3. Adding business_id and location_id columns safely to existing tables...")
  const tablesWithBusinessId = [
    "users",
    "staff_profiles",
    "customer_profiles",
    "loyalty_memberships",
    "stamp_transactions",
    "reward_definitions",
    "reward_vouchers",
    "reward_redemptions",
    "store_bills",
    "birthday_benefit_redemptions",
    "membership_tier_configs",
    "membership_tier_assignments",
    "membership_upgrade_requests",
    "campaigns",
    "customer_notifications",
    "birthday_reward_grants",
    "instagram_updates",
    "store_settings",
    "media_assets",
    "home_content_items",
  ]

  for (const tbl of tablesWithBusinessId) {
    await db.execute(
      sql.raw(`
        ALTER TABLE "${tbl}"
        ADD COLUMN IF NOT EXISTS "business_id" uuid NOT NULL DEFAULT '${MANHAR_BUSINESS_ID}'
        REFERENCES "businesses"("id") ON DELETE RESTRICT;
      `)
    )
  }

  const tablesWithLocationId = [
    "customer_profiles",
    "loyalty_memberships",
    "stamp_transactions",
    "reward_vouchers",
    "reward_redemptions",
    "store_bills",
    "birthday_benefit_redemptions",
    "membership_tier_assignments",
    "membership_upgrade_requests",
    "birthday_reward_grants",
  ]

  for (const tbl of tablesWithLocationId) {
    await db.execute(
      sql.raw(`
        ALTER TABLE "${tbl}"
        ADD COLUMN IF NOT EXISTS "location_id" uuid
        REFERENCES "business_locations"("id") ON DELETE RESTRICT;
      `)
    )
  }

  console.log("4. Updating unique indexes to be business-scoped...")
  await db.execute(
    sql.raw(`
      DROP INDEX IF EXISTS "users_phone_normalized_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "users_business_phone_normalized_uidx" ON "users" ("business_id", "phone_normalized");
      CREATE INDEX IF NOT EXISTS "users_business_id_idx" ON "users" ("business_id");

      CREATE INDEX IF NOT EXISTS "staff_profiles_business_id_idx" ON "staff_profiles" ("business_id");

      DROP INDEX IF EXISTS "customer_profiles_phone_normalized_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "customer_profiles_business_phone_normalized_uidx" ON "customer_profiles" ("business_id", "phone_normalized");
      DROP INDEX IF EXISTS "customer_profiles_first_purchase_bill_num_norm_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "customer_profiles_business_first_purchase_bill_num_norm_uidx" ON "customer_profiles" ("business_id", "first_purchase_bill_number_normalized");
      CREATE INDEX IF NOT EXISTS "customer_profiles_business_id_idx" ON "customer_profiles" ("business_id");
      CREATE INDEX IF NOT EXISTS "customer_profiles_business_location_idx" ON "customer_profiles" ("business_id", "location_id");

      CREATE INDEX IF NOT EXISTS "loyalty_memberships_business_location_idx" ON "loyalty_memberships" ("business_id", "location_id");
      CREATE INDEX IF NOT EXISTS "stamp_transactions_business_location_idx" ON "stamp_transactions" ("business_id", "location_id");

      DROP INDEX IF EXISTS "reward_definitions_slug_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "reward_definitions_business_slug_uidx" ON "reward_definitions" ("business_id", "slug");
      CREATE INDEX IF NOT EXISTS "reward_definitions_business_id_idx" ON "reward_definitions" ("business_id");
      CREATE INDEX IF NOT EXISTS "reward_vouchers_business_location_idx" ON "reward_vouchers" ("business_id", "location_id");
      CREATE INDEX IF NOT EXISTS "reward_redemptions_business_location_idx" ON "reward_redemptions" ("business_id", "location_id");

      DROP INDEX IF EXISTS "store_bills_manual_bill_num_norm_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "store_bills_business_manual_bill_num_norm_uidx" ON "store_bills" ("business_id", "manual_bill_number_normalized");
      CREATE INDEX IF NOT EXISTS "store_bills_business_location_idx" ON "store_bills" ("business_id", "location_id");
      CREATE INDEX IF NOT EXISTS "birthday_benefit_redemptions_business_location_idx" ON "birthday_benefit_redemptions" ("business_id", "location_id");

      DROP INDEX IF EXISTS "membership_tier_configs_tier_code_uidx";
      CREATE UNIQUE INDEX IF NOT EXISTS "membership_tier_configs_business_tier_code_uidx" ON "membership_tier_configs" ("business_id", "tier_code");
      CREATE INDEX IF NOT EXISTS "membership_tier_configs_business_id_idx" ON "membership_tier_configs" ("business_id");
      CREATE INDEX IF NOT EXISTS "membership_upgrade_requests_business_location_idx" ON "membership_upgrade_requests" ("business_id", "location_id");

      CREATE INDEX IF NOT EXISTS "campaigns_business_id_idx" ON "campaigns" ("business_id");
      CREATE INDEX IF NOT EXISTS "customer_notifications_business_id_idx" ON "customer_notifications" ("business_id");
      CREATE INDEX IF NOT EXISTS "instagram_updates_business_id_idx" ON "instagram_updates" ("business_id");

      CREATE UNIQUE INDEX IF NOT EXISTS "store_settings_business_id_uidx" ON "store_settings" ("business_id");
      CREATE INDEX IF NOT EXISTS "media_assets_business_id_idx" ON "media_assets" ("business_id");
      CREATE INDEX IF NOT EXISTS "home_content_items_business_id_idx" ON "home_content_items" ("business_id");
    `)
  )

  console.log("5. Seeding ATTACH store_settings, membership_tier_configs, and reward_definitions...")
  await db
    .insert(storeSettings)
    .values({
      businessId: ATTACH_BUSINESS_ID,
      storeKey: "attach_flagship",
      storeName: "ATTACH",
      tagline: "ATTACH Loyalty Club",
      storeTitle: "ATTACH",
      location: "Vizag (Visakhapatnam) & Bobbili",
      hours: "10:00 AM – 9:00 PM · Open All Days",
      supportPhone: "+91 891 255 4400",
      supportEmail: "concierge@attachretail.in",
      stampsPerPurchase: 1,
      stampsPerCard: 8,
      completionRewardTitle: "₹500 Free Purchase Credit",
      duplicateStampCooldownSeconds: 45,
      birthdayCampaignEnabled: true,
      birthdayTitle: "Happy Birthday from ATTACH!",
      birthdayMessage:
        "Wishing you a wonderful birthday! Visit ATTACH in Vizag or Bobbili to enjoy your exclusive birthday member benefit.",
      birthdayRewardHighlight: "Birthday Benefit Credit on Your Counter Bill",
      birthdayGrantBonusStamp: true,
      birthdayLookaheadDays: 35,
      manharDiscountPercent: "10.00",
      storeTimezone: "Asia/Kolkata",
      birthdayBenefitMode: "capped_credit",
      silverBirthdayBenefitInr: 500,
      goldBirthdayBenefitInr: 500,
      platinumBirthdayBenefitInr: 700,
      adminWhatsappNumber: "+918912554400",
    })
    .onConflictDoNothing({ target: storeSettings.businessId })

  for (const code of ["silver", "gold", "platinum"] as const) {
    const cfg = DEFAULT_MEMBERSHIP_TIER_CONFIGS[code]
    await db
      .insert(membershipTierConfigs)
      .values({
        businessId: ATTACH_BUSINESS_ID,
        tierCode: cfg.tierCode,
        displayName: cfg.displayName,
        membershipFeeInr: cfg.membershipFeeInr.toFixed(2),
        minQualifyingPurchaseInr: cfg.minQualifyingPurchaseInr.toFixed(2),
        minNinthPurchaseInr: cfg.minNinthPurchaseInr.toFixed(2),
        badgesRequired: cfg.badgesRequired,
        rewardType: cfg.rewardType,
        rewardPercent:
          cfg.rewardPercent !== null ? cfg.rewardPercent.toFixed(2) : null,
        rewardMaxValueInr:
          cfg.rewardMaxValueInr !== null
            ? cfg.rewardMaxValueInr.toFixed(2)
            : null,
        rewardTitle: cfg.rewardTitle,
        rewardValidityDays: cfg.rewardValidityDays,
      })
      .onConflictDoNothing({
        target: [
          membershipTierConfigs.businessId,
          membershipTierConfigs.tierCode,
        ],
      })
  }

  const attachCanonicalRewards = [
    {
      businessId: ATTACH_BUSINESS_ID,
      slug: "silver-8-badge-reward",
      name: "Silver Reward · ₹500 Free Purchase Credit",
      subtitle: "8 Badges Complete · Min 9th-purchase bill ₹1,500",
      description:
        "Complete 8 qualifying purchases (₹1,000+ each) as an ATTACH Silver member to unlock ₹500 free purchase credit on your 9th purchase (min bill ₹1,500).",
      category: "atelier_voucher" as const,
      requiredStamps: 8,
      validityDays: 90,
      availability: "always" as const,
      resetsLoyaltyCycle: true,
      membershipTierCode: "silver",
      status: "active" as const,
      imagePreset: "linen-shirt",
      terms: [
        "Valid for ATTACH Silver members completing 8 active badges.",
        "Minimum 9th-purchase bill of ₹1,500 required.",
        "Single use per completed loyalty cycle.",
      ],
    },
    {
      businessId: ATTACH_BUSINESS_ID,
      slug: "gold-8-badge-reward",
      name: "Gold Reward · ₹750 Free Purchase Credit",
      subtitle: "8 Badges Complete · Min 9th-purchase bill ₹2,250",
      description:
        "Complete 8 qualifying purchases (₹1,500+ each) as an ATTACH Gold member to unlock ₹750 free purchase credit on your 9th purchase (min bill ₹2,250).",
      category: "atelier_voucher" as const,
      requiredStamps: 8,
      validityDays: 90,
      availability: "always" as const,
      resetsLoyaltyCycle: true,
      membershipTierCode: "gold",
      status: "active" as const,
      imagePreset: "gift-credit",
      terms: [
        "Valid for ATTACH Gold members completing 8 active badges.",
        "Minimum 9th-purchase bill of ₹2,250 required.",
        "Single use per completed loyalty cycle.",
      ],
    },
    {
      businessId: ATTACH_BUSINESS_ID,
      slug: "platinum-8-badge-reward",
      name: "Platinum Reward · ₹1,000 Free Purchase Credit",
      subtitle: "8 Badges Complete · Min 9th-purchase bill ₹2,999",
      description:
        "Complete 8 qualifying purchases (₹2,000+ each) as an ATTACH Platinum member to unlock ₹1,000 free purchase credit on your 9th purchase (min bill ₹2,999).",
      category: "atelier_voucher" as const,
      requiredStamps: 8,
      validityDays: 90,
      availability: "always" as const,
      resetsLoyaltyCycle: true,
      membershipTierCode: "platinum",
      status: "active" as const,
      imagePreset: "royal-voucher",
      terms: [
        "Valid for ATTACH Platinum members completing 8 active badges.",
        "Minimum 9th-purchase bill of ₹2,999 required.",
        "Single use per completed loyalty cycle.",
      ],
    },
  ]

  for (const rew of attachCanonicalRewards) {
    await db
      .insert(rewardDefinitions)
      .values(rew)
      .onConflictDoNothing({
        target: [rewardDefinitions.businessId, rewardDefinitions.slug],
      })
  }

  console.log("6. Seeding ATTACH Admin account (if not present)...")
  const attachAdminEmail = "admin@attach.manhar.local"
  const [existingAttachAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.businessId, ATTACH_BUSINESS_ID),
        eq(users.role, "admin")
      )
    )
    .limit(1)

  if (!existingAttachAdmin) {
    const [adminRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, "admin"))
      .limit(1)

    if (!adminRole) {
      throw new Error("Admin role missing in roles table.")
    }

    const ctx = await auth.$context
    const passwordHash = await ctx.password.hash("1234")
    const today = new Date().toISOString().slice(0, 10)

    await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(users)
        .values({
          businessId: ATTACH_BUSINESS_ID,
          name: "attach",
          fullName: "ATTACH Admin",
          email: attachAdminEmail,
          emailVerified: true,
          role: "admin",
          accountType: "store_staff",
          avatarInitials: "AT",
          isActive: true,
        })
        .returning({ id: users.id })

      await tx.insert(accounts).values({
        userId: createdUser.id,
        accountId: createdUser.id,
        providerId: "credential",
        password: passwordHash,
      })

      await tx.insert(staffProfiles).values({
        businessId: ATTACH_BUSINESS_ID,
        userId: createdUser.id,
        roleId: adminRole.id,
        designation: "ATTACH Store Administrator",
        joinedAt: today,
        isActive: true,
      })
    })
    console.log("   ✓ Created ATTACH Admin (username: attach | email: admin@attach.manhar.local | password: 1234)")
  } else {
    console.log("   ✓ ATTACH Admin already exists")
  }

  console.log("Multi-business migration & seed complete!")
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Multi-business migration failed:", err)
    process.exit(1)
  })
