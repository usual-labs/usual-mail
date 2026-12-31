/**
 * The one service every interface talks to: REST, the dashboard, the chat connector and tests.
 * The server implements it. Its behaviour (trust, undo, who may do what) is in docs/contract.md and the pages it
 * names.
 */
import type { AiConnection, AiSettings, AiSettingsPatch, AiStatus } from "./ai.ts";
import type { AlertSender, AlertSenderInput, AlertsQuery, InboxAlertsPatch, MailAlert, PushRegistered, PushRegistration, PushTest } from "./alerts.ts";
import type { AiUsage, AiUsageQuery } from "./ai-usage.ts";
import type { AnswersQuery } from "./answers.ts";
import type { AiDisclosure } from "./ai-words.ts";
import type { Unsubscribe } from "./unsubscribe.ts";
import type { RecentCodeAnswer } from "./codes.ts";
import type { CorrectionsAnswer, CorrectionsQuery } from "./corrections.ts";
import type { DraftAskInput, DraftAskResult } from "./drafting.ts";
import type { TranslateInput, Translation } from "./translating.ts";
import type { NotificationLabelInput, NotificationLabelResult } from "./provider.ts";
import type {
  BlockedSender,
  ActionInput,
  ActionRecord,
  ActionState,
  Actor,
  Address,
  Brief,
  BriefHighlight,
  Category,
  Counts,
  Device,
  DeviceKind,
  Id,
  Inbox,
  InboxIcon,
  IsoTime,
  Page,
  ProviderKind,
  Rule,
  RuleDraft,
  RuleSource,
  ServerInfo,
  Stack,
  TeachPrompt,
  Thread,
  ThreadDetail,
  TriageDecision,
  TriageItem,
  TrustLevel,
} from "./domain.ts";
import type { AgentLevels, AgentLogEntry, AgentLogQuery, AgentSignIn, AgentSignInAnswer, AgentSignInDone, AgentSignInRequest, DevicePatch } from "./agents.ts";
import type { Owner, OwnerClaimInput, OwnerClaimStart, OwnerPasswordInput, OwnerSignInInput, RecoveryCodeAnswer } from "./owner.ts";
import type { MailEvent } from "./events.ts";
import type { FirstSyncWindow, FirstSyncWindowPatch } from "./first-sync.ts";
import type { GoogleSignIn, GoogleSignInInput, GoogleSignInStart } from "./google.ts";
import type { GoogleClientInput, GoogleClientSaved } from "./google-client.ts";
import type { GoogleSetup } from "./google-setup.ts";
import type { MicrosoftSignIn, MicrosoftSignInFinish, MicrosoftSignInInput, MicrosoftSignInStart } from "./microsoft.ts";
import type { RemoteSearchResult, SearchAskInput, SearchAskResult, SearchQuery, SearchResult } from "./search.ts";
import type { ApplyRuleInput, ApplyRuleResult, RuleMatches, RuleMatchesInput } from "./rules.ts";
import type { PapersPage, PapersQuery } from "./papers.ts";
import type { SenderActInput, SenderActResult, SenderMail, SenderRef, SenderThreadsQuery, UndoBatchResult } from "./senders.ts";
import type { Draft, DraftFile, DraftFileInput, DraftInput, InboxSendingPatch, PeopleQuery, Person, SendInput } from "./sending.ts";

/** Who is calling. Built by the server from the caller's token. */
export interface Caller {
  actor: Actor;
  /** Undefined means every inbox (a person). An agent sees only these, and only where agentAccess is on. */
  inboxIds?: Id[];
  /** An agent's level in each of them (docs/contract-agents.md); one without may `act`, as before 0.4.0. */
  levels?: AgentLevels;
}

/**
 * Lists are ordered by the whole second each item publishes, then by id, descending (the triage queue and the
 * waiting list the other way round), so a client can reproduce the order. A cursor continues right after the last
 * item of its page.
 */
export interface ListQuery {
  inboxId?: Id;
  cursor?: string;
  /** Default 50, at most 200. */
  limit?: number;
}

