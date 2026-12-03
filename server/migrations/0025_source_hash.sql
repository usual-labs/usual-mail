-- Which stored message new mail is, on IMAP (0.2.0; docs/contract-sync.md, "Which stored message new mail is"). A
-- message's `source_hash` is the provider's hash of its own bytes (another app's move or copy keeps it, a delivery
-- doesn't), so a copy with the same is the message moved, whatever this build's parser now makes of its words; null for
-- mail stored before, which no provider can hash again without fetching it. `fingerprint` is what the message says
-- (`contentFingerprint`), stored instead of worked out again for every copy with its Message-ID; the server fills it for
-- IMAP mail stored before at its next start (db/upgrade.ts), since SQL can't hash. A held copy keeps its own
-- `source_hash`, so the copy with the stored message's bytes takes its place first. Both indexes are partial: Gmail's
-- rows have neither column.
ALTER TABLE `held_copies` ADD `source_hash` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `source_hash` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `fingerprint` text;--> statement-breakpoint
CREATE INDEX `messages_source_hash` ON `messages` (`inbox_id`,`source_hash`) WHERE source_hash IS NOT NULL;--> statement-breakpoint
CREATE INDEX `messages_fingerprint` ON `messages` (`inbox_id`,`fingerprint`) WHERE fingerprint IS NOT NULL;