// `MailServer` implements core's `MailService` over the store, plus what the hosts need: start and stop,
// signing in with a token, the owner's first pairing code and attachments.

import {
  CATEGORIES,
  ServiceError,
  STACKS,
  type ActInput,
  type ActResult,
  type AgentLogEntry,
  type AgentLogQuery,
  type AgentSignIn,
  type AgentSignInAnswer,
  type AgentSignInDone,
  type AgentSignInRequest,
  type CorrectionsAnswer,
  type CorrectionsQuery,
  type NotificationLabelInput,
  type NotificationLabelResult,
  type AllowSenderInput,
  type Unsubscribe,
  type BlockedSender,
  type SenderActInput,
  type SenderActResult,
  type SenderMail,
  type SenderRef,
  type SendersQuery,
  type SenderThreadsQuery,
  type UndoBatchResult,
  type AiConnection,
  type AlertSender,
  type AlertSenderInput,
  type AlertsQuery,
  type AnswersQuery,
  type AiDisclosure,
  type AiSettings,
  type AiSettingsPatch,
  type AiStatus,
  type AiUsage,
  type RecentCodeAnswer,
  type AiUsageQuery,
  type FirstSyncWindow,
  type FirstSyncWindowPatch,
  type Brief,
  type BriefInput,
  type Caller,
  type Category,
  type ConnectInboxInput,
  type Counts,
  type Device,
  type DevicePatch,
  type Draft,
  type DraftAskInput,
  type TranslateInput,
  type Translation,
  type DraftAskResult,
  type DraftFile,
  type DraftFileInput,
  type DraftInput,
  type GoogleClientInput,
  type GoogleClientSaved,
  type GoogleSetup,
  type GoogleSignIn,
  type GoogleSignInInput,
  type GoogleSignInStart,
  type HandledItem,
  type HandledQuery,
  type Id,
  type Inbox,
  type InboxPatch,
  type ListQuery,
  type MailAlert,
  type MailEvent,
  type MailService,
  type MicrosoftSignIn,
  type MicrosoftSignInFinish,
  type MicrosoftSignInInput,
  type MicrosoftSignInStart,
  type Owner,
  type OwnerClaimInput,
  type OwnerClaimStart,
  type OwnerPasswordInput,
  type OwnerSignInInput,
  type Page,
  type RecoveryCodeAnswer,
  type PairingCode,
  type PairingCodeInput,
  type PairInput,
  type PairResult,
  type PapersPage,
  type PapersQuery,
  type PeopleQuery,
  type Person,
  type PushRegistered,
  type PushRegistration,
  type PushTest,
  type RemoteSearchResult,
  type ApplyRuleInput,
  type ApplyRuleResult,
  type Rule,
  type RuleDraft,
  type RuleMatches,
  type RuleMatchesInput,
  type SearchAskInput,
  type SearchAskResult,
  type SearchQuery,
  type SearchResult,
  type SendInput,
  type RuleSource,
  type ServerInfo,
  type Stack,
  type Thread,
  type ThreadDetail,
  type TriageDecision,
  type TriageItem,
} from "@usualmail/core";
import { and, eq } from "drizzle-orm";
import { pruneCorrections, readCorrections } from "./corrections.ts";
import { renameNotificationLabels } from "./labels.ts";
import { settleTasksAtStart } from "./tasks-settle.ts";
import { answersAtStart } from "../answers/settle.ts";
import { check, NotificationLabelSchema } from "./schemas.ts";
import { applyPaymentRulesOnce, ASK_AGAIN, askAgainOnce, askDetailsAgainOnce, askEventsAgainOnce, askGistsAgainOnce, regroupEventsOnce, remakeSnippetsOnce, type AskAgain } from "../ai/ask-again.ts";
import type { AiModelAccess } from "../ai/models.ts";
import { CostLookups } from "../ai/costs.ts";
import { AiRunner } from "../ai/runner.ts";
import * as ai from "../ai/settings.ts";
import { readUsage, startUsage } from "../ai/usage.ts";
import { Avatars, suffixListOf, type AvatarOptions } from "../avatars/service.ts";
import { Alerts, recentAlerts } from "../alerts/queue.ts";
import * as push from "../alerts/push.ts";
import { listAlertSenders, setAlertSender } from "../alerts/settings.ts";
import { recentFinds } from "../codes/recent.ts";
import { attachments, messages } from "../db/index.ts";
import type { GoogleOptions } from "../google/config.ts";
import * as googleClient from "../google/setup.ts";
import * as google from "../google/sign-in.ts";
import { startOwnerClaim } from "../google/owner-claim.ts";
import { clientKey, type ClientKey } from "../client-address.ts";
import type { CallbackPage } from "../google/store.ts";
import { upgradeStore } from "../db/upgrade.ts";
import type { Host, ServedPicture, WebPicture } from "../host.ts";
import type { MicrosoftOptions } from "../microsoft/oauth.ts";
import * as microsoft from "../microsoft/sign-in.ts";
import * as signIn from "../oauth/sign-in.ts";
import * as tokens from "../oauth/tokens.ts";
import type { ProviderRegistry } from "../providers.ts";
import { SyncEngine } from "../sync/engine.ts";
import { askDraft } from "../drafting/ask.ts";
import { translate } from "../translating/translate.ts";
import { askSearch } from "../search/ask.ts";
import { SearchIndex } from "../search/indexer.ts";
import { searchLocal } from "../search/local.ts";
import * as remote from "../search/remote.ts";
import { people } from "../sending/people.ts";
import * as sending from "../sending/queue.ts";
import { errorMessage, iso } from "../util.ts";
import * as acting from "./act.ts";
import { loadAccessCache, mayOpen, mayRead, requirePerson } from "./access.ts";
import * as noted from "./agent-log.ts";
import * as agents from "./agents.ts";
import * as briefs from "./briefs.ts";
import { ChangeNotifier } from "./changes.ts";
import { Ctx, type ServiceOptions } from "./context.ts";
import { countsFor } from "./counts.ts";
import * as devices from "./devices.ts";
import * as owner from "./owner.ts";
import * as drafts from "./drafts.ts";
import * as firstSync from "./first-sync.ts";
import * as inboxes from "./inboxes.ts";
import * as rules from "./rules.ts";
import * as pictures from "./pictures.ts";
import { applyToMail, matchesOf } from "./rule-mail.ts";
import { papers } from "./papers.ts";
import { actOnSender, senderMail, senderThreads } from "./sender-mail.ts";
import { listSenders } from "./senders.ts";
import { Unsubscribes } from "../unsubscribe/queue.ts";
import { requestUnsubscribe } from "../unsubscribe/requests.ts";
import { hear } from "./hearing.ts";
import { getInbox, getThread } from "./store.ts";
import { answerTeach } from "./teach.ts";
import * as views from "./views.ts";

