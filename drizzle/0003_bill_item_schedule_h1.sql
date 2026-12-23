ALTER TABLE "bill_items" ADD COLUMN "schedule_h1" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Lines sold before this column: the best that is known is the flag of today.
UPDATE "bill_items" SET "schedule_h1" = true FROM "medicines" WHERE "medicines"."id" = "bill_items"."medicine_id" AND "medicines"."schedule_h1";
