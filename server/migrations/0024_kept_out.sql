-- Gmail, label only (the owner's decision of 2026-12-01: "dont move them anywhere. just label them."; asked about mail
-- already moved: "Leave them where they are"). The server's sorting now only labels at Gmail, and keeps a thread out of
-- its inbox only while done, or while `kept_out`: every thread the old sorting left out of the provider's inbox while
-- not done is marked here, so the server never puts it back. A thread counts as out when it has incoming messages
-- write-back places (not trashed or in spam) and none of them is in the inbox (Gmail shows a thread in its inbox when
-- any message is). Trashed and gone threads are left unmarked. IMAP's placement doesn't read the mark.
-- Also (the coordinator's decision of 2026-12-01, after the re-check of 8b56f62): a message left in Gmail's trash when
-- new mail brought its thread back out of it (`left_in_trash`), which write-back doesn't take out.
ALTER TABLE `messages` ADD `left_in_trash` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `threads` ADD `kept_out` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `threads` SET `kept_out` = 1
WHERE `done` = 0 AND `trashed` = 0 AND `removed` = 0
  AND EXISTS (
    SELECT 1 FROM `messages` WHERE `messages`.`thread_id` = `threads`.`id` AND `messages`.`outgoing` = 0
      AND coalesce(json_extract(`messages`.`placement`, '$.trashed'), 0) = 0
      AND coalesce(json_extract(`messages`.`placement`, '$.spam'), 0) = 0
  )
  AND NOT EXISTS (
    SELECT 1 FROM `messages` WHERE `messages`.`thread_id` = `threads`.`id` AND `messages`.`outgoing` = 0
      AND coalesce(json_extract(`messages`.`placement`, '$.trashed'), 0) = 0
      AND coalesce(json_extract(`messages`.`placement`, '$.spam'), 0) = 0
      AND json_extract(`messages`.`placement`, '$.inInbox') = 1
  );
