# Decisions

Choices that shape the code. Each part records its own decisions in its own note; this page holds the ones
that cross parts.

## 2026-11-16

- **The server has no AI vendor inside it.** It holds mail, rules, the trust setting, the action history and
  undo. An agent the person already uses connects from outside and does the judging. Without an agent the
  server still works as a plain mail store with rules. **Reversed on 2026-11-17 by the owner** (the fifth
  revision, below): the server runs its own AI; outside agents stay an option.
- **Safety lives in the server.** Trust levels, the actions that always need a person, and undo are enforced by
  the service, so they hold for every interface and every agent.
- **One service, many interfaces.** REST, the dashboard and the chat connector all call `MailService`. No
  interface has behaviour of its own.
- **Providers are plain adapters.** A provider fetches and changes mail at the mailbox and holds no state. The
  server owns the store, the sync loop and every decision.
- **TypeScript for the server,** because it runs both as an ordinary process in Docker and as a Cloudflare
  Worker. Node with a SQLite file comes first; storage, timers, live updates and held-open connections sit
  behind interfaces so a Cloudflare side can follow.
- **SwiftUI for Mac and iPhone,** from one codebase, with the system's own controls.
- **The iPhone app is its own target with its own shell, on the same packages** (the owner's "Yes, start" of
  2026-11-20 to this recommendation, after asking whether it should be a separate app). The owner's concept changes
  where the navigation sits (a switcher menu for the rail, the tabs at the card's foot, a full-width card) but keeps
  the pages and the behaviour, and `UsualMailKit` and the design package already built for iOS. So `UsualMailUI` holds
  both shells, each fenced by file (`#if os(macOS)`, `#if os(iOS)`), and shares the navigation, the pages and the row
  of capsules; a fully separate app would have copied them, and one adaptive window would have put platform branches
  in every view ([apps-phone.md](apps-phone.md)).
- **Design is shared as values, not code.** One token file generates CSS and Swift. Geist Serif for headings
  and reading, Geist Sans for small text and controls, Prociono for the wordmark only, and Hugeicons' free
  icon set (MIT). Its paid set may not be redistributed, so it is never added here.
- **Each TypeScript folder is its own package** with exact dependency versions, so parts can be built and
  checked on their own.
- **Names in code:** piles `people`, `reads`, `receipts`, `screening`; stacks `reply_later`, `set_aside`;
  `come_back` for a thread that returns later. (Piles were replaced by categories in the fifth revision.)

## 2026-11-17

From the contract's third revision. The contract has the details.

- **The three trust levels behave differently.** In an `act_silently` inbox, what rules and agents apply is
  recorded as silent: it can be undone, but Handled leaves it out unless the person asks, and the brief's counts
  and "what needs you" leave it out. Before this, `act_with_undo` and `act_silently` looked the same everywhere.
  **Silence never hides trouble:** a record the provider refused, or that carries a note, stops being silent.
- **Handled keeps the records of trashed threads,** so a trash can be undone from the place that shows it.
  "Trashed threads are in no list" means lists of threads.
- **Undo never overwrites a later change.** Undoing `allow_sender` or `block_sender` restores the sender and only
  the threads nobody changed since. The sender's state is always restored, because it is what the action was
  about.
- **At the provider, a People thread is in the inbox exactly when it shows in Now** (since the fifth revision: a
  thread is in the inbox exactly when it shows in Home). The provider's own app then
  shows the same "what needs you" as Usual Mail; stacked and waiting threads are archived with their stack's
  label. Moving a thread back into the inbox there wins, as every change made at the provider does. The cost,
  more moves at the provider, is accepted; providers avoid fetching again what they moved themselves. **Superseded for
  Gmail** on 2026-12-01 ("Gmail: label only", below): there the server's sorting only labels; IMAP keeps this.
- **A sender is screened until let in,** and the ways of letting in are listed in one place, so the server,
  the apps and agents agree on what Screening holds. Sorting a thread out of Screening counts as letting its
  sender in for later mail, since the person or agent has answered for that sender. (Since the fifth revision
  screening is a gate, not a pile, and that way of letting in is gone: see below.)
- **Everything a client copies has a version:** inboxes, threads, records and drafts. Versions may rise by more
  than one, because several changes can share one event. A client keeps the higher copy and needs no other rule.
  A sync that only moves `lastSyncedAt` is not a change, so a polled inbox doesn't send an event every minute.
- **Provider notes reach people** on the record or the draft they concern, not in a separate log.
- **Credentials change in place,** verified with the provider first, so a new password keeps an inbox's rules and
  history. **Removing an inbox never touches the provider,** so no mail there is lost by removing it here.
- **The connector takes agents' tokens only.** An AI acting with a person's token would count as the person and
  skip every trust check. **An agent's token comes only from an agent pairing code,** so a person always chooses
  which inboxes it sees.
- **The owner is never locked out.** Whenever no person's device remains, the server makes a new owner code at
  once, prints it and writes it to a file the command can read.
- **The owner has a password; the first visitor claims an unclaimed server** (the owner's decisions of 2026-11-24,
  [server-owner.md](server-owner.md)): finding the owner's code in a file, a log or Data Studio was too hard. Signing
  in with the password pairs the device as a person's, so the paired devices stay the only sessions (no Better Auth).
  `USUAL_MAIL_OWNER_EMAIL`, proven by Google, closes the claim window; the deploy files ask for it ("first visitor +
  email prompt", chosen over requiring the owner's code for the first claim). Claimable only with no password and no
  person's device, so servers paired before can't be taken over after the upgrade. A forgotten password is replaced
  from any signed-in device, or through a recovery code put where the owner's code goes (one mechanism, instead of a
  reset command and a Cloudflare secret first proposed).
- **Mounted interfaces get the full URL,** so each sees the URL its client used, whatever the web framework.
  REST always keeps `/v1` and `/healthz`, so no interface can shadow the API.
- **Only built providers are named.** `ProviderKind` is `imap` or `gmail`; Outlook returns when it exists.

## 2026-11-17, the fourth revision

From the coordinator's decisions that close the first milestone's contract. The contract has the details.

- **Rules are copied like everything else:** a `version`, who made them (`createdBy`) and `rule.changed` /
  `rule.removed` events, so the apps and the dashboard needn't refresh to learn of a rule an agent suggested.
  **Hits send one event per rule per batch of new mail,** not one per thread: a large sync would otherwise double
  its events, while a person still sees the count move.
- **The service guards a person's drafts.** An agent may change or delete only a draft an agent wrote. The
  connector did this on its own before; safety lives in the server, so every interface gets it.
- **A provider's note on a send is kept for a day** on the sent draft in its thread, so a person can see that no
  copy was saved; a sent draft without a note isn't kept, so drafts don't pile up.
- **"What needs you" is a question the server answers** (`attentionOnly`), instead of each interface scanning a
  page of history and missing older notes.
- **Inboxes say how they are connected, without secrets,** so a form can ask only for the password. The provider
  describes its own credentials (`MailProvider.connection()`), since their shapes are the provider's; the server
  stays agnostic and never shows a secret. Credentials are still replaced whole: one shape in, nothing merged.
- **Paused means hands off the mailbox:** nothing read, nothing written, until resumed. Work done meanwhile is
  written back after the first good sync, where changes made at the provider still win.
- **One dashboard path is the contract's** (`/inboxes/<id>`), so the apps can send a person there for what only the
  dashboard does.
- **Mail a person's own filter filed keeps its filing.** The third round sorted all new mail wherever it arrived,
  which overrode a person's Gmail filters and server-side rules. Their filing is a person's decision, so it stands:
  no rules, screening or triage for it. Mail delivered to the inbox is sorted as before.
- **Spam is treated like trash,** and new mail to spam is ignored: nothing in spam should reach Now or an agent.
- **"Changed since" means moved,** for undoing an allow or a block: reading a thread or a come-back time passing
  doesn't stop the undo from putting it back.
- **A refused write-back never overwrites a later change.** It puts back only what is still as it left it, and a
  later action then remembers the part as it was before the failed one, so its undo lands where things really were.
- **The image carries only what runs:** the bundle's run-time dependency (libSQL) is installed on its own, since
  pruning left build tools behind.

## 2026-11-17, the final review of the first milestone

- **Every inbox is polled, watched or not.** A provider's `watch` only brings changes sooner: IMAP's watches INBOX
  alone, so mail a server-side rule files elsewhere, and changes made only there, must still arrive within the poll
  interval. Before the review a working watch stopped the poll.

## 2026-11-17, the coordinator's decisions after the final review

The contract has the details (an amendment to the fourth revision).

- **A message that leaves spam is sent whole,** never as a change. The server ignores mail delivered to spam, so it
  doesn't hold such a message and would drop a change for it; sending it whole lets it arrive as new mail where it
  now sits. The rule sits with the providers because only they know a message left spam. Trash is unchanged: the
  server holds trashed threads.
- **Lists order by what they publish:** the whole second, then id, descending (the triage queue, oldest first, the
  other way round), and cursors hold the same. Clients see whole seconds only, so ordering by milliseconds gave an
  order no client could reproduce. The server changed; the apps' order already followed the contract.
- **A send cut off by a stop fails at the next start and says it may have gone out.** Nobody knows whether the
  provider sent it, so the words send the person to the Sent folder before sending again, rather than retrying.
- **What needs a look is anyone's record,** the person's own refused change included, because otherwise it shows
  nowhere but an event. Handled's ordinary list stays what rules and agents did.
- **The IMAP server's reason for a refused move is not passed on:** ImapFlow returns `false` and gives the reason
  only to its logger, so reading it would rely on undocumented internals.

## 2026-11-17, the fifth revision: the owner's change of architecture

The owner decided the first five points; the coordinator turned them into decisions; the contract has the details.

- **The mailbox is the main database.** The provider's mailbox is the source of truth for mail; the server's store
  is a synced copy plus what the server works out. What should survive losing the server (category, stacks, the
  screening gate) is written back as labels or folders, so a new server on the same mailbox reads it back. Summaries
  can be made again, so they stay on the server. Why: the person owns their mail where it already lives, and the
  provider's own apps keep working.
- **Gmail first.** Gmail is the provider the product is built and proven for; IMAP stays as it is, Outlook later.
  New mail is noticed on a timer. **Gmail's push is a later step,** through a Pub/Sub pull subscription, so a home
  server needs no public address; Google may delay or drop notifications, so the timer stays anyway.
- **The server runs its own AI** (reversing the first decision of 2026-11-16), with the person's own AI account:
  a gateway key or a provider's key now, signing in with a provider later. Why: every device shows the same summaries
  and routing, and it works without any agent connected. The connector for outside agents stays as an option.
- **Categories replace piles,** and **screening becomes a gate:** a thread is screened while its sender isn't let in,
  whatever its category. A first mail can be a newsletter or an invoice, so the sender question and the kind of mail
  are separate. **`categorizedBy`** replaces the triage state: the AI, a rule, an outside agent, the person or the
  mailbox. `agent` is there because the connector stays.
- **Home is `conversation` and `unknown`,** not screened, done, stacked or waiting (notifications joined it on
  2026-11-18, below). Read from two decisions together:
  Home holds conversations, and what the AI couldn't decide shows in Home so nothing is hidden. **A thread is in the
  provider's inbox exactly when it shows in Home** (in IMAP; in Gmail since 2026-12-01 unless done, "Gmail: label
  only", below).
- **`conversation` has no label,** as decided, so the mailbox can't tell a conversation from an undecided thread. A
  new server reads such a thread in the inbox as `unknown` and decides it again: a few requests, against a label on
  every conversation in the person's Gmail.
- **The AI processes only threads that aren't done,** screened ones included, and nothing from a blocked sender or
  spam. Why: done threads are in no list but search, so deciding them costs money for nothing seen; the screening
  list is easier to answer with summaries. A done thread is processed if new mail brings it back.
- **History:** threads that aren't done whose newest message is within `historyDays` (default 30 at first, 7 since
  the amendment below), newest first, in the background behind new mail, with a pause. Because archived history is
  done, the first sync costs about two requests per thread in the inbox or on a stack, not per message. **Changed on
  2026-11-18 by the owner:** history is all synced mail that isn't done (below).
- **Only categorizing is recorded,** by an `ai` actor naming the job and the model, always applied and always silent
  unless something went wrong: correctable and visible on asking, without flooding Handled. **A summary isn't
  recorded:** it decides nothing and nothing undoes it. The AI gives no `reason` (decision models can't); interfaces
  say who decided from `categorizedBy`.
- **`categorize` replaces `move`,** for people, agents, rules and the AI alike, so one action kind carries every
  category decision and its undo. Undoing one sets `categorizedBy` to whoever undid it, so the AI doesn't decide the
  same thread again and again.
- **Deciding a category lets no sender in.** Only `allow_sender`, the inbox writing to them, the first sync and
  writing in a thread that isn't screened let a sender in. The old "a move out of Screening lets the sender in" has
  no counterpart, because a category says what mail is, not who may write.
- **AI credentials are stored, then tested,** not verified first as mailbox credentials are: a key can be right while
  a job's model is missing, and a person should be able to fix the account and test again. The status says which.
  The status has two states beyond the five decided: `paused` and `unavailable` (the service failing for a while).
- **Gateway and providers named:** Vercel's AI Gateway (the owner's earlier Gmail sorter uses it, and it carries
  decision models), and OpenAI's and Anthropic's own keys. Signing in comes later as a third kind of connection.
- **What the AI may set is only a category or a summary,** with mail inside marked boundaries, answers checked
  against the categories or a length limit, no tools, and nothing shown as HTML: mail is untrusted input to a model
  as to an outside agent.
