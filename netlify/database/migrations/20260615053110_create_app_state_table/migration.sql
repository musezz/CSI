CREATE TABLE "app_state" (
	"id" integer PRIMARY KEY,
	"logs" jsonb NOT NULL,
	"batches" jsonb NOT NULL,
	"handlers" jsonb NOT NULL,
	"activity" jsonb NOT NULL,
	"notifications" jsonb NOT NULL,
	"inventory" jsonb NOT NULL,
	"formulas" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
