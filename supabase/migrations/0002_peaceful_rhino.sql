ALTER TABLE "rateLimit" DROP CONSTRAINT "rateLimit_pkey";--> statement-breakpoint
ALTER TABLE "rateLimit" ALTER COLUMN "lastRequest" TYPE bigint USING (extract(epoch from "lastRequest") * 1000)::bigint;--> statement-breakpoint
ALTER TABLE "rateLimit" ADD COLUMN "id" text;--> statement-breakpoint
UPDATE "rateLimit" SET "id" = "key";--> statement-breakpoint
ALTER TABLE "rateLimit" ALTER COLUMN "id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "rateLimit" ADD PRIMARY KEY ("id");--> statement-breakpoint
ALTER TABLE "rateLimit" ADD CONSTRAINT "rateLimit_key_unique" UNIQUE("key");