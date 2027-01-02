ALTER TABLE "bill_items" ADD COLUMN "added_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bill_items" ADD COLUMN "request_id" uuid;--> statement-breakpoint
CREATE INDEX "bill_items_request_idx" ON "bill_items" USING btree ("request_id");