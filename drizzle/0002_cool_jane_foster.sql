CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`service_product_id` text,
	`product_snapshot_id` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unit_price_kurus` integer NOT NULL,
	`total_kurus` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_product_id`) REFERENCES `service_products`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`product_snapshot_id`) REFERENCES `service_product_snapshots`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_order_items_order` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`order_code` text NOT NULL,
	`customer_id` text NOT NULL,
	`customer_code` text NOT NULL,
	`customer_email_snapshot` text NOT NULL,
	`status` text DEFAULT 'pending_payment' NOT NULL,
	`fulfillment_status` text DEFAULT 'awaiting_payment' NOT NULL,
	`match_status` text DEFAULT 'unmatched' NOT NULL,
	`total_amount_kurus` integer NOT NULL,
	`currency` text DEFAULT 'TRY' NOT NULL,
	`shopier_order_id` text,
	`shopier_checkout_url_used` text,
	`checkout_redirected_at` integer,
	`paid_at` integer,
	`review_reason` text,
	`review_evidence_ref` text,
	`reviewed_by_user_id` text,
	`reviewed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_code_unique` ON `orders` (`order_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_shopier_order_id_unique` ON `orders` (`shopier_order_id`);--> statement-breakpoint
CREATE INDEX `idx_pok_orders_customer` ON `orders` (`customer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_pok_orders_status` ON `orders` (`status`,`match_status`);--> statement-breakpoint
CREATE TABLE `shopier_webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`delivery_key` text NOT NULL,
	`event_type` text NOT NULL,
	`shopier_order_id` text,
	`shopier_refund_id` text,
	`pok_order_id` text,
	`signature_valid` integer NOT NULL,
	`processing_status` text NOT NULL,
	`error_reason` text,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`sanitized_summary_json` text,
	`received_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`processed_at` integer,
	FOREIGN KEY (`pok_order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shopier_webhook_events_delivery_key_unique` ON `shopier_webhook_events` (`delivery_key`);--> statement-breakpoint
CREATE INDEX `idx_webhook_events_shopier_order` ON `shopier_webhook_events` (`shopier_order_id`,`event_type`);--> statement-breakpoint
CREATE INDEX `idx_webhook_events_status` ON `shopier_webhook_events` (`processing_status`,`received_at`);--> statement-breakpoint
ALTER TABLE `payments` ADD `pok_order_id` text REFERENCES orders(id);--> statement-breakpoint
ALTER TABLE `payments` ADD `shopier_order_id` text;--> statement-breakpoint
ALTER TABLE `payments` ADD `verification_method` text DEFAULT 'webhook_hmac_and_api' NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `details_json` text;--> statement-breakpoint
ALTER TABLE `payments` ADD `created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `pok_order_id` text REFERENCES orders(id);--> statement-breakpoint
ALTER TABLE `refunds` ADD `pok_order_id` text REFERENCES orders(id);--> statement-breakpoint
ALTER TABLE `refunds` ADD `shopier_refund_id` text;--> statement-breakpoint
ALTER TABLE `refunds` ADD `shopier_order_id` text;--> statement-breakpoint
ALTER TABLE `refunds` ADD `currency` text DEFAULT 'TRY' NOT NULL;--> statement-breakpoint
ALTER TABLE `refunds` ADD `shopier_status` text;--> statement-breakpoint
CREATE UNIQUE INDEX `refunds_shopier_refund_id_unique` ON `refunds` (`shopier_refund_id`);--> statement-breakpoint
ALTER TABLE `service_products` ADD `shopier_checkout_url` text;--> statement-breakpoint
ALTER TABLE `shopier_orders` ADD `pok_order_id` text REFERENCES orders(id);--> statement-breakpoint
ALTER TABLE `shopier_orders` ADD `buyer_email` text;--> statement-breakpoint
ALTER TABLE `shopier_orders` ADD `buyer_note` text;--> statement-breakpoint
ALTER TABLE `support_entitlements` ADD `pok_order_id` text REFERENCES orders(id);