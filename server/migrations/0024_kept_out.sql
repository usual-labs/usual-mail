-- Gmail, label only (the owner's decision of 2026-12-01: "dont move them anywhere. just label them."; asked about mail
-- already moved: "Leave them where they are"). The server's sorting now only labels at Gmail, and keeps a thread out of
-- its inbox only while done, or while `kept_out`: every thread the old sorting left out of the provider's inbox while
-- not done is marked here, so the server never puts it back. A thread counts as out when it has incoming messages
-- write-back places (not trashed or in spam) and none of them is in the inbox (Gmail shows a thread in its inbox when
-- any message is). Trashed and gone threads are left unmarked. IMAP's placement doesn't read the mark.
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
