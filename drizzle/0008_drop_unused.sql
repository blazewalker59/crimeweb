-- ADR-0009 cleanup: tables nothing has read or written since back-to-basics
-- (Following, the spoiler shield's settings, AI narration, alerts), and the
-- index behind the removed Heat ranking. alert_deliveries goes before
-- story_events, its FK parent. No kept table references any of these, so
-- nothing cascades. cases.last_coverage_at and cases.source_count_90d stay
-- until the next migration: the Worker live while this one runs still
-- selects them.
DROP TABLE `alert_deliveries`;--> statement-breakpoint
DROP TABLE `hark_sends`;--> statement-breakpoint
DROP TABLE `push_subscriptions`;--> statement-breakpoint
DROP TABLE `story_alert_state`;--> statement-breakpoint
DROP TABLE `story_events`;--> statement-breakpoint
DROP TABLE `story_narration`;--> statement-breakpoint
DROP TABLE `user_media_state`;--> statement-breakpoint
DROP TABLE `user_settings`;--> statement-breakpoint
DROP TABLE `user_story_settings`;--> statement-breakpoint
DROP TABLE `watchlist`;--> statement-breakpoint
DROP INDEX `cases_heat_idx`;