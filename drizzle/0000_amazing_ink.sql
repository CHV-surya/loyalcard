CREATE TYPE "public"."campaign_audience_type" AS ENUM('all', 'new', 'regular', 'vip', 'inactive', 'nearing_reward', 'available_vouchers', 'upcoming_birthdays');--> statement-breakpoint
CREATE TYPE "public"."campaign_category" AS ENUM('new_collections', 'festival_offers', 'birthday_rewards', 'loyalty_updates', 'special_invitations', 'general_announcements');--> statement-breakpoint
CREATE TYPE "public"."campaign_channel" AS ENUM('in_app', 'in_app_email_future', 'in_app_whatsapp_future');--> statement-breakpoint
CREATE TYPE "public"."campaign_status" AS ENUM('draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."customer_gender" AS ENUM('female', 'male', 'non_binary', 'prefer_not_to_say');--> statement-breakpoint
CREATE TYPE "public"."customer_status" AS ENUM('active', 'vip', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."customer_tier" AS ENUM('silver', 'gold', 'royal');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('active', 'suspended', 'archived');--> statement-breakpoint
CREATE TYPE "public"."notification_category" AS ENUM('new_collections', 'store_announcements', 'birthday_gifts', 'loyalty_updates', 'special_invitations');--> statement-breakpoint
CREATE TYPE "public"."reward_availability" AS ENUM('always', 'limited', 'seasonal');--> statement-breakpoint
CREATE TYPE "public"."reward_category" AS ENUM('signature_apparel', 'atelier_voucher', 'bespoke_service', 'vip_preview');--> statement-breakpoint
CREATE TYPE "public"."reward_status" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."reward_voucher_status" AS ENUM('eligible', 'redeemed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."staff_role_code" AS ENUM('admin', 'staff');--> statement-breakpoint
CREATE TYPE "public"."stamp_source" AS ENUM('qr_scan', 'manual_lookup', 'birthday_bonus', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."stamp_transaction_status" AS ENUM('completed', 'card_completed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."user_account_type" AS ENUM('store_staff', 'customer');--> statement-breakpoint
CREATE TABLE "auth_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(40) NOT NULL,
	"provider_account_id" varchar(255) NOT NULL,
	"password_hash" text,
	"email_verified_at" timestamp with time zone,
	"phone_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" "staff_role_code" NOT NULL,
	"name" varchar(64) NOT NULL,
	"description" text NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"designation" varchar(120) NOT NULL,
	"phone" varchar(32),
	"joined_at" date NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_type" "user_account_type" NOT NULL,
	"email" varchar(255) NOT NULL,
	"phone_normalized" varchar(20),
	"full_name" varchar(120) NOT NULL,
	"avatar_initials" varchar(8) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"full_name" varchar(120) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"phone_normalized" varchar(20) NOT NULL,
	"email" varchar(255) NOT NULL,
	"birthday" date NOT NULL,
	"gender" "customer_gender",
	"address" text,
	"preferred_style" varchar(160),
	"status" "customer_status" DEFAULT 'active' NOT NULL,
	"registration_date" date NOT NULL,
	"last_visit_date" date,
	"total_visits" integer DEFAULT 0 NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_profiles_total_visits_non_negative" CHECK ("customer_profiles"."total_visits" >= 0)
);
--> statement-breakpoint
CREATE TABLE "loyalty_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_code" varchar(32) NOT NULL,
	"qr_payload" varchar(64) NOT NULL,
	"tier" "customer_tier" DEFAULT 'silver' NOT NULL,
	"status" "membership_status" DEFAULT 'active' NOT NULL,
	"current_cycle_number" integer DEFAULT 1 NOT NULL,
	"current_stamps" integer DEFAULT 0 NOT NULL,
	"stamps_per_card" integer DEFAULT 8 NOT NULL,
	"lifetime_stamps_earned" integer DEFAULT 0 NOT NULL,
	"lifetime_rewards_redeemed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_memberships_stamps_non_negative" CHECK ("loyalty_memberships"."current_stamps" >= 0),
	CONSTRAINT "loyalty_memberships_stamps_within_card_limit" CHECK ("loyalty_memberships"."current_stamps" <= "loyalty_memberships"."stamps_per_card"),
	CONSTRAINT "loyalty_memberships_card_limit_positive" CHECK ("loyalty_memberships"."stamps_per_card" > 0),
	CONSTRAINT "loyalty_memberships_cycle_positive" CHECK ("loyalty_memberships"."current_cycle_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "stamp_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_code" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"membership_code_snapshot" varchar(32) NOT NULL,
	"customer_name_snapshot" varchar(120) NOT NULL,
	"cycle_number" integer NOT NULL,
	"stamps_issued" integer DEFAULT 1 NOT NULL,
	"previous_stamps" integer NOT NULL,
	"new_stamps" integer NOT NULL,
	"stamps_threshold_snapshot" integer DEFAULT 8 NOT NULL,
	"source" "stamp_source" DEFAULT 'qr_scan' NOT NULL,
	"status" "stamp_transaction_status" DEFAULT 'completed' NOT NULL,
	"staff_user_id" uuid,
	"staff_name_snapshot" varchar(120) NOT NULL,
	"staff_role_snapshot" "staff_role_code" NOT NULL,
	"purchase_amount_inr" numeric(12, 2),
	"purchase_note" varchar(255),
	"invoice_number" varchar(64),
	"reward_unlocked_title_snapshot" varchar(160),
	"idempotency_key" varchar(128),
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stamp_transactions_issued_positive" CHECK ("stamp_transactions"."stamps_issued" > 0),
	CONSTRAINT "stamp_transactions_bounds_valid" CHECK ("stamp_transactions"."previous_stamps" >= 0 AND "stamp_transactions"."new_stamps" <= "stamp_transactions"."stamps_threshold_snapshot"),
	CONSTRAINT "stamp_transactions_amount_non_negative" CHECK ("stamp_transactions"."purchase_amount_inr" IS NULL OR "stamp_transactions"."purchase_amount_inr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reward_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(120) NOT NULL,
	"subtitle" varchar(180) NOT NULL,
	"description" text NOT NULL,
	"category" "reward_category" NOT NULL,
	"required_stamps" integer NOT NULL,
	"validity_days" integer DEFAULT 60 NOT NULL,
	"availability" "reward_availability" DEFAULT 'always' NOT NULL,
	"resets_loyalty_cycle" boolean DEFAULT false NOT NULL,
	"status" "reward_status" DEFAULT 'active' NOT NULL,
	"image_preset" varchar(40) DEFAULT 'linen-shirt' NOT NULL,
	"image_url" text,
	"terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reward_definitions_stamps_positive" CHECK ("reward_definitions"."required_stamps" > 0),
	CONSTRAINT "reward_definitions_validity_positive" CHECK ("reward_definitions"."validity_days" >= 1)
);
--> statement-breakpoint
CREATE TABLE "reward_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"redemption_code" varchar(32) NOT NULL,
	"voucher_id" uuid NOT NULL,
	"voucher_code_snapshot" varchar(48) NOT NULL,
	"reward_id" uuid NOT NULL,
	"reward_name_snapshot" varchar(120) NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"membership_code_snapshot" varchar(32) NOT NULL,
	"customer_name_snapshot" varchar(120) NOT NULL,
	"stamps_used_snapshot" integer NOT NULL,
	"cycle_number" integer NOT NULL,
	"cycle_reset_applied" boolean DEFAULT false NOT NULL,
	"staff_user_id" uuid,
	"staff_name_snapshot" varchar(120) NOT NULL,
	"staff_role_snapshot" "staff_role_code" NOT NULL,
	"notes" text,
	"redeemed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voucher_code" varchar(48) NOT NULL,
	"reward_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"cycle_number" integer NOT NULL,
	"reward_name_snapshot" varchar(120) NOT NULL,
	"reward_category_snapshot" "reward_category" NOT NULL,
	"required_stamps_snapshot" integer NOT NULL,
	"resets_loyalty_cycle_snapshot" boolean DEFAULT false NOT NULL,
	"status" "reward_voucher_status" DEFAULT 'eligible' NOT NULL,
	"issued_date" date NOT NULL,
	"expiry_date" date NOT NULL,
	"redeemed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reward_vouchers_expiry_after_issue" CHECK ("reward_vouchers"."expiry_date" >= "reward_vouchers"."issued_date")
);
--> statement-breakpoint
CREATE TABLE "birthday_reward_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"birthday_year" integer NOT NULL,
	"bonus_stamp_awarded" boolean DEFAULT false NOT NULL,
	"stamp_transaction_id" uuid,
	"notification_id" uuid,
	"staff_user_id" uuid,
	"staff_name_snapshot" varchar(120) NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "birthday_reward_grants_year_sane" CHECK ("birthday_reward_grants"."birthday_year" >= 2024 AND "birthday_reward_grants"."birthday_year" <= 2100)
);
--> statement-breakpoint
CREATE TABLE "campaign_audiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	"skipped_by_preference" boolean DEFAULT false NOT NULL,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"title" varchar(160) NOT NULL,
	"message" text NOT NULL,
	"category" "campaign_category" NOT NULL,
	"audience_type" "campaign_audience_type" NOT NULL,
	"delivery_channel" "campaign_channel" DEFAULT 'in_app' NOT NULL,
	"status" "campaign_status" DEFAULT 'draft' NOT NULL,
	"banner_preset" varchar(40) DEFAULT 'winter-handloom' NOT NULL,
	"banner_url" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"launched_at" timestamp with time zone,
	"skipped_by_preferences_count" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"created_by_name_snapshot" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_end_after_start" CHECK ("campaigns"."ends_at" > "campaigns"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "customer_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid,
	"campaign_id" uuid,
	"category" "notification_category" NOT NULL,
	"category_label" varchar(64),
	"title" varchar(160) NOT NULL,
	"preview" varchar(280) NOT NULL,
	"details" text NOT NULL,
	"banner_url" text,
	"action_label" varchar(80),
	"action_href" varchar(255),
	"is_read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"dedupe_key" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"new_collections" boolean DEFAULT true NOT NULL,
	"store_announcements" boolean DEFAULT true NOT NULL,
	"birthday_gifts" boolean DEFAULT true NOT NULL,
	"loyalty_updates" boolean DEFAULT true NOT NULL,
	"special_invitations" boolean DEFAULT true NOT NULL,
	"proximity_offers" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_key" varchar(32) DEFAULT 'vastra_flagship' NOT NULL,
	"store_name" varchar(120) DEFAULT 'VASTRA' NOT NULL,
	"tagline" varchar(160) DEFAULT 'Style. Loyalty. Rewards.' NOT NULL,
	"store_title" varchar(160) DEFAULT 'VASTRA Atelier & Flagship' NOT NULL,
	"location" varchar(255) DEFAULT 'Flagship Boutique, Indiranagar, Bengaluru' NOT NULL,
	"hours" varchar(160) DEFAULT '10:30 AM – 8:30 PM · Open All Days' NOT NULL,
	"support_phone" varchar(40) DEFAULT '+91 80 4128 9400' NOT NULL,
	"support_email" varchar(160) DEFAULT 'concierge@vastraatelier.in' NOT NULL,
	"stamps_per_purchase" integer DEFAULT 1 NOT NULL,
	"stamps_per_card" integer DEFAULT 8 NOT NULL,
	"completion_reward_title" varchar(160) DEFAULT '1 Free Signature Linen Shirt' NOT NULL,
	"duplicate_stamp_cooldown_seconds" integer DEFAULT 45 NOT NULL,
	"birthday_campaign_enabled" boolean DEFAULT true NOT NULL,
	"birthday_title" varchar(160) DEFAULT 'Happy Birthday from VASTRA Atelier!' NOT NULL,
	"birthday_message" text DEFAULT 'Wishing you a joyful birthday month. Visit our flagship boutique for a complimentary artisanal silk care gift and celebrate in style.' NOT NULL,
	"birthday_reward_highlight" varchar(200) DEFAULT 'Complimentary Silk Care Gift + Optional 1 Bonus Stamp' NOT NULL,
	"birthday_grant_bonus_stamp" boolean DEFAULT true NOT NULL,
	"birthday_lookahead_days" integer DEFAULT 35 NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_settings_stamps_per_purchase_positive" CHECK ("store_settings"."stamps_per_purchase" >= 1),
	CONSTRAINT "store_settings_stamps_per_card_positive" CHECK ("store_settings"."stamps_per_card" >= 1),
	CONSTRAINT "store_settings_cooldown_non_negative" CHECK ("store_settings"."duplicate_stamp_cooldown_seconds" >= 0)
);
--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD CONSTRAINT "loyalty_memberships_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_transactions" ADD CONSTRAINT "stamp_transactions_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_transactions" ADD CONSTRAINT "stamp_transactions_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stamp_transactions" ADD CONSTRAINT "stamp_transactions_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_definitions" ADD CONSTRAINT "reward_definitions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_voucher_id_reward_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."reward_vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_reward_id_reward_definitions_id_fk" FOREIGN KEY ("reward_id") REFERENCES "public"."reward_definitions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_redemptions" ADD CONSTRAINT "reward_redemptions_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD CONSTRAINT "reward_vouchers_reward_id_reward_definitions_id_fk" FOREIGN KEY ("reward_id") REFERENCES "public"."reward_definitions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD CONSTRAINT "reward_vouchers_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_vouchers" ADD CONSTRAINT "reward_vouchers_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_reward_grants" ADD CONSTRAINT "birthday_reward_grants_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_reward_grants" ADD CONSTRAINT "birthday_reward_grants_membership_id_loyalty_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."loyalty_memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_reward_grants" ADD CONSTRAINT "birthday_reward_grants_stamp_transaction_id_stamp_transactions_id_fk" FOREIGN KEY ("stamp_transaction_id") REFERENCES "public"."stamp_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_reward_grants" ADD CONSTRAINT "birthday_reward_grants_notification_id_customer_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."customer_notifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "birthday_reward_grants" ADD CONSTRAINT "birthday_reward_grants_staff_user_id_users_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_audiences" ADD CONSTRAINT "campaign_audiences_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_audiences" ADD CONSTRAINT "campaign_audiences_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD CONSTRAINT "customer_notifications_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD CONSTRAINT "customer_notifications_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identities_provider_account_uidx" ON "auth_identities" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE INDEX "auth_identities_user_id_idx" ON "auth_identities" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_code_uidx" ON "roles" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_profiles_user_id_uidx" ON "staff_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_profiles_role_id_idx" ON "staff_profiles" USING btree ("role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uidx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_normalized_uidx" ON "users" USING btree ("phone_normalized");--> statement-breakpoint
CREATE INDEX "users_account_type_idx" ON "users" USING btree ("account_type");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_profiles_phone_normalized_uidx" ON "customer_profiles" USING btree ("phone_normalized");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_profiles_user_id_uidx" ON "customer_profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "customer_profiles_email_idx" ON "customer_profiles" USING btree ("email");--> statement-breakpoint
CREATE INDEX "customer_profiles_status_idx" ON "customer_profiles" USING btree ("status");--> statement-breakpoint
CREATE INDEX "customer_profiles_registration_date_idx" ON "customer_profiles" USING btree ("registration_date");--> statement-breakpoint
CREATE INDEX "customer_profiles_last_visit_date_idx" ON "customer_profiles" USING btree ("last_visit_date");--> statement-breakpoint
CREATE INDEX "customer_profiles_birthday_idx" ON "customer_profiles" USING btree ("birthday");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_memberships_customer_id_uidx" ON "loyalty_memberships" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_memberships_code_uidx" ON "loyalty_memberships" USING btree ("membership_code");--> statement-breakpoint
CREATE UNIQUE INDEX "loyalty_memberships_qr_payload_uidx" ON "loyalty_memberships" USING btree ("qr_payload");--> statement-breakpoint
CREATE INDEX "loyalty_memberships_tier_idx" ON "loyalty_memberships" USING btree ("tier");--> statement-breakpoint
CREATE INDEX "loyalty_memberships_current_stamps_idx" ON "loyalty_memberships" USING btree ("current_stamps");--> statement-breakpoint
CREATE UNIQUE INDEX "stamp_transactions_code_uidx" ON "stamp_transactions" USING btree ("transaction_code");--> statement-breakpoint
CREATE UNIQUE INDEX "stamp_transactions_idempotency_uidx" ON "stamp_transactions" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "stamp_transactions_customer_issued_idx" ON "stamp_transactions" USING btree ("customer_id","issued_at");--> statement-breakpoint
CREATE INDEX "stamp_transactions_membership_cycle_idx" ON "stamp_transactions" USING btree ("membership_id","cycle_number");--> statement-breakpoint
CREATE INDEX "stamp_transactions_status_idx" ON "stamp_transactions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "stamp_transactions_issued_at_idx" ON "stamp_transactions" USING btree ("issued_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_definitions_slug_uidx" ON "reward_definitions" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "reward_definitions_status_idx" ON "reward_definitions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "reward_definitions_required_stamps_idx" ON "reward_definitions" USING btree ("required_stamps");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_redemptions_code_uidx" ON "reward_redemptions" USING btree ("redemption_code");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_redemptions_voucher_id_uidx" ON "reward_redemptions" USING btree ("voucher_id");--> statement-breakpoint
CREATE INDEX "reward_redemptions_customer_redeemed_idx" ON "reward_redemptions" USING btree ("customer_id","redeemed_at");--> statement-breakpoint
CREATE INDEX "reward_redemptions_reward_id_idx" ON "reward_redemptions" USING btree ("reward_id");--> statement-breakpoint
CREATE INDEX "reward_redemptions_redeemed_at_idx" ON "reward_redemptions" USING btree ("redeemed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_vouchers_code_uidx" ON "reward_vouchers" USING btree ("voucher_code");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_vouchers_customer_reward_cycle_uidx" ON "reward_vouchers" USING btree ("customer_id","reward_id","cycle_number");--> statement-breakpoint
CREATE INDEX "reward_vouchers_customer_status_idx" ON "reward_vouchers" USING btree ("customer_id","status");--> statement-breakpoint
CREATE INDEX "reward_vouchers_expiry_date_idx" ON "reward_vouchers" USING btree ("expiry_date");--> statement-breakpoint
CREATE UNIQUE INDEX "birthday_reward_grants_customer_year_uidx" ON "birthday_reward_grants" USING btree ("customer_id","birthday_year");--> statement-breakpoint
CREATE INDEX "birthday_reward_grants_year_idx" ON "birthday_reward_grants" USING btree ("birthday_year");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_audiences_campaign_customer_uidx" ON "campaign_audiences" USING btree ("campaign_id","customer_id");--> statement-breakpoint
CREATE INDEX "campaign_audiences_customer_id_idx" ON "campaign_audiences" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "campaigns_status_idx" ON "campaigns" USING btree ("status");--> statement-breakpoint
CREATE INDEX "campaigns_category_idx" ON "campaigns" USING btree ("category");--> statement-breakpoint
CREATE INDEX "campaigns_starts_at_idx" ON "campaigns" USING btree ("starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_notifications_dedupe_key_uidx" ON "customer_notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "customer_notifications_customer_read_idx" ON "customer_notifications" USING btree ("customer_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX "customer_notifications_campaign_id_idx" ON "customer_notifications" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "customer_notifications_category_idx" ON "customer_notifications" USING btree ("category");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preferences_customer_id_uidx" ON "notification_preferences" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "store_settings_store_key_uidx" ON "store_settings" USING btree ("store_key");