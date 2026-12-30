CREATE TABLE `visitor_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`digest` text,
	`created_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`email`) REFERENCES `approved_visitors`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `visitor_code_time` ON `visitor_codes` (`email`,`created_at`);--> statement-breakpoint
ALTER TABLE `visitor_sessions` ADD `verified_at` integer;