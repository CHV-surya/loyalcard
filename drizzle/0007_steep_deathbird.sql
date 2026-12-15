CREATE TABLE "push_delivery_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid,
	"subscription_id" uuid,
	"customer_id" uuid NOT NULL,
	"endpoint_snapshot" text NOT NULL,
	"dedupe_key" varchar(200) NOT NULL,
	"status" varchar(32) NOT NULL,
	"http_status" integer,
	"error_message" text,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"user_id" uuid,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" varchar(400),
	"device_label" varchar(120),
	"platform" varchar(32) DEFAULT 'unknown' NOT NULL,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"last_success_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD COLUMN "push_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "push_delivery_logs" ADD CONSTRAINT "push_delivery_logs_notification_id_customer_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."customer_notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_delivery_logs" ADD CONSTRAINT "push_delivery_logs_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_delivery_logs" ADD CONSTRAINT "push_delivery_logs_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_customer_id_customer_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_delivery_logs_dedupe_key_uidx" ON "push_delivery_logs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "push_delivery_logs_notification_idx" ON "push_delivery_logs" USING btree ("notification_id");--> statement-breakpoint
CREATE INDEX "push_delivery_logs_customer_attempted_idx" ON "push_delivery_logs" USING btree ("customer_id","attempted_at");--> statement-breakpoint
CREATE INDEX "push_delivery_logs_status_idx" ON "push_delivery_logs" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_uidx" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_customer_status_idx" ON "push_subscriptions" USING btree ("customer_id","status");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");