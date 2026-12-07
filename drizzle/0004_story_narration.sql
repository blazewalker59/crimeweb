CREATE TABLE `ai_usage` (
	`day` text NOT NULL,
	`purpose` text NOT NULL,
	`calls` integer DEFAULT 0 NOT NULL,
	`neurons` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `purpose`)
);
--> statement-breakpoint
CREATE TABLE `story_narration` (
	`case_id` text PRIMARY KEY NOT NULL,
	`input_hash` text,
	`model` text,
	`prompt_version` integer,
	`draft` text,
	`rejected` text,
	`generated_at` integer,
	`neurons` integer,
	`attempted_hash` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`requested_at` integer,
	`edits` text,
	`edited_by` text,
	`edited_at` integer,
	FOREIGN KEY (`case_id`) REFERENCES `cases`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`edited_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `story_narration_requested_idx` ON `story_narration` (`requested_at`);