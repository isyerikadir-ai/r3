ALTER TABLE `service_products` ADD `detailed_description` text;--> statement-breakpoint
ALTER TABLE `service_products` ADD `discounted_price_kurus` integer;--> statement-breakpoint
ALTER TABLE `service_products` ADD `icon_name` text;--> statement-breakpoint
ALTER TABLE `service_products` ADD `is_featured` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `service_products` ADD `catalog_status` text DEFAULT 'pending_config' NOT NULL;