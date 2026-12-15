CREATE TYPE "public"."membership_reward_type" AS ENUM('percentage_discount', 'free_purchase_cap');--> statement-breakpoint
CREATE TYPE "public"."membership_tier_code" AS ENUM('silver', 'gold', 'platinum');--> statement-breakpoint
ALTER TYPE "public"."customer_tier" ADD VALUE 'platinum' BEFORE 'royal';--> statement-breakpoint
CREATE TABLE "membership_tier_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"previous_tier" "membership_tier_code",
	"new_tier" "membership_tier_code" NOT NULL,
	"membership_fee_snapshot_inr" numeric(10, 2) NOT NULL,
	"min_qualifying_purchase_snapshot_inr" numeric(10, 2) NOT NULL,
	"assigned_by_user_id" uuid,
	"assigned_by_name_snapshot" varchar(120) NOT NULL,
	"notes" text,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_tier_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tier_code" "membership_tier_code" NOT NULL,
	"display_name" varchar(60) NOT NULL,
	"membership_fee_inr" numeric(10, 2) NOT NULL,
	"min_qualifying_purchase_inr" numeric(10, 2) NOT NULL,
	"badges_required" integer DEFAULT 8 NOT NULL,
	"reward_type" "membership_reward_type" NOT NULL,
	"reward_percent" numeric(5, 2),
	"reward_max_value_inr" numeric(10, 2),
	"reward_title" varchar(160) NOT NULL,
	"reward_validity_days" integer DEFAULT 90 NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_tier_configs_fee_non_negative" CHECK ("membership_tier_configs"."membership_fee_inr" >= 0),
	CONSTRAINT "membership_tier_configs_threshold_non_negative" CHECK ("membership_tier_configs"."min_qualifying_purchase_inr" >= 0),
	CONSTRAINT "membership_tier_configs_badges_positive" CHECK ("membership_tier_configs"."badges_required" >= 1),
	CONSTRAINT "membership_tier_configs_validity_positive" CHECK ("membership_tier_configs"."reward_validity_days" >= 1)
);
--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD COLUMN "membership_fee_inr" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD COLUMN "tier_assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD COLUMN "tier_assigned_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "stamp_transactions" ADD COLUMN "membership_tier_snapshot" varchar(24);--> statement-breakpoint
ALTER TABLE "stamp_transactions" ADD COLUMN "qualifying_threshold_snapshot_inr" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "reward_definitions" ADD COLUMN "membership_tier_code" varchar(24);--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD COLUMN "membership_tier_snapshot" varchar(24);--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD COLUMN "reward_type_snapshot" varchar(32);--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD COLUMN "original_purchase_amount_inr" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD COLUMN "discount_or_reward_value_inr" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD COLUMN "final_payable_amount_inr" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD COLUMN "membership_tier_snapshot" varchar(24);--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD COLUMN "reward_type_snapshot" varchar(32);--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD COLUMN "reward_percent_snapshot" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD COLUMN "reward_max_value_snapshot_inr" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "membership_tier_assignments" ADD CONSTRAINT "membership_tier_assignments_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_tier_assignments" ADD CONSTRAINT "membership_tier_assignments_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_tier_assignments" ADD CONSTRAINT "membership_tier_assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_tier_configs" ADD CONSTRAINT "membership_tier_configs_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "membership_tier_assignments_customer_idx" ON "membership_tier_assignments" USING btree ("customer_id","assigned_at");--> statement-breakpoint
CREATE INDEX "membership_tier_assignments_membership_idx" ON "membership_tier_assignments" USING btree ("membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_tier_configs_tier_code_uidx" ON "membership_tier_configs" USING btree ("tier_code");--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD CONSTRAINT "loyalty_memberships_tier_assigned_by_user_id_users_id_fk" FOREIGN KEY ("tier_assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;