/** Which senders to list. Only blocked ones can be listed today. */
export interface SendersQuery extends ListQuery {
  /** Default "blocked"; anything else is `invalid`. */
  state?: "blocked";
}

/** A sender to let in without naming a thread. */
export interface AllowSenderInput {
  inboxId: Id;
  /** The sender's address; compared without case. */
  address: string;
}

export interface ConnectInboxInput {
  name: string;
  color: string;
  provider: ProviderKind;
  /** Provider-specific. See `ImapCredentials`, `GmailCredentials` and `OutlookCredentials` in provider.ts. Stored encrypted. */
  credentials: unknown;
  trust?: TrustLevel;
  /** Default: the next of person, building and briefcase in turn, by how many inboxes there are. */
  icon?: InboxIcon;
}

/**
 * Person only, except `guide`. Setting `position` moves the inbox there and renumbers the others, which raises
 * their versions too.
 */
export type InboxPatch = Partial<Pick<Inbox, "name" | "color" | "icon" | "position" | "trust" | "guide" | "agentAccess">> & {
  paused?: boolean;
  /** The name people see, the signature and, on IMAP, the other addresses to send from (docs/contract-sending.md). */
  sending?: InboxSendingPatch;
  /** Which new mail raises an alert, and when (docs/contract-alerts.md). */
  alerts?: InboxAlertsPatch;
  /**
   * New credentials for the same mailbox, in the shape used to connect it. Person only. They replace the stored
   * ones whole, so the secrets are sent again with the details `Inbox.connection` shows. The server verifies them
   * with the provider before storing them. If that fails (`provider_error`), or they are for another address
   * (`invalid`), nothing in the patch is applied. On success the inbox is `connecting` until its next good sync.
   */
  credentials?: unknown;
};

export interface ActInput {
  threadIds: Id[];
  action: ActionInput;
  reason?: string;
}

export interface ActResult {
  /** One per thread the call changed or proposed to change. A thread it would not change has none. */
  records: ActionRecord[];
  /** Every thread the call named, as it is now. */
  threads: Thread[];
  /** Present when a person's correction could become a rule. */
  teach?: TeachPrompt;
}

/** One row of Handled: what was done, and to which thread. The thread may be trashed. */
export interface HandledItem {
  record: ActionRecord;
  thread: Thread;
}

export interface HandledQuery extends ListQuery {
  /** Default: "proposed" and "applied". */
  states?: ActionState[];
  /**
   * Also list silent records. Default false. REST takes it as `includeSilent=true`. A record that failed or
   * carries a note is never silent, so it is listed either way.
   */
  includeSilent?: boolean;
  /**
   * Only records that need a person's look: those that failed, or that carry an `error` or a `note`, whoever made
   * them, so a person's own refused write-back too. They come from every state unless `states` is given. Interfaces
   * use it for "what needs you". REST takes it as `attentionOnly=true`.
   */
  attentionOnly?: boolean;
}

/** One inbox's part of a brief, as the caller writes it. */
export interface BriefSectionInput {
  inboxId: Id;
  summary?: string;
  /** A thread and a line each. The server adds each highlight's `subject`. */
  highlights: Array<Pick<BriefHighlight, "threadId" | "line">>;
}

export interface BriefInput {
  from: IsoTime;
  to: IsoTime;
  /** The caller supplies summaries and highlights. The server fills in the counts and the subjects. */
  sections: BriefSectionInput[];
}

export interface PairingCodeInput {
  kind: DeviceKind;
  /** Agents only. */
  inboxIds?: Id[];
  /** Agents only, since 0.4.0: what it may do, for every one of `inboxIds`. Left out: it may `act` in each. */
  levels?: AgentLevels;
}

export interface PairingCode {
  /** Short, typed by a person. Works once. */
  code: string;
  expiresAt: IsoTime;
}

export interface PairInput {
  code: string;
  /** What the person will see in the device list. */
  name: string;
}

export interface PairResult {
  /** Shown once. Sent afterwards as `Authorization: Bearer <token>`. */
  token: string;
  device: Device;
}

