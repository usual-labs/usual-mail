-- Tasks and the corrections log (the owner's requests of 2026-12-05; docs/contract.md, "Tasks", and docs/contract-ai.md,
-- "Corrections"). A new table and columns only, no table rebuild (on Cloudflare a rebuild would cascade): the AI's
-- checked task (`task_ai`), a person's, agent's or rule's newest choice (`task_choice`), the task served, worked out from
-- both (`task`), the one-off ask for a task alone (`task_again`, marked at the first start by `ai/ask-again.ts` under
-- `server_state.tasks_asked_again`), a partial index for the Tasks list, and `ai_corrections`, one row each time someone
-- overrode the AI. Nothing is filled here: every thread has no task until the AI answers, and the log starts empty.
CREATE TABLE `ai_corrections` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`inbox_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`kind` text NOT NULL,
	`by` text NOT NULL,
	`actor` text,
	`category` text NOT NULL,
	`ai_value` text NOT NULL,
	`new_value` text NOT NULL,
	`model` text,
	`prompt` text,
	FOREIGN KEY (`inbox_id`) REFERENCES `inboxes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_corrections_at` ON `ai_corrections` (`at`);--> statement-breakpoint
CREATE INDEX `ai_corrections_inbox` ON `ai_corrections` (`inbox_id`,`at`);--> statement-breakpoint
ALTER TABLE `server_state` ADD `tasks_asked_again` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `task_ai` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `task_choice` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `task` text;--> statement-breakpoint
ALTER TABLE `threads` ADD `task_again` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `threads_tasks` ON `threads` (`inbox_id`,`last_message_at`) WHERE task IS NOT NULL;