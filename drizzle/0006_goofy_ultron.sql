CREATE TABLE "store_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_code" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"membership_code_snapshot" varchar(32) NOT NULL,
	"customer_name_snapshot" varchar(120) NOT NULL,
	"membership_tier_snapshot" varchar(24) NOT NULL,
	"qualifying_threshold_snapshot_inr" numeric(10, 2) NOT NULL,
	"original_amount_inr" numeric(12, 2) NOT NULL,
	"item_description" varchar(255),
	"applied_voucher_id" uuid,
	"applied_voucher_code_snapshot" varchar(48),
	"applied_reward_name_snapshot" varchar(160),
	"discount_amount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"final_payable_amount_inr" numeric(12, 2) NOT NULL,
	"badge_earned" boolean DEFAULT false NOT NULL,
	"stamp_transaction_id" uuid,
	"reward_redemption_id" uuid,
	"staff_user_id" uuid,
	"staff_name_snapshot" varchar(120) NOT NULL,
	"staff_role_snapshot" "staff_role_code" NOT NULL,
	"idempotency_key" varchar(128),
	"billed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_bills_original_amount_positive" CHECK ("store_bills"."original_amount_inr" > 0),
	CONSTRAINT "store_bills_discount_non_negative" CHECK ("store_bills"."discount_amount_inr" >= 0),
	CONSTRAINT "store_bills_payable_non_negative" CHECK ("store_bills"."final_payable_amount_inr" >= 0)
);
--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_applied_voucher_id_reward_vouchers_id_fk" FOREIGN KEY ("applied_voucher_id") REFERENCES "public"."reward_vouchers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_stamp_transaction_id_stamp_transactions_id_fk" FOREIGN KEY ("stamp_transaction_id") REFERENCES "public"."stamp_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_reward_redemption_id_reward_redemptions_id_fk" FOREIGN KEY ("reward_redemption_id") REFERENCES "public"."reward_redemptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "store_bills_code_uidx" ON "store_bills" USING btree ("bill_code");--> statement-breakpoint
CREATE UNIQUE INDEX "store_bills_idempotency_uidx" ON "store_bills" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "store_bills_customer_billed_idx" ON "store_bills" USING btree ("customer_id","billed_at");--> statement-breakpoint
CREATE INDEX "store_bills_billed_at_idx" ON "store_bills" USING btree ("billed_at");