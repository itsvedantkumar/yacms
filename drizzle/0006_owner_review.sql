ALTER TYPE "public"."role" ADD VALUE 'doctor';--> statement-breakpoint
CREATE TABLE "discharge_summaries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "discharge_summaries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"admission_id" integer NOT NULL,
	"version" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"discharge_date" date,
	"vitals" jsonb NOT NULL,
	"diagnosis" text NOT NULL,
	"treatment" text NOT NULL,
	"medicines" jsonb NOT NULL,
	"follow_up" text NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"signed_by" integer,
	"signed_at" timestamp with time zone,
	"signer_name" text,
	"signer_qualification" text,
	"signer_registration_no" text,
	CONSTRAINT "discharge_summaries_admission_version_unique" UNIQUE("admission_id","version"),
	CONSTRAINT "discharge_summaries_version_check" CHECK ("discharge_summaries"."version" > 0),
	CONSTRAINT "discharge_summaries_signed_check" CHECK (num_nulls("discharge_summaries"."signed_at", "discharge_summaries"."signed_by", "discharge_summaries"."signer_name") in (0, 3))
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "review_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "staff_billing" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "review_url" text;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "welcome_message" text;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "review_message" text;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "summary_diagnosis_text" text;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "summary_treatment_text" text;--> statement-breakpoint
ALTER TABLE "clinic_settings" ADD COLUMN "summary_follow_up_text" text;--> statement-breakpoint
ALTER TABLE "medicine_batches" ADD COLUMN "mfg_date" date;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "welcomed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "doctor_id" integer;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD CONSTRAINT "discharge_summaries_admission_id_admissions_id_fk" FOREIGN KEY ("admission_id") REFERENCES "public"."admissions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD CONSTRAINT "discharge_summaries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD CONSTRAINT "discharge_summaries_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD CONSTRAINT "discharge_summaries_signed_by_users_id_fk" FOREIGN KEY ("signed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_doctor_id_doctors_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."doctors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_doctor_id_unique" UNIQUE("doctor_id");--> statement-breakpoint
ALTER TABLE "medicine_batches" ADD CONSTRAINT "medicine_batches_mfg_date_check" CHECK ("medicine_batches"."mfg_date" is null or "medicine_batches"."mfg_date" <= "medicine_batches"."expiry");