- **Counts are one call and one event,** at most once a second, so the apps needn't fetch every thread for badges.
  `unread` counts Home's unread threads, "New" for now. **A waiting list** (come-back time ahead) was added for the
  Snoozed page, soonest first.
- **The triage queue** now holds `unknown` threads the AI won't process: inboxes with AI processing off (gone since
  the owner removed the switch, below), the AI not
  working, or history beyond the window.
- **Every list but search and screening leaves out screened threads,** so the gate holds everywhere.
- **Inboxes have an `icon`** (person, building, briefcase, house, shop, globe: the design's three and three spares)
  **and a `position`,** the same on every device. Colour stays. Grouping inboxes into a profile isn't built.

## 2026-11-17, the fifth revision amended after its risks were reviewed

The coordinator's follow-up decisions, the same day, before any part adopted the revision.

- **Sending an inbox's mail to the AI is an explicit choice per inbox.** **Reversed by the owner later on 2026-11-17**
  (below): there is no per-inbox switch, and saving the key is the consent. Setting a key turned nothing on: every
  inbox's `aiProcessing` is off when credentials are first set, and a new inbox's is off unless the person turns it on
  while connecting it. Turning it on needs credentials, and an interface must show at that moment what is sent and to
  whom. Why: on by default would send every inbox's mail, strangers' included, to a third party without asking. **Our
  reading:** removing the credentials or moving to another gateway or provider turns it off for every inbox, since the
  mail would go somewhere the person didn't choose; a new key for the same one keeps it.
- **One-time codes are never summarized,** and a thread that becomes `otp` loses its summary: a code shouldn't be
  copied to every device and to a second model for nothing.
- **History defaults to 7 days,** and the status counts what raising it would add (`beyondHistory`, up to
  `maxHistoryDays`, the first sync's reach), so the person sees the cost first.
- **The AI never takes a conversation out of Home by itself.** On mail joining a thread it may decide an `unknown`
  thread or move one it filed elsewhere to `conversation`, never the other way. Why: an automatic reply must not pull
  a real conversation away, and it saves a request per reply.
- **A one-time code is never held back by screening.** For a sender who isn't let in, the AI categorizes first; an
  `otp` isn't screened and doesn't let its sender in. Everything else from that sender is screened, and so is the
  code when the AI is off or failing. **Our reading:** while the answer is awaited the thread counts as screened but
  isn't written back, so the provider never sees it moved to Screening and out; and any categorize to `otp`, by
  anyone, lifts the gate for that thread, except a filing under Screening made at the provider. (Since the review's
  decisions, the server's AI's `otp` lifts it only when the server's own check holds: below.)
- **A person's correction to `conversation` is the one decision not written back,** because `conversation` has no
  label; accepted as the cost of keeping labels off every conversation.
- **The contract is split by subject:** `docs/contract.md` is the entry point and holds the service's behaviour;
  `docs/contract-ai.md` the server's AI; `docs/contract-sync.md` sync and providers. Each stays under the 500-line
  guide.

## 2026-11-17, the fifth revision built

The builders' choices that cross parts, with the coordinator's two requirements. Details in [server.md](server.md),
[cli.md](cli.md), [dashboard.md](dashboard.md) and [mcp.md](mcp.md).

- **The AI SDK reaches every service.** `ai` 7.0.173 with `@ai-sdk/gateway`, `@ai-sdk/openai` and `@ai-sdk/anthropic`,
  exact versions, bundled into the server (only libSQL stays outside the bundle, so the Dockerfile didn't change).
  Behind the server's own seam (`AiModels`: `choose` and `write`), so the pipeline builds every request and checks
  every answer and a provider only carries them. Why: one library for the gateway and both providers' own keys, on web
  APIs only, so the Cloudflare side can use it too.
- **On Vercel's AI Gateway, categorizing uses a decision model** through the gateway's Decisions API, and summarizing a
  language model; with OpenAI's or Anthropic's own key, both jobs use a language model, categorizing through
  structured output limited to the six categories (OpenAI's strict schema with `store: false`, Anthropic's native
  output format, never a forced tool). No request carries tools. Why: a decision model answers only from the given
  choices and costs little; the owner's earlier Gmail sorter uses one.
- **Default models:** on the gateway `liquid/d1.2` to categorize and `anthropic/claude-haiku-5.5` to summarize;
  with OpenAI's key `gpt-6-luna` for both; with Anthropic's `claude-haiku-5-5` for both. Chosen from the services'
  model lists on 2026-11-17 for price; the gateway's categorize default became `liquid/d1.2` (it was `typesafe-ai/jev`)
  by the owner's decision of 2026-11-18, after the owner's server had been set to it and the server's own test of it
  had passed against the real gateway. The OpenAI and Anthropic defaults were **never tried against a service.** The
  server may change them; the settings show them.
- **A development-only switch for fake models** (`--dev-fake-ai`): the server's AI answers from fake models and
  nothing reaches a service, so the command, the dashboard, the connector and the apps can be tried with a made-up
  key. The server refuses it unless it listens on 127.0.0.1, ::1 or localhost and `NODE_ENV` isn't `production`, and
  its start line says "DEVELOPMENT ONLY". Demo mode uses fake models too. The switch can't make the fake fail.
- **Saving AI settings answers after their test** (the coordinator's requirement). `PATCH /v1/ai` stores new
  credentials or a model, tests them at once, and only then answers with the settings, so a status read straight
  after says how the test went. The contract says so since the review's decisions.
- **The key is scrubbed from anything a service said** (the coordinator's requirement). The server's `scrubKey`
  replaces the key, its prefixes and suffixes of four characters or more, any eight characters of it in a row and
  key-shaped words, and cuts to 300 characters, both where the service's words are read and before the status is
  stored; a refused key is always the server's own sentence. The connector shows no `detail` at all. The command and
  the dashboard also replace the key a person typed in anything they print about that request. Why: anyone may read
  the status, agents included. Since the review's decisions the key written another way (base64, hexadecimal, spaced
  out) is caught too (below).
- **Consent is to a service.** Turning an inbox's AI on in the dashboard carries the service the page showed, and is
  refused if the settings moved meanwhile; the command asks after printing the words, and needs `--yes` without a
  terminal. Why: the contract's "what leaves the server and to whom" must be what the person saw.

## 2026-11-17, the coordinator's decisions after the review of the fifth revision

The coordinator decided the review's findings; one engineer carried them through `core/`, the contract, the server,
the command, the connector and the dashboard (not the Mac app). The contract has the details.

- **Nothing more may leave than the person was told.** A summary request carries no address: a nameless sender is
  "someone", a name holding an address counts as none, and addresses in the subject and text become `[address]`.
  Categorizing still sends the newest incoming message's sender name and address, as people are told. A blocked
  sender's mail never goes to a model, in either job. Why: the words shown before AI is turned on are the person's
  consent, so the requests must match them exactly. **Our reading:** "never carries an address" covers the text too,
  not only the sender's label; the blocked sender's subject is left out with their message (the oldest other
  message's subject is sent).
- **The words are written once,** in `core/src/ai-words.ts`, from the same limits and field names the server builds
  its requests with; the command and the dashboard show them, and a server test fails if a request carries a field
  they don't name. Why: three copies had already drifted from the code.
- **The key never shows, in any form:** written out, base64, hexadecimal, spaced out or broken up. The server works on
  letters and digits only, so base64's two alphabets, its padding and separators between characters all match the
  same forms. Why: anyone may read the AI's status, agents included.
- **A model's `otp` alone never lifts the screening gate.** For a sender who isn't let in, the server also checks that
  the mail is machine-sent and holds a code (six to eight digits, or two groups of three or four, within 80
  characters of "code", "passcode", "one-time", "otp", "verification" or "verify"); otherwise the thread stays
  screened in `otp`. Conservative on purpose: a missed code waits in Screening, where the person sees it. A person's
  `otp` lifts it as before. **Our reading:** only the server's AI is checked; agents' `otp` is a new question (63).
- **A rule the person taught always applies,** whatever the trust: it is the person's own instruction. Trust governs
  outside agents and agents' rules. **Our reading:** "always applies" includes `trash` and `block_sender` in such a
  rule; its records stay silent in an `act_silently` inbox, as rules' records were, and are otherwise shown with undo.
- **Recent filed history isn't done on a new server:** within the history days, a filed thread is in its category's
  list. Why: losing the server shouldn't empty every category list.
- **A blocked sender writing into a thread changes nothing a person sees:** not its place, snippet, unread state,
  participants, count or messages, and no wait ends. **Our reading:** worked out from the sender's standing when the
  thread is refreshed, without a column; the message stays in the store and at the provider.
- **What lives only on the server** now names senders' standing. **Our reading:** the decision's "whether a non-filed
  thread is done" was read as "whether a thread in a filed category is done": a non-filed thread's done is its archive
  state at the provider, while a filed thread's isn't kept there (a new server guesses it from the history days).
- **The interfaces' additions:** `Thread.sender` (the oldest incoming message's sender, lower case; none for a thread of
  the mailbox's own mail only), `Thread.categorizedByActor` (the AI with its model, the rule, the agent with its name,
  the person's device; none for the mailbox), and the category list for several categories at once (REST joins them
  with commas; cursors run across them). `categorizedByActor` needed a column (migration `0005`); older decisions have
  none.
- **Removing the AI key is `credentials: null`** and stops all processing (it "turned AI off for every inbox" until the
  switch was removed); the server remembers the service
  and the chosen models. `usual-mail ai remove` and the dashboard's AI page offer it and ask first.
- **On the gateway, categorizing needs a decision model.** The server tells a model's kind from the gateway's own
  model list (`getAvailableModels`) when it tests, and fails the test with `model_not_found` and words that say why,
  before sending anything to that model. No new status state, so clients need no change for it.
- **A command whose reader has gone exits quietly,** with 0, at the first failed write.

## 2026-11-17, Sign in with Google for Gmail

The owner asked for Gmail to be connected by signing in with Google, with one Google client they own, the server on
their Mac first. The coordinator decided the shape (the client is the host's; a person-only start; a callback without
a token checked against the `state`; an outcome route; reconnecting in place; tokens sealed and revoked on removal;
AI off, overtaken the same day by the removal of the per-inbox switch; the safety list; the command and the dashboard).
One engineer built it in `core/`, the contract, the server, mail's fake, the command and the dashboard, against a fake
of Google's endpoints only. The contract has the details ([sync and
providers](../contract-sync.md#connecting-gmail-by-signing-in-with-google)); Google's documentation was read on
2026-11-17 ([the host's guide](../google-setup.md) lists it).

- **A Web application client, with an exact redirect address.** Google's web-server documentation lets a web client
  register `http://127.0.0.1:<port>/…` ("localhost IP addresses" are exempt from the HTTPS and raw-IP rules), the
  redirect must match exactly, and the same kind of client takes an HTTPS address when the server is hosted later.
  A Desktop app client's loopback flow takes any port and its documentation doesn't say whether a path may follow, so
  it is refused (the file and the command say to create a web client). The client used on the
  maintainer's own server (web, a loopback redirect, the one scope, External in Testing) fits this exactly.
- **One scope, `gmail.modify`.** The server reads, labels, moves and sends mail; it never deletes for good, so not
  `https://mail.google.com/`. The address comes from `users.getProfile`, which `gmail.modify` allows (Google's
  reference), so no `email` or `openid` scope and no second consent item.
- **`access_type=offline` and `prompt=consent`,** because Google gives a refresh token only on the first authorization
  otherwise, and a reconnect needs a new one. A new inbox also asks for `select_account` (people with many inboxes have
  several Google accounts signed in); a reconnect sends `login_hint` with the inbox's address. No
  `include_granted_scopes`.
- **PKCE (S256) with the web client's secret.** Google documents PKCE for installed apps and lists `S256` in its
  discovery document; its web-server page doesn't mention PKCE. Sending both is what widely used libraries do with web
  clients. **Unverified against Google.**
- **The server's own address comes from its settings, never a request:** `--public-url` / `USUAL_MAIL_PUBLIC_URL` (an
  origin, HTTPS unless loopback), else the loopback address and port it listens on; a server on every address without
  it has none, and sign-in is off. `usual-mail init --mode docker` passes `http://127.0.0.1:<port>` to the container,
  whose port it publishes there.
- **The host's client from the environment or `<data-dir>/google-client.json`,** the JSON Google's console downloads
  for a web client, as it is. Read when needed (no restart); refused when other users can read it; its contents and
  the secret never printed or logged. Environment first, like every other setting. The file was first written only by
  the host (the command, or by hand); since 2026-11-21 a person's own paired device may write it through a route
  (below).
- **The inbox keeps only the client's id and the refresh token,** sealed; the host's secret is added when the mailbox
  is opened. So the host can change the secret, the secret isn't copied into every inbox, and an inbox whose client
  the host replaced says so instead of failing obscurely.
- **Sign-ins live in memory,** state kept as its SHA-256, the verifier dropped once it ends; a restart ends those
  waiting. Ten minutes to come back; the outcome readable for an hour, only by the device that started it.
- **The page Google returns to is the server's, under `/v1`** (`GET /v1/google/callback`, the one route that answers
  with HTML), so it works without the dashboard and no interface can shadow it. It shows only the server's words.
- **Revoke on removal, only what the server obtained.** Google's documentation says revoking ends the account's whole
  grant to the client's project; so a token given by hand isn't revoked (it may be used elsewhere), reconnecting
  doesn't revoke the old token (it would end the new one), and a failed sign-in drops its tokens unrevoked (it could
  end a working inbox of that account).
- **The dashboard links to Google instead of redirecting a form there,** because its strict `form-action 'self'` would
  block a form whose answer redirects off-site; the link opens in a new tab.
- **A development-only switch, `--dev-fake-google <url>`,** refused off loopback and in production like
  `--dev-fake-ai`, sends Google's sign-in, token, revocation and Gmail addresses to a fake; only those Google origins
  are rewritten, anything else is refused.

## 2026-11-17, the owner removes the per-inbox AI switch

The owner's words: "we dont have any feature to turn off ai, everything is heavily integrated with AI so remove
this". It reverses the decision of the same morning's amendment ("sending an inbox's mail to the AI is an explicit
choice per inbox", from the fifth revision's risk review, 2026-11-17). The coordinator decided how; one engineer
carried it through `core/`, the contract, the sample, the server, the command, the dashboard and the connector (not
the Mac app), test-first.

- **No `aiProcessing`.** Once AI credentials are set, every inbox's mail is processed, those connected later too;
  without credentials, none. Connecting or changing an inbox with the field is `invalid`.
- **Consent moves to the key.** Saving a key, or one for another service, is the person's yes to every inbox's mail,
  now and later, going to that service. The words of what is sent and to whom (`aiDisclosure`, reworked to need no
  inbox name and to say "every inbox connected to this server, now and later") are shown before the key is saved:
  `usual-mail ai set` shows them and asks (`--yes` without a terminal), the dashboard shows them above the key field,
  for the service its page shows. Another service no longer turns anything off; it shows its words again.
- **What the switch brought is gone:** `usual-mail inbox ai on|off`, `inbox add --ai/--no-ai` and its question, the
  AI column of `inbox list`, the dashboard's per-inbox switch and its consent check, the `conflict` for turning AI on
  without credentials, `doctor`'s "AI off for every inbox", the triage queue's "inbox with AI off", the rule that
  changing or removing credentials turns inboxes off, and `aiProcessing` in the connector's `list_inboxes`.
- **What protects the person stays:** the key never leaves the server in any form; a blocked sender's mail, spam,
  done and trashed threads are never sent; a one-time code is never summarized; no address in a summary request; mail
  is data to the model; pause stops all processing; history days limit what old mail costs; removing the key stops it.
- **The words are served** (the coordinator's addition, for the Mac app, which can't import core's TypeScript):
  `GET /v1/ai/disclosure?gateway=vercel|provider=openai|provider=anthropic`, person only, no key needed, answers
  `AiDisclosure` built by core's `aiDisclosure` with the models that would do each job there and the history days.
  The command and the dashboard show what it answers, so the three can't differ. **Our reading:** "the models that
  would do each job" are the person's chosen models only for the service already set (a chosen model belongs to its
  service); another service's are its defaults. The type keeps its name, `AiDisclosure`.
- **Our reading:** the database column stays, unused (dropping it needs a migration for nothing); an inbox that had AI
  off is processed from then on like the others, its waiting threads as history within the history days. `pending`
  is 0 without credentials. The sample's personal inbox had AI off, so its three waiting threads now count:
  `aiStatus.pending` went from 1 to 4.

## 2026-11-17, after the owner's first run against Gmail

The owner signed in with Google on their own server; it worked, and four things about the server and the command were
wrong or awkward. The coordinator decided them; one engineer carried them through `core/`, the contract, the server,
mail, the command, the guides and the Docker files (not the Mac app), test-first. The contract has the details.

- **A client file that doesn't list the server's redirect address is a hint, not a prediction.** The file is the
  client as it was when it was downloaded; Google's own list is what counts. The server's log, `usual-mail google`,
  `google set` and `doctor` say the same words: the file doesn't list it, it may be older than a change made at
  Google, check the address there if Google refuses a sign-in. **Our reading:** in `doctor` it is a note on the `ok`
  check, not a `warn`, since nothing is wrong while sign-ins work and the note would otherwise stay forever.
- **The first sync's days are a setting of the server that persists.** **Our reading:** kept in the data directory,
  `<data-dir>/settings.json` (`syncDays`), because the data directory is what Node mode's folder and Docker's volume
  both are, so every start finds it whatever runs the server; not in the command's own settings, which a server run
  with Compose or by hand never sees. `USUAL_MAIL_SYNC_DAYS` still wins (with Compose, it is the way to set it). The
  server reads it at its start, like its other settings, and `usual-mail sync-days` restarts a server `init` set up so a
  change applies at once; reading it while running would need the AI's `maxHistoryDays` and every open provider to
  change under the server. `init` asks for it the first time (its default is the variable's value when set, so a
  number given that way is saved, not lost at the next start). `status` and `doctor` show the server's own number
  (`AiSettings.maxHistoryDays`, the same reach), and `doctor` warns when it differs from the saved one. No new route
  or field: the shapes didn't change.
- **A smaller window takes effect for a first sync in progress; a larger one only for inboxes connected afterwards.**
  Mail older than the new window is no longer fetched; nothing fetched is deleted. **Our reading:** a provider's rule
  (it owns the cursor): opened with a later `since`, a first sync still being sent narrows to it; an earlier `since`
  never widens it; the window the first sync began with stays in the cursor for a listing after the provider loses its
  place, so a later reset can't drop what was fetched beyond the new window. Gmail marks its first sync's listing in the
  cursor (`f`); cursors from before the mark can't be told from a carried history batch, so they aren't narrowed (a
  known issue). Fetching more for an existing inbox would be a new first sync: the command says so where the number is
  changed, and that only removing and connecting the inbox again starts one.
- **The owner's code is printed once, when it is made.** A later start while it is still valid keeps it (the Node host
  hands the service the code from its file; the service checks it is a valid, unused owner's code) and says one
  waits, until when and where the file is. **Our reading:** without the file the server can't tell the code (it keeps
  only a hash), so it makes a new one and prints that, as before; a code is never printed twice. The guide, the
  command's words and `compose.yaml` point to the file, never to the log.

## 2026-11-18, the owner's decisions after the first days of real mail

Found on the owner's server: most recent threads the AI had processed had no summary; hundreds of older threads in
Home were never processed, and the status said nothing waited (see [known-issues.md](known-issues.md)).

- **History is all synced mail** (the owner: "Yes, all synced mail"). The AI works through every synced thread that
  needs work and isn't done, newest first, new mail still ahead of history, whatever `historyDays` said. The first
  sync's threads filed under a category are not done in the whole synced window. Why: the person sees all of it in
  Home and the lists, and an unsummarized `unknown` row tells them nothing. `historyDays`, `maxHistoryDays` and
  `beyondHistory` stayed in the JSON for a day, reading the truth, with any other `historyDays` refused; then they
  left the contract (below).
- **Archived mail stays unprocessed** (the owner: "No, skip archived"). Done threads aren't sorted or summarized
  unless new mail brings them back. Why: categorizing them would write labels to archived threads at the provider.
- **A summary aims for one short line; the apps show at most two and cut there** (the owner: "the ellipsis should be 2
  lines but ai should aim for 1 line summery"). The request asks for one plain sentence under about 100 characters; a
  target, not a check.
- **An over-long summary is shortened, never dropped** (the coordinator, from the owner's "rather a shortened summary
  than none"): the safety checks run on the whole answer first and still drop it; then it is cut to its first
  sentence or the last whole word under 200 characters, with "…", and checked again. **Naming the sender no longer
  drops a summary**: a repeated name costs a few characters, a dropped summary costs the row. Nothing about what is
  sent to a model changed.
- **A dropped summary is logged** with the thread's id and a reason code only, so the next "why no summary?" has an
  answer without reading mail. **Summaries earlier builds dropped are asked for again** once, by migration 0006.

## 2026-11-18, the history setting removed, the first sync's window a person's, and the AI's usage kept

The coordinator's decisions (parts B and C of the day's work), the second from the owner's request "add an AI usage
section in settings":

- **No history setting anywhere.** `historyDays`, `maxHistoryDays` and `beyondHistory` left core, the server, the
  command, the dashboard and the connector; the status keeps `pending`. A patch naming `historyDays` is `invalid` like
  any unknown field. Why: nothing may say or offer something untrue about what the AI works through, and the first
  sync's window already decides how much old mail there is.
- **`usual-mail ai history` is retired, not just removed:** it prints one line pointing to `usual-mail sync-days` and
  exits 2, so a person or a script that used it learns what replaced it instead of reading "Unknown command".
- **A person reads and sets the first sync's window** (`GET`/`PATCH /v1/first-sync`), kept in settings.json where the
  command keeps it, and applied at once: a smaller window narrows a first sync still running from its next sync (the
  engine opens the provider again); a larger one changes only inboxes connected afterwards. **Not built:** widening an
  inbox already connected (it would be a new first sync), and 0 days; both are for the owner (contract question 71).
  Refused (`conflict`) while `USUAL_MAIL_SYNC_DAYS` sets it, since the variable would win at the next start anyway.
- **Usage is kept by the UTC hour, job and model,** not per request: requests, failures, tokens and cost as the
  service reported them, with how many requests reported each, so a client can tell "not reported" (null) and "at
  least" (partial) from a number. Periods are cut at the person's midnight (`?tz=`), within the hour. 90 days kept.
  No backfill: the records can't give it. Every request counts, the key's tests too, not marked apart (simplest; they
  are requests to the person's account). A cost is null today, since no service puts one in its answer (contract
  question 72). No event, no command, no dashboard page (ideas).

## 2026-11-18, the gateway's cost in the AI's usage

The coordinator's answers (contract questions 71 to 73) and decisions for the cost:

- **An agent's token on the person-only routes gets `needs_person`** (403), as on the other person-only AI routes.
- **The onboarding window step moves before connecting Gmail,** with 7 and 30 days; 0 ("only new mail") is with the
  owner and not built.
- **The cost is looked up at Vercel's AI Gateway** by the generation id its answer carries, apart from the mail work:
  the amount is the gateway's own `totalCost` in US dollars, never an estimate. First 10 seconds after the request,
  then after 1, 5, 30 and 120 minutes, then given up (the documentation says nothing of when a lookup can answer, so
  the pauses grow). **The ids waiting are kept in the store**, since a restart would otherwise lose those costs for
  good and the owner restarts often; they hold the id, hour, job and model only. Lookups aren't requests in the usage,
  wait while the AI may not send, and are dropped without a key or with a service that has none. Only the documented
  place for the id is read, so a categorize (the Decisions API) likely stays "not reported" until the real gateway
  shows otherwise.

## 2026-11-18, pictures from the web and the reviews that followed

In [decisions-pictures.md](decisions-pictures.md): pictures through the server, the three security reviews, "outgoing"
from evidence only, and which stored message new mail is.

## 2026-11-18, notifications in Home

**Replaced on 2026-11-19** (notifications out of Home again, below); kept for the record. The owner's decision:
"notifications should go to Home not in receipts". The coordinator's decisions with it, as built (test-first):

- **Home is `conversation`, `notification` and `unknown`** (core's `HOME_CATEGORIES`), not screened, done, stacked or
  waiting, as before otherwise. Nothing else about notifications changes: their category, their category list, the
  AI's rules.
- **At the provider they stay as they were,** out of the inbox under `Usual Mail/Notifications`: no write-back
  changes and no moves in anyone's mailbox. So the rule of 2026-11-17 above narrows to "a conversation or undecided
  thread is in the provider's inbox exactly when it shows in Home". Done on a notification changes nothing there, as
  for any filed category (contract-sync.md's table already says so: "A filed category, whatever its state").

## 2026-11-20, more inbox icons

The owner's request: "in the settings user should be able to change the icon for the inboxes" (the Mac app builds the
picker). The coordinator's decision: eight more names after the six, in this order: `plane`, `wallet`, `family`,
`rocket`, `school`, `heart`, `star`, `leaf` (core's `INBOX_ICONS`, fourteen in all). Everything that validates or lists
them follows from core (the server's `PATCH /v1/inboxes/:id` and Google sign-in, the command's help and check, the
dashboard's picker); the design system gained the eight Hugeicons free icons (Airplane01, Wallet01, UserGroup, Rocket01,
School01, Favourite, Star, Leaf01) for the web sprite and the Swift catalog. A new inbox's default stays person,
building and briefcase in turn. Existing sample inboxes are unchanged.

## 2026-11-19, notifications out of Home again

The owner's decision, typed in the Mac app session: "since we have a notification tab now, the Home should [not] show
notifications anymore". It replaces the decision of 2026-11-18 above. As built (test-first):

- **Home is `conversation` and `unknown` again** (core's `HOME_CATEGORIES`), not screened, done, stacked or waiting.
  Notifications live only in their tab and category list; done works from there as before.
- **Nothing moves at the provider:** the write-back and placement rule (`inInboxCategory`) never changed with either
  decision; notifications stay out of the inbox under `Usual Mail/Notifications`.
- On a real store the first start of this build drops Home's count by the notifications that aren't done; nothing
  changes in Gmail. The sample's Home is 5; the connector says so in its words.

## 2026-11-19, the sorting words, what a model reads, and asking the AI again

In [decisions-ai.md](decisions-ai.md): the owner's request and the audit's numbers, the new words and tie-break, the
text a model reads, the AI's own filings asked again, and payment details for receipts and invoices.

## 2026-11-19, sender pictures

The owner's request: "also now we should also render the sender avatars properly for the emails everywhere". A design
was researched first (sources and the reasoning in [server-avatars.md](server-avatars.md) and the contract's
[page](../contract-avatars.md)); the coordinator's seven decisions the same day, as built:

1. **A logo needs the mailbox provider's own proof and a let-in sender:** Gmail's own checker proved the From domain
   (an aligned DMARC pass, or an aligned DKIM pass when the domain has no DMARC result), the sender is let in and not
   blocked, the thread isn't screened, and the domain is never a mailbox provider's anyone can sign up to. A real logo
   beside a forged sender would lend trust; this is what keeps a forged From from borrowing one.
2. **Fetched when the first qualifying mail from a domain arrives, after a random delay of up to six hours, one domain
   at a time; no timed refresh**: a site is looked at again only when new mail comes and the last look is more than 30
   days old. What this tells the domain's owner is written in the contract.
3. **ICO is accepted and turned into PNG on the sender-picture path only**, by the server's own writer.
4. **No BIMI** (adoption is small, and it needs SVG, which the server never shows, and certificate checks).
5. **People get initials in the first build.** Google contacts' photos may come later as an opt-in (a second Google
   permission); Gravatar is never on by default ([improvement-ideas.md](improvement-ideas.md)).
6. **No logo or favicon service**: each would learn the person's senders.
7. **The authentication result is backfilled** at each start for threads that aren't done from the last 90 days (their
   sender's oldest and newest message), with its outcome logged as counts only.

Also decided: the server serves the original bytes with `size` and `fit` and never re-encodes (no image decoder in the
server); mail that reached Gmail by its POP import or an IMAP upload may carry a sender's `mx.google.com` result on top,
and is not guarded (a `Received`-line guard would be brittle; the forged address must already be let in), only counted
by the backfill; without the Public Suffix List the server shows no picture and fetches nothing, with one log line,
rather than guessing registrable domains.

After the independent security review the same day (the coordinator's word): Gmail's header is read strictly (a quote
inside a comment, a quoted value with `;`, `(` or `)`, or an envelope property on a DKIM or DMARC result makes it
unreadable), since Gmail writes the envelope sender into it; two or more results from Gmail's own checker prove nothing
(forwarded mail loses its picture, accepted); `live.*`, Zoho, mail.com's whole published list and platforms whose
customers share the platform's domain are no brand; a caller limited to some inboxes gets a picture only when proved
mail from its domain is in one of them.

Later the same day the owner approved downloading the Public Suffix List ("Yes, download it", to the coordinator's
question naming the file, its source and size): it ships at a pinned commit, so sender pictures are on from that build.


## 2026-11-20, blocked senders in Settings

The owner's request: "showing the blocked senders in a separate tab and unblock them or see how many emials they've
sent so far which has been blocked". The Mac app couldn't build it: blocking and allowing were only thread actions,
with no list of senders, no unblock by sender and no count. The coordinator's decisions, as built (test-first):

- **A person-only list** (`GET /v1/senders?state=blocked`) with who blocked each sender, since when, the count of
  their messages since and their newest mail; **a person-only unblock by address** (`POST /v1/senders/allow`) that is
  exactly `allow_sender` on one of their threads; **`sender.changed`** so the tab follows changes made elsewhere.
- **The count is a query over stored messages, not a counter:** blocked mail is stored like any other, so it can be
  counted honestly; spam and trash at the provider are never taken in and aren't counted. No migration.
- **Unblocking brings nothing back** (it is what `allow_sender` always did); the behaviour is described to the app in
  words, not changed. Proposed, not built: an option on the unblock to also bring back what the block made done.
- **Not built:** a `usual-mail senders blocked` command; any agent access; listing let-in senders.

Choices made in building it: `blockedAt` is when the block in force now was applied (after an undone unblock, the
undo's time, so mail let in meanwhile isn't counted as blocked), `blockedBy` the newest applied block record's actor;
a message counts when its date is after the block; the unblock is recorded on the sender's newest thread that isn't
trashed or gone, and a sender with none left is let in without a record rather than staying blocked for good; the
event also goes out when blocked mail arrives, so the count on screen moves; the sample gained three blocked senders
(three done threads, seven messages, three block records, one an agent's approved proposal).

## 2026-11-20: search

- **Search is SQLite FTS5 in the store**, one row per thread, unicode61 with diacritics removed and prefix indexes, kept
  right by thread versions and checked before every search; ranked by a subject-and-sender tier, then bm25 over the
  square root of age in 14-day units; excerpts as runs of plain text, never markup. Why each:
  [server-search.md](server-search.md).
- **Older mail stays in the mailbox until a person opens it:** remote results aren't stored; opening one conversation
  places it as the mailbox has it (archived is done, so the AI leaves it), writes nothing back and doesn't let its
  sender in. Person only, so an agent never makes the server query a mailbox.
- **A waiting thread is out of sight until it comes back** (the owner's decision): only the waiting list and search hold
  it; category lists and their counts leave it out, as Home did.

## 2026-11-20: a search asked in a sentence (step 3)

The owner's "do step 1 and 2 first and then step 3"; the coordinator's brief. The contract's
[section](../contract-search.md#asking-in-a-sentence).

- **One job, one answer: the route doesn't search.** `POST /v1/search/ask` answers what was understood and the client
  then calls the normal search. Running the search in the same call would save a round trip (a few milliseconds beside
  a model's second or two), but the person would be shown mail picked by a reading they hadn't seen; with two calls
  the chips come first and every correction is an ordinary search, and the search route stays the one place mail is
  found.
- **Always an answer that can be searched.** The AI not set up, paused, waiting after a failure, failing now, too
  slow, or answering nothing usable is a `200` with the sentence as typed and the AI's state in `ai`, not an error: a
  client has one path (run the search with what came back), and says why the AI didn't help only if it wants to.
  Errors are for the caller's own mistakes (`invalid`, `not_found`, `needs_person`) and `rate_limited`.
- **Counted as its own job in the usage, `ask`, not under `summarize`.** It uses the summarize job's model, but a
  person who looks at what the AI cost should see what asking cost apart from what mail cost. The name exists in the
  usage only (`AiUsageJob`); `AiJob` stays the two jobs with a model setting, so no client gains a third model picker
  and a refused request still names `summarize` as the job whose model failed. Read in the Mac app's source before
  choosing (read-only): `AiJob` is an open enum with `unknown(String)`, and its usage table lists the jobs it knows
  first, then any other, capitalized, so "Ask" shows without a change; the dashboard and the command show no usage.
- **Words, not meanings: everything textual must be in the sentence.** `from`, `to`, `subject`, the text and the
  excluded words keep only words the sentence itself holds (case and accents aside), so a model can't turn "from
  Cloudbase" into an address or a domain it guessed, nor add a word that narrows the search unseen. The cost: a model
  that helpfully writes a domain gets it cut back to the name. `from` then matches as a search matches a name today.
- **Dates are the model's, checked for possibility.** It is given today's date and weekday in the person's time zone
  and asked for YYYY-MM-DD; the server keeps a real day, in order, not ahead of today, between 1990 and a year on. It
  doesn't recompute "last month" itself (seven languages of phrases would be a second parser; improvement-ideas.md).
- **The sentence may be 200 characters, the same as `q`,** so the fallback is exactly the sentence typed, and a client
  can put it in the same field.
- **Never sent twice, 15 seconds, 10 a minute per device.** A person is waiting, so no retry (`ObjectRequest.retries:
  0`, which the SDK access passes as `maxRetries`); the server's own wait is shorter than a mail request's 60 seconds
  and a wait that runs out doesn't touch the AI's status (the service may be fine, only slow), though it counts as a
  failed request in the usage. A refusal does change the status, as any request's does, and an answer clears a
  failure, as any answer does. The rate limit counts only sentences about to be sent.
- **An amount stays in the text** (the coordinator's decision): there is no amount filter, and its words usually find
  nothing, which the chips show.
- **The disclosure gained a fourth item, "To search by a sentence",** before "Never": it is a new thing sent, though
  only when asked for and never mail. The lead ("For each thread the AI processes, the server sends:") was left as it
  is; the item's own words say when.
- **The fake models answer by rule** (`ai/fake-ask.ts`): a few English turns of phrase, so demo mode and the
  development switch show the feature and tests can be exact. It reads only what a real model is sent.

## 2026-11-21: the host's Google client from a person's device, and the set-up served

**The owner's decision:** a person's own paired device may give the server its Google client through a route
(`PUT /v1/google/client`), reversing "never through a route" of 2026-11-17. Why: the Mac app is sandboxed and can't
write into the server's data folder, and a server on Cloudflare (being designed) has no data folder at all. What stays:
no route, event or log returns or prints the secret. The coordinator asked for the route, a set-up route serving the
browser agent's prompt and the manual steps from core, and `usual-mail google prompt`. The contract's
[section](../contract-sync.md#connecting-gmail-by-signing-in-with-google).

- **Who:** a person's device only, by the same rule as starting a sign-in (`auth: "person"` in core's route table,
  `needs_person` for an agent, and `requirePerson` in the service). No new mechanism.
- **The body is Google's file as it is,** read as text and kept byte for byte, as `google set --file` copies it; so
  `replace` is a query flag (`?replace=true`), not a field that would change the file. One reading of the file for the
  server's data directory, the route and the command: core's `readGoogleClientFile` (problems as codes, each surface
  its own words). **Our reading:** the command now also refuses a client id or secret of spaces, which the server
  already refused.
- **Replacing needs `replace=true`,** because another client stops every inbox connected by signing in with Google
  until each signs in again. **What counts** (corrected after the independent review the same day, which found that
  counting only what `client()` gives let a refused file and its inboxes be overwritten unasked): a client file saved,
  whether the server uses it or refuses it (others can read it, a Desktop client's, not JSON: it may still hold the
  client inboxes were connected with), read through the seam's `savedClient()`; and, with no file, inboxes connected by
  signing in with Google under another client id than the one given (their `connection.clientId`; for example
  connected while the environment gave the client, which the host then removed). `replaced` is true whenever either
  was there. The same client id gets its own words (re-downloaded, or a new secret: inboxes keep working) but still
  needs the flag; giving the very client stranded inboxes were connected with needs no flag, since it strands nobody.
  So an app that sees `missing: ["client"]` may still be asked to confirm; `GoogleClientState.note` (optional, added
  the same day) says why beforehand. **Differs from the command:** `usual-mail google set` replaces a file already
  there without asking; left as it is (improvement-ideas.md).
- **The client id is returned** (in the answer and in `GET /v1/google/setup`'s `client`), never the secret: an inbox's
  `connection` already shows it to anyone who may see the inbox, and the command prints it. It isn't added to
  `GET /v1/info`, which needs no token.
- **The order of refusals:** on this route the token is checked before any of the body is read (`unauthorized`, also
  for a body too large; `needs_person`), then the body is read up to 16,384 bytes only: refused at once when
  Content-Length says more, otherwise as soon as more has arrived (since 2026-11-21 every route checks its token before
  its own limit: known-issues.md, Fixed). Then the environment (it
  wins, so a saved file would do nothing) and a host with no place to keep it (demo mode) answer `conflict` before the
  file is looked at; then the size again, the flag and the file (`invalid`); the replace check last, so an app asks to
  replace only for a file the server would take. The log gets one line, without the id.
- **Through the host's seam:** `GoogleOptions.saveClient`, `savedClient` and `clientFromEnvironment`; Node writes the
  file owner-only through a temporary file beside it, created exclusively (`wx`) under a random name with mode 0600 from
  creation, so a file or link planted at that name is never written through, and removed if the write or the rename
  fails (`saveGoogleClientFile`; the command's `writeOwnerOnly` does the same). A Cloudflare host would implement the
  same three. Nothing outside `server/src/node/` imports `node:`.
- **Not `MailService` methods** (`calls: "-"`, like the attachment, picture and callback routes): adding them to the
  interface would break the dashboard's and the connector's test doubles, which this change didn't touch, and neither
  mounted interface offers them. When the dashboard offers the upload, move them onto `MailService`.
- **The prompt lives in core as words** (`googleSetupPrompt(redirect)`), and `docs/google-setup-agent.md` keeps its
  `[FILL IN: …]` redirect blank; core's `npm run check` compares the guide's code block with the prompt given that
  blank, so the two can't drift. The steps follow `docs/google-setup.md` section 1 (seven steps, the console pages the
  prompt names); the client's suggested name, "Usual Mail server", comes from the prompt, as section 1 names none.
- **Words for a person, not a caller** (the coordinator, after the apps were built on the routes): the replace cases'
  `conflict` words end "Confirm to replace it." (or "Confirm to save it anyway." for inboxes under another client),
  naming no flag, because the apps show them above their own "Replace it" button; the contract documents
  `?replace=true` for callers. The prompt's report ends with "my next step: give that file to my Usual Mail server, in
  the Usual Mail app's Google set-up or with usual-mail google set --file …", right for the app and the command.
- **Words that fit the address:** the served client step keeps section 1's "http, not https" for an http (loopback)
  address and names the host as written, since 127.0.0.1 and localhost differ to Google; an https address is told
  only to copy it as it is. The prompt's redirect line (core and the guide together) says the same without naming one
  host as the right one.
- **No address, no prompt:** a server listening on every address without `--public-url` answers `noAddress` (what the
  host sets) instead of a prompt or steps with a hole in them; the client can still be given.

## 2026-11-21: no statement over 100 bound parameters, no LIKE pattern from input (the Cloudflare host's first step)

Step 1 of [server-cloudflare.md](server-cloudflare.md)'s build plan, on Node, in the shared code; the LIKE part followed
the same day's review.

- **No statement binds more than 100 parameters,** the most a Durable Object's SQLite (and D1) takes, on both hosts,
  so the shared code runs unchanged on Cloudflare.
- **A list that comes from stored data or a caller is one JSON parameter:** `inList` (`server/src/db/params.ts`) writes
  `IN (SELECT value FROM json_each(?))`. Text only: `json_each` gives a JSON number back as a number, which no TEXT
  column's value equals. `inArray` stays only for lists of the code's own (an enum, deduplicated when a caller gives
  it) or capped well below the limit (a brief's 50 highlights, a write-back's one record). A remote search's hits use
  `inList` too, whatever page size a provider answers with. Removing an inbox picks its attachments by a subquery.
- **A multi-row insert goes in chunks inside one batch:** `insertChunks` keeps rows × the table's columns, plus what
  the statement binds besides, within 100 (`search_people`: 14 rows; senders let in: 19, the upsert binds 2); every
  chunk's statement goes in the same `runBatch`, so the rows still land together.
- **No LIKE or GLOB with a pattern from input or stored data:** a Durable Object refuses a pattern over 50 bytes (one
  around a word of 16 CJK characters already is), and only when a row is compared. `contains` and `endsWith`
  (`server/src/db/match.ts`) write `instr(lower(x), lower(?)) > 0` and `substr(lower(x), -length(?)) = lower(?)`, which
  match as the escaped LIKE did: literally (`%` and `_` are characters), ASCII letters in either case and no others
  (SQLite's `lower`, like its LIKE, folds ASCII only). Used by search's `from:`/`to:` and the people it finds, and
  sender pictures' domain suffixes. LIKE stays for constant patterns of the code's own (`src/db/upgrade.ts`). A leading
  wildcard never used an index, and the plans are unchanged.
- **Plans kept on Node:** every list statement the suite sends was compared with `EXPLAIN QUERY PLAN` before and
  after: the same index lookups, a few with a sort the literal list avoided. One would have changed: a search page's
  excerpts, where SQLite ran the MATCH over the whole index; the page's JSON list now drives a `CROSS JOIN`, so each
  thread's index row is read by rowid as before. `server/test/list-plans.ts` fails a list statement whose plan scans
  any table but the JSON list itself, the full-text index (`search_index`, which a MATCH reads) and `inboxes` (a
  handful of rows).
- **Every test enforces both limits:** `npm test` and `npm run check` load `server/test/parameters.ts` (`--import`),
  which wraps libSQL's local client and fails any statement over 100 parameters or with a LIKE or GLOB pattern over 50
  bytes (bound or written; one joined in SQL counts as too long), also one whose error a background job caught. Not a
  Drizzle logger: Drizzle's `batch` never calls it.
- **Migrations are replayed as Cloudflare runs them:** `server/test/migration-replay.test.ts`, with foreign keys on,
  over rows in every table: each file committed on its own (every file meets rows), and a store's pending files in one
  transaction as the durable-sqlite migrator runs them, a later file's failure undoing the earlier ones
  (known-issues.md).

## 2026-11-21: Gmail's large messages (the Cloudflare host's mail step)

Built in `mail/`, revised after an independent review the same day; details in
[mail-gmail-large.md](mail-gmail-large.md).

- **The size check is a host's choice, off on Node.** `largeMessageBytes` defaults to `Infinity`: every message raw,
  no minimal-form request, exactly as before, since the check adds 20 quota units to every message's 60 (a third
  longer first sync) for memory Node has. The Cloudflare host passes `GMAIL_SMALL_MEMORY`'s 2 MiB.
- **A large message is rebuilt as MIME and read by the raw form's parser,** not converted from Gmail's parts by hand,
  so it matches what the raw form gives by construction; a marker with a random nonce in a left-out part's body names
  Gmail's part, and every multipart gets a boundary of ours.
- **One download budget per message:** `largeMessageBytes` in all, across the text bodies, forwarded messages and
  calendar invites Gmail left out, in the order they come.
- **An attachment is served the way its message was stored:** raw on Node's default; with a limit, the minimal form
  decides raw or the full form, so a position is always read by the same form, and the same decisions, that numbered
  it. A part written empty is never served. Over the limit an attachment costs 100 units (minimal, full,
  `attachments.get`); under it 80 (minimal, raw).
- **Only a failure that may pass fails a sync batch** (`failsTheBatch`: no connection, a broken-off answer, a timeout,
  Gmail's 401, 403, 408, 429, 5xx, a refused token): the server retries the same cursor forever, so anything
  deterministic leaves the part out or makes the message the usual note instead.
- **One gate for all inboxes where memory is shared:** a host passes the same `createGate(slots)` gate to every Gmail
  provider (the Cloudflare host's one Durable Object syncs every inbox at once); Node keeps a gate of 4 per provider.

## 2026-11-22: no U+0000 in stored text

- **U+0000 is taken out where text comes in:** mail's parser removes it from a message's text, HTML and subject, the
  server from a draft's subject and body. It means nothing in mail, SQLite's `length()` stops at it, and libSQL reads a
  stored text back only up to it, so on Node whatever followed was lost. Taken out rather than refused: one stray
  character shouldn't cost a message. Mail stored before keeps its own (known-issues.md).

## 2026-11-23: how far a first sync has got

**The owner decided it on 2026-11-23:** while an inbox's first sync runs, the apps show how far it has got ("Fetching
your mail · 120 of 340") instead of only "connecting" (on a first real run an inbox said only "connecting" for
minutes). The proposal of 2026-11-17 was the starting design; the code changed it where it said
otherwise ([contract-sync.md](../contract-sync.md#sync), "How far a first sync has got"):

- **The provider counts, from its cursor** (`SyncBatch.progress`, as proposed). Gmail keeps how much of its listing it
  sent (`n`), IMAP how much of its "first" backlogs (`fs`), so the count carries on across sync rounds, a restart and an
  evicted Durable Object without the server adding anything up in memory. `total` is sent plus still to send: a smaller
  window or a removed message lowers it, as proposed.
- **Also while a batch runs** (`SyncOptions.onProgress`, not in the proposal). Gmail's quota fetches about one message
  a second, and Node's batch is 200, so batch-end counts alone would have said nothing for the first two and a half
  minutes, much the owner's complaint. Gmail says the total once the window is listed, then after each message. IMAP
  doesn't: its batches are quick.
- **Kept on the inbox's row** (migration 0019), written only when shown, so every shown count raises the version as
  every other change does and the list has it after a restart. Not in memory only: an evicted object would list none
  until its next count.
- **Shown after two seconds, then at most every two** (`FIRST_SYNC_PROGRESS_EVERY_MS`), "at most every few seconds" as
  proposed, and not at all for a first sync quicker than that: a small mailbox goes from `connecting` to `ok` with no
  count and no extra version. No trailing timer: during a first sync the next count is never far off.
- **Gone when the first sync is done, not when the inbox turns `ok`** (the proposal said `ok`). The two come together
  (one version, one event) except when a first sync outlasts one sync's 10,000 rounds, where the status says `ok`
  while it still runs; and it stays while the inbox is paused or needs attention, since the first sync goes on from
  there. Interfaces show it only while the inbox is `connecting` or `ok`.
- **Core owns the words** (`firstSyncWords`, `firstSyncCount`, `FIRST_SYNC_FETCHING`); the command lower-cases them
  in its status column, the Mac app mirrors them (`FirstSyncProgress.words`) and keeps its own "Fetching mail from Ana ·
  120 of 340" in the corner note. The connector gives agents the numbers (`firstSync`) and says so in `list_inboxes`.

## 2026-11-25: mail that skips Screening, and senders let in without the AI

The owner's words: "lets put a jev infront of screening, not all new addresses should go to screening, some should just
pass directly through screening. for example: security notifications, confirmation links or OTP or magic links". "jev"
is `typesafe-ai/jev`, the gateway's decision model the categorize job used before `liquid/d1.2`: a decision-model check
in front of Screening. The owner's decisions, as the coordinator's brief gave them the same day:

- **Mail kinds that skip Screening, the sender not let in** (exactly how one-time codes already worked): one-time codes;
  sign-in and magic links; email confirmations and verify-your-email links; security alerts (a new sign-in or device,
  "is this you?", a password, 2FA or recovery changed, suspicious activity); password resets and account changes
  (reset links, email or plan changed, account deleted, data export ready); receipts, order confirmations and shipping
  or delivery updates; bookings (flight, train, hotel, ticket and appointment confirmations); payment and bank alerts
  (a failed payment, a card charged, a subscription renewal, a fraud check). The thread lands in its category's list,
  not Screening, and the sender's next newsletter is still screened.
- **Senders let in for good, without AI:** the person's own addresses (mail whose From is another inbox connected on
  this server) and their company domain (a sender at the inbox's own custom domain; never a public mail domain, with
  the list kept in core). Both need the mailbox provider's proof of the From domain; the inbox's own address is still
  never let in by itself. They let the sender in like the other ways in, recorded the same way.
- **No new categories** (each kind maps to an existing one), **no settings**, **a model's answer alone never lifts the
  gate** (the server's own check must hold for every kind: the proof, machine-sent mail, the kind's evidence), **one
  extra decision at most, only for senders not let in**, and **the apps show why** (an optional contract field; the
  Swift apps are left to another agent). With the AI off or failing only the sender rules apply.

The builder's choices, for the review ([server-screening.md](server-screening.md); the contract has the details):

- **A second small question, not folded into categorizing.** The categorize words and choices were tuned by two
  audits of the AI's labels on real mail ([decisions-ai.md](decisions-ai.md)); another choice set for strangers' mail
  would undo that for exactly the mail at the gate, with no way to try it against the real models here. The question
  goes out only when the server's own check could let the mail through (proved, machine-sent, a kind's evidence), on
  the categorize model, as one more choice: the same for the gateway's decision models and the two providers'
  structured output. Most mail costs nothing more; a code the server's check accepts needs no question.
- **The category stays the AI's;** a kind counts only in its own categories (`SCREENING_PASS_CATEGORIES`): sign-in
  links, email confirmations and resets in `otp` or `notification`, orders in `receipt` or `notification`, and so on.
  **An invoice never skips Screening:** a bill from a stranger is the commonest fraud, so payment alerts land in
  `notification` or `receipt` only.
- **The proof applies to one-time codes too** on Gmail, as "for every kind" says. (On IMAP the review's decisions
  below restored 0.1.2's codes.)
- **`Thread.skippedScreening`, not `reason`:** the AI gives no reason, the Mac app ignores `reason` for the AI's
  decisions, and a kind lets an app say it its own way; core's `skippedScreeningLine` gives the words.
- **Writing into a thread that skipped Screening lets nobody in, and the AI doesn't move it to `conversation`** while
  its sender isn't let in. Otherwise Gmail's threading (a shipping update joins its order's thread) would let the shop
  in at its second message, and its newsletter wouldn't be screened. This closes the same gap codes had.
- **The sender rules match exactly:** another inbox's exact address; the inbox's own domain itself, not a subdomain.
  No record, like the other ways in. The public mail domains moved from the server's sender pictures into core
  (`core/src/mail-domains.ts`), one list for both.

**The security review's findings and the coordinator's decisions, the same day** (the review was NO-GO; it found the
proof's parser sound, and agreed that invoices never skip and with the separate question):

- **The proof says which domain sent the mail, not who wrote it,** so every kind but a code also needs the shape of
  mail sent to this person by that organisation alone: no List-Id, every Reply-To at the From's registrable domain, To
  or Cc naming the inbox (a `+tag` and Gmail's dots aside: this defeats a replayed alert and a Bcc blast), and not a
  tenant subdomain of a help desk or shop platform (a gate-only list). The reviewer had run a shared document's
  comment, a project mention, a money request and a help desk trial through the gate: all passed before. A code needs
  the To or Cc check too.
- **Patterns run in linear time,** and the gate reads only what the model read: the reviewer measured seconds for
  80,000 characters under the server's lock. The same fix reached the older readers every request and snippet use.
- **Judged only while held, and only the newest message:** a thread passes only while the server holds it for the
  AI's answers, so "written back once" holds; mail joining while the question is out isn't judged by the earlier
  answer; the AI never makes such a thread a conversation.
- **Anyone not let in writing into a thread that skipped Screening screens it again,** and the gate judges the newest
  message (callback phishing threaded onto an order).
- **A colleague is a person:** the domain rule needs mail that isn't machine-sent and has no List-Id (a group relaying
  outsiders as the company, a tool sending as it).
- **IMAP's one-time codes are restored** (the coordinator's decision, so IMAP doesn't get worse): keyed on the
  provider having no checker at all, codes only, with the code check and the To or Cc check; Gmail's missing or failed
  proof never falls back.

**The second security review, the same day** (NO-GO again; the first round's fixes confirmed with mutations):

- **The summary path's address removal was quadratic, under the lock, and in 0.1.2 too;** so was the snippet's
  markdown link. Every pattern that reads mail text or headers was swept with adversarial 1 MB inputs (the list in
  [server-screening.md](server-screening.md)); a request's text and subject are cut before addresses are taken out,
  and a subject sent to any job is at most 1,000 characters.
- **A replay with an added header beat the To or Cc check:** the parser merges a second To, and most signers don't sign
  an absent Cc. So the field naming the inbox must be given once and named in the `h=` of every aligned DKIM signature
  Gmail's checker passed (`ProviderMessage.signedRecipients`, read by the mail part). It stops Bcc copies and
  added-header replays, not every replay.
- **Platform notices addressed to the person pass the shape:** a deny list of notifiers that carry users' words (a
  document's comments, a file shared, a calendar event, payment services' requests), refusing an address whole where
  a request can't be told from an alert at it; more tenant platforms. What is assumed about real headers is said so.
- **While its sender isn't let in, a thread that skipped Screening keeps to its kind's categories,** whoever asks again.

**The final security review, the same day** (NO-GO on two flaws in reading signed recipients, GO once fixed; its
790-input 1 MB fuzz found nothing slower than 551 ms):

- **No signature is ever skipped:** a message with any DKIM signature that can't be read, or lacks `d=`, `h=` or `b=`,
  has no signed field (a real signature padded past the length limit was skipped, so a forged one decided).
- **A signature fits a pass only by its exact domain,** plus `header.b`'s first characters when Gmail prints them (a
  forged brand signature copying another domain's passing `b=` fitted, so SPF-only mail passed).
- **Header names are counted trimmed** (`To :` is a To), and DKIM tag names kept case-sensitive.
- **Address removal reads each @ once:** a long run of letters before an address keeps its words and loses the
  address, and a cut inside such a run that could split an address goes back to just before it (both leaked in this
  branch's first fix); a long run with no address near the cut keeps its words.
- **google.com and microsoft.com are refused whole** for every kind but a code, but for their account-security
  senders, since each product there carries its users' words under one proof.

**The quick check after it, the same day** (NO-GO on the same family: each round one more real signature could be made
not to count, then a forged one decided):

- **The signed-recipients check is monotone,** argued at the top of `mail/src/message/signed-recipients.ts` and
  tested: Gmail's result proves a signature of the From address's organisation passed, so the real one is among the
  message's signatures; every signature whose `d=` is in that organisation bounds what counts, matched to a result or
  not. A `d=` is compared in ASCII; one that can't be placed, a signature matching a failed result, or a header line
  that is neither a field nor a fold (the parser reads no fields past it) leaves nothing.
- **Google gets no exemption** (a genuine account alert can carry an attacker-typed app name, Kaspersky); Microsoft's
  account team keeps one (support.microsoft.com/en-us/help/13967).
- **Addresses:** combining marks, full-width at signs and ideographic dots, and domains of any length are taken out;
  a cut never leaves the start of joined addresses, and counts its window in UTF-16 units.

**The final review, 2026-11-26** (NO-GO on one point; closed defensively, since the reviewer's Gmail test, sending
crafted mail, can't be run; every change only takes proofs or passes away):

- **Gmail's sealed copy of its result must agree** before signed recipients are read: its only
  `ARC-Authentication-Results: i=1; mx.google.com`, above the topmost `Authentication-Results`, holding every result,
  written the same. A sender's folded first line can't reach it. If Gmail doesn't add it, nothing passes (the safe
  side, recorded in known-issues). Sender pictures don't need it.
- **The let-in rules need the sender's own signature** (signed recipients not empty), never an SPF-aligned DMARC pass.
- **Social, messaging and community notifiers are refused** for every kind but a code, and **a security alert's phrase
  must be in its subject**.
- **The gate reads the subject the model read** (the thread's).

**The narrow check of those, 2026-11-26** (GO, with four more before tagging): the check holds on both the thread's
subject and the judged message's own; only one sender's mail, with one proof, is judged (any other incoming mail from
senders let in); collaboration, file-sharing, scheduling and e-signature notifiers are refused, and so is a security
alert or account change whose subject quotes a title; the proof itself, pictures included, is dropped when Gmail's
sealed copy above its result disagrees (with no copy, it stands).

Status: built on the branch `screening-pass`, not pushed; type checks and tests only, never against a real model or
mailbox. The apps' display is the coordinator's to hand on (contract.md, "Skipped Screening").

The Cloudflare host's own decisions (its address, pairing count and time zone; its limits, start-up and pictures) are
in [decisions-cloudflare.md](decisions-cloudflare.md).

The licence (AGPL-3.0-only, the owner's decision of 2026-11-23), the contributor agreement, the third-party notices and
the checks before the repository goes public are in [decisions-licence.md](decisions-licence.md).

Deploying beyond Cloudflare (the owner's decision of 2026-11-23: Docker with a guide for any VPS, Coolify, then Render
and Railway buttons; home servers later), the image's entry point and the publishing workflow are in
[decisions-deploy.md](decisions-deploy.md).

## 2026-11-27: unsubscribing from a sender

The owner's words, of the Feed's swipe: "unsubscribe from it, so I won't ever get that any feed from those or email from
those, and I want this to be agentic ... maybe we will also let user or to add maybe their browser user account, I'm
not sure, or like a headless browser". Then, to the proposal of the cheapest ways first: "Make the 1st step, and also
then, let's make the 2nd step, but the 2nd step would be optional. So user can go into settings in the AI section and
then set it up ... give out a browser use API key ... the cheapest way possible because it's not also a very hard task."

- **Cheapest first, the agent last:** one click (RFC 8058, no browser and no AI), then an email to the header's address
  from the inbox, then the page. Most bulk senders offer one click (Gmail and Yahoo have asked it of them since 2024).
- **The app blocks the sender too,** so "won't ever get" holds whatever the sender does; the server's call blocks
  nobody, so the block stays the person's own action, with its undo.
- **Browser Use's cloud, not a browser on the server, and not the person's own browser:** nothing to run on each host
  (a Worker can't run Chromium), and a page from a sender's mail is never opened where the person is signed in: an
  agent following a link a sender chose, with the person's sign-ins, is what phishing wants. Its run gets no
  sign-ins, the model `bu-fast` (its docs give no price for it apart), no proxy, a US$0.10 cap, and an instruction to
  type nothing but the inbox's address and to ignore what the page says.
- **Its key in the AI's settings** (the owner's "in the AI section"), apart from the AI's key: optional, tested on
  saving, sealed, never shown.

## 2026-11-28: the newest one-time code in the apps' header

The owner's words: "OTP code announcement in both applications. Whenever I open the application, if there has been any
OTP code in the last, let's say, five minutes, the last one should be shown on top in the header, in a liquid glass
pill. So whenever I'm getting an OTP, I can quickly open the application, see that code on top and do my job. It just
needs to say what the code is for, and then the code." The coordinator's design, kept as given
([the contract](../contract-ai.md#the-newest-one-time-code)):

- **Fixed rules, no model:** a model could make a code up; a pattern can only take what the mail holds, and shows it
  word for word. It takes more than the gate does (four and five digits, capital letters and digits, a few more words
  for a code), since it only reads mail already sorted as a code and only shows it, but still needs a word for a code
  within 80 characters, and a mail without one shows nothing. A four-digit year is never taken.
- **Which mail:** only `otp` threads out of Screening, from senders not blocked, in inboxes not paused, so a stranger's
  mail that talked the model into `otp` but failed the gate never reaches the pill. Done threads count, since a rule
  may file codes away as they come; trashed ones don't, since the person threw them away.
- **When it arrived** is the earlier of the mail's own time and when the server stored it: the mail's own time alone is
  the sender's to set (the parser allows a little future), and the stored time alone would make a first sync's old
  codes new.
- **A small person-only route and an event,** not a field on an existing answer: the counts go to agents too, and
  `GET /v1/codes/recent` keeps the code off every list an agent can read. The event comes from the change notifier, so
  every way a code starts or stops counting (sorting, blocking, trashing, pausing) is caught by working it out again,
  not by listing those ways. It has no version: the code is worked out whole each time, and an app keeps the event
  over a fetch it overtook. Ageing out sends nothing; each app ends it by its own clock, as the route does.
- **The pill's place:** the iPhone's top row had its middle empty since the owner's words of 2026-11-25; the Mac's
  window has room above the row of tabs. On the iPhone the name sits over the code, since one line didn't fit beside
  the switcher (seen in the simulator).
- **The pasteboard:** the coordinator's flags as given. The iPhone's copy is this device's only and ends with the five
  minutes; the Mac's has no end, so it is marked concealed and transient for clipboard managers.
- **The sample** gets a `recentCode` that arrived two minutes before its moment, rather than moving thr_15's mail,
  whose time other lists' tests and the tour's order rely on. Demo mode shows none at start: its code mail is 18
  minutes old then.
- **After the independent review (the same day, NO-GO on `12b104a`):** the query read every message's body under the
  lock at every change (4.9 s with a cold cache on 20,000 messages), so threads are chosen first and messages reached
  through `messages_thread`, one light row per thread, a body read once while recent (a test reads the query plan).
  The display name is the sender's to write and a stranger can reach the pill (any DKIM-proved domain on Gmail, no
  proof on IMAP), so the domain is always shown beside it, and a name that only repeats the domain is left out. Among
  several numbers the code following its word wins, then six characters or more, then the subject; cards' last digits
  and amounts are never codes (the reviewer's bank mails). ASCII digits only. More words for a code, for display
  only. The server sends its time with the code, so a device clock that is off still shows it five minutes. A copy
  lasts at least two minutes on the iPhone, and the Mac's stays on that Mac.
- **After the re-check (NO-GO on `87cb962`):** the card mask took Markdown's bold (`**482913**`) for a masked card, so a
  mask now counts only before exactly four digits with no mask after them; the join to `inboxes` made SQLite scan the
  threads, so paused inboxes are a subquery; a tie within a thread goes to the later-dated mail; a newer reading that
  changes a mail's words forgets what was found in it; a long domain is cut in the middle, never from its start, on the
  server and in the pill; ISO codes that are words count as amounts only where they read as one; "old code" and "code
  of conduct" name no code; examples use `.example` domains.

## 2026-11-29: what is new and what has been seen in Feed and Receipts

The owner's words: "I have some problems with noticing what is new and what is not in every tab. So for example, in feed
tab… some of the posts are new, some of them we've seen already… So the ones we've seen, when we scroll through them,
they should be marked as seen, right? And then when some new stuff comes in, they come naturally in the beginning of
the list. And then after we've seen all of them, then we should see like a text or card or divider or something that
says, okay, now these are the stuff that you've already seen. These are previous stuff. So we always know until where
we've seen stuff in the feed. Also for the receipts, we need to find somehow a way to mark them as read or seen. I mean
sliding is just marking them as read, but that changed nothing in the list. So maybe we should also… reduce the opacity
of the ones which are seen or read already, just like how we do it in notifications, maybe. And also… split the list
into two sections. Like first we will bring everything which is not read, sorted by date, and then again a divider or
a text or something. Then all the stuff which are read, but sorted by date." The coordinator's design, built as
[apps-lists.md](apps-lists.md) says:

- **Seen is the read state,** as everywhere else (the seen tick's decision of 2026-11-20): nothing new on the server,
  and a post seen in the Feed is read in Gmail too.
- **Scrolling through a post marks it read.** This reverses "showing a post doesn't mark it read" (the Feed of
  2026-11-18), for the owner's words above. A post counts once its mail's end has been on screen for 1 s, or once it
  is scrolled off the top, with the app in front; silently, as opening a mail does, batched. One second is the
  coordinator's "about a second". Two guards of the builder's: a post must have been on screen 0.3 s before scrolling
  past counts, since a fresh feed is laid out from its top for a moment before it moves to its kept place; and a post
  counts only once its mail is shown and measured, so a spinner or a page's placeholder never does.
- **Nothing moves while the feed is on screen:** the split is held from one showing to the next (the tab chosen again,
  the app back in front, a pull to refresh). Posts that arrive meanwhile wait for the next showing rather than coming
  in at the top: holding them back can't push anything on screen down, and keeping the place by the post at the top
  while a lazy list grows above it is not reliable when that post is far down or the list sits at its very top. The
  next showing comes often (on the iPhone a pull or the foreground; on the Mac a pull with the trackpad, the window key
  again, or the tab chosen again). The cost is newsletters that land mid-read show a little later
  (improvement-ideas.md).
- **Receipts moves rows at once:** marking one read or unread there is the person's own action (a swipe, the menu,
  reading it), so the row goes to Seen or New as Home's do, dimmed like a seen notification but with no tick.
- **The sample** gained three read newsletters (thr_29 to thr_31, filed by the mailbox, summarized), so the Feed shows
  both kinds and scrolls; `-UsualMailRead` shows it with nothing new, as the sample mode takes every mark back.
- **After the independent review (NO-GO on `e20a623` and `9aa7630`, the same day),** the coordinator's decisions:
  - **What may be marked:** only posts new (above the marker) when the feed was shown, still unread, and not read
    since. The first build marked whatever was unread when it scrolled past, so a post marked unread from its menu was
    read again in Gmail a moment later. A post is ready only with the thread's current message shown and that
    message's page measured; a failed fetch never counts.
  - **Marking needs the person to scroll:** the owner said "when we scroll through them". Read-in-place counts only
    once the person has scrolled in the showing; scrolled-past only during their own scroll (`ScrollPhase`), never when
    layout moves posts off the top (a profile switch, posts above leaving, a page measured again). A feed that fits on
    the screen marks nothing by being looked at; opening a post still does. A Mac's mouse wheel reports `interacting`
    as a trackpad does (`FeedViewSeenTests.aMouseWheelAndPageDownAreThePersonsScroll`).
  - **When the feed is shown afresh:** the tab, another profile, a pull, the capsule, or the app back after five
    minutes away (after the iPhone's refresh is done); then it goes to its top, so no new post is left above the screen
    after the order changed under the kept place. Short trips change nothing: the first build re-split on every return
    to active, Control Center included, and before the refresh had come, so what came hid as "waiting".
  - **Posts that come while looking** wait behind a "N new posts" capsule, which shows them; this replaces waiting
    silently for the next showing (and the idea that suggested the capsule).
- **After the re-check (NO-GO on `b855798`, one blocker),** the coordinator's decisions:
  - **Unread stamps, not what the feed saw:** a post marked unread in search (or anywhere the feed wasn't on screen to
    see it) was read again by the next scroll. So the store stamps each change it sees to a listed thread's unread
    flag at a reload of its lists, from local actions, events or a refresh alike, and the showing keeps each new
    post's stamp; the feed marks a post only while it is unchanged. A refresh after the iPhone's background sees only
    the end state, so an unread thread two or more versions newer counts as changed (the safe side; known-issues.md).
  - **A re-split the feed missed** (a mail or search open, the 5-minute return) takes it to the top when it comes
    back, its kept place forgotten; a showing taken because the old one emptied starts a fresh watch; the 5-minute
    re-split is skipped when the person has scrolled since coming back (the capsule says what came); a refresh is
    done only once its lists are loaded; the capsule counts only unread posts.
  - **The mouse wheel claim is now tested** (phase-less wheel events move the feed and count), and so is Page Down's
    action; the space bar, the arrow keys and VoiceOver couldn't be, and are a known issue.
- **After the third re-check (NO-GO on `c266777`, one blocker; the owner had 0.1.7 released meanwhile and chose to fix
  before the TestFlight builds),** the coordinator's decisions: the store compared only listed threads, so a post done,
  opened in search (read), marked unread and moved back kept its old stamp and was marked read by the next scroll.
  Now (a) a thread listed again after being in no list gets a new stamp, whatever its flag or version, the main fix
  as it needs no versions; and (b) the version rule runs at every reload, not only a refresh's. Also: the stamp is
  taken right after the lists are set, so a reload that fails further on is still compared; a mark is checked again
  as its batch goes; the iPhone's 5-minute return was meant to wait at most 30 seconds for its refresh (it didn't: the
  next item); a list holding a thread twice no longer stops the app.
- **After the post-release re-check of `d165f9a` (one blocker, older than it),** the coordinator's decisions:
  - **Hold marks while the copy may be behind.** Back from the background, a post read and marked unread on the Mac
    still looked new until the return's refresh landed, and a flick in those seconds undid the Mac's unread in Gmail.
    The store now says when its copy may be behind (`mayBeBehind`: from the start, `markBehind()` on the background or
    a long time away, a dropped event stream) and clears it only once a refresh started after that has loaded its
    lists; the Feed keeps counting but holds its marks meanwhile, then checks each again and sends.
  - **The 30-second wait now holds:** with no refresh running, the return awaited the whole refresh before its
    30-second wait began. `refresh(within:)` starts one without awaiting it, so `isRefreshing` is true at once. The
    return's logic moved from the iPhone-only window to `Comeback`, which the Mac's test run compiles; the Mac's long
    return now refreshes too.
  - **Tag what is built:** the apps' 0.1.7 builds came from `d165f9a`, after the tag `658cdf3`. From now on the tag is
    the exact commit both the image and the apps' builds come from (decisions-deploy.md).


## 2026-11-29: two sets of tabs on the iPhone

The owner's words: "can we by swiping up/down on the bottom tabs themself (not the list behind it) show a second menu?
I want user to be able to have two set of bottom tabs. currently we have Home, feed etc. I want a second set which has
'to reply' 'Pinned' 'Snoozed' and 'Inbox' there. they appear as user swipe on a tab item. currently bottom tabs are
changed when user press any of them, so swipe on them technically could be a new action, is that possible?"

- **The coordinator's design, built as given:** the iPhone's row at the card's foot holds two sets, Home, Feed,
  Receipts and Notifications, or To reply, Pinned, Snoozed and Inbox, the screening capsule at the right of both. A
  vertical drag that starts on the tabs turns them as a drum, following the finger, up or down alike; past about 24
  points or flicked it turns, otherwise it springs back; taps stay taps, a sideways drag does nothing, and nothing
  behind the row sees it; a light haptic on a turn. Only the main row turns. Swiping changes only which tabs show; a
  tap opens a page; the page's tab is lit (named when it fits) while its set shows; a page reached any other way shows
  its set; a mail opened and closed keeps the set; the app opens on its first page's set. The second set carries the
  server's counts as badges; while it shows, a set-1 dot shows as one small quiet dot over the tabs. Each tab has a
  VoiceOver action to show the other set. The switcher's menu and the Mac's rail are unchanged.
- **Where room was left, chosen while building:**
  - **A flick** turns at 300 points a second or more the drag's way; one back against the drag springs back even past
    24 points. The direction is decided as the drag begins (more up or down than sideways), for good.
  - **Tapping a set-1 tab from a set-2 page** goes to the mail stack as it was left, so a mail left open on that same
    tab is still open (the stack rule; another tab closes it, as on the Mac).
  - **No badge on the lit tab:** the rail badge's white on the lit tab's white didn't read; the list shows what it
    holds.
  - **The small dot sits over the gap in the tabs' middle,** not centred on the group, which put it over Pinned when
    "To reply" was named and read as Pinned's.
  - **A mail opened from a page whose set is behind** (Home, with the second set showing) brings that page's tab in as
    the back, and back, the second set again.
  - **The set behind isn't drawn at rest,** only while the drum moves, because the simulator's accessibility tree
    lists glass content even when hidden from accessibility; and each set is its own glass container, as a fade on a
    capsule inside a container didn't reach its glass.
  - **A page reached another way turns the drum** (up, unless it last turned down): the set going shrinks out as it
    moves, the one coming grows in.
- **Not done:** a simulator UI test (the project has no UI test target; adding one is a project change of its own).
  The set logic, the swipe's decision, the drum's places and what is drawn are tested on the Mac (`TabSetTests`).

## 2026-11-29: after the review of 0.1.9

The post-ship review of 0.1.9 found it OK as shipped, with should-fix items for 0.1.10, which the coordinator sent on.
Built as asked, with these choices where room was left:

- **Menu icons:** the template's rule is relative to each drawing's own darkest colour (`MenuTemplate`): within 0.05 of
  it a pixel keeps all its alpha, 0.6 lighter or more none. That keeps any stroke of one colour, the grey let in and
  block included, and still takes out the person's light fill. Tested over every icon, drawn on the Mac as the menu
  draws them.
- **When the hold clears:** only with the event stream up and the lists loaded; every `.connected` marks behind before
  its refresh, so a fetch from before the connection never counts. A return (iPhone, Mac) and the Mac's wake restart
  the stream rather than waiting for a dead connection's 90-second silence; until the new connection is up, no refresh
  clears the hold. Restarting says nothing of the connection dropped, so the window doesn't flash offline.
- **Trying again while behind:** after a refresh that failed with the stream up, at 2, 5, 15 and 30 seconds, then every
  60, until one works; not while the stream is down (its connecting refreshes), and stopped by a reconnect.
- **The Mac's sleep:** `NSWorkspace`'s will-sleep counts as going away and did-wake as coming back (`SleepAndWake`),
  whether or not the window stayed the key one; a wake always connects again and refreshes, and after five minutes
  the Feed is shown afresh, as after the window was away that long.
- **The sample** is never marked behind: `markBehind()` does nothing there, rather than each caller checking.
- **Held marks are dropped by a new showing:** kept so, the safe side, now tested and in known-issues.md.
- **VoiceOver on a turn:** the action announces the new set's names and moves the focus to its first tab; a page
  reached another way turns the drum as a swipe does.
- **A test hook** (`readingLists`) lets a test make reading the lists fail or wait, as a refresh writes every table the
  lists read, so nothing else can make only the reading fail.
- **After the re-check of `99d9974..6ee53bd`** (GO for 0.1.10, with one should-fix and nits taken before release):
  - **A try again's refresh runs on its own** (`startRefresh()`), so calling the try off (a return, the stream
    dropping) ends only its wait; before, a refresh asked for meanwhile ran inside the cancelled task and fetched
    nothing, while `refresh(within:)` said it had ended.
  - **A late `.connected`:** each connection says how many restarts had been asked for when it began, and the store
    ignores one from before its latest `reconnect()`, rather than only checking for cancellation as it connects,
    which can't catch a word already on its way.
  - **The wake fetches once** (the return's own refresh; the connection's follows) and, with another app in front,
    leaves the window away from the wake.
  - **VoiceOver:** the focus moves first; the set's names follow at a low priority.
  - **A refresh whose lists didn't load** is tried again too; the test hook is in debug builds only.

## 2026-12-01: the iPhone's row swipes on the Mac's trackpad

The owner's words: "also the swipe controls on iphone should also be on mac. user can swipe with trackpad". The same
`SwipeRow` on both, with one input each: the iPhone's pan, and on the Mac two-finger trackpad scrolls, read by one
local monitor of the app's scroll events (SwiftUI's `.swipeActions` needs a `List`, and the lists are `ScrollView`s
of their own rows; an overlay view would take the clicks). The same settings, thresholds, box and actions; the
settings come to the Mac's Settings, kept on that Mac. A gesture is the row's only when it goes clearly sideways; what
the row takes, the list still gets with nothing in it. On the Mac snooze's times are a popover at the row and the block
and unsubscribe questions an alert, the Mac's own shapes (its confirmation dialog reads Cancel "OK"); its Cancel is the
system's, so Escape cancels and Return presses nothing (making Cancel the default took Escape from it: the re-check of
the same day). After the review of the same day, a mail that scrolls sideways, a shield over the list (the undo strip,
the open rail) and an up-and-down turn near the row's place keep the gesture from the row.

## 2026-12-01: pulling a list down on the Mac

The owner's words: "also pull to refresh?", after the trackpad's row swipes. The iPhone's pull, on the same lists and
with the same check, now on the Mac with two fingers on the trackpad. SwiftUI's `refreshable` draws nothing there, so
the list's own scroll is read: how far its rubber band is pulled past its top, and whether the fingers are on it. It
checks the moment a pull passes the threshold, as the iPhone's control does, not on letting go, so the check starts as
soon as the pull asks for it. (The first version said letting go couldn't be told apart, as the system seemed to
report the fingers on until the band had sprung back; that was the tests' events, sent with no time. With real times
the scroll turns `decelerating` as the fingers leave: the review of `842aac1`.) A flick that bounces at the top is
`decelerating` and never checks. The threshold is 36 points of band, lower than the iPhone's, since the Mac's band
gives far less than the fingers scroll (about a fifteenth in the tests); it is untried on a real trackpad, and about 24
points is the fallback if it feels heavy. What the top of a list says is one capsule saying one thing at a time
(`TopWord`): four capsules had shared one place (the same review). No menu command or shortcut was added; it is a pull,
as asked.

## 2026-12-01: Gmail: label only, never move

The owner asked why sorted mail never showed in their Gmail inbox: the server removed `INBOX` for every filed
category, Screening, stacks and a snooze. Their decision, in their words: "dont move them anywhere. just label them.
it wont change how we show them in our app. just dont move them. changes like seen and archive or actions like this
will still affect the gmail. but I dont like the emails to be moved out of inboxed by us by default. we just lable by
default and lables will be how we manage what to show in our own app." Asked about snooze, To reply and Pinned: "Just
label", then "Snooze, To reply and Pinned add a Usual Mail label only; the mail stays in Gmail's Inbox. The app hides
or shows it by the label." Asked about mail already moved out: "Leave them where they are".

- **Gmail only.** IMAP keeps one folder per message, so there sorting still moves mail; the label-only equivalent
  (keywords, the message staying in INBOX) is for the owner to decide. `belongsAt` reads the inbox's provider.
- **The server's sorting only labels:** categories, Screening, stacks and a snooze add and take away their
  `Usual Mail/` labels and never touch `INBOX`. Only the person's placement moves mail: done archives it (for any
  category), undoing it or `not_done` brings it back, trash and untrash, and the seen flag. A block's done and a rule's
  `done` archive too, as the person's own choices. The app's lists don't change.
- **Gmail's inbox means not done.** Archived there is done, whatever its category; back in the inbox there is not
  done, and its labels keep saying its category (it is no longer made a conversation). By moves only, never by where a
  thread is. A move out of the inbox with a category's, Screening's or a stack's label added at the same moment (Gmail's
  "Move to") files it there, not done, as a stack's label added at the same moment already did: archiving and filing
  look alike except for the label, and the person who files mail under a label wants it there.
- **A `Usual Mail/Snoozed` label**, written only: while a thread waits to come back. Taken away in Gmail it ends the
  snooze; added there it says no time, so it does nothing and the server takes it away again (no loop: the server's own
  change is stored before Gmail reports it). The come-back time stays the server's.
- **Mail already out stays out** (`kept_out`, migration 0024): every thread out of the inbox while not done when the
  server upgrades, and what the first sync's history, a person's filter or a "Move to" puts out of it. The server never
  moves it back, through re-sorts, the AI, agents, stacks, snoozes or syncs; done (and undoing that done, exactly),
  new mail arriving in the inbox, and a move into the inbox in Gmail end it. The app shows it as before. A stored
  column rather than a reading of where it is: a thread undone by the person must go back to the inbox, and one the
  old sorting moved must not, and only a mark tells them apart.
- **After its review** (NO-GO with two must-fixes, the same day): a write that only labels sends `keepInbox`, so it
  leaves INBOX as Gmail has it (a label written just after the person archived there undid the archive); new mail a
  person's filter keeps out of the inbox, bringing a done thread back, keeps it out (it pulled the whole thread in);
  a Usual Mail label added in Gmail to a done thread out of the inbox files it there and leaves it out (a stack's label
  put it back in the inbox); an undo record from before the mark reads it from the old placement (a filed thread was
  out); 0024 ignores trashed and spam messages. A Snoozed label Gmail won't make is noted and skipped, never a failed
  write: a refused write takes back the person's action, and a snooze must not fail for a label.
- **After the re-check of `8b56f62`** (GO, with two older behaviours that broke the owner's rule, decided by the
  coordinator in its words "in line with that rule"): (A) in Gmail, new mail that lands in the inbox brings a done
  thread back whatever its date (a late reply dated before the thread's newest message was archived on arrival); (C)
  a reply into a thread the person trashed stays in the inbox and brings the thread back in the app, no longer
  trashed, while its older messages stay in Gmail's trash (`left_in_trash` per message, so write-back leaves them
  there; cleared when Gmail reports one out of the trash). A blocked sender's mail is still done on arrival, as the
  person chose; rules run on a thread's first mail only, so a done rule is untouched. IMAP is unchanged: there the
  old rules stand (older mail brings nothing back, a trashed thread's new mail is trashed). And undoing an old record
  reads a snooze at the record's time (`withGroups(…, record.at)`): one that had come back by then was in the inbox.
- **After the review of `d6ba865`** (NO-GO for the trash; the coordinator's fixes, 2026-12-02): a message the person
  trashes in Gmail while its thread stays out of the trash is left there (write-back untrashed it); a message leaving
  the trash in Gmail moves its thread only when it lands in the inbox (restoring an old message elsewhere archived
  the reply); filtered mail into a trashed thread brings it back kept out rather than being trashed (Gmail deletes the
  trash after 30 days); reviving a thread marks every older incoming message, so a trash held while the inbox was
  paused still reaches Gmail, and only a move out of the trash clears the mark. A blocked sender's reply into a
  trashed thread is trashed with it: accepted, both the person's choices.
- **After the review of `74a5447`** (NO-GO, two small regressions; 2026-12-02): a message in spam is never left in the
  trash ("Not spam" made the server trash it), and a move out of the trash or spam clears a mark; marks stay when every
  message of a thread is in the trash (clearing them let a restore untrash another message the person had deleted in
  Gmail); and a label a message comes out of the trash with is the person filing it, Gmail naming every category's
  label a message carries when it has two (`ProviderPlacement.categories`), since a trashed message keeps its own.
- **After the check of `f72d533`** (GO, one regression): only a label the message didn't carry in the trash or spam
  files its thread; labels it took in are old, and restoring it put back a screening, a stack or a category the person
  had changed since. Of two new category labels, the first in `FILED_CATEGORIES` order.

## 2026-12-01: the dashboard's redesign, and the server's address

The owner's words: "the dashboards look shit … make it full screen and full width so menu wont wrap, also a bit better
UI and UX. so it feels better. also show the mail server ip in the web dashboard. when user is setting up the app and
tries to connect to the server, it might forget the ip or address there." Built on `swipe-back` after `ca6e6b7`, with
these choices:

- **A full-width top bar**, the sections on one row from 60em and a menu below it, rather than a sidebar: the owner
  asked for the menu on one row, and the apps have their tabs in a row at the top. Pages lay their cards out to use the
  width, up to 1600 pixels; lists and forms keep a reading width.
- **Open, the phone menu takes the screen** (after the reviews): the bar covers the screen and scrolls on its own, and
  the page behind is hidden and held still, still with no script. A panel over the page ran past a short screen; one
  in the page's flow opened off the screen on a page scrolled down. Closing returns to the same place, except one bar
  higher at the very bottom of a page; every rule is set back from 60em, so a menu left open as the window widens
  changes nothing.
- **The address is worked out per request** (`dashboard/src/http/address.ts`): the host's public address
  (`USUAL_MAIL_PUBLIC_URL`) first, else the one the page was opened at. At localhost, what a phone needs instead: the
  machine's addresses when the server listens on them, or why it can't reach it, pointing to the guide's "Who can
  reach it" (Tailscale or HTTPS) rather than suggesting opening the port to every network. In the image the container's
  own addresses are never offered (`USUAL_MAIL_CONTAINER`).
- **One script, allowed by its hash** (the Copy button; until now `script-src 'none'`): put inline, named by SHA-256 in
  the policy, never `'self'`. Without it the button stays hidden and a click selects the address.
- **Next to a code for an app**, the address and the code are steps 1 and 2 in the app's own words, in its order.
- **The iPhone's "Connect to your server"** suggests "mail.example.com" rather than a guess at a home network, and says
  under the field that the dashboard shows the address, on Devices and agents.

## 2026-12-01: code mail in Notifications, and a pill for sign-in links

The owner said they got a link email but couldn't see it in the app: mail sorted as `otp` showed in no tab (not Home,
Feed, Receipts or Notifications), only in the Inbox page and search, and the code pill found codes only. Offered a pill
for links or code mail in Notifications, the owner answered: "show the notification tab, and also give them a pill like
codes instead of codes put the button with link there so user can click on it quick". Built on `swipe-back` after
`cde2ea4`, with these choices:

- **Notifications lists `otp` threads** on both apps; Home stays as it is. Code mail has no event, so it counts on the
  day and at the time it arrived where the person is: a code that just came is under Today, at its time.
- **The link is delivered as the code is, compatibly:** an optional `link` beside `code` in `GET /v1/codes/recent` and
  `code.changed`, chosen apart, so an older app keeps showing the newest code. The apps show the newer; the code when
  both came at once (the same mail).
- **Only where it can't easily be a trap:** `https`, no user name, password or port; its host the sender's registrable
  domain or under it, and only where Gmail's checker proved that domain (so never on IMAP); words that sign in or
  confirm, on the link or just before it; nothing that unsubscribes, resets or reports; one such link, or none. The pill
  shows the host. The apps check the same again before opening.
- ~~**A tap opens the link in the browser,** as the owner chose; it doesn't mark the mail read (the code pill doesn't).
  Copying is in its menu, as a secret that ends, like a code.~~ Superseded by "Always open the mail" (below): a tap
  opens the mail, and there is no copying.
- **Never fetched, logged or sent to a model**, as many sign-in links work once.
- ~~**Not changed, for the owner to decide:** a stranger's mail with a link and no code still waits in Screening.~~
  **Wrong, corrected after the review of 2026-12-01:** such mail skips Screening as the gate's `sign_in` pass (0.1.4)
  when Gmail proves its domain, it is machine-sent from the sole sender, its To or Cc is signed, a link sits beside
  sign-in words and the AI answers `otp` and then `sign_in`; the pill then offers its link. The test that seemed to
  show otherwise answered the gate's question with "otp", which is no kind.
- **After the review of `80e0a80` and `0fd37f3` (NO-GO, 2026-12-01):**
  - A link counts only by **its own words** in HTML (words before it may be another person's, quoted in a platform's
    notice); confirm words only beside an email, an address, an account or a sign-up, as the gate's evidence; a long
    list of words that lead elsewhere (deny, approve, lock, block, delete, cancel, change, allow, grant, transfer…); and
    **no link at all** in a mail that asks to approve, deny, lock or delete anything or names a new device or a
    transfer. Plain-text mail keeps the words on the line before, when the link is its only one under the domain.
  - The link says what it does (`kind`: sign in or confirm), and whether its sender is let in (`letIn`); a stranger's
    has no name, only the proved domain. Whether a stranger's link opens at once or the mail first was the owner's to
    choose: below.
- **The owner's choice for a stranger's link (2026-12-01): "Open the mail first"** (superseded the same day by "Always
  open the mail", below). A sender the person let in: one
  tap opens the link. A sender not let in: the pill still shows, with the domain and never a name, and says so ("Sign-in
  link · accounts.lumen.example", then "Open the mail" with an envelope rather than "Sign in" with an arrow out); a tap
  opens the mail, and the person opens the link there; once they let the sender in, its links open at once
  (`LinkPillWords.strangersOpenTheLink` false, pinned by a test). The pill's menu leads with Open the Mail for a
  stranger, and Copy Link stays; Open Link went after the re-check (below).
- **After the re-check of `e089bd0` and `19ad92c` (NO-GO, close; 2026-12-01):**
  - **The mail's words are read as a person sees them:** no style sheet, script, head, title or comment (a style
    sheet's `display: block` had refused nearly every ordinary HTML mail: 1 of 23 made-up ordinary mails got a pill,
    now 17), and without the "ignore or delete this email" aside; inline tags join a word (`De<span>ny</span>`).
  - **More approvals refuse the whole mail:** an approval or authorization, a sign-in attempt, someone who tried or is
    attempting to sign in, a new location, a different, other, unknown or unrecognized device, "if this (or that) was
    you", "this is you", "on your TV", something shared with the person or an invitation; and the same in German,
    French and Spanish as far as their sign-in words go. **A link's path, query and fragment** naming approve, deny,
    reject, lock, delete, remove, revoke, cancel, unsubscribe, authorize, grant, transfer, device, unlink or activate
    refuse that link: it only ever refuses, so an account activated at `/activate` gets no pill.
  - **A link's own words:** at most ten (the review asked about eight; ten keeps "Click here to log in with this magic
    link", nine), and none that join, invite, accept, open, share, unlink, sign out, end a session, switch account,
    connect or link an app, turn off two-step, purchase or secure; never a link that also stands under such words.
  - **The lists can't be complete:** an approval worded around all of them, to a path that names none, can still be
    taken; that residue is the contract's, and the reason a stranger's link opens only from its mail.
  - **The apps:** no Open Link in a stranger's menu or VoiceOver actions; a code from a sender not let in shows its
    domain alone, as a link does (`letIn` on the code, false from an older server); a link the app can't read loses
    only the link, never the code; the empty-domain check is pinned (`https:///login`).
- **Refuse or doubt: the coordinator's call of 2026-12-01, extending the owner's "Open the mail first"** (its doubt half
  superseded the same day by "Always open the mail", below; the refusals stay) (after the
  second re-check of `f6014ea`, NO-GO only just): a deny list can't be complete (21 of 22 fresh approval wordings and
  all 14 account actions the reviewer wrote still got a one-tap link), so the finder's rules split in two. **What makes
  a link the one** still refuses (its own words, now also a button that verifies or confirms a sign-in, "Verify login",
  "Confirm sign-in"; the word cap; a link also under other words; only one), so a Deny, Lock or Cancel link is never
  taken. **What doubts it** (the mail's words, the path's words) no longer removes the pill: the link comes with
  `direct: false`, and the apps open it in one tap only when it is direct **and** its sender is let in; otherwise as a
  stranger's (a tap opens the mail, the menu Open the Mail, Copy Link only for a direct link). Since a false match now
  costs one tap rather than the pill, the doubt words grew freely (sign-in requests, a browser or IP line, "is it
  you", "did you just", "someone wants to", "needs your OK", a TV, a CLI, a terminal, a desktop app, pairing, recovery
  codes, merging and linking accounts, and their German, French and Spanish forms), while common asides ("ignore this
  email or delete it", "spot phishing attempts", "if you didn't attempt to sign in", "Block 71", a money-transfer
  warning) were taken out, and the path's words are read as words (segments, query keys, short values; never a token,
  an address, a path or `utm_`). Residual: a cross-device magic link (a CLI, a TV, a desktop app) whose let-in
  sender's mail says nothing of the other device opens in one tap; the contract says so.
- **Direct must be earned: the coordinator's call of 2026-12-01, after the third re-check of `3cafee8` (NO-GO, server
  side)** (superseded the same day by "Always open the mail", below). Not doubting a link isn't enough to open it in one
  tap: a link is direct only when its own words are a plain sign-in or confirm wording (a name after "to" being a name),
  the subject or words hold positive evidence of a magic link or an email to confirm ("this link expires", "you
  requested a link", "click the button below to sign in", "confirm your email address"…; "someone requested to sign in"
  is none), nothing in the subject, words, `alt`, `title`, `aria-label` or path doubts it, and the whole mail was read.
  Everything else that passes the refusals opens through the mail. The same re-check: the path rule went back to
  substrings of the long stems over the whole decoded path, query and fragment (the word reading let
  `/approve;jsessionid=…`, `/approve_v2`, `/account/deactivate` and `#action=approve` through), with `utm_` and address
  values left out and `lock`/`block` whole words; the asides became whole sentences (alone, "or delete it", "einfach
  löschen" and "money transfer" hid real requests); and the subject is read. Cost: of the reviewer's 40 ordinary mails,
  23 open in one tap (30 before), five lost for want of evidence; of 47 approvals and account actions, none.
  - The Mac clears a copied code (then also a link) at the pill's end, unless something else was copied since.
  - The tour's sample leaves code mail out of Notifications, as it leaves out the code pill, so its clips and
    screenshots stay right; the full sample shows it.
  - Residual: an open redirect on the proved domain isn't guarded (the contract says so).
- **Always open the mail: the owner's decision of 2026-12-01**, superseding "Open the mail first", the doubt half of
  "Refuse or doubt" and "Direct must be earned". Three re-checks showed that no list of words can tell an approval of
  someone else's sign-in from a person's own magic link, so the pill never opens a link: **every tap opens the link's
  mail**, for a sender let in as for a stranger, and the person opens the link there, having read the mail. The pill
  still names it: on the Mac "Sign-in link from Lumen Bank · accounts.lumen.example" (a stranger's without the name)
  and "Open the mail" with an envelope; on the iPhone the host alone over "Open mail" (with "Sign in" before it the host
  was cut to "quillp…ample" on the simulator; where the link goes matters more there than what it is, which VoiceOver
  says). No Open Link and no Copy Link anywhere (menu, VoiceOver, keyboard); the pill has no menu. **The link never
  leaves the server:** `RecentLink` lost `url` and `direct`, the finder returns only the host and kind, and the apps
  ignore both fields from a server built before (0.1.9 and 0.1.10 never read `link` at all). The refusals stay, so the
  pill's "Sign in" and host are the mail's own and a Deny, Lock or Cancel link is never named; the doubt words, path
  words, asides, subject reading, plain wordings, evidence and the whole-read rule went (`link.ts` 526 lines to 310).
  Cost: one tap more for every magic link, from every sender. Residual: an approval worded around every refusal still
  gets a "Sign in" pill, which opens its mail, where the person sees what it is.