/**
 * Errors are thrown as `ServiceError`. REST maps `code` to an HTTP status.
 * "needs_person" means the caller is a rule or an agent and a person must do this.
 */
export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "needs_person"
  | "rate_limited"
  | "provider_error"
  | "internal";

export class ServiceError extends Error {
  readonly code: ErrorCode;
  /** With "rate_limited": whole seconds to wait before trying again. REST sends it as `Retry-After`. */
  readonly retryAfter?: number;
  constructor(code: ErrorCode, message: string, options?: { retryAfter?: number }) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    if (options?.retryAfter !== undefined) this.retryAfter = options.retryAfter;
  }
}

/** Turns a token into its caller, or null when the token is unknown or revoked. */
export type Authenticate = (token: string) => Promise<Caller | null>;

/**
 * What the server hands to an interface it mounts, such as the dashboard or the chat connector.
 * An interface package exports one function that takes this and returns a `FetchHandler`.
 */
export interface InterfaceDeps {
  service: MailService;
  authenticate: Authenticate;
  /**
   * Where the interface is mounted, for example "/mcp" or "" for the root. No trailing slash. The server passes the
   * handler every request whose path is the base path or under it, with the full URL, unstripped. `/healthz`, `/v1`
   * and everything under `/v1` always stay with REST, so no interface is mounted there.
   */
  basePath: string;
  /**
   * For the chat connector: the address of the document that says where an assistant signs in (RFC 9728), to name in the
   * answer to a request without a good token; null where this server's address isn't one to sign in at. Absent: the
   * interface isn't one assistants sign in for.
   */
  signInDocument?: () => string | null;
}

/** A standard web request handler. The server mounts it under `basePath`. */
export type FetchHandler = (request: Request) => Response | Promise<Response>;

export interface MailService {
  info(): Promise<ServerInfo>;

  // Inboxes. Connecting, removing and changing anything but `guide` need a person.
  listInboxes(caller: Caller): Promise<Inbox[]>;
  connectInbox(caller: Caller, input: ConnectInboxInput): Promise<Inbox>;
  updateInbox(caller: Caller, id: Id, patch: InboxPatch): Promise<Inbox>;
  /**
   * Deletes the server's copy of the inbox's mail, its rules, history, drafts and guide, and ends agents' access
   * to it. Changes nothing at the provider. Can't be undone.
   */
  removeInbox(caller: Caller, id: Id): Promise<void>;
  /** Asks for a sync now. Returns once it is queued. A paused inbox answers `conflict`. */
  syncInbox(caller: Caller, id: Id): Promise<void>;

  // Connecting Gmail by signing in with Google (docs/contract-sync.md). Person only. Google sends the person back to
  // `GET /v1/google/callback`, which only the server answers: it is no method here.
  /**
   * Starts a sign-in: to connect a new Gmail inbox, or with `inboxId` to reconnect that one in place. Answers with
   * Google's address to open. `conflict` while the host hasn't set Google sign-in up (`ServerInfo.googleSignIn`).
   */
  startGoogleSignIn(caller: Caller, input: GoogleSignInInput): Promise<GoogleSignInStart>;
  /** How a sign-in the caller's own device started stands. Any other device's answers `not_found`. */
  googleSignIn(caller: Caller, id: Id): Promise<GoogleSignIn>;
  /**
   * Setting up the host's Google client (`GET /v1/google/setup`): the browser agent's prompt with the redirect address
   * filled in, the steps by hand, what is missing, and whether a device may give the client. Person only. A method
   * since 0.2.0, so the dashboard can show it; the route is unchanged.
   */
  googleSetup(caller: Caller): Promise<GoogleSetup>;
  /**
   * Gives the server its Google client (`PUT /v1/google/client`): the JSON file Google's console downloads, as it is.
   * `conflict` while a client is saved or inboxes are signed in under another one, unless `replace`. Person only. A
   * method since 0.2.0, so the dashboard can take the file; the route is unchanged.
   */
  setGoogleClient(caller: Caller, input: GoogleClientInput): Promise<GoogleClientSaved>;

