-- After a rename back of Gmail's notifications label (`usual-mail labels rename-back`; the review of 24be613): no inbox
-- renames it forward by itself until a person renames it forward, one added meanwhile included. A column only.
ALTER TABLE `server_state` ADD `notifications_renamed_back` integer DEFAULT false NOT NULL;