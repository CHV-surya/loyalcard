CREATE TYPE "public"."registration_approval_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'REJECTED');--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "approval_status" "registration_approval_status" DEFAULT 'APPROVED' NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "registration_requested_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "approved_by_name_snapshot" varchar(120);--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rejected_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rejected_by_name_snapshot" varchar(120);--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_rejected_by_user_id_users_id_fk" FOREIGN KEY ("rejected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_profiles_approval_status_idx" ON "customer_profiles" USING btree ("approval_status");