export interface MailServerOptions extends ServiceOptions {
  providers: ProviderRegistry;
  /** How the server's AI reaches models: the AI SDK in a normal run, a fake in tests and demo mode. */
  models: AiModelAccess;
  /** Google sign-in for Gmail: the host's Google client and the server's own address. Absent: not available. */
  google?: GoogleOptions;
  /** How Microsoft's sign-in for Outlook is reached, for tests and development; Microsoft itself otherwise. */
  microsoft?: MicrosoftOptions;
  /** Which of the AI's own filings are asked again, once per store (`ASK_AGAIN` unless set; tests name others). */
  askAgain?: AskAgain;
  /** Sender pictures: the Public Suffix List (the shipped one unless set) and, for tests, the queue's limits. */
  avatars?: AvatarOptions;
  /**
   * The browser agent's service: for tests, their own fetch and address in place of Browser Use's; `off` in demo mode,
   * where none is set up or used.
   */
  browserAgent?: { fetch?: typeof fetch; base?: string; off?: boolean };
  /** How the relay that passes alerts on to phones is reached, for tests; the host's own `fetch` otherwise. */
  relayFetch?: typeof fetch;
}

export interface AttachmentFile {
  data: Uint8Array;
  filename: string;
  mimeType: string;
  inline: boolean;
}

export class MailServer implements MailService {
  readonly #ctx: Ctx;
  readonly #engine: SyncEngine;
  readonly #changes: ChangeNotifier;
  readonly #runner: AiRunner;
  readonly #costs: CostLookups;
  readonly #unsubscribes: Unsubscribes;
  readonly #avatars: Avatars;
  readonly #search: SearchIndex;
  readonly #pushes: push.Pushes;

