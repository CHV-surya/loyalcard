ALTER TABLE "store_bills" ADD COLUMN "regular_items_amount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "offer_items_amount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "manhar_offer_discount_inr" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_regular_items_non_negative" CHECK ("store_bills"."regular_items_amount_inr" >= 0);--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_offer_items_non_negative" CHECK ("store_bills"."offer_items_amount_inr" >= 0);--> statement-breakpoint
ALTER TABLE "store_bills" ADD CONSTRAINT "store_bills_manhar_offer_discount_non_negative" CHECK ("store_bills"."manhar_offer_discount_inr" >= 0);