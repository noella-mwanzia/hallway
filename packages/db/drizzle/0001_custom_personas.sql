CREATE TABLE "custom_personas" (
	"id" text PRIMARY KEY NOT NULL,
	"profile_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
