CREATE TYPE "public"."photo_kind" AS ENUM('supplier_bill', 'prescription');--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" integer,
	"created_by" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"content" "bytea" NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"expires_at" timestamp with time zone,
	"draft_id" uuid,
	"kind" "photo_kind",
	"delivery_id" uuid,
	"patient_id" integer,
	"page" integer,
	"written_on" date,
	CONSTRAINT "photos_kept_check" CHECK ((("photos"."kind" is null and "photos"."expires_at" is not null and "photos"."link_id" is not null
        and "photos"."delivery_id" is null and "photos"."patient_id" is null)
      or ("photos"."kind" = 'supplier_bill' and "photos"."expires_at" is null
        and "photos"."delivery_id" is not null and "photos"."patient_id" is null)
      or ("photos"."kind" = 'prescription' and "photos"."expires_at" is null
        and "photos"."patient_id" is not null and "photos"."written_on" is not null and "photos"."delivery_id" is null)) is true)
);
--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_link_id_assistant_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."assistant_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_delivery_idx" ON "photos" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX "photos_patient_idx" ON "photos" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "photos_link_created_at_idx" ON "photos" USING btree ("link_id","created_at");