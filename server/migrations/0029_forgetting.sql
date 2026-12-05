-- What a removed thread keeps, and how soon it is forgotten (the narrow review of 7b8d1a6). An index for the action
-- records whose picture names a sender (`senderPicture`, sync/forget.ts): forgetting a thread reads its sender's allow
-- and block records by it, not every record of the inbox (the first settle of a large store took seconds). Migration
-- 0028's triggers again: the thread's now also for a removed thread that keeps only its participants, the inbox's also
-- for an inbox deleted while a brief keeps a section of it (this version clears both first). FTS5's secure-delete, so a
-- deleted search entry's words leave the index's pages when it is deleted, not at a later merge (SQLite 3.44 and later:
-- libSQL's 3.45 and the Durable Object's SQLite have it). Additive: an older version opens the store as before.
CREATE INDEX `actions_sender` ON `actions` (`inbox_id`,json_extract(`before`, '$.sender.email'));--> statement-breakpoint
DROP TRIGGER IF EXISTS `threads_tasks_unsettled`;--> statement-breakpoint
CREATE TRIGGER `threads_tasks_unsettled` AFTER UPDATE ON `threads` WHEN (NEW.removed = 1 AND (NEW.subject <> '' OR NEW.snippet <> '' OR NEW.participants <> '[]' OR NEW.summary IS NOT NULL OR NEW.payment IS NOT NULL OR NEW.event IS NOT NULL OR NEW.task_ai IS NOT NULL OR NEW.task_choice IS NOT NULL OR NEW.task IS NOT NULL OR NEW.sender IS NOT NULL OR NEW.avatar IS NOT NULL OR NEW.reason IS NOT NULL)) OR (NEW.task_ai IS NOT NULL AND NOT ((NEW.category = 'notification' AND json_extract(NEW.task_ai, '$.kind') IN ('todo', 'appointment')) OR (NEW.category = 'conversation' AND json_extract(NEW.task_ai, '$.kind') IN ('request', 'appointment')))) BEGIN UPDATE `server_state` SET `tasks_unsettled` = 1; END;--> statement-breakpoint
DROP TRIGGER IF EXISTS `inboxes_tasks_unsettled`;--> statement-breakpoint
CREATE TRIGGER `inboxes_tasks_unsettled` AFTER DELETE ON `inboxes` WHEN EXISTS (SELECT 1 FROM `ai_corrections` WHERE `inbox_id` = OLD.id AND `cleared` = 0) OR EXISTS (SELECT 1 FROM `briefs` WHERE instr(`sections`, OLD.id) > 0) BEGIN UPDATE `server_state` SET `tasks_unsettled` = 1; END;--> statement-breakpoint
INSERT INTO `search_index`(`search_index`, `rank`) VALUES('secure-delete', 1);
