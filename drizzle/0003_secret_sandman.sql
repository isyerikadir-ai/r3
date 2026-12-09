CREATE TABLE `appointment_slot_locks` (
	`slot_start_utc` integer PRIMARY KEY NOT NULL,
	`appointment_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `public_inquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`inquiry_code` text NOT NULL,
	`access_token_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`subject` text NOT NULL,
	`category` text NOT NULL,
	`message` text NOT NULL,
	`source` text DEFAULT 'public_form' NOT NULL,
	`whatsapp_contact_ref` text,
	`status` text DEFAULT 'open' NOT NULL,
	`assigned_to_user_id` text,
	`staff_reply` text,
	`internal_note` text,
	`matched_customer_id` text,
	`linked_ticket_id` text,
	`ip_hash` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`assigned_to_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`matched_customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`linked_ticket_id`) REFERENCES `support_tickets`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `public_inquiries_inquiry_code_unique` ON `public_inquiries` (`inquiry_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `public_inquiries_access_token_hash_unique` ON `public_inquiries` (`access_token_hash`);--> statement-breakpoint
CREATE INDEX `idx_public_inquiries_status` ON `public_inquiries` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_public_inquiries_email` ON `public_inquiries` (`email`);--> statement-breakpoint
ALTER TABLE `appointments` ADD `appointment_code` text;--> statement-breakpoint
ALTER TABLE `appointments` ADD `assigned_to_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `appointments` ADD `cancellation_reason` text;--> statement-breakpoint
ALTER TABLE `appointments` ADD `cancelled_by_user_id` text REFERENCES users(id);--> statement-breakpoint
CREATE UNIQUE INDEX `appointments_appointment_code_unique` ON `appointments` (`appointment_code`);--> statement-breakpoint
ALTER TABLE `support_entitlements` ADD `granted_reason` text;--> statement-breakpoint
ALTER TABLE `support_entitlements` ADD `granted_by_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `support_sessions` ADD `appointment_id` text REFERENCES appointments(id);--> statement-breakpoint
ALTER TABLE `support_sessions` ADD `paused_at_utc` integer;--> statement-breakpoint
ALTER TABLE `support_sessions` ADD `paused_total_sec` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `support_sessions` ADD `billed_minutes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `support_sessions` ADD `billing_settled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `support_tickets` ADD `assigned_to_user_id` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `support_tickets` ADD `whatsapp_contact_ref` text;--> statement-breakpoint
ALTER TABLE `support_tickets` ADD `operator_notes` text;--> statement-breakpoint
ALTER TABLE `support_usage` ADD `idempotency_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `support_usage_idempotency_key_unique` ON `support_usage` (`idempotency_key`);