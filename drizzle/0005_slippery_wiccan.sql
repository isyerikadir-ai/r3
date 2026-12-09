CREATE TABLE `rate_limit_buckets` (
	`bucket_key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at_ms` integer NOT NULL,
	`updated_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_rate_limit_reset_at` ON `rate_limit_buckets` (`reset_at_ms`);--> statement-breakpoint
CREATE TABLE `turnstile_used_tokens` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`hostname` text,
	`expires_at_ms` integer NOT NULL,
	`created_at_ms` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_turnstile_used_expires` ON `turnstile_used_tokens` (`expires_at_ms`);