  // Connecting Outlook by signing in with Microsoft (docs/contract-sync.md). Person only, since 0.4.0. An app opens
  // Microsoft's sign-in and catches the answer itself, so the sign-in is finished by the device that started it.
  /**
   * Starts a sign-in: to connect a new Outlook inbox, or with `inboxId` to reconnect that one in place. Answers with
   * Microsoft's address to open. `conflict` while the server has no app registration and the input brings none.
   */
  startMicrosoftSignIn(caller: Caller, input: MicrosoftSignInInput): Promise<MicrosoftSignInStart>;
  /**
   * Finishes a sign-in the caller's own device started, with the address Microsoft sent it back to, and answers how it
   * ended. Asked again it answers the same. Another device's sign-in, and one forgotten, is `not_found`; an address
   * that isn't this sign-in's is `invalid`, and the sign-in still waits.
   */
  finishMicrosoftSignIn(caller: Caller, id: Id, input: MicrosoftSignInFinish): Promise<MicrosoftSignIn>;

  // Views. The contract's "Lists" table defines each.
  /** Conversation and unknown threads that are let in, not done, on no stack and not waiting. */
  home(caller: Caller, query: ListQuery): Promise<Page<Thread>>;
  /**
   * Threads in a category that are let in, not done and not waiting to come back, stacked ones included. Given several categories,
   * one merged list in the normal order, whose cursors run across all of them (REST: `invoice,receipt`).
   */
  category(caller: Caller, category: Category | readonly Category[], query: ListQuery): Promise<Page<Thread>>;
  stack(caller: Caller, stack: Stack, query: ListQuery): Promise<Page<Thread>>;
  /** Threads whose come-back time is ahead, soonest first. */
  waiting(caller: Caller, query: ListQuery): Promise<Page<Thread>>;
  /** Screened threads that are not done. */
  screening(caller: Caller, query: ListQuery): Promise<Page<Thread>>;
  /**
   * Threads with a task that are let in, not done and not waiting to come back, stacked ones included, newest mail
   * first (docs/contract.md, "Tasks"). Past appointments are in it: an app leaves them out by the person's own date.
   */
  tasks(caller: Caller, query: ListQuery): Promise<Page<Thread>>;
  /**
   * The answers the reader owes (`owedBy: "you"`) or is owed (`"them"`), the longest waiting first
   * (docs/contract-answers.md).
   */
  answers(caller: Caller, query: AnswersQuery): Promise<Page<Thread>>;
  /** How many threads each list holds, per inbox the caller may see and in all. */
  counts(caller: Caller): Promise<Counts>;
  /**
   * What rules, agents and the server's AI did or propose, newest first. Silent records (the AI's always, unless
   * something went wrong) only with `includeSilent`. With `attentionOnly`, what needs a look, a person's own records
   * included.
   */
  handled(caller: Caller, query: HandledQuery): Promise<Page<HandledItem>>;
  thread(caller: Caller, id: Id): Promise<ThreadDetail>;
  /**
   * Search over what the server holds (docs/contract-search.md): full text with Gmail's common operators, filters,
   * ranked by relevance with recency as a strong tie-break (newest first for filters alone); done, screened and
   * blocked senders' threads included, trashed ones not. Agents search the inboxes they may see.
   */
  search(caller: Caller, query: SearchQuery): Promise<SearchResult>;
  /**
   * Person only: the same search sent to each inbox's mailbox itself, for mail the server doesn't hold. Nothing found
   * is stored. Each inbox says how it answered (an IMAP inbox: `unsupported`). `rate_limited` beyond the limit.
   */
  searchRemote(caller: Caller, query: SearchQuery): Promise<RemoteSearchResult>;
  /**
   * Person only: brings one remote result's conversation into the store from the mailbox, placed as the mailbox has
   * it, and answers with it. A thread already held is returned as it is. Writes nothing to the mailbox.
   */
  openRemote(caller: Caller, id: Id): Promise<ThreadDetail>;
  /**
   * A search asked in a sentence, turned into the filters and text `search` takes by the server's AI (the summarize
   * job's model; docs/contract-search.md, "Asking in a sentence"). Person only. It searches nothing and returns no
   * mail. Only the sentence and today's date go to the AI service, nothing from the mailbox. Whatever the AI does,
   * the answer is a search that can be run: the sentence as typed when the AI isn't working (`ai` says why) or
   * found nothing. `rate_limited` beyond a few a minute per device.
   */
  askSearch(caller: Caller, input: SearchAskInput): Promise<SearchAskResult>;

