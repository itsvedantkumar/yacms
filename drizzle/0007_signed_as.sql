ALTER TABLE "discharge_summaries" ADD COLUMN "patient_name" text;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "patient_sex" "sex";--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "patient_dob" date;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "doctor_name" text;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "doctor_qualification" text;--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "seller" jsonb;