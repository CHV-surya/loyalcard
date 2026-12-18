ALTER TABLE "store_bills" ADD COLUMN "manual_bill_number" varchar(64);--> statement-breakpoint
ALTER TABLE "store_bills" ADD COLUMN "manual_bill_number_normalized" varchar(64);--> statement-breakpoint
CREATE UNIQUE INDEX "store_bills_manual_bill_num_norm_uidx" ON "store_bills" USING btree ("manual_bill_number_normalized");