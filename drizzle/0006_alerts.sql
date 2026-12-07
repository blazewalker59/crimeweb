CREATE TABLE `alert_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text NOT NULL,
	`channel` text NOT NULL,
	`status` text NOT NULL,
	`batch_key` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	FOREIGN KEY (`event_id`) REFERENCES `story_events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `alert_deliveries_pending_idx` ON `alert_deliveries` (`channel`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `alert_deliveries_once` ON `alert_deliveries` (`event_id`,`user_id`,`channel`);--> statement-breakpoint
CREATE TABLE `hark_sends` (
	`key` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`events` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`last_sent_at` integer,
	`failures` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscriptions_user_idx` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `story_alert_state` (
	`case_id` text PRIMARY KEY NOT NULL,
	`tellings` text NOT NULL,
	`broke_wide` integer NOT NULL,
	`ended` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `story_events` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text NOT NULL,
	`kind` text NOT NULL,
	`media_id` text,
	`dedupe_key` text NOT NULL,
	`payload` text NOT NULL,
	`fresh` integer NOT NULL,
	`detected_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `story_events_dedupe_key_unique` ON `story_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `story_events_case_idx` ON `story_events` (`case_id`);--> statement-breakpoint
ALTER TABLE `user_settings` ADD `alerts_enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `alert_new_chapter` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `alert_broke_wide` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `alert_ending` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `alert_new_stories` integer;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `hark_enabled` integer;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `hark_digest_only` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `quiet_start` integer;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `quiet_end` integer;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `time_zone` text;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `last_test_at` integer;--> statement-breakpoint
ALTER TABLE `user_story_settings` ADD `alert_new_chapter` integer;--> statement-breakpoint
ALTER TABLE `user_story_settings` ADD `alert_broke_wide` integer;--> statement-breakpoint
ALTER TABLE `user_story_settings` ADD `alert_ending` integer;