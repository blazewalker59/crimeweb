-- Sources declare a case scope (ADR-0005). Additive only: every existing row
-- gets case_scope 'episode', which is exactly today's per-item extraction, and
-- the other three columns are nullable. Safe for the old Worker to keep
-- serving against while the deploy finishes.

ALTER TABLE `sources` ADD `case_scope` text DEFAULT 'episode' NOT NULL;--> statement-breakpoint
ALTER TABLE `sources` ADD `overview` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `tmdb_status` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `refreshed_at` integer;