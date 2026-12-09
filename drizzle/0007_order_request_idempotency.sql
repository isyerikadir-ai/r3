ALTER TABLE `orders` ADD `request_idempotency_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_request_idempotency_key` ON `orders` (`request_idempotency_key`);