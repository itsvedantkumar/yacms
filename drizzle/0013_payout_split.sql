CREATE TABLE "payout_heads" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payout_heads_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"picks_doctor" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payout_split_rows" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "payout_split_rows_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"admission_id" integer NOT NULL,
	"head_id" integer NOT NULL,
	"doctor_id" integer,
	"amount_paise" bigint NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_split_rows_amount_check" CHECK ("payout_split_rows"."amount_paise" > 0)
);
--> statement-breakpoint
ALTER TABLE "payout_split_rows" ADD CONSTRAINT "payout_split_rows_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_split_rows" ADD CONSTRAINT "payout_split_rows_head_id_payout_heads_id_fk" FOREIGN KEY ("head_id") REFERENCES "public"."payout_heads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_split_rows" ADD CONSTRAINT "payout_split_rows_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_split_rows" ADD CONSTRAINT "payout_split_rows_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payout_heads_name" ON "payout_heads" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "payout_split_rows_admission_idx" ON "payout_split_rows" USING btree ("admission_id");--> statement-breakpoint
-- The first heads of every clinic; the owner changes the list in Settings.
INSERT INTO "payout_heads" ("name", "picks_doctor") VALUES ('Surgeon', true), ('Anaesthetist', false), ('Instrument rental', false);
