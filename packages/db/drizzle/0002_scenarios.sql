CREATE TABLE "scenarios" (
	"name" text PRIMARY KEY NOT NULL,
	"spec_json" jsonb NOT NULL,
	"baseline_run_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "scenario_name" text;