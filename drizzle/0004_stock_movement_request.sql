ALTER TABLE "stock_movements" ADD COLUMN "request_id" uuid;--> statement-breakpoint
CREATE INDEX "stock_movements_request_idx" ON "stock_movements" USING btree ("request_id");