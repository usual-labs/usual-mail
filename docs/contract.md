# The contract

Every part of Usual Mail fits together through `core/`: the types, the service and provider interfaces, the
REST routes, the events and the sample data. This page says how they behave. The code in `core/src/` is the
source of truth for shapes; this page is the source of truth for behaviour.

Revised on 2026-11-16 after the first four parts were built, on 2026-11-17 after the second round and a review
(the third revision), and again on 2026-11-17 after the third round (the fourth revision, amended after the first
milestone's final review). **The fifth revision (2026-11-17) follows the owner's change of architecture:** the
mailbox is the main database; the server runs its own AI on mail with the person's own AI account; categories
replace piles and screening becomes a gate; Home replaces Now; lists and counts follow; inboxes gain an icon, a
position (and a per-inbox AI switch, since removed). It reverses "the server has no AI inside it"; the connector for outside
agents stays as an option. It was amended the same day after its risks were reviewed: one-time codes are never summarized and never held back by screening, history
defaults to 7 days, and the AI never takes a conversation out of Home by itself. **It was amended again the same day
after its independent review** (the coordinator's decisions): a summary request carries no address and nothing of a
blocked sender's is ever sent to a model, the words a person is shown are core's one copy (`core/src/ai-words.ts`),
the key never shows in any form, a model's `otp` alone never lifts the screening gate, a rule the person taught always
applies, a new server reads recent filed mail as not done, a blocked sender writing into a thread changes nothing a
person sees, and threads gained `sender` and `categorizedByActor` and the category list several categories at once.
**Later the same day the owner removed the per-inbox AI switch:** once a key is set, every inbox's mail is processed,
and saving the key is the consent (`aiProcessing` is gone). **Connecting Gmail by signing in with Google** was added
too (one Google client the host owns; the server on the host's Mac first): `core/src/google.ts` and
[sync and providers](contract-sync.md#connecting-gmail-by-signing-in-with-google). After the owner's first Gmail run, the
first sync's days persist and a restart doesn't reprint a waiting owner's code. **On 2026-11-18 the owner decided**
that the AI's history is all synced mail (archived mail still skipped), that a summary aims for one short line (apps
show at most two and cut there), and that an over-long summary is shortened, never dropped
([the server's AI](contract-ai.md)). The same day the history setting left the contract (`historyDays`,
`maxHistoryDays`, `beyondHistory`): the first sync's window is the one setting for old mail, which a person now reads
and sets (`GET`/`PATCH /v1/first-sync`, [sync](contract-sync.md#sync)); and the AI's usage is kept for a person's
Settings (`GET /v1/ai/usage`, [the server's AI](contract-ai.md#usage)). **Also on 2026-11-18 the owner chose that
pictures from the web load through the server, with tracking pictures taken out first** (as HEY does):
`Message.remotePictures`, the picture route and [pictures from the web](contract-pictures.md). **On 2026-11-19 receipts
and invoices gained payment details** (`Thread.payment`: who, how much, what for, each checked by the server; the
summarize job asks for them in place of a summary, [the server's AI](contract-ai.md#payment-details)), and
notifications an event (`Thread.event`: what happened, about what, when; asked with the summary,
[the server's AI](contract-ai.md#notification-events)). **Also on 2026-11-19
sender pictures** (`Thread.avatar`, `Message.avatar`, `GET /v1/avatars/:id`): an organisation's own site icon, shown only
when the mailbox provider's checker proved the From domain and the sender is let in ([sender pictures](contract-avatars.md)).
**Later on 2026-11-19 notifications left Home** for their own list (the owner's decision, replacing that of 2026-11-18;
`HOME_CATEGORIES` is `conversation` and `unknown` again) **and gained groups** (`NotificationEvent.group`: the same
opaque string on one inbox's notifications about the same thing, shown as one row by clients;
[notification groups](#words), [the server's AI](contract-ai.md#notification-groups)). **On 2026-11-20 search became
real** (the owner's request): full text over everything the server holds with filters, Gmail's operators, ranking and
excerpts, and, when a person asks, older mail found in the mailbox itself and opened one conversation at a time
([search](contract-search.md)), then a search asked in a sentence, turned into the same filters by the server's AI
(`POST /v1/search/ask`; only the sentence leaves the server, [asking in a sentence](contract-search.md#asking-in-a-sentence));
**and a waiting thread left the category lists** (the owner's decision: snoozed is out of
sight until it comes back, in the waiting list and search only). **On 2026-11-21 the owner let a person's own paired
device give the server its Google client** (`PUT /v1/google/client`; before, only the environment or a file the host
wrote), and the server serves the guided set-up of that client, the browser agent's prompt and the manual steps, so
every app shows the same words (`GET /v1/google/setup`;
[sync and providers](contract-sync.md#connecting-gmail-by-signing-in-with-google)). **On 2026-11-23 the owner decided
that an inbox says how far its first sync has got** (`Inbox.firstSync`, "Fetching your mail · 120 of 340"; the
provider counts it on each batch, `SyncBatch.progress`; [sync](contract-sync.md#sync)). **On 2026-11-25 the owner let
some mail from senders who aren't let in skip Screening,** as one-time codes already did: sign-in links, email
confirmations, security alerts, password resets and account changes, receipts and order updates, bookings and payment
alerts. The server's AI names the kind, the server's own check must also hold, and `Thread.skippedScreening` says why
([rules and learning](#rules-and-learning)). **The same day two kinds of sender came to be let in without the AI:**
another inbox on this server and a colleague (a person) at the inbox's own domain, both only when the mailbox provider
proved the From domain ([letting a sender in](#rules-and-learning)). **On 2026-12-05 the owner asked for Tasks, and for
Notifications sorted by arrival as Updates:** a thread may carry a task (`Thread.task`: a to-do, an appointment or a
request, with what to do and when), read by the server's AI in the one summarize request it already makes, or added or
ended by a person, an agent or a rule (`task`, `not_task`), listed in its own list (`GET /v1/tasks`) beside the category
lists, with Gmail labels "Usual Mail/Updates" (notifications' label renamed) and "Usual Mail/Tasks"
([tasks](#tasks), [the server's AI](contract-ai.md#tasks), [providers](contract-sync.md#providers)); and a corrections log
of what people changed of the AI's decisions ([the server's AI](contract-ai.md#corrections)). **On 2026-12-23 the owner
asked for twelve features** ("do all 12 in order"), in 0.4.0; those that changed the contract have pages of their own:
[writing and sending](contract-sending.md), [alerts](contract-alerts.md), [answers owed](contract-answers.md)
(`Thread.answerOwedBy`, two lists that fill themselves, `no_answer`), [drafted answers](contract-drafting.md)
(`askDraft`, the AI's third job), [one sender's mail](contract-senders.md) (with `ActionRecord.batch`, what one call did
to many threads undone at once), [rules and the mail already here](contract-rules.md) (a rule now also sorts mail that
joins a thread), [agents and their limits](contract-agents.md) (`Device.levels`, what an agent may do in each inbox;
mail no agent sees; a log of what each read and did; connecting an assistant such as Claude by signing in) and
[a month's receipts and invoices](contract-papers.md) (`papers`, each with its amount and its files), beside Outlook in
[sync and providers](contract-sync.md). **On 2026-12-29 the owner asked for two more** (0.5.0): [a mail in the person's
language](contract-translating.md) (`translate`) and a title of a few words for each conversation (`Thread.gist`,
[words](#words)). **On 2026-12-31 the owner asked that a reply be said, not typed** (0.6.0): a draft may be asked for with
what the person [said aloud](contract-drafting.md#what-they-said-aloud) (`DraftAskInput.spoken`), and the settings offer
models to write it ([jobs and settings](contract-ai.md#jobs-and-settings)). Which parts follow it is in
[agents/01-overview.md](agents/01-overview.md); open questions in
[agents/contract-questions.md](agents/contract-questions.md).

## Pages

The contract is split by subject. This page is the entry point.

| Page | Holds |
|---|---|
| `docs/contract.md` (this page) | The mailbox as the main database, parts, words, who may do what, trust, lists and counts, tasks, actions and undo, rules and learning (how a new thread is sorted), triage by an outside agent, inboxes, briefs, REST, pairing and sign-in, changing the contract |
| [`docs/contract-ai.md`](contract-ai.md) | The server's AI: jobs and settings, status, what it processes and when, first sync and history, what leaves the server, mail as untrusted input, records and correcting |
| [`docs/contract-sync.md`](contract-sync.md) | Sync (noticing new mail, Gmail's push, the first sync, spam, changes made at the provider, paused inboxes), providers (what is written to the mailbox, labels, what a provider must do), and connecting Gmail by signing in with Google and Outlook by signing in with Microsoft |
| [`docs/contract-sending.md`](contract-sending.md) | Writing and sending: drafts, taking a send back and sending later, who a mail is from (addresses, names, signature), what goes out (replies, forwards, HTML beside text), files, whom to write to |
| [`docs/contract-alerts.md`](contract-alerts.md) | Alerts for mail that matters: what raises one and when, each inbox's choice (people, codes, new senders, hours, chosen senders), what an alert says, how it reaches a Mac, and an iPhone through a relay that can't read it |
| [`docs/contract-answers.md`](contract-answers.md) | Answers owed: which mail waits for an answer from the person or from the people they wrote to, when it is time, whether it asked something, the two lists, "No reply needed" |
| [`docs/contract-drafting.md`](contract-drafting.md) | Drafted answers: an answer the server's AI writes when a person asks, what it is given, what they said aloud, how it learns the way they write in that inbox, what the server checks, what an app does with it |
| [`docs/contract-translating.md`](contract-translating.md) | A mail in the person's language: a translation the server's AI writes when a person asks, what it is given, what stays the sender's own, what comes back |
| [`docs/contract-senders.md`](contract-senders.md) | One sender's mail: which threads are a sender's, how much it is, and one action for all of it |
| [`docs/contract-rules.md`](contract-rules.md) | Rules and threads that already exist: which mail is a rule's, mail that joins a thread, what a person sorted by hand, how much of an inbox's mail a rule fits, and sorting that too |
| [`docs/contract-agents.md`](contract-agents.md) | Agents and their limits: what an agent may do in each inbox, the mail kept from every agent, the log of what each read and did, connecting an assistant such as Claude or ChatGPT by signing in, and what none of this protects |
| [`docs/contract-papers.md`](contract-papers.md) | An inbox's receipts and invoices of a month: which mails are one, what each says of the money, its files, and what may be missing |
| [`docs/contract-pictures.md`](contract-pictures.md) | Pictures from the web: how a message's HTML shows them through the server, trackers taken out, pictures held back, the picture route, what is fetched and how, and what it hides and doesn't |
| [`docs/contract-avatars.md`](contract-avatars.md) | Sender pictures: when an organisation's own icon is shown instead of initials (the provider's checker proved the From domain, the sender is let in), where it comes from and when it is fetched, the route, what it reveals and what it doesn't protect |
| [`docs/contract-search.md`](contract-search.md) | Search: what a search takes (filters, Gmail's operators), what is searched, how text matches and results rank, what a result carries (excerpts as runs, people), keeping the index right, who may search, older mail in the mailbox (searching it, opening one, placement, limits, privacy), and asking in a sentence (what the AI is sent, what is kept of its answer, limits) |

## The mailbox is the main database

- **The provider's mailbox is the source of truth for mail.** The server's store is a synced copy of it, plus what
  the server works out.
- **What should survive losing the server is written back to the mailbox:** a thread's category, its stack and the
  screening gate, as labels (Gmail) or folders and keywords (IMAP). A new server connected to the same mailbox reads
  them back (see [sync and providers](contract-sync.md)).
- **The one decision a person makes that isn't written back is a correction to `conversation`.** `conversation` has
  no label, so that a conversation is simply in the provider's inbox, or archived, as in any mail app, and the
  person's mailbox doesn't carry a label on every conversation. So the mailbox can't tell a conversation from a
  thread nobody has decided yet: a new server reads both as `unknown`, its AI decides them again, and a person's
  correction to `conversation` is lost with the old server.
- **What lives only on the server:** summaries and other text the AI writes (a new server writes them again), tasks
  (the AI's are read again as a new server summarizes; a person's choices are lost, though Gmail's Tasks label added by
  hand reads back as one), the corrections log,
  come-back times, whether a thread in a filed category is done (a new server reads those its first sync takes as not
  done), whether a sender is let in or blocked (a new server lets in the senders of its
  first sync's history, except those filed under Screening, and knows no block), Handled's history, rules, drafts,
  briefs, guides, what raises an alert, devices, and the AI's settings and key. Losing the server loses them.
- **Gmail is the provider the product is built and proven for first.** IMAP with SMTP stays in the code and in this
  contract as it is. Outlook (Microsoft 365 and Outlook.com over Microsoft Graph, since 0.4.0) is built from Microsoft's
  documentation and not yet tried with a real mailbox.
- The server takes in whatever arrives at the mailbox (see [Sync](contract-sync.md#sync)) and keeps the two in step:
  changes made at the provider win.

## Parts

| Folder | What it is | Depends on |
|---|---|---|
| `core/` | Types and interfaces only, plus `fixtures/sample.json` | nothing |
| `server/` | The store, the service, REST, sign-in, the sync loop, the AI's jobs, rules, triage, undo, events | `core`, and `mail` through the provider interface |
| `mail/` | Mail providers: Gmail, Outlook, and IMAP with SMTP | `core` |
| `design/` | Design tokens, generated CSS and Swift, fonts, icons | nothing |
| `apps/` | The Swift packages and the Mac app (the iPhone app comes later) | the REST routes, `design` |
| `dashboard/` | The web dashboard, mounted by the server at its root (rebuilt later) | `core`, `design` |
| `mcp/` | The connector for outside agents and chat apps, mounted by the server at `/mcp` | `core`, `design` |
| `cli/` | The `usual-mail` command, with the Docker files | the REST routes |
| `relay/` | The service that passes sealed alerts on to Apple for the iPhone app; run once by whoever publishes the app, not by each person ([alerts](contract-alerts.md#reaching-an-iphone)) | nothing |

- Each TypeScript folder is its own package with its own `package.json` and lockfile. It uses core as
  `"@usualmail/core": "file:../core"`. Core ships TypeScript source, so run with Node 22's type stripping or a
  bundler. Imports use the `.ts` extension. Versions in `package.json` are exact, without `^`.
- **An interface the server mounts** (`dashboard/`, `mcp/`) exports one function that takes `InterfaceDeps`
  (the service, a way to turn a token into a caller, and its base path) and returns a standard `FetchHandler`.
  It has no behaviour of its own: everything goes through `MailService`.
- **Mounting:** the server passes a mounted interface every request whose path is its base path or under it, with
  the full URL, unstripped. `/healthz`, `/v1` and everything under `/v1` always stay with REST, so no interface is
  mounted there. A longer base path wins over a shorter one, so an interface at the root gets every path that no
  other claims.

## Words

- **Inbox:** one connected mailbox. In the apps it is a profile with an `icon` and a `position` in the profile
  switch, and a company's colour. The colour is any `#RRGGBB`; interfaces show the nearest of the design system's
  twelve hat colours and offer only those. Its `connection` says how it is connected, without anything secret.
- **Paused:** an inbox the person paused. The server reads nothing from its provider and writes nothing to it
  until it is resumed (see [Inboxes](#inboxes)).
- **Category:** what kind of mail a thread is: `conversation` (mail between people that may need the person),
  `newsletter`, `invoice`, `receipt`, `notification`, `otp` (a one-time code), or `unknown` (nobody has decided yet,
  or the AI isn't working). Every thread has exactly one. `categorizedBy` says who decided it: the server's AI
  (`ai`), a rule, an outside agent, the person, or the mailbox (a label read back, or a change made at the provider).
  `categorizedByActor` names who, so "why it's here" can say it: the server's AI with its model, the rule, the agent
  with its name, the person's device. It is absent for the mailbox, while nobody has decided, and for a decision a
  server made before it kept the name. The five categories other than `conversation` and `unknown` are **filed**: each
  has its own label or folder.
- **Sender:** the address a thread's screening, letting in and blocking are about (`Thread.sender`): the sender of its
  oldest message someone else sent (not the mailbox's own), lower case. Every thread of that address is screened,
  unscreened, let in or blocked together. A thread that holds only the mailbox's own mail has none.
- **The mailbox's own mail** (`outgoing`): mail the provider says the mailbox sent (Gmail's SENT label, IMAP's Sent
  folder), or a copy of exactly what the server itself sent from that inbox (its Message-ID with the same From, To,
  Cc, subject, text, HTML and attachments; such a copy lets nobody in). **Never because its From names the inbox:**
  anyone can write that, so such mail is treated like anyone else's (screened, held back, summarized as the sender's words, shown with
  its From rather than "You"), and the inbox's own address is never let in by itself (decided 2026-11-18). A copy
  first stored without evidence becomes the inbox's own when its Sent copy arrives ([sync](contract-sync.md#sync),
  "Which stored message new mail is"). Migration 0009, run once, forgot the inbox's own address where it had been let
  in, an `allow_sender` a person gave it included.
- **Screened:** a thread whose sender hasn't been let in, whatever its category, or that the mailbox filed under
  Screening. It is in no list but the screening list and search until its sender is let in. The mailbox's own filing
  under Screening (a person's filter, the first sync's history, a change made at the provider) is not the sender gate:
  it holds even a one-time code, and only letting the sender in or taking the thread out of Screening at the provider
  lifts it.
- **Skipped Screening** (`Thread.skippedScreening`, `ScreeningPass` in `core/src/screening.ts`; the owner's decision of
  2026-11-25): a thread from a sender who isn't let in that isn't screened, because the server's AI named a kind of
  mail that may skip Screening and the server's own check confirmed it ([rules and learning](#rules-and-learning)):
  `code` (a one-time code), `sign_in`, `email_confirmation`, `security` (a security alert), `account` (a password
  reset or account change), `order` (a receipt or order update), `booking` or `payment` (a payment alert). It sits in
  its category's list; its sender still isn't let in, so their next mail is screened. Absent while the thread is
  screened (undoing the AI's decision screens it again and drops the kind), for every other way out of Screening (the
  sender let in, a rule, a person's `otp`, the mailbox's filing), and on a code that skipped Screening before
  2026-11-25. Mail from someone not let in joining the thread screens it again and drops the kind until the gate
  judges the newest message ([rules and learning](#rules-and-learning)). It stays when the sender is let in later: it
  says how the thread came out of Screening. **What an
  interface shows:** in the reading view's "why it's here", under the category's line, `skippedScreeningLine` in core's
  words ("Skipped Screening: a sign-in link"), with the actions a screened thread offers for its sender (let in,
  block), so the person can still decide about them; in lists, nothing beyond what any thread of its category shows.
  The dashboard shows the line as a badge on the thread in Handled; the connector gives it as `skippedScreening`.
- **Home:** the conversations that need the person and what nobody has categorized yet (see [Lists](#lists)). It
  replaces Now. Notifications live in their own list and tab (named Updates in the apps since 2026-12-05), not Home: the
  owner's decision of 2026-11-19 ("since we have a notification tab now, the Home should [not] show notifications
  anymore"), replacing that of 2026-11-18 which had put them in Home. In an IMAP mailbox they stay out of the inbox in
  their folder; in Gmail, since 2026-12-01, in the inbox under their label until done
  ([Providers](contract-sync.md#providers)).
- **Stack:** where a person puts a thread on purpose: `reply_later` or `set_aside`. At most one. A thread on a
  stack is never done.
- **Done:** finished with. A done thread is in no list but search. In Gmail a done thread is archived, whatever its
  category (the server's sorting only labels there, since 2026-12-01). In an IMAP mailbox a done `conversation` or
  `unknown` thread is archived, and a done thread of a filed category, a notification made done from its list
  included, changes nothing there: it already sits out of the inbox, in its folder.
- **Come back:** hidden from Home and from its category's list until a time (in the waiting list and search only: the
  owner's decision of 2026-11-20), then at the top of Home again. With `comeBackIfNoReply`, a reply from
  someone else before that time ends the wait and brings the thread back at once. Until then the thread is
  **waiting**.
- **Trashed:** in the provider's trash. A trashed thread is in no list of threads; Handled still shows its
  records.
- **Handled:** the history of what rules, agents and the server's AI did or propose, each with who did it.
- **Trust:** how much outside agents, and rules an agent made, may do alone in an inbox. It doesn't govern rules a
  person taught or the server's AI.
- **Silent:** a record of what a rule or an agent applied alone and cleanly in an `act_silently` inbox, or of what
  the server's AI applied cleanly. It can be undone, but Handled shows it only when asked.
- **Let in:** what a sender is once their mail is no longer screened (see [Rules and learning](#rules-and-learning)).
- **Level** (`Device.levels`, since 0.4.0): what an agent may do in one inbox, `read`, `draft` or `act`, each including
  the one before ([agents and their limits](contract-agents.md#what-it-may-do-in-each-inbox)).
- **Kept from agents** (`Thread.keptFromAgents`, since 0.4.0): a thread whose mail may let whoever reads it into an
  account, such as a one-time code or a password reset. No agent sees it, whatever its level; a person always does, and
  an interface may say so where it says why the mail is here
  ([kept from agents](contract-agents.md#kept-from-agents)).
- **Guide:** an inbox's plain-language notes, which people and agents read and edit.
- **The server's AI:** the models the server calls itself, with the AI account the person set up, to categorize and
  summarize mail (see [the server's AI](contract-ai.md)). An **outside agent** is the person's own agent connected
  through the connector or REST with an agent's token.
- **Summary:** one short plain line on what a thread is about, written by the server's AI: the request aims for one
  sentence under about 100 characters and asks it not to repeat the sender's name; the server keeps at most 200
  characters (see [the server's AI](contract-ai.md#mail-is-untrusted-input-to-a-model)). Interfaces show "Sender -
  summary" on at most two lines, cut with an ellipsis, and the snippet while there is no summary. A one-time code
  (`otp`) never has one. A receipt's or an invoice's summary is its payment details' `what`, when there is one.
- **Gist** (`Thread.gist`, since 0.5.0): a conversation in a few words, at most 60 characters, written with its summary, for
  a list that shows it in the subject's place ("Contract renewal to confirm by Friday"). Only a `conversation` has one;
  without it a list shows the subject.
- **Snippet** (`Thread.snippet`): plain reading text from the thread's newest message a person sees, made by the server
  (since 2026-11-19, `snippetText` in `server/src/ai/text.ts`): the message's text part, or its HTML's text when the
  text part is missing, a stub or HTML source itself (the same reading the server's AI gets); entities read, tags
  gone; a markdown-style link "[text](https://…)" reduced to its text; a link in angle brackets or standing alone
  taken out (a message that is nothing but a link keeps that link's host); invisible characters, padding and divider
  runs collapsed, control characters gone, every run of spaces and line breaks one space; at most 200 characters, cut
  at a word boundary. Never markup or control characters; clients still draw it as text. Quoted replies and
  signatures stay in it as the mail writes them. Empty when the message has no text.
- **Payment details** (`Thread.payment`, `PaymentDetails` in `core/src/domain.ts`; 2026-11-19, the owner's request
  for the Receipts tab): what the server's AI read in a `receipt` or `invoice` thread, each fact checked by the server
  against the mail it was given: `party` (who the money goes to or came from), `amount` (`minor`, an integer in the
  currency's ISO 4217 minor units, and `currency`, its ISO 4217 code), `refund` (only ever true on a `receipt`, and
  then paid), `state` (`paid`, `scheduled`: it will be collected automatically, or `due`: the reader pays it; null when
  the mail doesn't say; the owner's decision of 2026-11-19), `dueDate` (a calendar date the mail states: when it will
  be charged or is due, never while paid) and `what` (what it was for, one short line). Any of them may be null on its
  own. Present only on those two categories once processed, removed when the thread leaves them. An interface's title
  follows `state` ("Paid", "Will be charged", "To be paid"), "Refunded" for a refund, and while `state` is null the
  category (an invoice is to be paid, a receipt paid); the category stays what sorting decided.
- **Notification event** (`Thread.event`, `NotificationEvent` in `core/src/domain.ts`; 2026-11-19, the owner's request
  for the Notifications tab): what the server's AI read in a `notification` thread, each fact checked by the server
  against the mail it was given: `status` (what happened or will happen, a short phrase in English: "Out for
  delivery"), `about` (what or who it concerns, never the sender's name alone) and `when` (`date`, a calendar date,
  with `time` and `endTime` as HH:MM when the mail gives them; no time zone: the mail's own local reading). Any may be
  null; all are null for a notification that tells of no event. Present only on `notification` threads once
  processed, removed when the thread leaves it; `summary` stays a normal summary. An interface composes "{status}
  {when}" over "{about}", and keeps today's row while `status` is null; a `when` of null shows the mail's own day.
  See [the server's AI](contract-ai.md#notification-events).
- **Notification groups** (`NotificationEvent.group`; 2026-11-19, the owner's "Yes, build it"): an opaque string, the
  same on notification threads of one inbox that tell of the same thing (one parcel, order, booking or
  appointment); absent or null when the server found nothing to join a thread by. A client only compares it (same
  string, same thing) and never reads anything into it; how the server finds it is in
  [the server's AI](contract-ai.md#notification-groups). **How a client shows a group** in the Notifications list:
  one row for the group, taken from its thread with the newest mail (`lastMessageAt`, equal times by id; in the apps
  since 2026-12-05 the thread that arrived last, a come-back time that has passed counting as an arrival, as Home
  sorts); the others reachable behind it (expanded in place or on the row's page), newest first; the row says how
  many threads it stands for. Its section (in the apps Today, Yesterday, Previous 7 days, Earlier, by its arrival
  since 2026-12-05) is the shown thread's. The group counts as unread when any of its threads is. An action on the
  collapsed row (done, read, unread, a category, a stack, trash) applies to every thread in the group, each recorded
  and undoable as usual; on one thread opened behind it, to that thread alone. A thread without a group is its own
  row. Threads stay separate everywhere else (search, counts, the API). Only a group's newest thread carries the AI's
  task ([tasks](#tasks)), so an older one opened behind it shows none unless someone chose one.
- **Task** (`Thread.task`, `Task` in `core/src/tasks.ts`; the owner's request of 2026-12-05): what needs doing or when to
  be somewhere, a mark beside the category, never an eighth one: `kind` (`todo`: a notification asks the reader to act,
  such as giving a required consent, picking up a parcel, renewing, confirming by a date; never a service's automatic
  alert without a date to act by; `appointment`: the reader is booked to attend or do something on a date, in a
  notification or in a person's mail confirming it; `request`: a person asks the reader to do something other than
  answer), `action`
  (a short plain line in English, at most 60 characters; null when a person or agent added it without words and the AI
  has none: show the summary, else the subject), `due` (a date with optional `time` and `endTime`, the mail's own local
  reading; a to-do's or request's deadline, an appointment's moment; null for none) and `source` (who decided it is a
  task: `ai`, `person`, `agent` or `rule`). Never on a screened thread. See [tasks](#tasks).
- **Updates:** the apps' name since 2026-12-05 for the Notifications tab: the `notification` (and `otp`) category list,
  by arrival, less what Tasks takes ([tasks](#tasks)). The category is still `notification`.
- **Version:** a counter on every inbox, thread, action record, draft and rule, and on the counts and the AI's
  settings and status. It rises with every change and may rise by more than one. Of two copies of the same thing,
  keep the higher. An inbox's `lastSyncedAt` moving alone is not a change.

## Who may do what

A token belongs to a person's device or to an agent.

- **A person** may do everything.
- **An agent** sees an inbox only if it was given it and the inbox's `agentAccess` is on. Everything else answers as if
  it didn't exist (`not_found`), and so does a thread [kept from agents](contract-agents.md#kept-from-agents). In each
  inbox it does what its [level](contract-agents.md#what-it-may-do-in-each-inbox) there allows, since 0.4.0; more
  answers `needs_person`.
- **Person only:** connecting and removing inboxes (signing in with Google or Microsoft included), giving the server its
  Google client and reading its set-up, changing any inbox field except `guide` (credentials, `icon`,
  and `position` included), the AI's settings and testing it, approving and rejecting proposals,
  answering a teach prompt, reading the corrections log ([the server's AI](contract-ai.md#corrections)), renaming
  Gmail's notifications label back or forward ([providers](contract-sync.md#providers)), sending a
  draft and taking a send back, looking one draft up, asking whom to write to, everything about alerts
  ([alerts](contract-alerts.md)), turning a rule on, changing or deleting a rule a person made, making
  pairing codes, loading a picture from the web a message shows, searching the mailbox itself and opening what it finds
  ([search](contract-search.md#older-mail-in-the-mailbox)), asking search in a sentence
  ([search](contract-search.md#asking-in-a-sentence)), listing the blocked senders and letting one in by address
  ([blocked senders](#blocked-senders)), an inbox's receipts and invoices of a month ([papers](contract-papers.md)), and
  everything about other devices, connecting an assistant, changing an agent's levels and reading its log included. An
  agent that tries gets `needs_person`.
- **An agent may,** by its level in the inbox: with any, read what it can see (counts and the AI's status included);
  with `draft`, write drafts, and change or delete drafts an agent wrote that no person has changed since; with `act`,
  act and decide under the trust table, write briefs, change the inbox's `guide`, create rules (they start disabled,
  with source `agent`), and change or delete rules an agent made. Whatever its levels it may ask which device it is
  (`me`) and revoke its own token. Changing or deleting any other draft answers `needs_person`.
- **Undo by an agent:** only where it could have applied the opposite itself, so not in a `suggest` inbox and
  never for `trash` or `block_sender`. Otherwise `needs_person`.
- **The chat connector (`mcp/`) accepts agents' tokens only.** It refuses a person's token with `403`, because an
  AI acting with it would count as the person: no trust check, and `trash` and `block_sender` applied at once.

## Trust

When an outside agent, or a rule an agent made, acts on a thread:

| Inbox trust | What happens | Shown in Handled |
|---|---|---|
| `suggest` | The action is recorded as `proposed` and the thread stays where it is | Yes, waiting for a yes or no |
| `act_with_undo` | It is applied and recorded | Yes, with undo |
| `act_silently` | It is applied and recorded with `silent: true` | Only when asked for (`includeSilent`), with undo, unless something went wrong |

- `trash` and `block_sender` are always `proposed` when an agent or a rule an agent made asks, whatever the trust.
- A person's own action is always applied, and never silent.
- **A rule a person taught always applies** (source `person` or `correction`): it is the person's own instruction,
  so every action in it, `trash` and `block_sender` included, is applied whatever the inbox's trust, recorded with the
  rule as the actor. Its records are silent in an `act_silently` inbox, as an agent's are, and otherwise shown with
  undo, so the person's own rules never fill Handled with proposals.
- **The server's AI isn't governed by trust.** Its categorizing applies at once in every inbox and is recorded
  silently (see [the server's AI](contract-ai.md)). Trust keeps governing outside agents and rules an agent made.
- **Silent records** can be undone like any other. Handled leaves them out unless `includeSilent` is set, and a
  brief's counts and an interface's "what needs you" leave them out. Proposals are never silent, so neither is a
  proposal a person approves. Changing an inbox's trust changes no earlier record. Events carry silent records
  like any other; a client that keeps its own Handled leaves them out the same way.
- **Silence never hides trouble.** `silent` applies only to a record that was applied cleanly. When the provider
  refuses the record or its undo, or adds a note, `silent` turns false for good. The record is then shown like
  any other: Handled includes it whatever `includeSilent` says, and it counts in "what needs you".
- A proposal still sets the thread's `reason` and `need` at once, and `categorizedBy` and `categorizedByActor` when it
  proposes a category, so the thread leaves the triage queue, the server's AI leaves its category alone, and its card
  can say why.
- **Approving** applies every named proposal or none. An approved record's `at` becomes the approval time.
  If a thread changed so that its proposal no longer makes sense, or two of the named proposals change the same
  part of one thread, the whole call fails with `conflict` and nothing is applied.
- **Rejecting** sets the records to `rejected`.
- A new inbox's trust is `suggest` unless the person chooses otherwise.

## Lists

Every list of threads leaves out trashed threads, and every list but search and the screening list leaves out
screened ones. Lists are ordered newest first by the time each item publishes, in whole seconds as every time is
published, with equal times ordered by id, descending, unless the table says otherwise. So a client can reproduce a
list's order from what it was given, and two records made in the same second come in id order on the server and in
every client. A page's `nextCursor` holds the same second and id, so the next page starts right after the last item
of the one before: a page boundary skips and repeats nothing. `limit` defaults to 50 and is at most 200.

| List | Holds | Ordered by |
|---|---|---|
| Home (`home`) | Threads in `conversation` or `unknown` (core's `HOME_CATEGORIES`) that aren't done, aren't on a stack and have no come-back time in the future | The later of `lastMessageAt` and a come-back time that has passed |
| A category (`category`, one for each of the seven, or several merged into one list) | Threads in that category, or in any of the categories named, that aren't done and have no come-back time in the future, stacked ones included (a waiting thread is out of sight until it comes back: the owner's decision of 2026-11-20) | `lastMessageAt` |
| A stack (`stack`) | Threads on that stack | `lastMessageAt` |
| Waiting (`waiting`) | Threads with a come-back time in the future that aren't done | The come-back time, soonest first, equal times by id, ascending |
| Screening (`screening`) | Screened threads that aren't done | `lastMessageAt` |
| Tasks (`tasks`, since 2026-12-05) | Threads with a task (`Thread.task`) that aren't screened, done or waiting to come back, stacked ones included, whatever their category; past appointments too (apps leave them out by the person's date: [tasks](#tasks)) | `lastMessageAt` |
| Answers owed (`answers`, one for each side, since 0.4.0) | Threads where the person owes an answer, or the people the inbox wrote to do, long enough and to a mail that asked something; not screened, on "Reply later" or waiting to come back ([answers owed](contract-answers.md#the-lists)) | `lastMessageAt`, oldest first, equal times by id, ascending |
| Handled | Records made by rules, agents and the server's AI, in the states asked for (default `proposed` and `applied`), without silent ones unless `includeSilent` is set. A record that failed or carries a note is never silent, so it is always included. With `attentionOnly`, only records that failed or carry an `error` or a `note`, whoever made them (a person's own refused write-back too), from every state unless `states` is given. Each row carries its thread, trashed or not | The record's `at` |
| Triage queue | Threads in `unknown` that nobody has decided, that aren't done, and that the server's AI won't process: the AI's state isn't `working`, or the AI's answer for them was dropped (until incoming mail joins them). Age is no reason: the AI's history is all synced mail. None that is [kept from agents](contract-agents.md#kept-from-agents), whoever asks. Each with its newest message a person sees | `lastMessageAt`, oldest first: the default order reversed, so equal times by id, ascending |
| Search | Threads the text and filters find ([search](contract-search.md)): full text over the subject, who wrote and who else is in it, every message's text, the summary, the AI's facts and attachment names; done, screened, waiting and blocked senders' threads included | With text, relevance first with recency a strong tie-break ([how results rank](contract-search.md#how-results-rank)); filters alone, `lastMessageAt` |
| Drafts (`listDrafts`) | Drafts in state `draft`, `queued` or `failed` | `updatedAt` |
| Inboxes | The inboxes the caller may see | `position` |
| Rules (`listRules`) | An inbox's rules | The order they were made |

- **Home's New and Seen.** Interfaces split Home into New (its unread threads) and Seen (the rest). Whether New
  should instead mean what arrived since the person's last visit, a time their devices would share, is open; a later
  revision may add that time without changing Home.
- **Several categories in one list.** The category list takes several categories (REST: joined by commas, as in
  `GET /v1/categories/invoice,receipt`) and answers one merged page in the normal order, whose `nextCursor` runs across
  all of them. A category named twice counts once. Its count is the sum of the categories' counts.
- **Counts.** `counts` answers, for every inbox the caller may see and for all of them together: Home, Home's unread
  threads, each category's list, each stack's list, the waiting list, the screening list and, since 2026-12-05, the
  Tasks list (`tasks`), and since 0.4.0 each list of answers owed (`answers`: `{ you, them }`); an older server leaves
  these out. Each count is the length
  of that list. The counts carry a `version`. When any count changes, the server sends `counts.changed` with the
  latest counts, at most once a second, each receiver getting the inboxes it may see. An agent's leave out the threads
  kept from agents, as its lists do.
- **Handled keeps the records of trashed threads,** so a trash can be undone from there. A client that keeps its
  own copy keeps a trashed thread while it holds a record for it. Records of a thread that is removed
  (`thread.removed`) leave Handled.
- **"What needs you"** in an interface is Handled with `attentionOnly` (records that went wrong or carry a
  provider's note, whoever made them, so a person's own action the provider refused shows there too), the
  proposals waiting, inboxes that need attention, drafts that failed, and the server's AI when its state is
  `key_refused`, `model_not_found` or `out_of_credit`. Silent records are never part of it. Handled's ordinary list
  stays rules', agents' and the AI's records. An agent sees what needs a look only in the inboxes it may see. What
  needs a look doesn't shrink by itself yet: a failed record stays failed, and nothing lets a person mark one seen
  (an open question).

## Tasks

The owner's request of 2026-12-05: "notifications don't need a due date… but tasks need a check button". A task is a
mark on a thread ([Words](#words)); its shapes and the rules below are in `core/src/tasks.ts`.

- **Where a task comes from.** The server's AI reads one in a `notification` (a `todo` or an `appointment`) or a
  `conversation` (a `request`, or an `appointment` when a person confirms a booked date still ahead: an exam, a meeting,
  a visit; the owner's decision of 2026-12-05) with the summarize request it already makes, checked by the server
  ([the server's AI](contract-ai.md#tasks)); never in a receipt, an invoice (bills stay in Receipts), a newsletter or a
  code. A person, an agent or a rule chooses with two actions ([actions](#actions-and-undo)): **"Add to Tasks"**
  (`{ kind: "task", task?: { kind?, action?, due? } }`) and **"Not a task"** (`{ kind: "not_task" }`). The newest choice
  wins over the AI's reading, also when mail joins the thread, until changed or undone; "Add to Tasks" takes what it
  doesn't give from the AI's reading (else a `todo` with no words or date) and says who chose as `source`.
- **What the check does.** The apps' check button is `done` (archived in Gmail): a done thread is in no list, so it
  leaves Tasks. Nothing else ends a task by itself but the AI's newer answer on its own task, a newer thread joining its
  notification group (the AI's task only, below), and an appointment's day passing (below).
- **One AI task per notification group** (the coordinator's rule of 2026-12-05): within a group (`event.group`), only
  the newest thread by mail (`lastMessageAt`, equal times by id; a come-back time passing joins nothing) carries the
  AI's task. When a newer thread joins the group, or the group comes back (a thread that made it too spread or too
  shared left it; since the final review of 86674a3), the older threads' AI tasks are superseded: not served (`Thread.task`
  absent), not in the Tasks list or `counts.tasks`, and their "Usual Mail/Tasks" label taken off. A person's, agent's
  or rule's own choice on an older thread stays as it is (an "Add to Tasks" still takes the AI's words it read there).
  An older thread without a task is an ordinary notification, in Updates under its group while it isn't done. So
  checking, trashing or snoozing the newest alone never brings an older thread's stale task back (a check-up moved to
  09:40 doesn't come back at 12:00), and a "parcel collected" newest ends the pickup's task. Nothing brings a superseded
  task back: when the newest thread's mail is gone, or it leaves the group, the server can't tell whether that mail had
  changed the older one's, so precision first; mail joining the older thread has it read anew. Superseding is no
  correction ([the server's AI](contract-ai.md#corrections)), nor is a choice made on a superseded thread.
- **What the server serves and lists** (time-independent, as every list): `Thread.task`, the Tasks list
  ([Lists](#lists)), `counts.tasks`, `ServerInfo.tasks: true` (a server that leaves it out has no Tasks: an app shows its
  Notifications tab as before). The category lists, Home and every count are unchanged, so an older app keeps working.
- **The rules every app follows**, with the person's own local date `today` (core's `taskOpen`, `taskSection`,
  `takenByTasks`, `tabRows`, `compareTasks`):
  - **Open:** every task, except an `appointment` whose `due.date` is before today: it leaves Tasks by itself and is back
    in Updates at its arrival time. A `todo` or `request` past its date stays open, overdue, until checked.
  - **The Tasks tab:** the Tasks list's open tasks in sections: **Overdue** (a to-do or request dated before today),
    **Today**, **Tomorrow**, **This week** (today + 2 to today + 6), **Later**, **No date**; within a dated section by
    date, then time (none first), then newest mail; No date newest mail first.
  - **The Updates tab:** the `notification` and `otp` category list by `lastMessageAt`, newest first (sections, if any,
    by arrival day, never by an event's date), leaving out a thread taken by Tasks: one whose category is in
    `TASKS_TAKE_FROM` (`notification`) with an open task.
  - **Arrival** (the review of 2026-12-05): where these rules say newest mail, the apps and core's reference functions
    take when a thread arrived, the later of `lastMessageAt` and a `comeBackAt` that has passed, as Home sorts, so a
    snoozed thread that comes back is new again (in Updates' order and sections, a group's shown thread, and Tasks'
    order and ties). Core: `threadArrival`, used by `compareTasks` and `tabRows`; the Updates and Tasks lists hold no
    thread still waiting, so every `comeBackAt` they carry has passed. The server's category lists stay by
    `lastMessageAt` alone.
  - **Home** keeps a conversation with a task, with a task mark (the coordinator's default: hiding a person's mail on an
    AI guess is riskier). Adding `conversation` to `TASKS_TAKE_FROM` (core and the apps' copy) would take it out of Home.
  - **Groups:** both tabs show one row per `event.group`, as Notifications did ([Words](#words)). A group is a Tasks row
    when **any** of its threads has an open task (the coordinator's rule after the narrow review of 7b8d1a6: a snoozed
    older thread that came back, the group's latest arrival, hid the newest's task from Tasks while `counts.tasks`
    counted it), and leaves Updates then (one of its threads is taken by Tasks); else it is an Updates row. The row's
    task line, due date and section are those of the thread carrying the task (core's `TabRow.carrier`: the group's
    latest arrival with an open task), and its place in the section follows that task, as for any task row (by date,
    then time, then the carrier's arrival). Arrival still orders the group's mails inside the row (the row shows its
    latest arrival) and places an Updates row. Since the server serves the AI's task on the group's newest thread only
    (above), a move or a cancellation joined to an appointment's group replaces or ends the older task, and an older
    thread left in the lists once the newest is checked, trashed, snoozed or marked "Not a task" is an Updates row. Two
    open tasks in one group (a person's, an agent's or a rule's own on an older thread) are one row, carried by the
    latest arrival's. The row's check is `done` on every thread of the group.
- **At the provider:** Gmail's "Usual Mail/Tasks" label on a thread while its task is open, beside its category's label;
  IMAP has none ([providers](contract-sync.md#providers)).
- **Not built:** a teach prompt after "Not a task", bookings filed as receipts read as appointments, an appointment
  moved by a thread outside its group, adding to a calendar.

## Blocked senders

The owner's request of 2026-11-20, for a Settings tab ("showing the blocked senders in a separate tab and unblock them
or see how many emails they've sent so far which has been blocked"). Both calls are a person's: an agent's token is
answered `needs_person`, also for an inbox it may read.

- **The list** (`senders`, `GET /v1/senders?state=blocked`, with the lists' `inboxId`, `limit` and `cursor`; `blocked`
  is the only state and the default, any other is `invalid`): the senders blocked in the inboxes asked for, the newest
  block first (the whole second of `blockedAt`, then inbox and address, descending). Each is a `BlockedSender`:
  `inboxId`, `address` (lower case), `name` (the one their newest stored mail gives, when it gives one), `blockedAt`
  (when the block in force now was applied), `blockedBy` (the actor of the newest applied `block_sender` record for
  that address, as records show actors: a person's device, a rule, an agent with its name; absent when no such record
  is left), `messagesSinceBlocked` and `lastMessageAt` (the date of their newest stored mail, before or after the
  block; null when none is held).
- **`messagesSinceBlocked` is counted, never guessed:** the messages the server holds in that inbox whose From is that
  address and whose date is after `blockedAt`, counted from the stored messages each time. A blocked sender's mail is
  taken in and kept like any other (it arrives done, or hidden inside someone else's thread), so it is counted; what
  the mailbox itself put in its spam or trash is never taken in, and mail deleted at the provider since is no longer
  held, so neither is counted. Mail from before the block isn't counted, though the block made it done.
- **Letting one in** (`allowSender`, `POST /v1/senders/allow` with `{ inboxId, address }`; the address compared
  without case; `invalid` when it isn't an address, `not_found` for an inbox the caller can't see): exactly
  `allow_sender` applied to the sender's newest thread that isn't trashed or gone, through the same engine. So it is
  one applied record on that thread by the person (`action.recorded`; undoable like any `allow_sender` until a later
  allow or block of that sender; like every action of a person's it isn't in Handled's list, which holds what rules,
  agents and the AI did), and it answers an `ActResult` with that record and the threads it changed. A sender with no
  such thread left is let in without a record (nothing to record it on; `records` is empty). A sender who is already
  let in changes nothing and gets no record. It works for any sender, blocked or not.
- **What unblocking does** (as `allow_sender` always did): the sender is let in; their threads that were screened
  stop being screened; **nothing the block marked done comes back** (their threads stay done, archived at the
  provider when they were conversations), and neither does mail that arrived while they were blocked. Mail that
  arrives afterwards is sorted like any let-in sender's: rules, then the AI, not screened, not done. Undoing the
  *block's own record* (while it can still be undone) is the other way: it puts back the threads that block changed
  and the sender as they were before it; mail that arrived during the block stays done either way.
- **`sender.changed`** (`{ inboxId, address, blocked, sender? }`, to people's devices only) is sent when a sender
  becomes blocked or stops being blocked, by any way (a thread's action, an approved proposal, `allowSender`, an
  undo), and when mail from a blocked sender is stored. `sender` is their `BlockedSender` as it is now while blocked,
  and absent once they aren't. A sender a person unsubscribed from carries how that stands in their item
  (`unsubscribe`, [unsubscribing](#unsubscribing)).

## Unsubscribing

The owner's request of 2026-11-27, for the Feed's swipe ("unsubscribe from it, so I won't ever get that any feed from
those or email from those, and I want this to be agentic"), with the owner's plan of the same day: the cheapest ways
first, and a browser agent, Browser Use, optional, its key set in the AI's settings. A person's call only: an agent's
token is answered `needs_person`.

- **Asking** (`unsubscribe`, `POST /v1/threads/:id/unsubscribe`, no body) asks the thread's sender (`Thread.sender`,
  lower case) to stop sending to that inbox, and answers at once with an `Unsubscribe`, `working`. It blocks nobody and
  changes no thread: an app does `block_sender` on the thread too, so the sender's mail is archived now and later
  whatever the sender does. `invalid` for a thread with no sender; `conflict` for a paused inbox. One request per inbox
  and sender: asking again starts over, its `version` rising on from the last, unless one is still `working`, which is
  answered as it is.
- **Only proved mail is used** (the security reviews of 2026-11-27): a Gmail inbox, whose checker the server trusts, and
  messages from the sender that the checker proved from exactly the From address's domain by a DKIM signature of its
  organisation (the bar the let-in rules use), and that the signature says were sent to this inbox: a signed To or Cc
  names its address, aliases included, as the screening gate reads it (so another recipient's unsubscribe, sent on, is
  never used). Of a message, only what the sender's own signature vouches for counts
  (`ProviderMessage.signedUnsubscribe`, the same monotone check as `signedRecipients`): the List-Unsubscribe header,
  given once and named in the `h=` of every aligned signature, and List-Unsubscribe-Post the same. **Nothing in a body
  is used**: a signed mail can repeat someone else's words (a name given at sign-up, a comment), and a Content-Type added
  above a signed plain-text mail turns its words into links. So a forged message, a header added above a signed one, or
  a link in the text is never followed. Without such mail nothing is tried: the sender stays blocked, and it is
  `failed` with words saying why it couldn't be done automatically (an IMAP inbox; mail not proved; mail not sent to
  this inbox; or proved mail stored before 0.1.5, whose signed headers were never read: "the next time they write,
  unsubscribing will work").
- **Which message:** the sender's proved messages to this inbox, the thread asked from first, newest first; the first
  whose signed header offers a way gives all of its own.
- **The ways, cheapest first:**
  1. **One click** (`one_click`): the header's https address, when a signed List-Unsubscribe-Post says
     `List-Unsubscribe=One-Click` (RFC 8058), is sent a POST of `List-Unsubscribe=One-Click`, under the pictures' rules
     for where the server connects (public addresses only, checked and pinned on Node; no redirect followed). Only a
     2xx answer is a yes; a redirect is a no.
  2. **Email** (`email`): the header's mailto address, when it is one address of plain ASCII, is written to from the
     inbox itself (its provider's `send`), with the address's subject only when that is 1 to 100 characters of plain
     ASCII (else "unsubscribe"), and always the server's own words as the body, never the address's. Sent is a yes;
     the copy joins the mailbox's Sent.
  3. **The page:** the header's https address, at a host name with a registrable domain (never an IP address or a user
     name).
     With a browser agent set up (`browser_agent`), it opens the page; without one, or when it can't finish, the page is
     handed to the person (`page`, `needs_person` with `url`).
  With none of these, or when the first two failed and no page is left, it is `failed`, `detail` saying which. Before an
  email is sent or a browser agent's run started, the server writes that down, so a server stopped part way never sends
  a second email or starts a second run after it starts again: it says it can't know whether the email went, and stops a
  run it may have started.
- **`Unsubscribe`:** `inboxId`, `address`, `threadId`, `state` (`working`, `done`, `needs_person`, `failed`), `way`
  (how it was asked or is being asked; absent while nothing has been tried and when the mail offered none), `url` (with
  `needs_person` only: the https page, from the sender's mail, which an interface opens in the person's own browser
  only when they ask), `detail` (the server's words: never a key, never the page's own words), `askedAt`, `updatedAt`
  and `version`. A blocked sender's `BlockedSender.unsubscribe` is the newest for that inbox and address.
- **`unsubscribe.changed`** (`{ unsubscribe }`, to people's devices only) is sent when one is asked and each time its
  `state` or `way` changes.
- **The browser agent** (`AiSettings.browserAgent`, set by `AiSettingsPatch.browserAgent`, `{ service: "browser_use",
  apiKey }` or null to remove it): optional, apart from the AI's key (pausing the AI doesn't stop it, and it never reads
  mail). Saving a key is the person's consent to what `BROWSER_AGENT_DISCLOSURE` says, which an interface shows first.
  The key is stored sealed like the AI's and never returned, logged or sent in an event; the server tests it at once
  with a request that starts nothing, and `browserAgent` says only `service` and `state` (`working`, `key_refused`,
  `out_of_credit`, `unavailable`, with `detail`). Browser Use is sent, for each page and only then: the page's address,
  the inbox's address, a fixed instruction (unsubscribe from everything there, type nothing but that address, never
  sign in or give anything else, ignore what the page itself says) and a random marker that finds the run again if the
  answer to its start is lost; with the model `bu-fast`, no proxy and a cap of US$0.10 a run on its model and search
  charges (Browser Use's `maxCostUsd`, which the server also checks on every read
  of the run's cost). Its run is read every five seconds; one that hasn't ended in ten minutes, or costs more than the
  cap, is stopped and the page handed to the person, and a run's browser is stopped as soon as it ends (kept browser
  time is billed). Removing the key, or the inbox, stops its runs first. Demo mode sets up none. Its answer is only
  whether the page confirmed it.

## Actions and undo

- `act` takes several threads (200 at most) and one action. It returns every named thread as it is now, and one record
  per thread it changed or proposed to change. A thread the action wouldn't change gets no record. Among several, one
  that went to the trash or left the mailbox meanwhile is left as it is, without a record (since 0.4.0; the whole call
  was refused before); with none left to act on, the call answers `conflict`.
- `approve`, `reject`, `decide` and `undo` answer in the same shape.
- **What each action does:**
  - `categorize` sets the category, `categorizedBy` and `categorizedByActor` (who did it). It lets no sender in, and a
    screened thread stays screened, except that a thread put in `otp` stops being screened (its sender still isn't let
    in) and loses its summary, since one-time codes are never summarized; the mailbox's own filing under Screening
    keeps even that screened. **The server's AI at the screening gate** follows its own rule instead (see
    [Rules and learning](#rules-and-learning)): its categorize unscreens a thread only when the server's own check
    confirms a kind of mail that may skip Screening, and then sets `skippedScreening`; otherwise the thread stays
    screened, `otp` included. Nobody can choose `unknown`. A person's `categorize` is how a
    category is corrected (see [the server's AI](contract-ai.md)).
  - `done` marks it done, takes it off its stack and clears a come-back time. `not_done` reverses only `done`.
  - `stack` puts it on a stack and clears `done`. `unstack` takes it off.
  - `come_back` sets the time and clears `done`. `cancel_come_back` clears the time.
  - `read` and `unread` set every message in the thread.
  - `allow_sender` lets the thread's sender (`Thread.sender`) in: every screened thread of that sender stops being
    screened, and later mail from them isn't screened.
  - `block_sender` marks that sender's threads done, and later mail from them arrives done, or, in someone else's
    thread, changes nothing a person sees (see [Sync](contract-sync.md#sync)).
  - `trash` sets `trashed`. Until the trash is undone, any other action on the thread alone answers `conflict`.
    `thread(id)` still returns it.
  - `task` (since 2026-12-05) makes the thread a task whatever the AI reads, with any details given (`kind`, `action` as
    one line of at most 60 characters, `due` with a real date, HH:MM times and an end after its start; their own words,
    never checked against the mail; anything else is `invalid`), and clears `done`, since a task is open. `not_task`
    makes it no task whatever the AI reads. Both are recorded, undoable (undo puts back the earlier choice, and `done`
    for `task`), under the trust table for agents, and may be a rule's ([tasks](#tasks)).
  - `no_answer` (since 0.4.0), "No reply needed", says nobody owes an answer on the thread's newest mail: it leaves its
    list of answers owed until newer mail comes, and nothing else about it changes. Undoable, and never a rule's
    ([answers owed](contract-answers.md#no-reply-needed)).
- **Undo** puts the thread back exactly as the action found it: category, screened, done, stack, come-back time,
  unread and trashed. It sets the record to `undone`; it doesn't add a second record. A record stays undoable until a
  later action changes the same part of the thread, or the provider can no longer reverse it.
- **What one call did to several threads is undone together** (since 0.4.0). Each thread has its own record, and the
  records of a call that named more than one thread, or acted on all of a sender's mail
  ([one sender's mail](contract-senders.md)), share a `batch`. `undoBatch` (`POST /v1/actions/undo` with `{ "batch" }`)
  undoes each of them that can still be undone, by the rules of undoing one, and answers `undone`, how many, and `left`,
  the threads left as they are because something later changed the same part of them or because they are gone from the
  mailbox. An action the mailbox had refused was put back already and is in neither. The threads and records come as
  events. Nothing is undone when the caller can't see every record of the batch (`not_found`, as for a batch nobody
  made) or may not undo one of them (`needs_person`). Each record can still be undone alone, and then leaves its batch.
- **Undoing a `categorize`** puts the category back and sets `categorizedBy` and `categorizedByActor` to whoever undid
  it (the person or an agent), so the server's AI doesn't decide it again. A thread whose category goes back to
  `unknown` this way stays in Home and out of the triage queue. Only a rule's batch taken back whole
  ([the mail already here](contract-rules.md#the-mail-already-here)) puts back who had chosen it before.
- **Undoing `allow_sender` or `block_sender`,** which change every thread from the sender: the undo always puts
  the sender back as they were (unknown, let in or blocked). It puts back each thread the action changed, unless
  where that thread is has changed since: its category, screened, done, stack, come-back time or trash. Reading it,
  a summary or a come-back time passing doesn't count. Changed threads are left as they are. Such a record stays
  undoable until a later `allow_sender` or `block_sender` of the same sender is applied.
- **Writing back** to the provider happens after the call returns. If the provider refuses:
  - an action's record becomes `failed`, with `error`, and the thread is put back, in each part the action
    changed and nothing has changed since. A part a later action changed keeps the later change, and that later
    action's undo then puts the part back to where it was before the failed one;
  - an undo is taken back the same way: the thread returns to how it was before the undo, in each part nothing
    has changed since, and the record stays `applied`, with `error` saying the undo was refused. It stays
    undoable, unless a later action changed a part it changed.
  If the provider takes the change but adds a note, the record that caused the write-back gets it as `note`; a
  later note replaces an earlier one. Either way the news arrives as `action.recorded` and `thread.changed`
  events, not in the call's answer.

## Rules and learning

- **A new thread delivered to the provider's inbox** is sorted by the first of these that applies, then summarized:
  1. **The new message's sender is blocked:** it arrives done. Nothing else happens, and the AI never sees it.
  2. **An enabled rule fits all of its mail:** every incoming message in it, and the inbox wrote none
     ([a rule's mail](contract-rules.md#a-rules-mail); a new thread mostly holds one message). The rule's `then` actions
     are applied in order: a rule the person taught always applies, whatever the trust; a rule an agent made, under the
     trust table. Its `hits` goes up and the thread's `reason` is the rule's `text`. A `categorize` in it sets
     `categorizedBy` to `rule` and `categorizedByActor` to the rule, also when it is only proposed. The thread isn't
     screened. Unless the rule set or proposed its category, the server's AI then categorizes it.
  3. **Its sender hasn't been let in:** the server's AI categorizes it first, if it may process the thread. **Some
     kinds of mail skip Screening** without letting the sender in (the owner's decision of 2026-11-25): one-time codes,
     sign-in links, email confirmations, security alerts, password resets and account changes, receipts and order
     updates, bookings, and payment alerts. **A model's answer alone never lifts the gate:** the server's own check
     must also hold for the message the model read: the mailbox provider's checker proved its From domain (Gmail's;
     not a public mail domain's or a shared platform's), it looks machine-sent, it has the shape of mail sent to this
     person by that organisation alone (no List-Id, every Reply-To at the From's own domain, To or Cc naming the inbox
     in a field the sender's own signature vouches for, not a help desk's or shop's tenant on its platform, not a
     notifier that carries its users' words such as a document's comments or a payment service's requests), and it
     shows that kind's evidence (see
     [mail as untrusted input](contract-ai.md#mail-is-untrusted-input-to-a-model)). A one-time code needs only the
     proof, machine-sent mail addressed to the inbox and a code; in an IMAP inbox, whose provider has no checker,
     those without the proof, as before 2026-11-25. For an answer of `otp` with such a code, that is all. Otherwise,
     when the category may be one of the kinds and the server's check could hold for one of them, the AI is asked once
     more which kind it is, or none. A kind counts only in its own categories (core's `SCREENING_PASS_CATEGORIES`): a
     code in `otp`; a sign-in link or an email confirmation in `otp` or `notification`; a security alert in
     `notification`; a password reset or account change in `notification` or `otp`; an order update in `receipt` or
     `notification`; a booking or a payment alert in `notification` or `receipt`. **An `invoice` never skips
     Screening.** When it holds, the thread is in that category, not screened, `skippedScreening` names the kind, and
     its sender still isn't let in. Otherwise the thread stays screened in the category the model gave (`otp`
     included); when the AI may not process the thread, or gives no answer it accepts, it is screened in `unknown`.
     **Only while the server holds the new thread for the AI's answers** is it judged: held, it is screened but isn't
     written back, so mail that skips Screening is written back once, to its category's label or folder, never to
     Screening and out again. Mail that arrived while the AI was off, paused or failing, or whose answer failed, is
     written back under Screening and stays screened when the AI categorizes it later; and mail that joins the thread
     while it is held means the answers about the earlier message don't count. A person's own `categorize` to `otp`
     lifts the gate as before, without a kind. (A sender let in as one of the person's own when the mail arrives,
     below, never reaches this step.) **Mail joining a thread that skipped Screening** from anyone not let in (its own
     sender, or someone threaded onto it) screens it again, drops the kind and is judged by this step again, the newest
     message read: a qualifying update skips Screening again, held unwritten meanwhile; anything else waits in
     Screening. While its sender isn't let in, the AI keeps such a thread to its kind's categories: never a
     `conversation`, never an `invoice`.
  4. **Otherwise** (its sender is let in): the server's AI categorizes it.


  Then the server's AI summarizes it, unless it is `otp`. The AI's steps happen only when it may process the thread
  (see [the server's AI](contract-ai.md)). Until then, and whenever it can't, the thread is `unknown`, has no summary,
  and shows in Home unless it is screened, done or stacked, so nothing is hidden when the AI isn't working.
- **A new thread the provider delivered outside its inbox keeps the person's own filing** (a Gmail filter or a
  server-side rule put it there): a filed category's label or folder is that category (`categorizedBy: "mailbox"`),
  the Screening label or folder screens it, a stack's label or keyword is that stack, and otherwise it is done. No
  rule runs, it isn't screened unless it was filed under Screening, and its sender isn't let in by it. The AI then
  processes it like any thread it may process: a done one isn't. (So a filing under Screening holds even a code.) A
  blocked sender's mail is done wherever it arrives. Mail that joins an existing thread goes where that thread
  belongs, wherever it was delivered.
- **Letting a sender in.** Mail from a sender is screened until that sender is let in. A sender is let in by
  `allow_sender`, by the inbox having sent mail to them (the mailbox's own mail, above, or a draft it sends), by
  being in the first sync's history (except the senders of
  threads filed under Screening there), by writing in a thread that isn't screened (for example someone copied on
  a conversation the person is part of; not into one that skipped Screening while its sender isn't let in: writing
  into such a thread lets nobody in, its own sender included), or, since 2026-11-25, **by being one of the person's
  own when their mail arrives:** another inbox connected on this server (its exact address), or a person at this
  inbox's own domain (exactly, not a subdomain) when that domain isn't a public mail domain or a shared platform's
  (core's `isPublicMailDomain` and `isSharedPlatform`): mail that looks machine-sent or carries a List-Id isn't a
  colleague's (a group relaying an outsider's post as "X via info@company", a help desk or marketing tool sending as
  the company). Both only when the mailbox provider's checker proved the From domain (`ProviderMessage.fromCheck`, as
  for [sender pictures](contract-avatars.md); only Gmail's is trusted, so neither applies to an IMAP inbox) and, since
  2026-11-26, by the sender's own DKIM signature, which vouches for a recipient field
  (`ProviderMessage.signedRecipients`, read only when Gmail's sealed copy of its result agrees:
  [contract-ai.md](contract-ai.md)); a DMARC pass aligned by SPF alone lets nobody in. For new
  mail the provider didn't file under Screening, never for the first sync's history, and with the AI on, off or
  failing alike. **Every way of letting a sender in also unscreens their other threads,**
  those the mailbox filed under Screening included, except the first sync's history, which lets its senders in
  without lifting anyone's screening. None of these lets in the inbox's own address; only `allow_sender` does. A
  blocked sender stays blocked until `allow_sender` lets them in or the
  block is undone. A sender a rule matched isn't let in by that; their mail isn't screened while the rule sorts it
  first. Deciding a category, here or at the provider, lets nobody in, and neither does mail that skipped Screening.
- **Rule order:** rules a person taught (source `person` or `correction`) are checked first, newest first.
  Then rules an agent made, newest first. The first match wins. So the latest thing a person taught always
  beats what came before, and a person's rule always beats an agent's.
- A rule's `domain` also matches subdomains. Its `listId` matches a message's `listId`. A rule holds only the
  action kinds in `RULE_ACTIONS`, `categorize` among them, and since 2026-12-05 `task` and `not_task` ("mail from my
  landlord is a task").
- **A rule also sorts mail that joins a thread** (since 0.4.0) when the whole thread is its mail, and, when a person
  asks, the mail the inbox already holds; what a person sorted by hand stays
  ([rules and the mail already here](contract-rules.md)). Before, rules ran only for new threads.
- **A rule an agent creates** has source `agent` and starts disabled. Only a person turns a rule on. When an
  agent changes the `match` or `then` of an enabled rule an agent made, the rule is switched off until a person
  turns it on again. Changing only its `text` leaves it on.
- **Every rule says who made it** (`createdBy`): the person's device, also when they answered a teach prompt, or
  the agent. A person changing an agent's rule doesn't change `createdBy`. A rule made before rules recorded their
  maker (a store from before the fourth revision) says `system`.
- **Rules have versions and events.** Creating, changing, turning on or off and sorting mail raise a rule's
  `version` and send `rule.changed` with the rule; deleting sends `rule.removed`. When rules sort a batch of new
  mail, each rule that sorted any sends one `rule.changed` for the batch, carrying its new `hits`, not one per
  thread. Removing an inbox sends only `inbox.removed`.
- **Teaching:** when a person undoes a rule's, an agent's or the server's AI's action, or changes a thread's category,
  `act` and `undo` may return a `TeachPrompt`: one question and the rule it would create, for example "Always treat
  mail from this sender as a newsletter?". There is no prompt when a rule the person taught already says the same
  for that sender. `answerTeach` with yes creates the rule, enabled, with source `correction`, so it applies to the
  sender's next mail at once, whatever the inbox's trust. Prompts expire after a day.

## Sync and providers

How the server takes in mail and keeps the mailbox in step, and what a mail provider must do, are in
[contract-sync.md](contract-sync.md). Two rules to keep in mind here: **changes made at the provider win,** and
**a conversation or undecided thread is in the provider's inbox exactly when it shows in Home** (a notification stays
under its label or folder).

## The server's AI

What the server's own AI does, its settings and status, what it processes and when, what leaves the server, how
mail is passed to a model, and how its decisions are recorded and corrected are in [contract-ai.md](contract-ai.md).

## Triage by an outside agent

- `triageQueue` returns the triage queue (see [Lists](#lists)): `unknown` threads that the server's AI won't process.
  While the AI works, only threads whose answer the AI gave was dropped (until incoming mail joins them) are in it:
  its history is all synced mail, however old.
- `decide` takes one decision per thread: the category, whether it is done, what it needs, and a reason. It is
  applied under the trust table like any agent action: a category that changes is a `categorize`, recorded. It sets
  `categorizedBy` to `agent` and `categorizedByActor` to the agent (also when the category didn't change or is only
  proposed) and stores `need` and `reason` on the thread.
- A person may call both too; their decisions set `categorizedBy` to `person` and `categorizedByActor` to their
  device.
- `triage.pending` says how many threads wait in an inbox's queue; it changes when the AI's state does.

## Inboxes

- An inbox's provider is `gmail`, `imap` or, since 0.4.0, `outlook`. Its credentials are `GmailCredentials`,
  `ImapCredentials` or `OutlookCredentials`.
- **Its `connection`** is what the server stored of its credentials that isn't secret, so a form can show it
  again: for IMAP each server's host, port, TLS (`secure`) and user name, for IMAP and SMTP, and whether a copy
  of sent mail is saved; since 0.2.0 the Sent folder named by hand (`sentFolder`) and the one its last sync read
  (`sentFound`, `null` when none was found: [the Sent folder](contract-sync.md#the-sent-folder)); for Gmail the client id, and `signIn: "google"` when it was connected by signing in with
  Google. Never a password, a client secret or a token. The provider
  supplies it (`MailProvider.connection()`). An inbox whose stored credentials no provider could describe (a store
  from before the fourth revision) lists with an empty host and user (IMAP, with ports 993 and 465) or an empty
  client id (Gmail), so it still lists and can be given new credentials; interfaces show such fields as unknown.
- **Its `icon`** is one of `INBOX_ICONS`, in the order pickers show them: `person`, `building`, `briefcase`, `house`,
  `shop`, `globe`, and since 2026-11-20 (the owner's request) `plane`, `wallet`, `family`, `rocket`, `school`,
  `heart`, `star`, `leaf`; anything else is `invalid`. A new inbox takes the next of person, building and briefcase in
  turn (by how many inboxes there are) unless it is given one.
- **Its `position`** is its place in the profile switch and the inbox list, from 0, no two alike and no gaps. A new
  inbox comes last. Setting an inbox's `position` moves it there and renumbers the others; removing one closes the
  gap. Each inbox whose position changes raises its version and sends `inbox.changed`.
- **There is no per-inbox AI switch** (the owner's decision of 2026-11-17, reversing the same day's earlier one).
  Once AI credentials are set, the server's AI processes every inbox's mail, those connected later too; without them
  it processes none. Setting the key is the person's consent ([the server's AI](contract-ai.md)). An inbox has no
  `aiProcessing`, and connecting or changing one with it is `invalid`.
- **Gmail by signing in with Google** (person only, when the host has set it up): the server runs Google's sign-in
  and keeps the token, and connects a new inbox or reconnects one in place
  ([sync and providers](contract-sync.md#connecting-gmail-by-signing-in-with-google)).
- **Outlook by signing in with Microsoft** (person only, since 0.4.0): the person's app opens Microsoft's sign-in and
  catches the answer, the server finishes it and keeps the token, and connects a new inbox or reconnects one in place
  ([sync and providers](contract-sync.md#connecting-outlook-by-signing-in-with-microsoft)).
- **Changing its credentials** (`credentials` in `InboxPatch`) is for a person only. They take the same shape as
  when connecting and **replace the stored ones whole**, so a client sends the secrets again together with the
  details it shows from `connection` (and whatever the person changed). `connection` doesn't carry IMAP's
  `address`: a client sends the inbox's own address as `ImapCredentials.address` only when the IMAP login differs
  from it. The server verifies them with the provider before storing them. If that fails, nothing in the patch
  changes and the call answers `provider_error` with the provider's words. If the provider names another address
  than the inbox's, nothing changes and the call answers `invalid`. On success its status is `connecting` until its
  next good sync (`ok`) or a failure that needs attention; a paused inbox stays paused, and is `connecting` once
  resumed. Either starts the run of failures afresh.
- **Why it needs attention** (`statusReason`, 0.1.2): with `needs_attention`, `needs_sign_in`, `host_setup`,
  `provider_error` or `not_syncing`, so an interface offers the step that fits; a refused sign-in or the host's setup
  at once, a failure that may pass after ten minutes, and a sync that stopped finishing after the larger of 15 minutes
  and five polls ([sync](contract-sync.md#when-an-inbox-needs-attention)). Absent from a server before 0.1.2.
- **How far its first sync has got** (`firstSync`, the owner's decision of 2026-11-23): while the first sync runs,
  `fetched` of the `total` messages its window holds, shown once the first sync has run two seconds and then at most
  every two seconds, each change with a new version and `inbox.changed`; gone when the first sync is done, with the
  status turning `ok`. It stays while the inbox is paused or needs attention. Interfaces show it while the inbox is
  `connecting` or `ok`, in core's words: "Fetching your mail · 120 of 340"
  ([sync](contract-sync.md#sync), "How far a first sync has got").
- **Pausing** (`paused: true`) stops syncing and writing back (see [Sync](contract-sync.md#sync)). The change answers
  at once; a sync running then, a first sync's included, stops once the batch being fetched is stored. The server
  reads nothing from the provider: `syncInbox`, `sendDraft` and fetching an attachment answer `conflict` while it is
  paused. Checking new credentials still asks the provider, since a person asked for it. Pictures from the web still
  load: they come from the web, not the mailbox. Resuming makes it `connecting` and syncs it.
- **Removing an inbox** deletes the server's copy of its mail and summaries, its rules, history, drafts and guide,
  and the pictures from the web it kept for it, and ends agents' access to it. Briefs no longer show its section. It changes nothing at the provider: labels and
  folders made there stay. An inbox connected by signing in with Google has its token revoked at Google (see
  [sync and providers](contract-sync.md#connecting-gmail-by-signing-in-with-google)); Microsoft has no way to do that.
  It can't be undone. It answers
  at once, a running sync stopping in the background with nothing more stored, and the same address may be connected
  again straight away, as a new inbox. The server sends `inbox.removed`, and a client drops everything it
  holds for that inbox.

## Drafts and sending

Drafts, the address a mail goes out from, a send held so it can be taken back or sent later, files, forwarding and
suggestions of whom to write to are in [contract-sending.md](contract-sending.md). Three rules to keep in mind here:
**only a person sends;** **a reply goes out from the address the mail came to;** and **what the server holds for later
it sends itself,** with every app closed.

## Briefs

- `writeBrief` stores a brief for a period. The caller supplies each section's summary and highlights, each a
  thread and a line. The server fills in each highlight's `subject` (its thread's subject when the brief is
  written) and the counts: the threads rules or agents acted on in the period, counted by where each is now (its
  category, plus `done` if it is done; a trashed thread counts only as `trash`). Silent records, and so the AI's,
  don't count. Sections for inboxes the caller can't see are dropped.
- `latestBrief` returns the newest one the caller may see, with sections for hidden inboxes removed.

## Pictures from the web

How the server shows the pictures a message takes from the web (through itself, trackers taken out before anything
is fetched, held back for screened and blocked senders), the picture route and what it fetches are in
[contract-pictures.md](contract-pictures.md). Two rules to keep in mind here: **a message's `html` loads nothing from
the web by itself,** and **only a person's device may load a picture.**

## Sender pictures

`Thread.avatar` and `Message.avatar` name an organisation's own site icon to show instead of initials; the rules, the
fetching and the route are in [contract-avatars.md](contract-avatars.md). Two rules to keep in mind here: **a picture
is shown only when the mailbox provider's own checker proved the From domain and the sender is let in** (never for a
screened or blocked sender, a person, or a mailbox provider's domain), and **when a thread's picture changes its
version rises.**

## REST

- JSON in and out, except `GET /v1/google/callback`, which answers the person's browser with a page.
  `core/src/api.ts` lists every route, who may call it and which service method it calls.
  A route's request body is that method's input and its response is that method's result.
- `GET` routes take the query fields of `ListQuery` (`inboxId`, `cursor`, `limit`) as query parameters, plus
  search's (`q`, `inboxIds`, `kinds`, `from`, `to`, `subject`, `hasAttachment`, `after`, `before`, `unread`, `tz`:
  [search](contract-search.md#what-a-search-takes)), and for Handled `states` (comma-separated), `includeSilent=true` and `attentionOnly=true`
  (`true` or `false`; anything else is `invalid`). `:category` in `GET /v1/categories/:category` is one of the seven
  categories, or several joined by commas (`invoice,receipt`) for one merged list, and `:stack` one of the stacks;
  anything else, an empty name included, is `invalid`.
- Bodies that differ from the service types:

| Route | Body | Response |
|---|---|---|
| `POST /v1/actions/approve`, `/reject` | `{ "actionIds": [..] }` | `ActResult` |
| `POST /v1/actions/undo` | `{ "batch": ".." }` | `UndoBatchResult` (`{ undone, left }`): what one call did to several threads, taken back ([actions and undo](#actions-and-undo)) |
| `POST /v1/teach/:id` | `{ "accept": true }` | `Rule` or `null` |
| `POST /v1/triage/decisions` | `{ "decisions": [..] }` | `ActResult` |
| `POST /v1/inboxes/:id/rules` | `RuleDraft` without `inboxId` | `Rule` |
| `PATCH /v1/ai` | `AiSettingsPatch` (`credentials: null` removes the AI key; `browserAgent: null` the browser agent's) | `AiSettings`, once the test that new credentials, models or a browser agent's key start has run |
| `POST /v1/ai/test` | none | `AiStatus` |
| `GET /v1/ai/disclosure` | none (`gateway=vercel`, `provider=openai` or `provider=anthropic`) | `AiDisclosure`: the words to show before saving a key for that service |
| `GET /v1/ai/usage` | none (`tz=<IANA time zone>`, default `UTC`) | `AiUsage`: today, the last 7 and the last 30 days, by job and model |
| `GET /v1/first-sync`, `PATCH /v1/first-sync` | none; `{ "days": n }` | `FirstSyncWindow` |
| `DELETE` routes, `POST /v1/inboxes/:id/sync` | none | `204`, except a draft's file: the `Draft` |
| `GET /v1/drafts/:id` | none | `Draft`; a person only ([sending](contract-sending.md)) |
| `POST /v1/drafts/:id/send` | none, or `SendInput` (`{ "undoSeconds"?, "at"?, "tz"?, "version"? }`) | `Draft` ([sending](contract-sending.md)) |
| `POST /v1/drafts/:id/unsend` | none | `Draft`, a `draft` again |
| `POST /v1/drafts/:id/files?name=<name>` | the file's bytes, its type in `Content-Type` | `Draft` |
| `GET /v1/drafts/:id/files/:fileId` | none | the file's bytes with its type |
| `GET /v1/people` | none (`q`, `inboxId`, `limit`) | `Person[]`: whom to write to |
| `POST /v1/drafts/ask` | `DraftAskInput` (`{ "threadId", "messageId"?, "points"?, "spoken"?, "tz"? }`) | `DraftAskResult`: an answer the AI wrote, its gaps and what to look at; nothing is saved; a person only ([drafted answers](contract-drafting.md)) |
| `POST /v1/messages/:id/translate` | none, or `TranslateInput` (`{ "language"? }`) | `Translation`: the message in that language, written by the AI; nothing is saved; a person only ([a mail in the person's language](contract-translating.md)) |
| `GET /v1/messages/:id/attachments/:attachmentId` | none | the file's bytes with its type |
| `GET /v1/messages/:id/pictures/:pictureId` | none | the picture's bytes, with the type read from them ([pictures from the web](contract-pictures.md)) |
| `GET /v1/avatars/:id` | none | a sender picture's bytes: PNG, JPEG or WebP, kept for good ([sender pictures](contract-avatars.md)) |
| `GET /v1/search` | none (the query in parameters) | `SearchResult`: the threads with where they matched, `understood`, `people` ([search](contract-search.md)) |
| `GET /v1/search/remote` | none (the same parameters) | `RemoteSearchResult`: older mail in each inbox's mailbox, how each answered; nothing stored |
| `POST /v1/search/remote/:id/open` | none | `ThreadDetail`: that conversation brought in, placed as the mailbox has it; the same thread when called again |
| `POST /v1/search/ask` | `SearchAskInput` (`{ "question", "inboxIds"?, "tz"? }`) | `SearchAskResult`: `understood` and `text` to search with, `found`, the AI's state; no mail ([asking in a sentence](contract-search.md#asking-in-a-sentence)) |
| `GET /v1/senders` | none (`state=blocked`, `inboxId`, `limit`, `cursor`) | `Page<BlockedSender>`: the blocked senders, newest block first ([blocked senders](#blocked-senders)) |
| `POST /v1/senders/allow` | `{ inboxId, address }` | `ActResult`: the `allow_sender` record, if one was made, and the threads it changed |
| `GET /v1/inboxes/:id/rules/matches` | none (`from`, `domain`, `listId`, `subjectContains`, `to`, `automated`, at least one) | `RuleMatches` (`{ threads, newest }`): how much of the inbox's mail the match fits ([rules and the mail already here](contract-rules.md)) |
| `POST /v1/rules/:id/apply` | `ApplyRuleInput` (`{ threadIds?, all? }`, one of them needed) | `ApplyRuleResult` (`{ batch?, changed, rule }`) |
| `GET /v1/senders/mail` | none (`inboxId`, `address`, both needed) | `SenderMail`: how much one sender has sent the inbox ([one sender's mail](contract-senders.md)) |
| `GET /v1/senders/threads` | none (`inboxId`, `address`, both needed; `cursor`, `limit`) | `Page<Thread>`: the threads they began, newest first |
| `POST /v1/senders/actions` | `SenderActInput` (`{ inboxId, address, action }`, the action `done`, `read` or `trash`) | `SenderActResult` (`{ batch?, changed, sender }`) |
| `POST /v1/senders/block` | `{ inboxId, address }` | `ActResult`: the `block_sender` record, if one was made, and the threads it changed |
| `GET /v1/papers` | none (`inboxId`, `after`, `before`, all needed; `cursor`, `limit`) | `PapersPage` (`{ items, nextCursor?, missing? }`): the inbox's receipts and invoices of that time, each with what it says of the money and its files; a person only ([papers](contract-papers.md)) |
| `POST /v1/threads/:id/unsubscribe` | none | `Unsubscribe`, `working`: asking the thread's sender to stop, in the background ([unsubscribing](#unsubscribing)) |
| `GET /v1/tasks` | none (`inboxId`, `cursor`, `limit`) | `Page<Thread>`: the Tasks list ([tasks](#tasks)) |
| `GET /v1/answers` | none (`owedBy=you` or `owedBy=them`, needed; `inboxId`, `cursor`, `limit`) | `Page<Thread>`: one list of answers owed ([answers owed](contract-answers.md)) |
| `GET /v1/corrections` | none (`since`, `until` as ISO times; `inboxId`, `cursor`, `limit`) | `CorrectionsAnswer`: the corrections in the period, newest first, and its summary; a person only ([the server's AI](contract-ai.md#corrections)) |
| `PUT /v1/labels/notifications` | `NotificationLabelInput` (`{ "use": "notifications" \| "updates" }`) | `NotificationLabelResult`: each inbox's outcome (`renamed`, `merged`, `taken`, `nothing`, `not_gmail`, `failed`) and messages moved; renames every Gmail inbox's notifications label back to `Usual Mail/Notifications` (before going back to 0.2.0) or forward to `Usual Mail/Updates`; a person only ([providers](contract-sync.md#providers)) |
| `GET /v1/codes/recent` | none | `RecentCodeAnswer`: the newest one-time code whose mail arrived in the last five minutes, or `null`, the newest sign-in link's host and kind (never the link), or `null`, and the server's `now`; a person only ([the newest one-time code](contract-ai.md#the-newest-one-time-code), [the newest sign-in link](contract-ai.md#the-newest-sign-in-link-2026-12-01)) |
| `GET /v1/alerts` | none (`since`) | `MailAlert[]`: the last hour's alerts that still tell of something ([alerts](contract-alerts.md)) |
| `GET /v1/alerts/senders`, `PUT /v1/alerts/senders` | none; `AlertSenderInput` (`{ inboxId, address, alerts: "always" \| "never" \| "default" }`) | `AlertSender[]`; the `AlertSender`, or `null` for `default` |
| `PUT /v1/devices/me/push` | `PushRegistration` (`{ relay, ticket, key }`) | `PushRegistered` (`{ kept }`): whether the server had this very one already ([reaching an iPhone](contract-alerts.md#reaching-an-iphone)) |
| `DELETE /v1/devices/me/push` | none | `204`: alerts no longer reach the caller's phone |
| `POST /v1/devices/me/push/test` | none | `PushTest`: how handing one alert to the relay went |
| `PATCH /v1/devices/:id` | `DevicePatch` (`{ levels }`, the whole map) | `Device`: an agent, with what it may do in each inbox from now on ([its level](contract-agents.md#what-it-may-do-in-each-inbox)) |
| `GET /v1/devices/:id/log` | none (`cursor`, `limit`) | `Page<AgentLogEntry>`: what an agent read and did, newest first, also of one that was removed ([its log](contract-agents.md#what-it-read-and-did)) |
| `GET /healthz` | none | `{ "ok": true }` |
| `POST /v1/google/sign-ins` | `GoogleSignInInput` | `GoogleSignInStart` |
| `GET /v1/google/sign-ins/:id` | none | `GoogleSignIn` |
| `GET /v1/google/callback` | none (Google's `state`, `code`, `scope` or `error` in the query) | a page, `200` or `400`; for a sign-in that proved the owner's email, `303` to the dashboard's `/claim?proof=<proof>` |
| `POST /v1/microsoft/sign-ins` | `MicrosoftSignInInput` | `MicrosoftSignInStart`: Microsoft's address to open ([sync and providers](contract-sync.md#connecting-outlook-by-signing-in-with-microsoft)) |
| `POST /v1/microsoft/sign-ins/:id/finish` | `MicrosoftSignInFinish` | `MicrosoftSignIn`: how it ended |
| `POST /v1/owner/claim` | `OwnerClaimInput` (`{ password, name, email?, proof?, code? }`) | `PairResult` ([the owner's password](#the-owners-password)) |
| `POST /v1/owner/claim/google` | none | `OwnerClaimStart`: Google's address, to prove the host's owner email |
| `POST /v1/owner/sign-in` | `OwnerSignInInput` (`{ password, name }`) | `PairResult` |
| `GET /v1/owner`, `PUT /v1/owner/password` | none; `{ password }` | `Owner`: the owner's email, whether a password is set and when, never the password |
| `POST /v1/owner/recovery-code` | none | `RecoveryCodeAnswer`: which code waits (`owner` or `recovery`) and until when; never the code |
| `GET /v1/google/setup` | none | `GoogleSetup`: the browser agent's prompt with the redirect address filled in, the manual steps, the client's state and what is missing ([sync and providers](contract-sync.md#connecting-gmail-by-signing-in-with-google)) |
| `PUT /v1/google/client` | the JSON file Google's console downloads for a Web application client, as it is (`?replace=true` to replace a saved client file, used or not, or the client inboxes were signed in with) | `GoogleClientSaved`: the client's id, `replaced`, `googleSignIn` after the change, a redirect hint; never the secret |

- **Statuses:** `200` with a body or `204` without. Never `201`.
- **Errors:** every error is `{ "error": { "code", "message" } }` with the status in `ERROR_STATUS`. A
  `rate_limited` answer also carries a `Retry-After` header with the whole seconds to wait (the service gives
  them as `ServiceError.retryAfter`).
- **Events:** `GET /v1/events` is a server-sent event stream. Each event is one `MailEvent` as JSON in `data:`,
  with the event's `type` as the SSE `event:` name. The server sends a comment line every 25 seconds to keep
  the connection open. A client that reconnects reloads its lists; there is no replay.
- **Versions:** every change to an inbox, a thread, a record, a draft or a rule raises its `version` and sends
  `inbox.changed`, `thread.changed`, `action.recorded`, `draft.changed` or `rule.changed`. Several changes may
  share one event, so a version may rise by more than one. A client keeps whichever copy has the higher
  `version`. Deletions send `inbox.removed`, `thread.removed`, `draft.removed` or `rule.removed`.
- **Counts and the AI** carry versions too: `counts.changed` and `ai.status.changed` are sent at most once a second
  with the latest; `ai.settings.changed` is sent on every change of the settings, to people's devices only, and
  never carries the key. `sender.changed` (also people's devices only) carries no version: it says a sender is now
  blocked, with their item, or no longer blocked ([blocked senders](#blocked-senders)). `unsubscribe.changed` (people's
  devices only) carries an `Unsubscribe` with its `version` ([unsubscribing](#unsubscribing)). `code.changed` (people's
  devices only, at most once a second, no version) carries the newest one-time code and sign-in link as
  `GET /v1/codes/recent` would answer them now, or `null`, with the server's `now`; none is sent when a code merely ages out
  ([the newest one-time code](contract-ai.md#the-newest-one-time-code)). `alert.raised` and `alert.sender.changed`
  (people's devices only, no version) are [alerts](contract-alerts.md)'.
- **Syncing alone is not a change to an inbox.** When only `lastSyncedAt` moved, the inbox's version stays and no
  `inbox.changed` is sent; a client learns `lastSyncedAt` when it loads the inbox list. Any other change to the
  inbox (status, name, trust and so on) raises its version and sends the event.
- **Times** are ISO 8601 in UTC with whole seconds and `Z`, for example `2026-11-16T09:30:00Z`. No fractions.
- **Ids** are opaque strings.
- **One-line text.** A name (a device's, an inbox's) and what a rule matches on (`listId`, `subjectContains`) is
  trimmed, and is `invalid` when it holds a control character (C0, DEL, C1) or a line or paragraph separator (U+2028,
  U+2029): a name can't break a line of the server's log, and a match isn't quietly changed into another. Prose (a
  rule's text, an action's or a decision's reason, a brief's highlight line) is made one line instead: each of those
  characters becomes a space, every run of white space one space, and the result is trimmed; it is `invalid` only when
  nothing is left or it is too long, so one reason with a line break doesn't refuse a whole batch.
- **The dashboard** is mounted at the server's root. Two of its paths are part of the contract, so other
  interfaces may link to them: an inbox's page, `/inboxes/<id>` under the server's root (`DASHBOARD_PATHS.inbox` in
  `core/src/api.ts`), and setting up an unclaimed server, `/claim` (`DASHBOARD_PATHS.claim`), where the server's
  Google callback sends a proven owner. Every other dashboard path may change.
- **For assistants that sign in** the root also holds `/oauth/authorize` (a dashboard page), `/oauth/token`,
  `/oauth/revoke` and the documents under `/.well-known/` (`AGENT_SIGN_IN_PATHS` in `core/src/api.ts`), all as OAuth
  has them, not as `/v1` does: form fields in, and OAuth's own errors out
  ([connecting an assistant](contract-agents.md#connecting-an-assistant)).

## Pairing and sign-in

- Every route but `/healthz`, `/v1/info`, `/v1/pair`, `/v1/google/callback`, and the owner's `/v1/owner/claim`,
  `/v1/owner/claim/google`, `/v1/owner/sign-in` and `/v1/owner/recovery-code` needs `Authorization: Bearer <token>`. A token belongs
  to one device: a person's app or browser, or an agent. `GET /v1/me` returns the device the token belongs to. The
  tokens of an assistant that signed in are for the chat connector alone: here they are `unauthorized`.
- **Those that take a body and no token** (pairing, claiming, signing in, a recovery code) take no request a browser
  sends from another site (since 0.2.0): `forbidden` when `Sec-Fetch-Site` is anything but `same-origin` or `none`,
  or, without it, when an `Origin` names another host (`null` included); `invalid` when `Content-Type` is anything but
  `application/json`. The apps and the command send JSON and neither header.
- A token comes from `POST /v1/pair` with a pairing code a person created. A code works once.
  - A wrong, used or expired code answers `unauthorized`.
  - **Wrong codes count per client address** (an IPv6 address by its /64), with wrong owner's passwords: after ten
    from one address in ten minutes, that address gets `rate_limited` (with `Retry-After`) until the oldest of them is
    ten minutes old, even with a good code; after thirty from one IPv6 /48, every address in it does; after a thousand
    from every address together, everyone does. The host says who the client is: Cloudflare's `CF-Connecting-IP`; on
    Node the connection's address, or, only when it comes from a proxy named in `USUAL_MAIL_TRUSTED_PROXIES`
    (addresses, ranges, `private` and `cloudflare`; a /0 range is refused at start), the right-most address in
    `X-Forwarded-For` that isn't one of those proxies. The counts are kept in memory; a restart forgets them. Cloudflare's door also answers 429 itself after
    five from one address.
- **An agent's token** is made by a person creating a pairing code of kind `agent` for chosen inboxes, with a level in
  each if they choose, and pairing with it. An assistant that signs in gets its own at the end of that
  ([connecting an assistant](contract-agents.md#connecting-an-assistant), since 0.4.0). There is no other way: both take
  a signed-in person.
- **The owner's code.** Whenever no person's device is paired (at a start, after the last one signs out or is
  removed, or when the owner's code expires unused), the server makes a pairing code of kind `person` for the
  owner at once and prints it, once, when it is made. A new owner code ends the one before it. So the owner is never
  locked out until a restart.
  - A server run as an ordinary process also writes the code to `<data-dir>/owner-pairing-code`: the code and a
    newline, readable by the owner only. It removes the file once the code is used or expires, and writes it
    again with each new owner code.
  - **A later start keeps a code that still waits:** while the file's code is a valid, unused owner's code, the server
    keeps it and its log says one waits, until when and where its file is, without the code. The file is where the
    code is read, never the log. Without the file, or with a code no longer valid, it makes a new one.
  - Demo mode prints the code and writes no file (its store is new at every start, so every code is new).
- `DELETE /v1/devices/:id` with a caller's own id ends that caller's token. Only a person may revoke others.
- **Pairing links** (since 0.2.0; `pairingLink` in `core/src/pairing-link.ts`): a code made for an app may travel as
  `usualmail://pair?server=<the server's address>&code=<the code>`, each value percent-encoded, nothing else in it.
  The dashboard shows it beside a new code for an app, as a QR code (with the address a phone reaches: the shared
  one, else Tailscale's, else the network's) and as a link for the app on the same Mac. `server` is the address with
  its scheme (`https://mail.example.com`, `http://192.168.1.20:8484`). The apps read it strictly (the scheme and host,
  both items once, an http or https address they would connect to, a code of letters, digits, spaces and dashes; at
  most 2,048 bytes in all, 512 for the address, 64 for the code), fill in their pairing step, and wait for the person
  to connect: a link never pairs, signs out or disconnects by itself. The code in it is the same one-time code,
  with the same expiry; an agent's code is never shown as a link.
- **`GET /v1/info`** also answers `providers` (since 0.2.0): the kinds of mailbox this server connects, `imap`,
  `gmail` and `outlook` on Node, `gmail` and `outlook` on Cloudflare. An interface offers only those; a server that
  leaves it out is older and takes `imap` and `gmail`. And `sending` (since 0.4.0): `maxFilesBytes`, the most a mail's
  files may weigh together. A server that leaves it out sends plain text at once from the inbox's own address only, so
  an interface then offers no writing ([sending](contract-sending.md)). And `answers: true` (since 0.4.0): the server
  works out who owes an answer ([answers owed](contract-answers.md)); without it an interface shows no such lists. And
  `drafting: true` (since 0.4.0): its AI writes an answer when asked ([drafted answers](contract-drafting.md)). And
  `spokenDrafts: true` (since 0.6.0): it may be asked with what the person said aloud
  ([there](contract-drafting.md#what-they-said-aloud)). And
  `translating: true` (since 0.5.0): its AI translates a mail when asked
  ([a mail in the person's language](contract-translating.md)). And
  `agents` (since 0.4.0): what the server can do for agents, with the address to give an assistant that signs in
  (`connect`, when it has one); without `agents` an interface shows neither levels nor logs
  ([agents and their limits](contract-agents.md)). And `papers: true` (since 0.4.0): it lists an inbox's receipts and
  invoices of a month with their files ([papers](contract-papers.md)); without it an interface doesn't offer them.

### The owner's password

Decided by the owner on 2026-11-24; who may claim a new server from another computer, on 2026-12-03 (0.2.0). One
owner per server, with a password (and an email, optional). Signing in with
it pairs the device as a person's: a browser or an app signed in that way is listed, kept and removed like any paired
device. Pairing codes stay: for agents, for the owner's other devices, and as the way back in.
- **`GET /v1/info`** answers `owner: OwnerInfo`: `password` (one is set), `claimable` (nobody has used the server yet:
  no password, no device ever paired, revoked ones included, and no inbox), and while claimable `claim`, as the request
  asking sees it: `"password"` on the server's own machine, `"code"` from anywhere else (since 0.2.0), `"google"`
  with an owner email. A server without it has no password.
- **Claiming** (`POST /v1/owner/claim`, no token): an unclaimed server's first claim makes its caller the owner and
  answers `PairResult`, like pairing. Claimable is one-way: once the server has a password, an inbox, or any device
  (even one since revoked, by a browser's "Sign out" or an app's "Disconnect"), it answers `conflict` for good. The
  owner's code is then the way back in, and a server paired before passwords existed gets its password from a
  signed-in device. A claim ends the owner's code that waited (every unused person code, in the same write), and so
  does the first sign-in with the password while no person's device is paired.
  - **On the server's own machine, the first visitor:** without an owner email, a claim from a page opened on the
    server's own machine needs nothing more: whoever claims first owns the server. "Its own machine" is the host's
    to say (`Host.requestLocal`): on Node, only while the server has no public address or a loopback one, a request
    whose connection comes from this machine itself (a loopback peer, or in a container the container's gateway,
    through which a published port delivers it), with no header a proxy adds (`Forwarded`, `X-Forwarded-*`, `Via`,
    `X-Real-IP` and the like) and a Host that is this machine's (`localhost`, `*.localhost`, 127.0.0.0/8, `::1`). A
    server given a public address, or reached through a proxy, asks for the set-up code. Cloudflare has none. The
    server's log says that it was claimed and from which device's name.
  - **From anywhere else, the set-up code** (since 0.2.0, the owner's decision of 2026-12-03, so a scanner that reaches
    a new public address first can't own it): the claim also takes `code`, the server's set-up code. That is the
    owner's code waiting now (below; on Node printed in the log with a set-up link, `<public address>/claim?code=…`,
    and in `owner-pairing-code`; on Cloudflare in Data Studio), or a code the host set in `USUAL_MAIL_SETUP_CODE` (20
    to 200 printable characters; a deploy script sets it and prints the set-up link). Without it `forbidden`; a wrong,
    used or expired one `unauthorized`, counted with wrong pairing codes per client address. The owner's code is spent
    by the claim, as every claim spends it.
  - **The host's owner email** (`USUAL_MAIL_OWNER_EMAIL`, optional, every host): claiming then needs `proof`, which
    only Sign in with Google gives (`POST /v1/owner/claim/google`, no token: the identity scope `openid email`
    through the host's Google client and its usual redirect address, without a login hint, so the answer never holds
    the owner email; at most three waiting from one client address and a hundred in all, then `rate_limited` until the
    oldest expires). When the ID token's verified email (issuer,
    audience, expiry and `email_verified` checked; it comes straight from Google's token endpoint) is the owner
    email, compared exactly after lower-casing (the address the Google account shows, without removing dots or a
    `+` part), the callback sends the browser to the dashboard's `/claim?proof=<proof>`. A proof works once, for ten
    minutes, and is kept only as its hash, in memory. Without it `claimOwner` answers `forbidden`; with an unknown,
    used or expired one, `unauthorized`. The owner's email is then Google's, not one typed. A typed email is never
    proof. A value that isn't an email address keeps claiming closed. Without a Google client nothing can be claimed
    that way, and the owner's code still pairs.
- **The password:** at least `OWNER_PASSWORD_MIN` (12) characters, at most 256, compared after Unicode NFKC. Kept only
  as PBKDF2-SHA256 with a 16-byte salt and 100,000 iterations (the most Workers allow), in a form that names the
  scheme and the count.
- **Signing in** (`POST /v1/owner/sign-in`, no token): the right password answers `PairResult`; a wrong one
  `unauthorized`; none set yet `conflict`. Wrong passwords count with wrong pairing codes, per client address and for
  everyone together, as above.
- **Setting it** (`PUT /v1/owner/password`, a person): a first password or a new one, without the old one, since a
  person's device already has the owner's whole access. `GET /v1/owner` answers the owner, never the password.
- **A recovery code** (`POST /v1/owner/recovery-code`, no token), when the password is forgotten and no device is at
  hand: a pairing code of kind `person` that the server puts where its host puts the owner's code (the file and once
  in the log on Node; the owner's code's table on Cloudflare, never logged there) and never in the answer. While no
  person's device is paired, the owner's code already waits there and no other is made. One recovery code waits at a
  time, for 30 minutes (`RECOVERY_CODE_TTL_MS`), and works once; it is removed from its place once used or expired,
  and a restart forgets it from there. A person's code made on another device doesn't end it.

## Changing the contract

`core/` and this page change together, in one edit, by whoever coordinates the work. A part that needs a
change says exactly what and why in its report, and works around it locally until the change lands. Open
questions are kept in [agents/contract-questions.md](agents/contract-questions.md).