  /**
   * Person only (`needs_person` for an agent): the senders blocked in the inboxes the caller may see, the newest
   * block first (by the whole second of `blockedAt`, then inbox and address, descending).
   */
  senders(caller: Caller, query: SendersQuery): Promise<Page<BlockedSender>>;
  /**
   * Person only: lets a sender in by address, exactly as `allow_sender` on one of their threads does, and recorded
   * the same way on their newest thread that isn't trashed or gone (so it shows in Handled and can be undone). The
   * result holds that record (none when nothing changed, or when the sender has no such thread left: then they are
   * let in without a record) and the threads it changed.
   */
  allowSender(caller: Caller, input: AllowSenderInput): Promise<ActResult>;
  /**
   * Person only (`needs_person` for an agent): asks the thread's sender to stop sending, in the background, the
   * cheapest way their mail offers (docs/contract.md, "Unsubscribing"), and answers at once with the request, `working`.
   * One request per sender and inbox: asking again starts over, unless one is still working, which is answered as it
   * is. `invalid` for a thread with no sender. It blocks nobody and changes no thread.
   */
  unsubscribe(caller: Caller, threadId: Id): Promise<Unsubscribe>;

  // One sender's mail as a whole (docs/contract-senders.md). Person only.
  /** How much a sender has sent an inbox, and how they stand with it. An address it never heard from has none. */
  senderMail(caller: Caller, input: SenderRef): Promise<SenderMail>;
  /** The threads a sender began, done and screened ones included, trashed ones not, newest first. */
  senderThreads(caller: Caller, query: SenderThreadsQuery): Promise<Page<Thread>>;
  /**
   * One action on every thread a sender began that it would change: each gets a record, all with one `batch`. It answers
   * once all are done, with how many. `invalid` for an action that isn't one of `SENDER_ACTIONS`.
   */
  actOnSender(caller: Caller, input: SenderActInput): Promise<SenderActResult>;
  /** Blocks a sender by address, as `allowSender` lets one in: `block_sender` on their newest thread, when one is left. */
  blockSender(caller: Caller, input: SenderRef): Promise<ActResult>;

  /**
   * Person only: the mails of one inbox and some time that are a receipt or an invoice, with what each says of the money
   * and its files (docs/contract-papers.md). Done ones too; trashed ones and those waiting at Screening not. By their
   * thread's newest mail, newest first, so a client that wants them by date sorts them; a page may be empty and still
   * have a next one. `invalid` when `after` isn't before `before`.
   */
  papers(caller: Caller, query: PapersQuery): Promise<PapersPage>;

  // Actions.
  act(caller: Caller, input: ActInput): Promise<ActResult>;
  undo(caller: Caller, actionId: Id): Promise<ActResult>;
  /**
   * Takes back what is left of a batch (`ActionRecord.batch`): each of its actions that can still be undone. The rest
   * stay as they are, their threads named in `left`. `not_found` for a batch the caller may not see all of;
   * `needs_person` when it holds an action the caller may not undo, and then none is.
   */
  undoBatch(caller: Caller, batch: Id): Promise<UndoBatchResult>;
  /** Person only: apply proposals. All of them or none. */
  approve(caller: Caller, actionIds: Id[]): Promise<ActResult>;
  /** Person only: turn proposals down. */
  reject(caller: Caller, actionIds: Id[]): Promise<ActResult>;

