CREATE TYPE "public"."discharge_type" AS ENUM('routine', 'lama', 'dopr', 'referred');--> statement-breakpoint
ALTER TABLE "discharge_summaries" ADD COLUMN "discharge_type" "discharge_type";