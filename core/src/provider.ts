/**
 * What the server needs from a mail provider. `mail/` implements it for Gmail and for IMAP with SMTP.
 * A provider is a plain adapter: it holds no state of its own beyond a connection. The server owns the
 * store, the sync loop and every decision. Sync and write-back rules are in docs/contract-sync.md.
 */
import type { Address, FiledCategory, InboxConnection, ProviderKind, Stack } from "./domain.ts";

export interface ImapCredentials {
  imap: { host: string; port: number; secure: boolean; user: string; password: string };
  smtp: { host: string; port: number; secure: boolean; user: string; password: string };
  /**
   * The mailbox's address, when it differs from the login. `Inbox.connection` doesn't carry it: when changing
   * credentials, a client sends the inbox's own address here only when the IMAP login differs from it.
   */
  address?: string;
  /** Save a copy of sent mail to the Sent folder. Default true; turn off where the server does it itself. */
  saveSent?: boolean;
  /**
   * The Sent folder's path as the mailbox lists it (for example "Sent Items" or "INBOX.Gesendet"), for a mailbox whose
   * Sent folder the provider can't find or finds the wrong one (since 0.2.0). Left out, the provider looks for it: the
   * folder marked `\Sent`, else one named as a Sent folder. A name the mailbox doesn't list is refused when the
   * credentials are checked.
   */
  sentFolder?: string;
}

