CREATE TABLE "campaign_execution_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"trigger_type" varchar(32) NOT NULL,
	"status" varchar(32) NOT NULL,
	"targeted_count" integer DEFAULT 0 NOT NULL,
	"notifications_created" integer DEFAULT 0 NOT NULL,
	"skipped_by_preferences" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"executed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "home_content_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"content_type" varchar(32) NOT NULL,
	"badge" varchar(64) NOT NULL,
	"title" varchar(160) NOT NULL,
	"subtitle" varchar(160),
	"summary" text NOT NULL,
	"accent_tone" varchar(24) DEFAULT 'ivory' NOT NULL,
	"image_url" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "last_executed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "last_execution_status" varchar(32);--> statement-breakpoint
ALTER TABLE "campaigns" ADD COLUMN "last_execution_error" text;--> statement-breakpoint
ALTER TABLE "campaign_execution_logs" ADD CONSTRAINT "campaign_execution_logs_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_content_items" ADD CONSTRAINT "home_content_items_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaign_execution_logs_campaign_idx" ON "campaign_execution_logs" USING btree ("campaign_id","executed_at");--> statement-breakpoint
CREATE INDEX "campaign_execution_logs_status_idx" ON "campaign_execution_logs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "home_content_items_type_active_idx" ON "home_content_items" USING btree ("content_type","is_active","sort_order");