ALTER TABLE "membership_tier_configs" ADD COLUMN "min_ninth_purchase_inr" numeric(10, 2) DEFAULT '1500.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_tier_configs" ADD CONSTRAINT "membership_tier_configs_ninth_min_non_negative" CHECK ("membership_tier_configs"."min_ninth_purchase_inr" >= 0);--> statement-breakpoint
UPDATE "membership_tier_configs"
SET
  "min_ninth_purchase_inr" = '1500.00',
  "reward_type" = 'free_purchase_cap',
  "reward_percent" = NULL,
  "reward_max_value_inr" = '500.00',
  "reward_title" = '₹500 Free Purchase Credit',
  "updated_at" = NOW()
WHERE "tier_code" = 'silver';--> statement-breakpoint
UPDATE "membership_tier_configs"
SET
  "min_ninth_purchase_inr" = '2250.00',
  "reward_type" = 'free_purchase_cap',
  "reward_percent" = NULL,
  "reward_max_value_inr" = '750.00',
  "reward_title" = '₹750 Free Purchase Credit',
  "updated_at" = NOW()
WHERE "tier_code" = 'gold';--> statement-breakpoint
UPDATE "membership_tier_configs"
SET
  "min_ninth_purchase_inr" = '2999.00',
  "reward_type" = 'free_purchase_cap',
  "reward_percent" = NULL,
  "reward_max_value_inr" = '1000.00',
  "reward_title" = '₹1,000 Free Purchase Credit',
  "updated_at" = NOW()
WHERE "tier_code" = 'platinum';--> statement-breakpoint
UPDATE "reward_definitions"
SET
  "name" = 'Silver Membership · ₹500 Free Purchase Credit',
  "description" = 'Complete 8 qualifying purchases to unlock a ₹500 free purchase credit on your 9th purchase (minimum 9th-purchase bill ₹1,500). Pay only the balance exceeding ₹500.',
  "terms" = '["Exclusive to Silver members upon completing 8 badges.","Covers up to ₹500 on your 9th purchase (minimum bill ₹1,500). Pay only the balance if your bill exceeds ₹500.","Single-use voucher; resets your badge cycle upon redemption."]'::jsonb,
  "updated_at" = NOW()
WHERE "slug" = 'tier-reward-silver';--> statement-breakpoint
UPDATE "reward_definitions"
SET
  "name" = 'Gold Membership · ₹750 Free Purchase Credit',
  "description" = 'Complete 8 qualifying purchases to unlock a ₹750 free purchase credit on your 9th purchase (minimum 9th-purchase bill ₹2,250). Pay only the balance exceeding ₹750.',
  "terms" = '["Exclusive to Gold members upon completing 8 badges.","Covers up to ₹750 on your 9th purchase (minimum bill ₹2,250). Pay only the balance if your bill exceeds ₹750.","Single-use voucher; resets your badge cycle upon redemption."]'::jsonb,
  "updated_at" = NOW()
WHERE "slug" = 'tier-reward-gold';--> statement-breakpoint
UPDATE "reward_definitions"
SET
  "name" = 'Platinum Membership · ₹1,000 Free Purchase Credit',
  "description" = 'Complete 8 qualifying purchases to unlock a ₹1,000 free purchase credit on your 9th purchase (minimum 9th-purchase bill ₹2,999). Pay only the balance exceeding ₹1,000.',
  "terms" = '["Exclusive to Platinum members upon completing 8 badges.","Covers up to ₹1,000 on your 9th purchase (minimum bill ₹2,999). Pay only the balance if your bill exceeds ₹1,000.","Single-use voucher; resets your badge cycle upon redemption."]'::jsonb,
  "updated_at" = NOW()
WHERE "slug" = 'tier-reward-platinum';