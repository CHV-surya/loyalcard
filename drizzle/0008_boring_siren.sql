CREATE TABLE "membership_upgrade_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_code" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"customer_name_snapshot" varchar(120) NOT NULL,
	"membership_code_snapshot" varchar(32) NOT NULL,
	"customer_phone_snapshot" varchar(40) NOT NULL,
	"current_tier" "membership_tier_code" NOT NULL,
	"requested_tier" "membership_tier_code" NOT NULL,
	"amount_inr" numeric(10, 2) NOT NULL,
	"status" varchar(24) DEFAULT 'pending' NOT NULL,
	"payment_method" varchar(32) DEFAULT 'phonepe_upi_qr' NOT NULL,
	"customer_note" text,
	"reviewed_by_user_id" uuid,
	"reviewed_by_name_snapshot" varchar(120),
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_upgrade_requests_amount_positive" CHECK ("membership_upgrade_requests"."amount_inr" > 0)
);
--> statement-breakpoint
CREATE TABLE "birthday_benefit_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"bill_id" uuid,
	"birthday_year" integer NOT NULL,
	"membership_tier_snapshot" varchar(24) NOT NULL,
	"benefit_mode_snapshot" varchar(32) DEFAULT 'capped_credit' NOT NULL,
	"benefit_cap_inr" numeric(10, 2) NOT NULL,
	"benefit_applied_inr" numeric(10, 2) NOT NULL,
	"staff_user_id" uuid,
	"staff_name_snapshot" varchar(120) NOT NULL,
	"redeemed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "birthday_benefit_redemptions_year_sane" CHECK ("birthday_benefit_redemptions"."birthday_year" >= 2024 AND "birthday_benefit_redemptions"."birthday_year" <= 2100),
	CONSTRAINT "birthday_benefit_redemptions_applied_non_negative" CHECK ("birthday_benefit_redemptions"."benefit_applied_inr" >= 0)
);
--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "tagline" SET DEFAULT 'MANHAR Shopping Mall';--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "store_title" SET DEFAULT 'MANHAR Shopping Mall';--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD COLUMN "video_preview_url" text;--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD COLUMN "video_preview_object_key" varchar(255);--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD COLUMN "video_preview_duration_ms" integer;--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD COLUMN "video_preview_mime_type" varchar(80);--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD COLUMN "video_preview_size_bytes" integer;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "manhar_discount_percent_snapshot" numeric(5, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "membership_benefit_share_percent_snapshot" numeric(5, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "manhar_base_discount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "manhar_member_discount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "birthday_benefit_applied" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "birthday_benefit_mode_snapshot" varchar(32);--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "birthday_benefit_amount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "voucher_discount_amount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "manhar_discount_percent" numeric(5, 2) DEFAULT '10.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "store_timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "birthday_benefit_mode" varchar(32) DEFAULT 'capped_credit' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "phonepe_qr_image_url" text;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "admin_whatsapp_number" varchar(32) DEFAULT '+918041289400' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_upgrade_requests" ADD CONSTRAINT "membership_upgrade_requests_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_upgrade_requests" ADD CONSTRAINT "membership_upgrade_requests_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_upgrade_requests" ADD CONSTRAINT "membership_upgrade_requests_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_benefit_redemptions" ADD CONSTRAINT "birthday_benefit_redemptions_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_benefit_redemptions" ADD CONSTRAINT "birthday_benefit_redemptions_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_benefit_redemptions" ADD CONSTRAINT "birthday_benefit_redemptions_bill_id_store_bills_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."store_bills"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_benefit_redemptions" ADD CONSTRAINT "birthday_benefit_redemptions_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "membership_upgrade_requests_code_uidx" ON "membership_upgrade_requests" USING btree ("request_code");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_upgrade_requests_pending_uidx" ON "membership_upgrade_requests" USING btree ("customer_id","requested_tier") WHERE "membership_upgrade_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "membership_upgrade_requests_customer_idx" ON "membership_upgrade_requests" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE INDEX "membership_upgrade_requests_status_idx" ON "membership_upgrade_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "birthday_benefit_redemptions_customer_year_uidx" ON "birthday_benefit_redemptions" USING btree ("customer_id","birthday_year");--> statement-breakpoint
CREATE INDEX "birthday_benefit_redemptions_bill_idx" ON "birthday_benefit_redemptions" USING btree ("bill_id");--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_manhar_discount_range" CHECK ("store_settings"."manhar_discount_percent" >= 0 AND "store_settings"."manhar_discount_percent" <= 100);