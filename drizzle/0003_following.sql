CREATE TABLE `user_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`spoiler_shield` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `watchlist` ADD `last_seen_at` integer;--> statement-breakpoint
ALTER TABLE `watchlist` ADD `spoiler_shield` integer;