  // Rules: what an inbox has learned. Each change sends `rule.changed`, a deletion `rule.removed`.
  listRules(caller: Caller, inboxId: Id): Promise<Rule[]>;
  createRule(caller: Caller, draft: RuleDraft, source?: RuleSource): Promise<Rule>;
  updateRule(caller: Caller, id: Id, patch: Partial<Pick<Rule, "text" | "match" | "then" | "enabled">>): Promise<Rule>;
  deleteRule(caller: Caller, id: Id): Promise<void>;
  /** Person only: how much of the mail an inbox holds a match fits, before a rule is made (docs/contract-rules.md). */
  ruleMatches(caller: Caller, input: RuleMatchesInput): Promise<RuleMatches>;
  /** Person only: sorts mail the inbox already holds by a rule that is on, as one step of undo. */
  applyRule(caller: Caller, id: Id, input: ApplyRuleInput): Promise<ApplyRuleResult>;
  /** Person only. Accepting creates the rule; declining returns null. */
  answerTeach(caller: Caller, teachId: Id, accept: boolean): Promise<Rule | null>;

  // Triage: unknown threads nobody has decided and the server's AI won't, for an agent or the person to sort.
  triageQueue(caller: Caller, query: { inboxId?: Id; limit?: number }): Promise<TriageItem[]>;
  decide(caller: Caller, decisions: TriageDecision[]): Promise<ActResult>;

  // Drafts (docs/contract-sending.md). Anyone with access may write one. An agent may change or delete only a draft an
  // agent wrote and no person changed since (`needs_person` otherwise), and none that is `queued`. Only a person may
  // send, or take a send back.
  /** Drafts in state `draft`, `queued` or `failed`. */
  listDrafts(caller: Caller, query: ListQuery): Promise<Page<Draft>>;
  /**
   * One draft as it is now, in any state. Person only. One that went out and is gone is `conflict`, for 90 days, here
   * and for everything else a person asks of it; one that was deleted `not_found`.
   */
  draft(caller: Caller, id: Id): Promise<Draft>;
  /** Changing one (`id`) is `conflict` when it changed since the `version` that `input` names. */
  saveDraft(caller: Caller, input: DraftInput): Promise<Draft>;
  /** Deleting a `queued` draft cancels its send (a person only). */
  deleteDraft(caller: Caller, id: Id): Promise<void>;
  /**
   * An answer to a message, written by the server's AI from its conversation, what the person typed or said and how they
   * write in that inbox (docs/contract-drafting.md). Person only. Nothing is saved, sent or recorded. Whatever the AI does,
   * it answers: an empty `text` says it wrote nothing, and `ai` and `detail` say why. `conflict` for a one-time code and
   * for mail in the trash, `not_found` for a message a blocked sender wrote, `rate_limited` beyond 20 a minute per device.
   */
  askDraft(caller: Caller, input: DraftAskInput): Promise<DraftAskResult>;
  /**
   * One message in the person's language, written by the server's AI (docs/contract-translating.md). Person only. Nothing
   * is saved or recorded. Whatever the AI does, it answers: without `html` and `text` there is no translation, and
   * `already`, or `ai` and `detail`, say why. `conflict` for a one-time code and for mail in the trash, `not_found` for a
   * message a blocked sender wrote, `rate_limited` beyond 20 a minute per device.
   */
  translate(caller: Caller, messageId: Id, input?: TranslateInput): Promise<Translation>;
  /**
   * Sends a draft now, or `queued` when `input` holds it. A paused inbox sends nothing, nor does a draft changed since
   * the `version` that `input` names: `conflict`. A draft left `sending` by a stop is `failed` after the next start,
   * saying it may have gone out.
   */
  sendDraft(caller: Caller, id: Id, input?: SendInput): Promise<Draft>;
  /** Takes a `queued` draft back: it is a `draft` again. `conflict` once it is being sent or was. */
  unsendDraft(caller: Caller, id: Id): Promise<Draft>;
  /** Adds a file. `invalid` when the draft's files would weigh more than `SendingInfo.maxFilesBytes`. */
  addDraftFile(caller: Caller, id: Id, file: DraftFileInput): Promise<Draft>;
  /** Takes a file off a draft, one the person added or one of the forwarded mail's. */
  removeDraftFile(caller: Caller, id: Id, fileId: Id): Promise<Draft>;
  /** A draft file's bytes; one of a forwarded mail's comes from the mailbox. */
  draftFile(caller: Caller, id: Id, fileId: Id): Promise<{ file: DraftFile; content: Uint8Array }>;
  /** People these inboxes have written to or heard from, for suggestions while typing. Person only. */
  people(caller: Caller, query: PeopleQuery): Promise<Person[]>;

