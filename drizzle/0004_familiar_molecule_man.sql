CREATE TABLE `private_files` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_customer_id` text,
	`project_id` text,
	`ticket_id` text,
	`scope` text NOT NULL,
	`original_file_name` text NOT NULL,
	`r2_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sha256_hex` text NOT NULL,
	`uploaded_by_user_id` text,
	`uploaded_by_role` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`owner_customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `private_files_r2_key_unique` ON `private_files` (`r2_key`);--> statement-breakpoint
CREATE INDEX `idx_private_files_customer` ON `private_files` (`owner_customer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_private_files_ticket` ON `private_files` (`ticket_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_private_files_project` ON `private_files` (`project_id`,`created_at`);