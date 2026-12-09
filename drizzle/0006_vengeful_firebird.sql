ALTER TABLE `notifications` ADD `event_key` text;--> statement-breakpoint
ALTER TABLE `notifications` ADD `payload_json` text;--> statement-breakpoint
ALTER TABLE `notifications` ADD `attempt_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `notifications` ADD `last_attempt_at` integer;--> statement-breakpoint
ALTER TABLE `notifications` ADD `next_retry_at` integer;--> statement-breakpoint
ALTER TABLE `notifications` ADD `sent_at` integer;--> statement-breakpoint
CREATE INDEX `idx_notifications_status_retry` ON `notifications` (`status`,`next_retry_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_notifications_event_key` ON `notifications` (`event_key`) WHERE event_key IS NOT NULL;--> statement-breakpoint
ALTER TABLE `private_files` ADD `delete_status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_private_files_delete_status` ON `private_files` (`delete_status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_projects_pok_order` ON `projects` (`pok_order_id`) WHERE pok_order_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_support_entitlements_pok_order` ON `support_entitlements` (`pok_order_id`) WHERE pok_order_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_support_sessions_status` ON `support_sessions` (`status`,`started_at_utc`);