  // The server's AI. Settings and testing are person only; anyone may read the status.
  /** The settings, without the key: only whether credentials are set. */
  aiSettings(caller: Caller): Promise<AiSettings>;
  /** New credentials, models or pause. Credentials are stored, then tested at once. */
  updateAiSettings(caller: Caller, patch: AiSettingsPatch): Promise<AiSettings>;
  aiStatus(caller: Caller): Promise<AiStatus>;
  /**
   * What saving a key for `connection` would send, and to whom, built by core's `aiDisclosure` with the models that
   * would do each job for that service (the person's chosen ones for the service already set, otherwise its
   * defaults). Person only; works with no credentials set, since it is shown before a key is saved.
   */
  aiDisclosure(caller: Caller, connection: AiConnection): Promise<AiDisclosure>;
  /** Sends one small request per job's model, with no mail in it, and answers with the status that follows. */
  testAi(caller: Caller): Promise<AiStatus>;
  /**
   * What the AI used of the person's account: today, the last 7 days and the last 30 days in the time zone asked for,
   * by job and model. Person only. An unknown time zone is `invalid`.
   */
  aiUsage(caller: Caller, query: AiUsageQuery): Promise<AiUsage>;

  // The first sync's window: how many days of mail a new inbox's first sync takes. Person only.
  firstSyncWindow(caller: Caller): Promise<FirstSyncWindow>;
  /**
   * Sets the window and keeps it where the server keeps its settings; it applies at once, with no restart. An inbox
   * connected afterwards takes that many days. A first sync still in progress fetches nothing older than a smaller
   * window (what it already fetched stays); a larger one changes no inbox already connected, since fetching more would
   * be a new first sync. `invalid` outside 1 to `FIRST_SYNC_MAX_DAYS`; `conflict` while the environment sets it or
   * where the host keeps no settings (`changeable` false). The same number changes nothing.
   */
  updateFirstSyncWindow(caller: Caller, patch: FirstSyncWindowPatch): Promise<FirstSyncWindow>;

  /**
   * The newest one-time code whose mail arrived in the last `RECENT_CODE_MS`, across every inbox, found in the mail by
   * fixed rules (docs/contract-ai.md, "The newest one-time code"). Person only.
   */
  recentCode(caller: Caller): Promise<RecentCodeAnswer>;

  // Alerts (docs/contract-alerts.md). Person only.
  /**
   * The alerts raised in the last hour, or since `query.since`, oldest first, that still tell of something: a thread read,
   * done or trashed since is left out. For an app that was cut off; the rest come as `alert.raised`.
   */
  alerts(caller: Caller, query: AlertsQuery): Promise<MailAlert[]>;
  /** The senders the person chose "always" or "never" for, by inbox and address. */
  alertSenders(caller: Caller): Promise<AlertSender[]>;
  /** Chooses for one sender, or lets them follow their inbox again (`default`, answered as null). */
  setAlertSender(caller: Caller, input: AlertSenderInput): Promise<AlertSender | null>;
  /** Alerts reach the caller's own device through a relay from now on, in place of any registration it gave before. */
  registerPush(caller: Caller, input: PushRegistration): Promise<PushRegistered>;
  /** None reaches it that way any more. */
  removePush(caller: Caller): Promise<void>;
  /** Sends one alert to the caller's own device and says how handing it over went. `conflict` without a registration. */
  testPush(caller: Caller): Promise<PushTest>;

  /**
   * The corrections log (docs/contract-ai.md, "Corrections"): each time a person, their agent or the mailbox overrode
   * what the server's AI decided (a task or a category), newest first, with a summary of the period. Person only.
   */
  corrections(caller: Caller, query: CorrectionsQuery): Promise<CorrectionsAnswer>;

