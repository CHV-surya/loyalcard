CREATE TYPE "public"."instagram_content_type" AS ENUM('reel', 'post');--> statement-breakpoint
CREATE TYPE "public"."instagram_update_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "instagram_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(160) NOT NULL,
	"caption" text NOT NULL,
	"instagram_url" varchar(500) NOT NULL,
	"content_type" "instagram_content_type" DEFAULT 'reel' NOT NULL,
	"thumbnail_url" text,
	"status" "instagram_update_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by_user_id" uuid,
	"published_by_name_snapshot" varchar(120),
	"notified_customers_count" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"created_by_name_snapshot" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instagram_updates_notified_non_negative" CHECK ("instagram_updates"."notified_customers_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "customer_notifications" ALTER COLUMN "action_href" SET DATA TYPE varchar(500);--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "store_name" SET DEFAULT 'MANHAR';--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "store_title" SET DEFAULT 'MANHAR Atelier & Flagship';--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "support_email" SET DEFAULT 'concierge@manharatelier.in';--> statement-breakpoint
ALTER TABLE "store_settings" ALTER COLUMN "birthday_title" SET DEFAULT 'Happy Birthday from MANHAR Atelier!';--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD COLUMN "instagram_update_id" uuid;--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD CONSTRAINT "instagram_updates_published_by_user_id_users_id_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_updates" ADD CONSTRAINT "instagram_updates_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instagram_updates_status_idx" ON "instagram_updates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "instagram_updates_published_at_idx" ON "instagram_updates" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "instagram_updates_created_at_idx" ON "instagram_updates" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "customer_notifications" ADD CONSTRAINT "customer_notifications_instagram_update_id_instagram_updates_id_fk" FOREIGN KEY ("instagram_update_id") REFERENCES "public"."instagram_updates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_notifications_instagram_update_id_idx" ON "customer_notifications" USING btree ("instagram_update_id");