export interface GmailCredentials {
  /** The self-hoster's own Google OAuth client. */
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

/**
 * A provider's own name for a message where it now sits. Opaque to the server. It is a location, not an
 * identity: moving a message can give it a new ref, which `apply` returns and `sync` reports.
 */
export type ProviderRef = string;

export interface ProviderAttachment {
  /** Opaque; passed back to `fetchAttachment`. */
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  inline: boolean;
  /** For inline pictures: the Content-ID the HTML refers to, without angle brackets. */
  contentId?: string;
}

/**
 * Where a message sits at the provider, in Usual Mail's terms. While `trashed` or `spam` is true, only that counts:
 * the server treats a message in spam like a trashed one, and ignores new mail delivered to spam. So a message that
 * leaves spam is sent whole in `upserted`, never as `changed`, and arrives as new mail where it now sits.
 */
export interface ProviderPlacement {
  /** True while it is in the provider's inbox, so not archived. */
  inInbox: boolean;
  /**
   * The category whose label or folder holds it, or `null` for none (a conversation, or not yet decided). Left out
   * where the mailbox can't keep a category while the message is screened (IMAP, whose Screening folder is the
   * message's one folder): the server then keeps the category itself and doesn't read anything into it.
   */
  category?: FiledCategory | null;
  /**
   * Every filed category whose label it carries, when it carries more than one (Gmail, where the person can add a
   * second, and a trashed message keeps the one it had): `category` is the first of them in `FILED_CATEGORIES` order.
   * Left out otherwise.
   */
  categories?: FiledCategory[];
  /** True while the provider's Screening label or folder holds it. */
  screened: boolean;
  /**
   * The stack it is on, or `null` for none. Left out when this mailbox can't keep stacks (an IMAP server
   * without custom keywords): the server then keeps the stack itself and doesn't read anything into it.
   */
  stack?: Stack | null;
  /**
   * True while the provider's Snoozed label holds it (Gmail, since 2026-12-01: a thread waiting to come back keeps the
   * inbox and carries the label). Left out otherwise, and always where the mailbox keeps no snooze (IMAP).
   */
  snoozed?: boolean;
  /**
   * True while the provider's Tasks label holds it (Gmail, since 2026-12-05: a thread with an open task carries the
   * label beside its category's). Left out otherwise, and always where the mailbox keeps no Tasks label (IMAP, whose
   * message has one folder).
   */
  task?: boolean;
  trashed: boolean;
  spam: boolean;
}

export interface ProviderMessage {
  ref: ProviderRef;
  /**
   * Messages with the same key are one conversation. Gmail supplies it; for IMAP it is derived from the
   * References and In-Reply-To headers.
   */
  threadKey: string;
  /** The Message-ID header, without angle brackets. */
  messageId?: string;
  inReplyTo?: string;
  references: string[];
  from: Address;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  replyTo?: Address[];
  /** ISO 8601, UTC. */
  date: string;
  subject: string;
  text?: string;
  /** Already sanitized: no scripts, no forms, no event handlers. Remote images are left as they are. */
  html?: string;
  attachments: ProviderAttachment[];
  /**
   * The message's own bytes as the mailbox keeps them, hashed (IMAP: SHA-256 of its whole source, in hex; since 0.2.0),
   * where a provider gives a message a new ref when it moves. Another app moving or copying the message keeps it; a
   * copy delivered again, even of the same content, has its own, since delivery writes its own headers. The server
   * knows a moved message by it (docs/contract-sync.md, "Which stored message new mail is"). Gmail leaves it out: its
   * ids never change.
   */
  sourceHash?: string;
  seen: boolean;
  /**
   * True when the provider itself says the mailbox sent it: Gmail's SENT label, IMAP's Sent folder. Never because
   * From names the mailbox: anyone can write that, so it grants nothing (the decision of 2026-11-18).
   */
  outgoing: boolean;
  placement: ProviderPlacement;
  /** Headers the rules read. `listId` is the List-Id's id: the part in angle brackets, lower case. */
  listId?: string;
  listUnsubscribe?: string;
  /**
   * The List-Unsubscribe-Post header as sent: "List-Unsubscribe=One-Click" when the List-Unsubscribe's https address
   * takes a one-click POST (RFC 8058; docs/contract.md, "Unsubscribing").
   */
  listUnsubscribePost?: string;
  /** True for bulk or machine-sent mail (Auto-Submitted, Precedence: bulk, a list header, no-reply). */
  automated: boolean;
  /**
   * What the mailbox provider's own checker proved about the From domain, read from the topmost Authentication-Results
   * header it stamped (docs/contract-avatars.md). Absent when the provider has no checker the server trusts (IMAP for
   * now) or wasn't asked (`ProviderOptions.authentication`).
   */
  fromCheck?: FromCheck;
  /**
   * The recipient fields (`to`, `cc`) the sender's own DKIM signature vouches for: each given once in the message, and
   * named in the `h=` of every aligned signature the provider's checker passed. Read only when `fromCheck` is verified.
   * A field given twice, or added after signing, isn't in it (docs/contract-ai.md, the screening gate).
   */
  signedRecipients?: Array<"to" | "cc">;
  /**
   * Which of its unsubscribe headers the sender's own DKIM signature vouches for, under the same rules as
   * `signedRecipients` (docs/contract.md, "Unsubscribing"): `list-unsubscribe` and `list-unsubscribe-post`, each given
   * once and named in the `h=` of every aligned signature. Read only when `fromCheck` is verified; absent or empty,
   * neither is vouched for, and nothing of the message is used to unsubscribe.
   */
  signedUnsubscribe?: Array<"list-unsubscribe" | "list-unsubscribe-post">;
}

/**
 * The provider's own checker's word on a message's From domain. `verified`: an aligned DMARC pass for exactly the From
 * address's domain, or, with no DMARC result at all, a DKIM pass for its organisation; `domain` is that domain in ASCII.
 * `no_header`: no Authentication-Results at all. `other_checker`: the topmost one isn't the provider's own.
 * `repeated`: the provider's own checker wrote more than one (forwarded or imported mail), which proves nothing.
 * `unverified`: the provider's header proves nothing about the From domain (a failure, another domain, nothing that
 * passed, or a From or header that can't be read).
 */
export type FromCheck = { result: "verified"; domain: string } | { result: "no_header" | "other_checker" | "repeated" | "unverified" };

/** A message whose flags or placement changed and whose content did not. */
export interface ProviderChange {
  ref: ProviderRef;
  seen: boolean;
  placement: ProviderPlacement;
}

export interface SyncBatch {
  /** New messages, and messages the provider chose to send whole again. In any order. */
  upserted: ProviderMessage[];
  /**
   * Known messages whose flags or placement changed. A provider may send these as `upserted` instead. The server
   * ignores an entry for a ref it doesn't hold. A message that leaves spam never comes here: it is sent whole in
   * `upserted`, since the server ignored it while it was in spam and doesn't hold it.
   */
  changed?: ProviderChange[];
  /**
   * Refs that no longer hold a message. When a message moved, its new ref arrives in `upserted` or `changed`
   * in the same batch or an earlier one, never a later one.
   */
  removed: ProviderRef[];
  /**
   * True when the provider lost its place and is listing its whole window again from this batch on. The listing is
   * every ref in `upserted` and `changed` from this batch until a batch says `more: false`, in this call or a later
   * one. Then the server drops every message it holds that the listing didn't include. A provider that can still
   * say exactly which refs are gone (IMAP after a UIDVALIDITY change) may report them in `removed` instead.
   */
  reset?: boolean;
  /** Opaque; pass back to continue. */
  cursor: string;
  /** True when another call would return more straight away. */
  more: boolean;
  /**
   * On every batch of a first sync, from the call with a `null` cursor until the batch that sends the last of its
   * window: how far it has got once this batch is in. Counted from the cursor, so the count goes on across calls, a
   * restart and a smaller window. Absent on later batches, and from a provider that can't count (the server then
   * shows no count).
   */
  progress?: SyncProgress;
  /**
   * IMAP (since 0.2.0): the Sent folder this sync read, its path, or `null` when the mailbox has none the provider could
   * find (none named, none marked `\Sent`, none named as one) or the one named isn't there. Mail the person sent from
   * other apps comes only from it (`outgoing`). Left out by a provider that has no such folder to find (Gmail).
   */
  sentFolder?: string | null;
}

/**
 * How far a first sync has got, as the provider counts it: `sent` messages of its window sent so far, of `total` it
 * holds, sent and still to send. Messages, not conversations, as the window's listing has them (spam and trash too).
 * `total` is never below `sent`; it falls when a smaller window narrows the first sync, or when mail in the window
 * leaves the mailbox before it was sent.
 */
export interface SyncProgress {
  sent: number;
  total: number;
}

export interface SyncOptions {
  /** Bounds `upserted` and `changed` together; `removed` doesn't count. */
  limit?: number;
  /**
   * Called while a batch of a first sync is under way, whenever more of it is in (Gmail: once the window is listed,
   * then after each message, about one a second within its quota), with the count so far, this batch's messages
   * included. Interim: the batch's own `progress` is what its cursor stands for, so after a restart in the middle of
   * a batch the count goes back to it. A provider that fetches a batch quickly may never call it.
   */
  onProgress?: (progress: SyncProgress) => void;
}

/** A change to write back to the provider. */
export type ProviderOp =
  | { op: "seen"; ref: ProviderRef; seen: boolean }
  /**
   * Put a message where Usual Mail has it: in or out of the provider's inbox, under the label or folder for its
   * category (`null` for none), under the Screening label or folder while `screened`, with or without a stack
   * label, and with the Snoozed label while `snoozed`. Gmail keeps labels beside its inbox, so there the server's
   * sorting only labels: `inInbox` is false only for a done thread, or one kept out of the inbox (docs/contract-sync.md,
   * "Providers"). A mailbox with one folder per message (IMAP) has `inInbox` true only with `category: null` and
   * `screened: false`, for a conversation or undecided thread that shows in Home (not done, on no stack, not waiting
   * to come back); it puts a screened message in Screening and keeps no category for it, and is never sent `snoozed`.
   */
  | {
    op: "place";
    ref: ProviderRef;
    inInbox: boolean;
    category: FiledCategory | null;
    screened: boolean;
    stack?: Stack;
    snoozed?: boolean;
    /** With the Tasks label while true (Gmail). A mailbox of folders ignores it. */
    task?: boolean;
    /**
     * Leave the inbox as it is and change only the labels: the server isn't moving the message, and the person may
     * have moved it in Gmail since the last sync (the next sync reads that). Gmail only; a mailbox of folders ignores it.
     */
    keepInbox?: true;
  }
  | { op: "trash"; ref: ProviderRef }
  /** Take a message out of the trash and put it where Usual Mail has it, as `place` would, with the same limits. */
  | {
    op: "untrash";
    ref: ProviderRef;
    inInbox: boolean;
    category: FiledCategory | null;
    screened: boolean;
    stack?: Stack;
    snoozed?: boolean;
    task?: boolean;
  };

export interface ProviderOpResult {
  ok: boolean;
  /** The message's ref after the change. IMAP moves give a message a new one. */
  ref?: ProviderRef;
  /** Why it failed. Only when `ok` is false. */
  error?: string;
  /**
   * Something a person should know although it worked, for example "This server can't keep stacks". The server
   * puts it on the action record that caused the write-back (`ActionRecord.note`).
   */
  note?: string;
  /**
   * The rest worked, but the mailbox couldn't keep the Snoozed label it was asked for (Gmail refused to make it): the
   * server keeps the snooze itself, and doesn't read the label's absence as a person taking it away.
   */
  withoutSnoozed?: true;
  /**
   * The rest worked, but the mailbox couldn't keep the Tasks label it was asked for (Gmail refused to make it): the task
   * holds in Usual Mail alone, and the label's absence isn't read as a person taking it away.
   */
  withoutTask?: true;
}

export interface OutgoingMessage {
  from: Address;
  to: Address[];
  cc: Address[];
  bcc: Address[];
  subject: string;
  text: string;
  /** For replies. */
  inReplyTo?: string;
  references?: string[];
  /** For replies: the `threadKey` of the conversation, so the provider needn't search for it. */
  threadKey?: string;
}

export interface SendResult {
  /** The Message-ID it went out with, without angle brackets. */
  messageId: string;
  /**
   * Something a person should know although it was sent, for example that no copy was saved to Sent. The server
   * puts it on the draft (`Draft.note`).
   */
  note?: string;
}

/**
 * A search of the mailbox itself, for mail the server doesn't hold (docs/contract-search.md), as the server parsed
 * it. The provider translates it into its own query language; what it can't express it leaves out.
 */
export interface ProviderSearchQuery {
  /** Words the mail holds. */
  words: string[];
  /** Phrases the mail holds, word for word. */
  phrases: string[];
  /** Words the mail must not hold. */
  exclude: string[];
  from?: string;
  to?: string;
  /** Words the subject holds. */
  subject?: string;
  hasAttachment?: boolean;
  /** ISO 8601: mail at or after it. */
  after?: string;
  /** ISO 8601: mail before it. */
  before?: string;
  unread?: boolean;
  /** Under any of these categories' labels or folders. */
  categories?: FiledCategory[];
  /** Under the Screening label or folder. */
  screened?: boolean;
  /** Out of the provider's inbox (archived). */
  archived?: boolean;
}

/** One conversation the mailbox found, light: nothing of its bodies. */
export interface ProviderSearchHit {
  /** The conversation's key, as `ProviderMessage.threadKey` carries it, which `fetchThread` takes. */
  threadKey: string;
  subject: string;
  /** The sender of its newest message. */
  from: Address;
  /** Its newest message's time, ISO 8601 in UTC. */
  date: string;
  /** The provider's own preview, plain text. */
  snippet: string;
  hasAttachments: boolean;
  messageCount: number;
  /** True while any message of it is in the provider's inbox. */
  inInbox: boolean;
}

export interface ProviderSearchPage {
  /** Newest first. */
  hits: ProviderSearchHit[];
  /** Pass back as `page` for the next page. Absent on the last. */
  next?: string;
}

export interface MailProvider {
  readonly kind: ProviderKind;
  /**
   * The parts of its credentials that aren't secret, as `Inbox.connection` shows them: servers, ports, TLS and
   * logins for IMAP, the client id for Gmail. Never a password, secret or token. Answers at once, without the
   * network. The server stores it when it stores the credentials.
   */
  connection(): InboxConnection;
  /**
   * Checks the credentials and says which address this mailbox is. Throws with a readable message. The server
   * calls it before storing credentials, when connecting an inbox and when a person changes its credentials.
   */
  verify(): Promise<{ address: string }>;
  /**
   * Changes since `cursor`. `null` starts a first sync of the window the provider was created with (see
   * `ProviderOptions.since`); a provider may send that newest first. A provider created with a later `since` while
   * the first sync is still being sent takes nothing older than it from then on; an earlier one changes nothing.
   * Safe to call again with the same cursor.
   * A placement is reported exactly as `apply` last wrote it, or the server takes it for a change made
   * elsewhere. `limit` bounds `upserted` and `changed` together; `removed` doesn't count. A first sync says how far
   * it has got (`SyncBatch.progress`, `SyncOptions.onProgress`).
   */
  sync(cursor: string | null, options?: SyncOptions): Promise<SyncBatch>;
  fetchAttachment(ref: ProviderRef, attachmentId: string): Promise<Uint8Array>;
  /**
   * Applies each change. One failure doesn't stop the rest. Results are in the same order. The server stores each
   * new `ref` before its next `sync`, so a provider may report a message it moved itself under that ref in
   * `changed` instead of fetching it again, and should where it can.
   */
  apply(ops: ProviderOp[]): Promise<ProviderOpResult[]>;
  send(message: OutgoingMessage): Promise<SendResult>;
  /**
   * Optional: call `onChange` whenever the mailbox may have changed. Returns a function that stops it. The server
   * checks every inbox on a timer as well, since a watch may miss changes. IMAP watches INBOX with IDLE; Gmail has
   * none until its push notifications are built (see docs/contract-sync.md).
   */
  watch?(onChange: () => void): Promise<() => Promise<void>>;
  /**
   * Optional: the provider's own checker's word on the From domain of messages already synced (`fromCheck`), read
   * again from the provider, for mail stored before the server kept it. Only providers with a checker the server
   * trusts have it (Gmail: its metadata form, Authentication-Results and From only). A ref the provider no longer has
   * is left out of the answer.
   */
  fromChecks?(refs: readonly ProviderRef[]): Promise<Map<ProviderRef, FromCheck>>;
  /**
   * Optional: searches the mailbox itself, newest first, a page at a time (docs/contract-search.md), leaving out
   * spam and trash. Read-only: it changes nothing at the provider. Gmail has it (its own search operators); IMAP
   * doesn't yet, and an inbox without it answers `unsupported`. Throws with a readable message when the provider
   * refuses.
   */
  search?(query: ProviderSearchQuery, options: { page?: string; limit: number }): Promise<ProviderSearchPage>;
  /**
   * Optional, with `search`: every message of one conversation as `sync` would send it (refs, placement, flags,
   * `outgoing` on the provider's own evidence), oldest first, leaving out spam, trash, drafts and chats. Read-only.
   * Empty when the provider has no such conversation.
   */
  fetchThread?(threadKey: string): Promise<ProviderMessage[]>;
  /**
   * Optional (Gmail): renames the notifications label to `to`'s name, from the other one, in place (`labels.patch`), or,
   * when `merge` and the target name is taken, moves every message under the old label to it and deletes the emptied old
   * label; afterwards the provider uses `to`'s name. A person's to call, through the server (before going back to an
   * older version: docs/contract-sync.md, "Providers").
   */
  renameNotificationLabel?(to: NotificationLabelChoice, options: { merge: boolean }): Promise<NotificationLabelRenamed>;
  /** Close connections. */
  close(): Promise<void>;
}

export interface ProviderOptions {
  /**
   * On first sync, only take mail newer than this. ISO 8601. The server gives the inbox's window as it is set when it
   * opens the provider, so after the window was made smaller it can be later than the one a first sync in progress
   * began with: the provider then sends nothing older than it from then on, and reports nothing it sent as removed (a
   * listing after it lost its place still covers the window the first sync began with). An earlier `since` never
   * widens a first sync: more mail for an inbox already connected would be a new first sync. Mail that arrives
   * later is taken whatever its date.
   */
  since?: string;
  /**
   * Names for the labels or folders that hold categories, screening and stacks, and Gmail's Snoozed label. Defaults
   * under "Usual Mail/".
   */
  names?: Partial<Record<FiledCategory | "screening" | Stack | "snoozed" | "tasks", string>>;
  /**
   * Which Gmail label holds notifications (docs/contract-sync.md, "Providers"; 2026-12-05), as the server keeps it for the
   * inbox: `updates` (the server's own `Usual Mail/Updates`), `notifications` (keep `Usual Mail/Notifications`), or
   * absent while undecided: then the provider renames the old label in place when only it exists, keeps the old name when
   * a `Usual Mail/Updates` it didn't make is there, and says what it found (`onNotificationLabel`). IMAP ignores it.
   */
  notificationLabel?: NotificationLabelChoice;
  /**
   * Told what an undecided inbox's notifications label became, for the server to keep (`notificationLabel`); awaited
   * before the label is used, so a stop right after can't leave a renamed label the server doesn't know is its own.
   */
  onNotificationLabel?: (found: NotificationLabelFound) => void | Promise<void>;
  /**
   * When given, a provider whose own checker the server trusts says what it proved about each message's From domain
   * (`ProviderMessage.fromCheck`, `fromChecks`). The server gives it when it shows sender pictures.
   */
  authentication?: {
    /** A domain's organisational (registrable) domain in ASCII by the Public Suffix List, or null when it has none. */
    organisationalDomain(domain: string): string | null;
  };
}

export type ProviderFactory = (credentials: unknown, options?: ProviderOptions) => MailProvider;

/** Which Gmail label holds an inbox's notifications: the server's own `Usual Mail/Updates`, or `Usual Mail/Notifications`. */
export type NotificationLabelChoice = "updates" | "notifications";

/**
 * What an undecided inbox's notifications label became: renamed to `Updates` in place, `Updates` made by the provider,
 * the old name kept because a `Usual Mail/Updates` was already there, which an undecided inbox can't call the server's
 * own (`not_ours`; the review of 24be613), or a rename Gmail refused (tried again when the provider next opens; the old
 * name used meanwhile).
 */
export type NotificationLabelFound =
  | { label: "updates"; how: "renamed" | "created" }
  | { label: "notifications"; how: "not_ours" }
  | { refused: true };

/** `PUT /v1/labels/notifications`: which name every Gmail inbox's notifications label takes (a person's call). */
export interface NotificationLabelInput {
  use: NotificationLabelChoice;
}

/** What the rename did for each inbox: as the provider answered, `not_gmail` for an IMAP inbox, or `failed` with why. */
export interface NotificationLabelResult {
  use: NotificationLabelChoice;
  inboxes: Array<{ inboxId: string; outcome: NotificationLabelRenamed["outcome"] | "not_gmail" | "failed"; moved: number; error?: string }>;
}

/**
 * What renaming the notifications label did (`MailProvider.renameNotificationLabel`): `renamed` in place, `merged` (the
 * target name was taken: every message under the old label moved to it and the emptied old label deleted), `taken` (the
 * target was taken and merging wasn't allowed: nothing done), or `nothing` (no label under the old name).
 */
export interface NotificationLabelRenamed {
  outcome: "renamed" | "merged" | "taken" | "nothing";
  /** With `merged`: how many messages moved. */
  moved: number;
}