  /**
   * Renames every Gmail inbox's notifications label to `use`'s name: back to `Usual Mail/Notifications` before going back
   * to an older version (merged onto one an older server made again, losing no label), or forward to `Usual Mail/Updates`
   * again; the inbox keeps that name until asked again (docs/contract-sync.md, "Providers"). Person only.
   */
  renameNotificationLabel(caller: Caller, input: NotificationLabelInput): Promise<NotificationLabelResult>;

  // Briefs.
  latestBrief(caller: Caller): Promise<Brief | null>;
  brief(caller: Caller, id: Id): Promise<Brief>;
  writeBrief(caller: Caller, input: BriefInput): Promise<Brief>;

  // The owner's password (docs/contract.md, "The owner's password"). Claiming, signing in and asking for a recovery
  // code need no caller; the rest need a person.
  /**
   * Makes the caller the owner of an unclaimed server and pairs its device as a person's. `conflict` once the server
   * has a password or a person's device; `forbidden` without Google's proof when the host named the owner's email.
   */
  claimOwner(input: OwnerClaimInput): Promise<PairResult>;
  /**
   * Starts Sign in with Google to prove the host's owner email, before claiming. `conflict` when the server can't be
   * claimed that way, or Google sign-in isn't set up.
   */
  startOwnerClaim(): Promise<OwnerClaimStart>;
  /** Pairs the caller's device as a person's with the owner's password. Wrong passwords count as wrong pairing codes. */
  signInOwner(input: OwnerSignInInput): Promise<PairResult>;
  owner(caller: Caller): Promise<Owner>;
  setOwnerPassword(caller: Caller, input: OwnerPasswordInput): Promise<Owner>;
  /** Makes a recovery code where the host keeps the owner's code; never answers the code itself. */
  requestRecoveryCode(): Promise<RecoveryCodeAnswer>;

  // Devices and agents. Person only, except `pair`, which needs no caller, `me`, and revoking oneself.
  /** The device the caller's token belongs to, a person's or an agent's. */
  me(caller: Caller): Promise<Device>;
  listDevices(caller: Caller): Promise<Device[]>;
  /** A code of kind "agent", for chosen inboxes, makes an agent with a token of its own. The other way is signing in, below. */
  createPairingCode(caller: Caller, input: PairingCodeInput): Promise<PairingCode>;
  /** A wrong, used or expired code is `unauthorized`. Too many tries is `rate_limited`, with `retryAfter`. */
  pair(input: PairInput): Promise<PairResult>;
  /** A person may revoke any device. Any caller may revoke itself, which ends its own token. */
  revokeDevice(caller: Caller, id: Id): Promise<void>;

  // Agents' limits (docs/contract-agents.md). Person only.
  /** Changes what an agent may do in each inbox, at once. A person's device has nothing to change: `invalid`. */
  updateDevice(caller: Caller, id: Id, patch: DevicePatch): Promise<Device>;
  /** What an agent read and did in the last 90 days, newest first; also of one that was removed. */
  agentLog(caller: Caller, id: Id, query: AgentLogQuery): Promise<Page<AgentLogEntry>>;
  /**
   * An assistant asks to be connected: checks its request and reads its published document, for the page where the person
   * decides. No REST route: the dashboard's page is the only caller. A request that can't be trusted to say where the
   * answer goes is `invalid`, in words for that page; one that can, but asks for what this server doesn't do, answers
   * `AgentSignInDone` with `refused`.
   */
  agentSignIn(caller: Caller, request: AgentSignInRequest): Promise<AgentSignIn | AgentSignInDone>;
  /** The person's answer to it, checked again from the start. No REST route either. */
  answerAgentSignIn(caller: Caller, request: AgentSignInRequest, answer: AgentSignInAnswer): Promise<AgentSignInDone>;

  /** Calls back for every event the caller may see. Returns a function that stops it. */
  subscribe(caller: Caller, onEvent: (event: MailEvent) => void): () => void;
}
