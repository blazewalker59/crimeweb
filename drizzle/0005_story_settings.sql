CREATE TABLE `user_story_settings` (
	`user_id` text NOT NULL,
	`case_id` text NOT NULL,
	`spoiler_shield` integer,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `case_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Carry every saved per-story shield across. watchlist.spoiler_shield stays
-- (additive migrations only) but is no longer read.
INSERT INTO `user_story_settings` (`user_id`, `case_id`, `spoiler_shield`, `updated_at`)
SELECT `user_id`, `case_id`, `spoiler_shield`, unixepoch() FROM `watchlist`
WHERE `spoiler_shield` IS NOT NULL;
