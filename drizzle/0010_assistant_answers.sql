ALTER TABLE "appointments" ADD COLUMN "assistant_link_id" integer;--> statement-breakpoint
ALTER TABLE "assistant_links" ADD COLUMN "extended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assistant_links" ADD COLUMN "extended_by" integer;--> statement-breakpoint
ALTER TABLE "assistant_links" ADD COLUMN "names_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assistant_links" ADD COLUMN "names_count" integer;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_assistant_link_id_assistant_links_id_fk" FOREIGN KEY ("assistant_link_id") REFERENCES "public"."assistant_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_links" ADD CONSTRAINT "assistant_links_extended_by_users_id_fk" FOREIGN KEY ("extended_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;