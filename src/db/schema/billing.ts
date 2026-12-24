import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core"
import { MANHAR_BUSINESS_ID } from "@/constants/businesses"
import { users } from "./auth"
import { businesses, businessLocations } from "./businesses"
import { customerProfiles, loyaltyMemberships } from "./customers"
import { staffRoleCodeEnum } from "./enums"
import { rewardRedemptions, rewardVouchers } from "./rewards"
import { stampTransactions } from "./stamps"

/**
 * 22. Store Bills (immutable permanent billing ledger for counter transactions)
 * Records both qualifying and non-qualifying bills, optional reward application,
 * final payable amount, badge issuance outcome, and staff attribution.
 */
export const storeBills = pgTable(
  "store_bills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    billCode: varchar("bill_code", { length: 32 }).notNull(), // e.g. BILL-2026-4812
    manualBillNumber: varchar("manual_bill_number", { length: 64 }),
    manualBillNumberNormalized: varchar("manual_bill_number_normalized", {
      length: 64,
    }),
    customerId: uuid("customer_id").references(() => customerProfiles.id, {
      onDelete: "set null",
    }),
    membershipId: uuid("membership_id").references(() => loyaltyMemberships.id, {
      onDelete: "set null",
    }),
    membershipCodeSnapshot: varchar("membership_code_snapshot", {
      length: 32,
    }).notNull(),
    customerNameSnapshot: varchar("customer_name_snapshot", {
      length: 120,
    }).notNull(),
    membershipTierSnapshot: varchar("membership_tier_snapshot", {
      length: 24,
    }).notNull(),
    qualifyingThresholdSnapshotInr: numeric(
      "qualifying_threshold_snapshot_inr",
      {
        precision: 10,
        scale: 2,
      }
    ).notNull(),
    originalAmountInr: numeric("original_amount_inr", {
      precision: 12,
      scale: 2,
    }).notNull(),
    regularItemsAmountInr: numeric("regular_items_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    offerItemsAmountInr: numeric("offer_items_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    manharOfferDiscountInr: numeric("manhar_offer_discount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    offerItemDiscountInr: numeric("offer_item_discount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    itemDescription: varchar("item_description", { length: 255 }),
    appliedVoucherId: uuid("applied_voucher_id").references(
      () => rewardVouchers.id,
      { onDelete: "set null" }
    ),
    appliedVoucherCodeSnapshot: varchar("applied_voucher_code_snapshot", {
      length: 48,
    }),
    appliedRewardNameSnapshot: varchar("applied_reward_name_snapshot", {
      length: 160,
    }),
    manharDiscountPercentSnapshot: numeric("manhar_discount_percent_snapshot", {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    membershipBenefitSharePercentSnapshot: numeric(
      "membership_benefit_share_percent_snapshot",
      {
        precision: 5,
        scale: 2,
      }
    )
      .notNull()
      .default("0.00"),
    manharBaseDiscountInr: numeric("manhar_base_discount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    manharMemberDiscountInr: numeric("manhar_member_discount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    birthdayBenefitApplied: boolean("birthday_benefit_applied")
      .notNull()
      .default(false),
    birthdayBenefitModeSnapshot: varchar("birthday_benefit_mode_snapshot", {
      length: 32,
    }),
    birthdayBenefitAmountInr: numeric("birthday_benefit_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    voucherDiscountAmountInr: numeric("voucher_discount_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    discountAmountInr: numeric("discount_amount_inr", {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default("0.00"),
    finalPayableAmountInr: numeric("final_payable_amount_inr", {
      precision: 12,
      scale: 2,
    }).notNull(),
    isExchangePurchase: boolean("is_exchange_purchase")
      .notNull()
      .default(false),
    badgeEarned: boolean("badge_earned").notNull().default(false),
    stampTransactionId: uuid("stamp_transaction_id").references(
      () => stampTransactions.id,
      { onDelete: "set null" }
    ),
    rewardRedemptionId: uuid("reward_redemption_id").references(
      () => rewardRedemptions.id,
      { onDelete: "set null" }
    ),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 120 }).notNull(),
    staffRoleSnapshot: staffRoleCodeEnum("staff_role_snapshot").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    billedAt: timestamp("billed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("store_bills_code_uidx").on(table.billCode),
    uniqueIndex("store_bills_business_manual_bill_num_norm_uidx").on(
      table.businessId,
      table.manualBillNumberNormalized
    ),
    uniqueIndex("store_bills_idempotency_uidx").on(table.idempotencyKey),
    index("store_bills_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("store_bills_customer_billed_idx").on(
      table.customerId,
      table.billedAt
    ),
    index("store_bills_billed_at_idx").on(table.billedAt),
    check("store_bills_original_amount_positive", sql`${table.originalAmountInr} > 0`),
    check("store_bills_regular_items_non_negative", sql`${table.regularItemsAmountInr} >= 0`),
    check("store_bills_offer_items_non_negative", sql`${table.offerItemsAmountInr} >= 0`),
    check("store_bills_manhar_offer_discount_non_negative", sql`${table.manharOfferDiscountInr} >= 0`),
    check("store_bills_offer_item_discount_non_negative", sql`${table.offerItemDiscountInr} >= 0`),
    check("store_bills_discount_non_negative", sql`${table.discountAmountInr} >= 0`),
    check("store_bills_payable_non_negative", sql`${table.finalPayableAmountInr} >= 0`),
  ]
)

/**
 * 26. Birthday Benefit Redemptions (Silver ₹300 / Gold ₹500 / Platinum ₹700 counter bill benefit)
 * Strictly enforced UNIQUE(customer_id, birthday_year) so a patron can NEVER redeem
 * their annual birthday benefit more than once per birthday year.
 */
export const birthdayBenefitRedemptions = pgTable(
  "birthday_benefit_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id")
      .notNull()
      .default(MANHAR_BUSINESS_ID)
      .references(() => businesses.id, { onDelete: "restrict" }),
    locationId: uuid("location_id").references(() => businessLocations.id, {
      onDelete: "restrict",
    }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customerProfiles.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
    billId: uuid("bill_id").references(() => storeBills.id, {
      onDelete: "set null",
    }),
    birthdayYear: integer("birthday_year").notNull(),
    membershipTierSnapshot: varchar("membership_tier_snapshot", {
      length: 24,
    }).notNull(),
    benefitModeSnapshot: varchar("benefit_mode_snapshot", {
      length: 32,
    })
      .notNull()
      .default("capped_credit"),
    benefitCapInr: numeric("benefit_cap_inr", {
      precision: 10,
      scale: 2,
    }).notNull(),
    benefitAppliedInr: numeric("benefit_applied_inr", {
      precision: 10,
      scale: 2,
    }).notNull(),
    staffUserId: uuid("staff_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", {
      length: 120,
    }).notNull(),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("birthday_benefit_redemptions_customer_year_uidx").on(
      table.customerId,
      table.birthdayYear
    ),
    index("birthday_benefit_redemptions_business_location_idx").on(
      table.businessId,
      table.locationId
    ),
    index("birthday_benefit_redemptions_bill_idx").on(table.billId),
    check(
      "birthday_benefit_redemptions_year_sane",
      sql`${table.birthdayYear} >= 2024 AND ${table.birthdayYear} <= 2100`
    ),
    check(
      "birthday_benefit_redemptions_applied_non_negative",
      sql`${table.benefitAppliedInr} >= 0`
    ),
  ]
)
