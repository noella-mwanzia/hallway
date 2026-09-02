CREATE TYPE "public"."persona_status" AS ENUM('queued', 'running', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'synthesizing', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "apps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"base_url" text NOT NULL,
	"allowlist" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_key" text NOT NULL,
	"persona_id" uuid NOT NULL,
	"run_id" text NOT NULL,
	"step_idx" integer NOT NULL,
	"severity" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"detail" text NOT NULL,
	"ref" text,
	"url" text,
	"screenshot_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" text NOT NULL,
	"persona_key" text NOT NULL,
	"name" text NOT NULL,
	"profile_json" jsonb NOT NULL,
	"status" "persona_status" DEFAULT 'queued' NOT NULL,
	"outcome_json" jsonb,
	"usage_json" jsonb,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"trace_key" text,
	"video_key" text,
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" uuid,
	"url" text NOT NULL,
	"goal" text NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"config_json" jsonb NOT NULL,
	"report_json" jsonb,
	"error" text,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"persona_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"tool" text NOT NULL,
	"input_json" jsonb NOT NULL,
	"result_summary" text NOT NULL,
	"is_error" boolean DEFAULT false NOT NULL,
	"url" text,
	"thought" text,
	"screenshot_key" text,
	"at" timestamp with time zone NOT NULL,
	"duration_ms" integer
);
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_persona_id_personas_id_fk" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "issues_run_key_idx" ON "issues" USING btree ("run_id","issue_key");--> statement-breakpoint
CREATE INDEX "issues_run_idx" ON "issues" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "personas_run_key_idx" ON "personas" USING btree ("run_id","persona_key");--> statement-breakpoint
CREATE INDEX "runs_created_idx" ON "runs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "steps_persona_idx_idx" ON "steps" USING btree ("persona_id","idx");