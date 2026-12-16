ALTER TYPE "public"."membership_status" ADD VALUE 'inactive' BEFORE 'suspended';--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD COLUMN "last_qualifying_activity_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "loyalty_memberships" ADD COLUMN "inactivated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "membership_upgrade_requests" ADD COLUMN "new_membership_fee_inr" numeric(10, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "membership_upgrade_requests" ADD COLUMN "existing_fee_paid_inr" numeric(10, 2) DEFAULT '0.00' NOT NULL;