  private constructor(ctx: Ctx, engine: SyncEngine, avatars: AvatarOptions) {
    this.#ctx = ctx;
    this.#engine = engine;
    this.#changes = new ChangeNotifier(ctx, (work) => engine.track(work));
    this.#runner = new AiRunner(ctx, (work) => engine.track(work));
    ctx.changes = this.#changes;
    ctx.aiQueue = this.#runner;
    this.#costs = new CostLookups(ctx, (work) => engine.track(work));
    ctx.costLookups = this.#costs;
    this.#unsubscribes = new Unsubscribes(ctx, (work) => engine.track(work));
    ctx.unsubscribes = this.#unsubscribes;
    ctx.background = (work) => engine.track(work);
    this.#pushes = new push.Pushes(ctx, (work) => engine.track(work));
    ctx.alerts = new Alerts(ctx, this.#pushes, (work) => engine.track(work));
    this.#avatars = new Avatars(ctx, avatars, (work) => engine.track(work));
    this.#search = new SearchIndex(ctx, (work) => engine.track(work));
  }

  /** Builds the service over a migrated store. Call `start()` to begin syncing. */
  static async create(host: Host, options: MailServerOptions): Promise<MailServer> {
    const ctx = new Ctx(host, options.providers, options.models, options);
    ctx.google = options.google ?? null;
    ctx.microsoft = options.microsoft ?? {};
    ctx.browserAgentAccess = options.browserAgent ?? {};
    ctx.relayFetch = options.relayFetch ?? null;
    const engine = new SyncEngine(ctx);
    ctx.hooks = engine.hooks();
    await upgradeStore(ctx);
    // Before demo mode seeds its sample and before the AI's queue starts: the store's own threads, once.
    await ctx.lock.run(async () => { await askAgainOnce(ctx, options.askAgain ?? ASK_AGAIN); await askDetailsAgainOnce(ctx); await askEventsAgainOnce(ctx); await askGistsAgainOnce(ctx); await applyPaymentRulesOnce(ctx, suffixListOf(options.avatars ?? {})); await remakeSnippetsOnce(ctx); await regroupEventsOnce(ctx); });
    await loadAccessCache(ctx);
    await inboxes.fillConnections(ctx);
    return new MailServer(ctx, engine, options.avatars ?? {});
  }

  /** Re-reads what the service caches from the store, after something wrote to it directly (the demo). */
  async reload(): Promise<void> {
    await loadAccessCache(this.#ctx);
  }

  /**
   * Starts syncing every inbox that isn't paused, and the come-back timer. First, a draft still `sending` was cut off
   * by a stop: it fails, saying it may have gone out. Once `signal` is aborted (the Node host asked to stop during its
   * start-up), the steps left are skipped: no sync, AI or sender-picture work starts, so the `stop()` after it has
   * nothing in hand.
   */
  async start(options: { signal?: AbortSignal } = {}): Promise<void> {
    const { signal } = options;
    await this.#ctx.lock.run(() => sending.failStoppedSends(this.#ctx));
    await this.#ctx.lock.run(() => sending.pruneSentIds(this.#ctx));
    // Since when the AI's usage is kept (the first start with it), and hours older than 90 days dropped.
    await this.#ctx.lock.run(async () => {
      await startUsage(this.#ctx);
      await pruneCorrections(this.#ctx);
      // What an older version (0.2.0) left of tasks while it ran on this store (the review of 24be613).
      await settleTasksAtStart(this.#ctx);
      await answersAtStart(this.#ctx);
      await noted.pruneAgentLog(this.#ctx);
      await tokens.endLapsed(this.#ctx);
    });
    await this.#changes.start();
    if (signal?.aborted) return;
    // Search's index follows what is stored before syncing starts: at a first start it is built here.
    await this.#search.start();
    if (signal?.aborted) return;
    await this.#engine.start(signal);
    if (signal?.aborted) return;
    this.#runner.start();
    this.#costs.start();
    this.#unsubscribes.start();
    this.#avatars.start();
  }

  stop(): Promise<void> {
    this.#ctx.ownerCode?.cancelExpiry?.();
    this.#ctx.ownerCode = null;
    this.#runner.stop();
    this.#costs.stop();
    this.#unsubscribes.stop();
    this.#pushes.stop();
    this.#avatars.stop();
    this.#search.stop();
    this.#changes.stop();
    return this.#engine.stop();
  }

  /**
   * Resolves once search's index has caught up with what was stored at the start: at once on Node, whose `start()`
   * waits for it; after the background catch-up on a host with `searchInBackground` (Cloudflare).
   */
  whenSearchCaughtUp(): Promise<void> {
    return this.#search.current();
  }

  /** The most the files of one draft may weigh together, in bytes (`ServerInfo.sending`). */
  get maxFilesBytes(): number {
    return this.#ctx.limits.draftFileBytes;
  }

  /** Resolves once no sync, write-back, come-back or sending work is queued or running. */
  whenIdle(): Promise<void> {
    return this.#engine.idle();
  }

  authenticate(token: string): Promise<Caller | null> {
    return devices.authenticate(this.#ctx, token);
  }

  /** The same for the chat connector, which also takes the tokens of assistants that signed in; nothing else does. */
  async authenticateConnector(token: string): Promise<Caller | null> {
    return token.startsWith(tokens.ACCESS_PREFIX) ? tokens.authenticateAccess(this.#ctx, token) : this.authenticate(token);
  }

  /** Where assistants sign in, as the request being answered reached the server; null where they can't (`oauth/`). */
  signInOrigin(): string | null {
    return signIn.signInOrigin(this.#ctx);
  }

  /** `POST /oauth/token`: an assistant's code or refresh token for its next tokens. A `TokenRefused` says why not. */
  tradeAgentToken(form: URLSearchParams): Promise<tokens.TokenAnswer> {
    return this.#ctx.lock.run(() => tokens.tradeToken(this.#ctx, form));
  }

  /** `POST /oauth/revoke`. */
  revokeAgentToken(form: URLSearchParams): Promise<void> {
    return this.#ctx.lock.run(() => tokens.revokeToken(this.#ctx, form));
  }

  /**
   * A new pairing code for the owner, or null once a person's device is paired. Earlier owner codes stop working,
   * so only the newest one printed works. Tests use it; a host uses `keepOwnerCode`.
   */
  ownerPairingCode(): Promise<PairingCode | null> {
    return this.#ctx.lock.run(() => devices.ownerPairingCode(this.#ctx));
  }

  /**
   * Keeps an owner's pairing code whenever no person's device is paired: at start, when the code expires unused,
   * and after the last person's device is removed, so the owner is never locked out. `listener` hears the current
   * code at once (null when a person's device is paired), each new code, and null once a person pairs; `made` says
   * whether the code was made just now. `kept` is the code the host still holds from an earlier start (its file):
   * while it is valid and unused it is kept rather than replaced, and heard with `made` false. The host prints a code
   * only when it is made and, as an ordinary process, writes it to its file.
   */
  keepOwnerCode(listener: devices.OwnerCodeListener, options: { kept?: string } = {}): Promise<void> {
    return this.#ctx.lock.run(() => devices.keepOwnerCode(this.#ctx, listener, options));
  }

  async fetchAttachment(caller: Caller, messageId: Id, attachmentId: Id): Promise<AttachmentFile> {
    const ctx = this.#ctx;
    const message = await ctx.db.select().from(messages).where(eq(messages.id, messageId)).get();
    const inbox = message && await getInbox(ctx, message.inboxId);
    const thread = message && await getThread(ctx, message.threadId);
    if (!message || !inbox || !thread || !mayRead(caller, inbox) || !mayOpen(caller, thread)) throw new ServiceError("not_found", "No such message");
    inboxes.assertNotPaused(inbox, "fetch attachments from its mailbox");
    const file = await ctx.db.select().from(attachments)
      .where(and(eq(attachments.messageId, messageId), eq(attachments.id, attachmentId))).get();
    if (!file) throw new ServiceError("not_found", "No such attachment");
    const data = await ctx.hooks.provider(inbox.id).then((provider) => provider.fetchAttachment(message.ref, file.providerId)).catch((error) => {
      throw new ServiceError("provider_error", `The mailbox didn't hand over the attachment: ${errorMessage(error)}`);
    });
    await noted.note(ctx, caller, { kind: "file", words: file.filename, inboxId: inbox.id, threadId: thread.id });
    return { data, filename: file.filename, mimeType: file.mimeType, inline: file.inline };
  }

  /** A picture from the web a message shows, for a person's device (docs/contract.md, "Pictures from the web"). */
  fetchPicture(caller: Caller, messageId: Id, pictureId: string): Promise<ServedPicture> {
    return pictures.fetchPicture(this.#ctx, caller, messageId, pictureId);
  }

  /** A kept sender picture, for a person's device (docs/contract-avatars.md). */
  fetchAvatar(caller: Caller, id: string): Promise<WebPicture> {
    return this.#avatars.picture(caller, id);
  }

  async info(): Promise<ServerInfo> {
    const ctx = this.#ctx;
    const microsoftSignIn = await microsoft.microsoftSignInInfo(ctx);
    return {
      name: "usual-mail",
      version: ctx.options.version,
      apiVersion: 1,
      googleSignIn: await google.googleSignInInfo(ctx),
      owner: await owner.ownerInfo(ctx),
      providers: ctx.providers.kinds(),
      tasks: true,
      answers: true,
      drafting: true,
      spokenDrafts: true,
      translating: true,
      senderMail: true,
      ruleMatches: true,
      papers: true,
      sending: { maxFilesBytes: ctx.limits.draftFileBytes },
      alerts: true,
      agents: signIn.agentsInfo(ctx),
      ...(microsoftSignIn && { microsoftSignIn }),
    };
  }

  // --- Inboxes -------------------------------------------------------------------------------------------

  listInboxes(caller: Caller): Promise<Inbox[]> {
    return inboxes.listInboxes(this.#ctx, caller);
  }

  connectInbox(caller: Caller, input: ConnectInboxInput): Promise<Inbox> {
    return inboxes.connectInbox(this.#ctx, caller, input);
  }

  async updateInbox(caller: Caller, id: Id, patch: InboxPatch): Promise<Inbox> {
    const inbox = await inboxes.updateInbox(this.#ctx, caller, id, patch);
    // All an agent may change of an inbox.
    await noted.note(this.#ctx, caller, { kind: "guide", inboxId: id });
    return inbox;
  }

  removeInbox(caller: Caller, id: Id): Promise<void> {
    return inboxes.removeInbox(this.#ctx, caller, id);
  }

  syncInbox(caller: Caller, id: Id): Promise<void> {
    return inboxes.syncInbox(this.#ctx, caller, id);
  }

  // --- Google sign-in ------------------------------------------------------------------------------------

  startGoogleSignIn(caller: Caller, input: GoogleSignInInput): Promise<GoogleSignInStart> {
    return google.startGoogleSignIn(this.#ctx, caller, input);
  }

  async googleSignIn(caller: Caller, id: Id): Promise<GoogleSignIn> {
    return google.googleSignIn(this.#ctx, caller, id);
  }

  /** Google sent the person's browser back to the callback: what the page says. No caller: the browser has no token. */
  finishGoogleSignIn(query: URLSearchParams): Promise<CallbackPage> {
    return google.finishGoogleSignIn(this.#ctx, query);
  }

  /** Person only: setting the host's Google client up (`GET /v1/google/setup`). Served here, not a `MailService` method. */
  googleSetup(caller: Caller): Promise<GoogleSetup> {
    return googleClient.googleSetup(this.#ctx, caller);
  }

  /** Person only: gives the server its Google client (`PUT /v1/google/client`). Served here, not a `MailService` method. */
  setGoogleClient(caller: Caller, input: GoogleClientInput): Promise<GoogleClientSaved> {
    return googleClient.setGoogleClient(this.#ctx, caller, input);
  }

  // --- Sign-in with Microsoft ----------------------------------------------------------------------------

  startMicrosoftSignIn(caller: Caller, input: MicrosoftSignInInput): Promise<MicrosoftSignInStart> {
    return microsoft.startMicrosoftSignIn(this.#ctx, caller, input);
  }

  finishMicrosoftSignIn(caller: Caller, id: Id, input: MicrosoftSignInFinish): Promise<MicrosoftSignIn> {
    return microsoft.finishMicrosoftSignIn(this.#ctx, caller, id, input);
  }

  // --- Views ---------------------------------------------------------------------------------------------

  home(caller: Caller, query: ListQuery): Promise<Page<Thread>> {
    return noted.listed(this.#ctx, caller, "home", query, views.home(this.#ctx, caller, query));
  }

  /** One category's list, or several merged into one in the normal order, with cursors that run across them. */
  async category(caller: Caller, category: Category | readonly Category[], query: ListQuery): Promise<Page<Thread>> {
    const names: readonly string[] = typeof category === "string" ? [category] : category;
    if (!Array.isArray(names) || names.length === 0) throw new ServiceError("invalid", "Name at least one category");
    for (const name of names) {
      if (!(CATEGORIES as readonly string[]).includes(name)) throw new ServiceError("invalid", `No category called ${String(name).slice(0, 40)}`);
    }
    const once = [...new Set(names)] as Category[];
    return noted.listed(this.#ctx, caller, `category:${once.join(",")}`, query, views.category(this.#ctx, caller, once, query));
  }

  async stack(caller: Caller, stack: Stack, query: ListQuery): Promise<Page<Thread>> {
    if (!(STACKS as readonly string[]).includes(stack)) throw new ServiceError("invalid", `No stack called ${stack}`);
    return noted.listed(this.#ctx, caller, `stack:${stack}`, query, views.stack(this.#ctx, caller, stack, query));
  }

  waiting(caller: Caller, query: ListQuery): Promise<Page<Thread>> {
    return noted.listed(this.#ctx, caller, "waiting", query, views.waiting(this.#ctx, caller, query));
  }

  screening(caller: Caller, query: ListQuery): Promise<Page<Thread>> {
    return noted.listed(this.#ctx, caller, "screening", query, views.screening(this.#ctx, caller, query));
  }

  answers(caller: Caller, query: AnswersQuery): Promise<Page<Thread>> {
    return noted.listed(this.#ctx, caller, "answers", query, views.answers(this.#ctx, caller, query));
  }

  tasks(caller: Caller, query: ListQuery): Promise<Page<Thread>> {
    return noted.listed(this.#ctx, caller, "tasks", query, views.tasks(this.#ctx, caller, query));
  }

  corrections(caller: Caller, query: CorrectionsQuery = {}): Promise<CorrectionsAnswer> {
    return readCorrections(this.#ctx, caller, query);
  }

  renameNotificationLabel(caller: Caller, input: NotificationLabelInput): Promise<NotificationLabelResult> {
    const body = check(NotificationLabelSchema, input, "Body");
    return renameNotificationLabels(this.#ctx, caller, body.use, {
      open: (inboxId) => this.#engine.provider(inboxId),
      reopen: (inboxId) => this.#engine.reopen(inboxId),
      exclusive: (inboxId, work) => this.#engine.exclusive(inboxId, work),
    });
  }

  /** Every count of every inbox the caller may see, at the counts' latest version. */
  async counts(caller: Caller): Promise<Counts> {
    const { counts, version } = await this.#ctx.lock.run(() => this.#changes.counts());
    return countsFor(this.#ctx, caller, counts, version);
  }

  handled(caller: Caller, query: HandledQuery): Promise<Page<HandledItem>> {
    return noted.listed(this.#ctx, caller, "handled", query, views.handled(this.#ctx, caller, query));
  }

  async thread(caller: Caller, id: Id): Promise<ThreadDetail> {
    const detail = await views.threadDetail(this.#ctx, caller, id);
    await noted.note(this.#ctx, caller, { kind: "opened", inboxId: detail.thread.inboxId, threadId: id });
    return detail;
  }

  search(caller: Caller, query: SearchQuery): Promise<SearchResult> {
    return noted.searched(this.#ctx, caller, query, searchLocal(this.#ctx, caller, query, this.#search));
  }

  searchRemote(caller: Caller, query: SearchQuery): Promise<RemoteSearchResult> {
    return remote.searchRemote(this.#ctx, caller, query);
  }

  openRemote(caller: Caller, id: Id): Promise<ThreadDetail> {
    return remote.openRemote(this.#ctx, caller, id);
  }

  askSearch(caller: Caller, input: SearchAskInput): Promise<SearchAskResult> {
    return askSearch(this.#ctx, caller, input);
  }

  // --- Actions -------------------------------------------------------------------------------------------

  senders(caller: Caller, query: SendersQuery): Promise<Page<BlockedSender>> {
    return listSenders(this.#ctx, caller, query);
  }

  allowSender(caller: Caller, input: AllowSenderInput): Promise<ActResult> {
    return acting.allowSender(this.#ctx, caller, input);
  }

  blockSender(caller: Caller, input: SenderRef): Promise<ActResult> {
    return acting.blockSender(this.#ctx, caller, input);
  }

  unsubscribe(caller: Caller, threadId: Id): Promise<Unsubscribe> {
    return this.#ctx.lock.run(() => requestUnsubscribe(this.#ctx, caller, threadId));
  }

  senderMail(caller: Caller, input: SenderRef): Promise<SenderMail> {
    return senderMail(this.#ctx, caller, input);
  }

  senderThreads(caller: Caller, query: SenderThreadsQuery): Promise<Page<Thread>> {
    return senderThreads(this.#ctx, caller, query);
  }

  actOnSender(caller: Caller, input: SenderActInput): Promise<SenderActResult> {
    return actOnSender(this.#ctx, caller, input);
  }

  papers(caller: Caller, query: PapersQuery): Promise<PapersPage> {
    return papers(this.#ctx, caller, query);
  }

  act(caller: Caller, input: ActInput): Promise<ActResult> {
    return noted.acted(this.#ctx, caller, noted.deedOf(input?.action), acting.act(this.#ctx, caller, input));
  }

  async undo(caller: Caller, actionId: Id): Promise<ActResult> {
    const result = await acting.undo(this.#ctx, caller, actionId);
    for (const { action, inboxId, threadId } of result.records) await noted.note(this.#ctx, caller, { kind: "undid", words: noted.deedOf(action), inboxId, threadId });
    return result;
  }

  undoBatch(caller: Caller, batch: Id): Promise<UndoBatchResult> {
    return noted.undidBatch(this.#ctx, caller, batch, acting.undoBatch(this.#ctx, caller, batch));
  }

  approve(caller: Caller, actionIds: Id[]): Promise<ActResult> {
    return acting.approve(this.#ctx, caller, actionIds);
  }

  reject(caller: Caller, actionIds: Id[]): Promise<ActResult> {
    return acting.reject(this.#ctx, caller, actionIds);
  }

  // --- Rules ---------------------------------------------------------------------------------------------

  listRules(caller: Caller, inboxId: Id): Promise<Rule[]> {
    return rules.listRules(this.#ctx, caller, inboxId);
  }

  async createRule(caller: Caller, draft: RuleDraft, source?: RuleSource): Promise<Rule> {
    const rule = await this.#ctx.lock.run(() => rules.createRule(this.#ctx, caller, draft, source));
    await noted.note(this.#ctx, caller, { kind: "rule", words: rule.text, inboxId: rule.inboxId });
    return rule;
  }

  async updateRule(caller: Caller, id: Id, patch: Partial<Pick<Rule, "text" | "match" | "then" | "enabled">>): Promise<Rule> {
    const rule = await this.#ctx.lock.run(() => rules.updateRule(this.#ctx, caller, id, patch));
    await noted.note(this.#ctx, caller, { kind: "rule", words: rule.text, inboxId: rule.inboxId });
    return rule;
  }

  async deleteRule(caller: Caller, id: Id): Promise<void> {
    const gone = await this.#ctx.lock.run(() => rules.deleteRule(this.#ctx, caller, id));
    await noted.note(this.#ctx, caller, { kind: "rule", words: gone.text, inboxId: gone.inboxId });
  }

  ruleMatches(caller: Caller, input: RuleMatchesInput): Promise<RuleMatches> {
    return matchesOf(this.#ctx, caller, input);
  }

  applyRule(caller: Caller, id: Id, input: ApplyRuleInput): Promise<ApplyRuleResult> {
    return applyToMail(this.#ctx, caller, id, input);
  }

  answerTeach(caller: Caller, teachId: Id, accept: boolean): Promise<Rule | null> {
    return this.#ctx.lock.run(() => answerTeach(this.#ctx, caller, teachId, accept));
  }

  // --- Triage --------------------------------------------------------------------------------------------

  async triageQueue(caller: Caller, query: { inboxId?: Id; limit?: number }): Promise<TriageItem[]> {
    const status = await this.aiStatus(caller);
    const items = await views.triageQueue(this.#ctx, caller, query, status.state === "working");
    await noted.note(this.#ctx, caller, { kind: "listed", words: "triage", inboxId: query.inboxId, count: items.length, fresh: true });
    return items;
  }

  decide(caller: Caller, decisions: TriageDecision[]): Promise<ActResult> {
    return noted.acted(this.#ctx, caller, "decide", acting.decide(this.#ctx, caller, decisions), "threads");
  }

  // --- Drafts --------------------------------------------------------------------------------------------

  listDrafts(caller: Caller, query: ListQuery): Promise<Page<Draft>> {
    return noted.listed(this.#ctx, caller, "drafts", query, drafts.listDrafts(this.#ctx, caller, query));
  }

  draft(caller: Caller, id: Id): Promise<Draft> {
    return drafts.oneDraft(this.#ctx, caller, id);
  }

  saveDraft(caller: Caller, input: DraftInput): Promise<Draft> {
    return this.#drafted(caller, () => drafts.saveDraft(this.#ctx, caller, input));
  }

  /** A draft written or changed, under the lock, and noted when an agent did it. */
  async #drafted(caller: Caller, work: () => Promise<Draft>): Promise<Draft> {
    const draft = await this.#ctx.lock.run(work);
    await noted.note(this.#ctx, caller, { kind: "drafted", words: draft.subject, inboxId: draft.inboxId, threadId: draft.threadId });
    return draft;
  }

  askDraft(caller: Caller, input: DraftAskInput): Promise<DraftAskResult> {
    return askDraft(this.#ctx, caller, input);
  }

  translate(caller: Caller, messageId: Id, input?: TranslateInput): Promise<Translation> {
    return translate(this.#ctx, caller, messageId, input);
  }

  async deleteDraft(caller: Caller, id: Id): Promise<void> {
    const gone = await this.#ctx.lock.run(() => drafts.deleteDraft(this.#ctx, caller, id));
    await noted.note(this.#ctx, caller, { kind: "undrafted", words: gone.subject, inboxId: gone.inboxId, threadId: gone.threadId });
  }

  sendDraft(caller: Caller, id: Id, input?: SendInput): Promise<Draft> {
    return sending.sendDraft(this.#ctx, caller, id, input);
  }

  unsendDraft(caller: Caller, id: Id): Promise<Draft> {
    return this.#ctx.lock.run(() => sending.unsendDraft(this.#ctx, caller, id));
  }

  addDraftFile(caller: Caller, id: Id, file: DraftFileInput): Promise<Draft> {
    return this.#drafted(caller, () => drafts.addDraftFile(this.#ctx, caller, id, file));
  }

  removeDraftFile(caller: Caller, id: Id, fileId: Id): Promise<Draft> {
    return this.#drafted(caller, () => drafts.removeDraftFile(this.#ctx, caller, id, fileId));
  }

  async draftFile(caller: Caller, id: Id, fileId: Id): Promise<{ file: DraftFile; content: Uint8Array }> {
    const { draft, ...found } = await drafts.draftFile(this.#ctx, caller, id, fileId);
    await noted.note(this.#ctx, caller, { kind: "file", words: found.file.filename, inboxId: draft.inboxId, threadId: draft.threadId });
    return found;
  }

  people(caller: Caller, query: PeopleQuery): Promise<Person[]> {
    return people(this.#ctx, caller, query);
  }

  // --- The server's AI ------------------------------------------------------------------------------------

  aiSettings(caller: Caller): Promise<AiSettings> {
    return ai.aiSettings(this.#ctx, caller);
  }

  updateAiSettings(caller: Caller, patch: AiSettingsPatch): Promise<AiSettings> {
    return ai.updateAiSettings(this.#ctx, caller, patch);
  }

  /** Anyone may read it. Never anything about the key. */
  aiStatus(_caller: Caller): Promise<AiStatus> {
    return this.#ctx.lock.run(() => this.#changes.status());
  }

  aiDisclosure(caller: Caller, connection: AiConnection): Promise<AiDisclosure> {
    return ai.aiDisclosureFor(this.#ctx, caller, connection);
  }

  testAi(caller: Caller): Promise<AiStatus> {
    return ai.testAi(this.#ctx, caller, () => this.aiStatus(caller));
  }

  aiUsage(caller: Caller, query: AiUsageQuery = {}): Promise<AiUsage> {
    return readUsage(this.#ctx, caller, query);
  }

  // --- The first sync's window ---------------------------------------------------------------------------

  async firstSyncWindow(caller: Caller): Promise<FirstSyncWindow> {
    return firstSync.firstSyncWindow(this.#ctx, caller);
  }

  updateFirstSyncWindow(caller: Caller, patch: FirstSyncWindowPatch): Promise<FirstSyncWindow> {
    return firstSync.updateFirstSyncWindow(this.#ctx, caller, patch);
  }

  // --- Briefs --------------------------------------------------------------------------------------------

  latestBrief(caller: Caller): Promise<Brief | null> {
    return noted.readBrief(this.#ctx, caller, briefs.latestBrief(this.#ctx, caller));
  }

  brief(caller: Caller, id: Id): Promise<Brief> {
    return noted.readBrief(this.#ctx, caller, briefs.brief(this.#ctx, caller, id));
  }

  async writeBrief(caller: Caller, input: BriefInput): Promise<Brief> {
    const brief = await this.#ctx.lock.run(() => briefs.writeBrief(this.#ctx, caller, input));
    const [only, another] = brief.sections;
    await noted.note(this.#ctx, caller, { kind: "brief", inboxId: another ? null : only?.inboxId });
    return brief;
  }

  // --- Devices -------------------------------------------------------------------------------------------

  me(caller: Caller): Promise<Device> {
    return devices.me(this.#ctx, caller);
  }

  listDevices(caller: Caller): Promise<Device[]> {
    return devices.listDevices(this.#ctx, caller);
  }

  createPairingCode(caller: Caller, input: PairingCodeInput): Promise<PairingCode> {
    return this.#ctx.lock.run(() => devices.createPairingCode(this.#ctx, caller, input));
  }

  /** What the request being answered is counted under (`Host.clientAddress`), read before waiting for the lock. */
  #client(): ClientKey {
    return clientKey(this.#ctx.host.clientAddress?.() ?? null);
  }

  pair(input: PairInput): Promise<PairResult> {
    const client = this.#client();
    return this.#ctx.lock.run(() => devices.pair(this.#ctx, input, client));
  }

  revokeDevice(caller: Caller, id: Id): Promise<void> {
    return this.#ctx.lock.run(() => devices.revokeDevice(this.#ctx, caller, id));
  }

  updateDevice(caller: Caller, id: Id, patch: DevicePatch): Promise<Device> {
    return agents.updateDevice(this.#ctx, caller, id, patch);
  }

  agentLog(caller: Caller, id: Id, query: AgentLogQuery): Promise<Page<AgentLogEntry>> {
    return noted.readAgentLog(this.#ctx, caller, id, query);
  }

  agentSignIn(caller: Caller, request: AgentSignInRequest): Promise<AgentSignIn | AgentSignInDone> {
    return signIn.agentSignIn(this.#ctx, caller, request);
  }

  answerAgentSignIn(caller: Caller, request: AgentSignInRequest, answer: AgentSignInAnswer): Promise<AgentSignInDone> {
    return signIn.answerAgentSignIn(this.#ctx, caller, request, answer);
  }

  // --- The owner's password (owner.ts) ---------------------------------------------------------------------

  claimOwner(input: OwnerClaimInput): Promise<PairResult> {
    const client = this.#client();
    return this.#ctx.lock.run(() => owner.claimOwner(this.#ctx, input, client));
  }

  startOwnerClaim(): Promise<OwnerClaimStart> {
    const client = this.#client().address;
    return this.#ctx.lock.run(() => startOwnerClaim(this.#ctx, client));
  }

  signInOwner(input: OwnerSignInInput): Promise<PairResult> {
    const client = this.#client();
    return this.#ctx.lock.run(() => owner.signInOwner(this.#ctx, input, client));
  }

  owner(caller: Caller): Promise<Owner> {
    return owner.getOwner(this.#ctx, caller);
  }

  setOwnerPassword(caller: Caller, input: OwnerPasswordInput): Promise<Owner> {
    return this.#ctx.lock.run(() => owner.setOwnerPassword(this.#ctx, caller, input));
  }

  requestRecoveryCode(): Promise<RecoveryCodeAnswer> {
    return this.#ctx.lock.run(() => devices.requestRecoveryCode(this.#ctx));
  }

  // --- One-time codes -----------------------------------------------------------------------------------

  async recentCode(caller: Caller): Promise<RecentCodeAnswer> {
    requirePerson(caller, "see one-time codes");
    return this.#ctx.lock.run(async () => ({ ...(await recentFinds(this.#ctx)), now: iso(this.#ctx.now()) }));
  }

  // --- Alerts --------------------------------------------------------------------------------------------

  alerts(caller: Caller, query: AlertsQuery = {}): Promise<MailAlert[]> {
    return recentAlerts(this.#ctx, caller, query);
  }

  alertSenders(caller: Caller): Promise<AlertSender[]> {
    return listAlertSenders(this.#ctx, caller);
  }

  setAlertSender(caller: Caller, input: AlertSenderInput): Promise<AlertSender | null> {
    return this.#ctx.lock.run(() => setAlertSender(this.#ctx, caller, input));
  }

  registerPush(caller: Caller, input: PushRegistration): Promise<PushRegistered> {
    return this.#ctx.lock.run(() => push.registerPush(this.#ctx, caller, input));
  }

  removePush(caller: Caller): Promise<void> {
    return this.#ctx.lock.run(() => push.removePush(this.#ctx, caller));
  }

  testPush(caller: Caller): Promise<PushTest> {
    return push.testPush(this.#ctx, caller);
  }

  // --- Events --------------------------------------------------------------------------------------------

  subscribe(caller: Caller, onEvent: (event: MailEvent) => void): () => void {
    return hear(this.#ctx, caller, this.#changes, onEvent);
  }
}
