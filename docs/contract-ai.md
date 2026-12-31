# The contract: the server's AI

Part of [the contract](contract.md) (fifth revision, 2026-11-17, as amended the same day, after its review, and when
the owner removed the per-inbox AI switch; amended 2026-11-18 by the owner's decisions that the AI works through all
synced mail, that a summary aims for one line, and that a person's Settings show the AI's usage; amended 2026-11-19
after an audit of the AI's labels: the kinds' words, what a model reads of a message, and asking the AI again once;
and the same day by the owner's request for payment details on receipts and invoices; amended 2026-11-25 by the
owner's decision that more kinds of mail than one-time codes skip Screening, through one more question at the gate;
amended 2026-11-28 by the owner's request for the newest one-time code in the apps' header, found without a model;
amended 2026-12-01 by the owner's request for a pill that opens a sign-in link; amended 2026-12-05 by the owner's Tasks,
read with the summary, and the corrections log; amended 2026-12-24 by answers drafted when a person asks, a third job;
amended 2026-12-29 by a mail translated when a person asks, and a conversation's gist, written with its summary; amended
2026-12-31 by answers said aloud, and the models offered for drafting).
Shapes are in
`core/src/ai.ts` and `core/src/ai-usage.ts`, and what leaves the server, in numbers and in the words a person is shown,
in `core/src/ai-words.ts`; the words, lists, actions and the sorting of new mail are on the contract's main page.


## Jobs and settings

- **The server runs AI jobs on mail itself,** with the AI account the person set up, and the clients only show the
  results, so every device shows the same. Two jobs work on all mail by themselves: `categorize` sets a thread's
  category and `summarize` writes its summary, or for a `receipt` or an `invoice` asks for its payment details instead,
  and for a `notification` for its summary and its event together, and since 2026-12-05 for a `notification` and a
  `conversation` its task with them ([below](#tasks); the same job for its model, settings, status, pausing and usage).
  A third, `draft`, writes an answer and runs only when a person asks for one (since 0.4.0, [drafted
  answers](contract-drafting.md)). Translating a mail when a person asks (since 0.5.0, [a mail in the person's
  language](contract-translating.md)) is no job: the summarize job's model does it. **Built since 0.1.6, without a job:** the newest one-time code, found in the mail by
  fixed rules ([below](#the-newest-one-time-code)), and since 2026-12-01 the newest sign-in link, found the same way
  ([below](#the-newest-sign-in-link-2026-12-01)). **Planned, not built:** when a code expires. Each job has its own
  model.
- **Settings are for a person only** (`aiSettings`, `updateAiSettings`): how models are reached, the key, which model
  each job uses, and whether the AI is `paused`. **There is no history setting** (removed 2026-11-18): the AI works
  through all the mail the server has synced that isn't done, newest first, and how much older mail that is is
  decided only by the first sync's window ([the first sync](contract-sync.md#sync), `GET`/`PATCH /v1/first-sync`). A
  patch naming `historyDays` is `invalid`, like any unknown field.
- **How models are reached.** Either a gateway's key, which reaches several providers' models (`gateway`: Vercel's AI
  Gateway, `vercel`, or since 0.2.0 OpenRouter, `openrouter`; model ids are `provider/model`), or a provider's own
  key (`direct`: `openai` or `anthropic`; model ids are the provider's own). A later revision adds signing in with a
  provider instead of a key as a third kind of `AiConnection`; the two kinds and the rest of the settings stay as
  they are.
- **The services offered** (since 0.2.0): `AiSettings.services` lists every service the server takes a key for, in
  the order to offer them, each with its `connection`, its `name`, what its key reaches (`about`) and the page at the
  service where a person makes a key (`keyUrl`, https). It is core's `AI_SERVICE_CHOICES`: Vercel's AI Gateway,
  OpenRouter, OpenAI, Anthropic. The command and the dashboard offer core's list; the apps offer what the server
  sends, so a service added later needs no new app. A server that leaves `services` out is older than 0.2.0 and
  takes the first, third and fourth.
- **The key** is stored encrypted, as mailbox credentials are. No route returns it, no agent sees it, no log holds
  it: the settings say only whether credentials are set (`credentialsSet`). New credentials replace the stored ones
  whole, and `null` removes them. **Setting credentials is the person's consent** to the mail of every inbox, those
  connected now and later, going to that gateway or provider: from then on every inbox's mail is processed. So an
  interface shows what is sent and to whom (below) before it saves a key, and again before a key for another gateway
  or provider. Moving to another one keeps processing, with that one, and puts every job back on the server's default
  model unless the same change names models; a new key for the same one keeps the models. **There is no per-inbox
  switch** (the owner's decision of 2026-11-17, which reversed the same day's earlier "an explicit choice per inbox").
- **Removing the AI key** is setting the credentials to nothing (`PATCH /v1/ai` with `credentials: null`). It stops
  all processing: nothing more of any inbox's mail is sent, threads keep the categories and summaries they have, and new mail stays
  `unknown` in Home. The service is remembered, so a new key for it keeps the chosen models. Interfaces offer it
  (`usual-mail ai remove`, the dashboard's AI page) and ask the person first.
- **Models.** Each job uses the model the person chose (`model`) or, when that is null, the server's default for the
  current connection (`defaultModel`). The server chooses the defaults and may change them in a later version; the
  settings show them to the person. Model ids are as the service names them.
- **Models to choose from** (`AiJobSetting.choices`, since 0.6.0): for `draft` the server names a few models that write
  well on the current connection, each with its id and the name people know it by, its default first
  (`server/src/ai/choices.ts`). An interface offers them, and any other model by its id. The default for drafting is
  GPT-6.1 Terra on both gateways and with OpenAI's own key (the owner's choice of 2026-12-31), and Claude Sonnet 5.6 with
  Anthropic's.
- **The kinds of model each job needs.** On Vercel's AI Gateway, `categorize` needs a decision model (it goes through
  the gateway's decision API) and the others a language model. On OpenRouter and with a provider's own key every job
  uses a language model, categorizing through structured output; on OpenRouter a model must be one its list offers
  structured output for (`supported_parameters` holds `structured_outputs`). When a person sets a model the server can't
  use for its job, the test fails with `model_not_found`, that job, and words that say why ("On Vercel's AI Gateway,
  categorizing needs a decision model; anthropic/claude-haiku-5.5 is a language model. …"), before any request is sent
  to it. The server tells from the gateway's own list of models (Vercel's with the key; OpenRouter's public list,
  without it); a model Vercel's list doesn't name is left to the request, and one OpenRouter's list doesn't name fails
  the test. Reading a list sends nothing of the person's mail.
- **Saving credentials or a model tests them at once,** as `testAi` does, and **the call answers only after that test
  has run**, so a status read straight after says how it went. They are stored even when the service refuses them,
  so the person can fix the account and test again.
- **Testing** (`testAi`, person only) sends one small request per job's model, with no mail in it, and answers with
  the status that follows. `draft` is tested last, and only when the other two passed.
- **A job's own trouble** (`AiJobSetting.problem`, since 0.4.0): when the test or a draft finds that `draft`'s model
  doesn't work, its setting says why, and nothing else stops. It goes when a draft works again or the settings change.
  Trouble with the other two stops all of the AI's work, so the status says it (below).
- **Pausing** (`paused: true`) stops all processing, for every inbox: nothing is sent. Resuming carries on.
- **The browser agent** (`browserAgent`, since 2026-11-27) is set in the same settings but isn't the AI: an optional
  Browser Use key that opens a sender's unsubscribe page when nothing cheaper works. It never reads mail, pausing the
  AI doesn't stop it, and removing the AI's key leaves it. What it is sent and how its key is kept are in
  [unsubscribing](contract.md#unsubscribing).
- **A store from before the switch was removed** keeps its column, which nothing reads: an inbox that had AI off is
  processed from then on like every inbox, its waiting threads as history (newest first).

## Status

- `aiStatus` (anyone may read it) and the event `ai.status.changed` (at most once a second, carrying the latest) say
  whether the AI works, why not in `detail`, which job's model is missing (`job`, with `model_not_found`), when it
  last processed a thread (`lastRunAt`) and how many threads it still has to process (`pending`), so an interface can
  say why there are no summaries yet. Clients fetch the usage (below) again on this event too.
- **States:** `not_set_up` (no credentials), `paused` (the person paused it), `working` (its last request was
  answered), `key_refused` (the service refused the key), `model_not_found` (the service doesn't know a job's model,
  or the model can't do that job), `out_of_credit` (the account has no credit or reached its limit), `unavailable`
  (the service couldn't be reached or kept failing, which usually passes by itself).
- **The key never shows, in any form.** The status's `detail`, events, logs and errors never carry the key or a
  recognisable part of it: not written out, not in base64 (standard or URL-safe, with or without padding, at any
  alignment), not in hexadecimal, not spaced out or broken across separators; any eight of its letters and digits in
  a row, in any of those forms, and a prefix or suffix of four characters or more, count as recognisable. A refused key
  is always the server's own sentence.
- **After a failure,** `key_refused`, `model_not_found` and `out_of_credit` stop processing until a person changes the
  settings or tests, or an hour has passed, when the server tries one request again. `unavailable` is tried again
  with growing pauses, from a minute up to 15 minutes. Any answer makes the AI `working` again and processing carries
  on.
- **A rate limit isn't a failure** (since 0.2.0): when the service asks to slow down (a 429 that doesn't say the
  account is out of credit), the server waits what the service asked (its `Retry-After`, at most 15 minutes) or 15,
  30, 60, 120, then 300 seconds, then sends the same thread again; the state stays as it was, and new mail waits
  too, since the limit is the service's. Only six in a row count as `unavailable`, with the service's words.
- **History goes at a pace** (since 0.2.0): the hosts pause half a second between two history threads, longer (up to
  15 seconds) after a rate limit, shrinking back as answers come; new mail never waits for that pause.
- `pending` counts the threads that need a category, a summary or a word on whether they wait for an answer, and that
  the AI would process if it worked now: while credentials are set, every synced thread that isn't done or trashed,
  however old, and recent receipts and invoices that are done (0 without credentials). It is counted whatever the state,
  so an interface can say how much is held up.

## What the AI processes, and when

- **A thread needs categorizing** when its category is `unknown` and nobody has decided it, or when the AI filed it
  in a category other than `conversation` and incoming mail has joined it since, or when it is asked again (below).
- **The AI never takes a conversation out of Home by itself.** On a new thread it may choose any category. When
  incoming mail joins a thread, it may decide a category for an `unknown` one, and it may move a thread it had filed
  elsewhere to `conversation` (a person answered a newsletter, say); any other answer leaves that thread where it is.
  It never moves a thread out of `conversation`: a thread in `conversation` is never categorized again by the AI. The
  one exception is the dated one-off of 2026-11-19 below; it is not a standing behaviour. **A thread that skipped
  Screening while its sender isn't let in** (`skippedScreening`) keeps to its kind's categories whoever asks again
  (core's `SCREENING_PASS_CATEGORIES`): never a `conversation`, which would put a stranger's mail in Home, never an
  `invoice`. Mail from someone let in joining it asks nothing; mail from anyone not let in
  screens it again and the gate judges the newest message, with any category allowed
  ([rules and learning](contract.md#rules-and-learning), step 3).
- **A thread needs a summary** when it has none, or when incoming mail has joined it since the summary was written,
  unless it is `otp`. **One-time codes are never summarized:** an `otp` thread is not sent to the summarize job, and a
  thread that becomes `otp`, whoever decides it, loses any summary it had. **A `receipt` or an `invoice` needs its
  payment details** (in place of a summary) while it has none, whoever filed it, and again when incoming mail joins it.
  **A `notification` needs its event** (with its summary) while it has none, likewise. A notification's event request
  and a conversation's summary request also read its task ([tasks](#tasks)).
- **Whether a mail waits for an answer** (since 0.4.0) is asked once for a thread's newest mail, only when nobody has
  answered it for a working day or, when the inbox wrote it, three ([answers owed](contract-answers.md)). It is the one
  request made about mail the person themselves sent last, and never about a done thread.
- **The AI may process a thread** when credentials are set, the AI isn't paused or in a failure's wait, and the thread
  isn't done or trashed, in any inbox. **A receipt or an invoice is read though it is done** (since 0.4.0), for its
  payment details only, while its newest mail is no older than 62 days: a rule may file and archive them as they come,
  and a month's [papers](contract-papers.md) need their amounts. Screened threads are processed too, so the screening
  list can say what they are about and they land where they belong once their sender is let in. **Nothing a blocked
  sender wrote is ever sent to a model,** in either job: not their own threads (they are done), not their messages
  inside someone else's thread, not when one of them is the newest incoming message (the newest one that isn't theirs is
  categorized), and not the subject they gave a thread (the oldest other message's is sent). Mail a blocked sender
  writes into a thread makes no work for the AI.
- **What starts it:** a new thread (the steps in [Rules and learning](contract.md#rules-and-learning)), incoming mail
  joining a thread, and history. Mail joining a thread is summarized again (unless it is `otp`), and categorized again
  only as the rule above allows. A thread becoming a `receipt` or an `invoice` (or one turning into the other),
  whoever decides it, the mailbox included, is asked for its payment details; one leaving them is summarized again.
  A thread becoming a `notification` is asked for its summary and event; one leaving it is summarized again. A thread
  becoming a `conversation` is summarized again (since 2026-12-05), so its task is read.
  Nothing else starts it: not the mailbox's own sent mail, reading, stacking, a come-back time passing, any other
  category decided by anyone else, or another change made at the provider. A done thread that new mail brings back
  is processed then.
- **Asked again, once** (2026-11-19, after two audits of the AI's labels on real mail; built in
  `server/src/ai/ask-again.ts`): at the first start of a build that changes the words a model is given, the server
  marks the threads that build names, once per store, and the AI categorizes each of them again as history. Such a
  thread's answer may be any of the six categories, once; it is applied like any categorize by the AI (recorded
  silently, written back as its label, undoable), a model's `otp` still lifts the screening gate only as below, and an
  answer that is the same leaves it as it is, with no record. Nothing a person, a rule, an outside agent or the mailbox
  decided is asked about, and only threads that aren't done, trashed or gone from the mailbox and hold incoming mail
  a model may read. Afterwards the threads are processed as before: only mail joining asks again, only towards
  `conversation`, and never about a `conversation`. Summaries aren't redone. The first build of 2026-11-19 asked about
  the AI's `receipt`, `invoice` and `notification` threads and its `newsletter` threads whose newest incoming message
  has a stub text part (below). **This build's, the second of that day:** the AI's `receipt` and `notification`
  threads, and its `conversation` threads in which the mailbox has never written.
- **The owner's exception for conversations (2026-11-19, this one-off only).** A thread the server's AI filed as
  `conversation` in which no message is the mailbox's own (`outgoing`: the provider's evidence or a copy of what the
  server itself sent, never a From that names the inbox, so a forged "From: me" doesn't count) is asked once, and the
  answer may take it out of `conversation` to any category, through the same path: a silent record the person can
  undo, written back (it leaves the provider's inbox for its category's label). A conversation the mailbox has
  written in is never asked. This is a dated one-off of the build that carries it, not a standing behaviour: in normal
  processing the AI still never takes a thread out of `conversation`, and no later build asks again unless its own
  decision says so.
- **Mail that arrives while the AI may process it** is processed at once, as it arrives. **Everything else that needs
  work is history:** mail from before the inbox was connected, and mail that arrived while the AI was paused, not
  set up, failing or off for its inbox. The server processes history in the background, newest first by each
  thread's newest message, as far back as the synced mail goes. New mail goes ahead of history.
- **When the AI can't or may not process a thread,** it stays as it is: a new one is `unknown`, without a summary,
  and shows in Home unless it is screened, done or stacked. Interfaces show the snippet in place of a summary.
- **What a categorize does:** it sets the category and `categorizedBy: "ai"`, clears `reason`, raises the version,
  sends `thread.changed` and writes the thread back to where it now belongs (its label). Putting a thread in `otp`
  also removes its summary. For a thread screened by the sender gate, it stops screening it only when the server's own
  check confirms a kind of mail that may skip Screening (below), and then sets `skippedScreening` to that kind. **What a summary does:** it sets `summary`, raises the version and sends `thread.changed`;
  payment details set `payment` and `summary` (their `what`) the same way.
  Nothing else: the AI never marks done, stacks, screens or lets in, sets `need`, trashes, sends, drafts or changes a
  rule.
- **Cost:** at most one categorize request and one summarize request per thread for each incoming message, and for a
  thread at the screening gate at most one more on the categorize job's model: the gate's question, asked only when the
  server's own check could let the mail through (below); no summarize request for a one-time code, no categorize request
  for a thread in `conversation` once decided, and none at all for a done thread (but a recent receipt's or invoice's
  details), a blocked sender or spam. Since 0.4.0 also at most one short request for each newest message nobody answered
  in time (who owes an answer), one for each draft a person asks for, and since 0.5.0 one for about every 3,000 characters
  of a mail they ask to have translated. A gist costs no request of its own. Asking again costs one categorize request per
  thread it marks, once.

- **Gists, once** (2026-12-29, `GIST_AGAIN` in `ask-again.ts`): at the first start of 0.5.0, each conversation that isn't
  done and was summarized before there were gists is sent once more, as history. Only the gist is taken from the answer;
  its summary and task stay as they were. New mail joining meanwhile takes the whole answer, as always.

## First sync and history

- **How much:** every synced thread that isn't done, however old (the owner's decision of 2026-11-18, "all synced
  mail"). How far back the synced mail goes is the first sync's window (`FirstSyncWindow.days`: 30 unless the host or a
  person set otherwise, see [the first sync](contract-sync.md#sync)); mail an earlier, longer first sync kept is
  history too.
  **Archived history is done, so it isn't processed** unless new mail brings it back (the owner's decision of
  2026-11-18, "skip archived": categorizing it would write labels to archived threads at the provider), or it is
  already filed as a receipt or an invoice and recent; history filed
  under a category's label isn't done (see [the first sync](contract-sync.md#sync)), so it is summarized. So the first
  sync costs about two requests for each thread in the provider's inbox or on a stack, and one (a summary) for each
  thread filed under a category.
- **In what order:** newest first, in the background, behind new mail: new mail that arrives is taken before the next
  history thread.
- **How the person limits it:** the first sync's window, before an inbox is connected (a smaller one also narrows a
  first sync still running), `paused`, and removing the key. `aiStatus.pending` says how much is left. Setting a key or
  connecting an inbox adds to history.

## What leaves the server

For each thread the AI processes, the server sends to the service the person chose (a gateway, which passes it on
to the company that runs the model, or that provider itself). **On OpenRouter** every request also asks its routing
to use only companies that, by OpenRouter's data policies, don't collect what they receive (`provider.data_collection: "deny"`, as
OpenRouter lists them), only ones that take every part of the request (`require_parameters`, so the fixed form of an
answer is kept), and the answer's cost with the answer (`usage.include`); no header names the project or the server. These words are `AI_SENT_WORDS` in
`core/src/ai-words.ts`, built from the same numbers and field names the server builds its requests with
(`AI_SENT_FIELD_WORDS`); the server's tests fail if a request carries a field they don't name.

- **To categorize it:** the subject (at most 1,000 characters); the newest incoming message's sender name and
  address, its List-Id and whether it looks machine-sent; and that message's text (made from its HTML when it has no
  text part or only a short stub of one), with each link cut to its site and invisible characters, padding and long
  divider lines taken out, at most 4,000 characters. For machine-sent mail from a sender you haven't let in, the same
  may be sent once more, to ask whether it is a sign-in link, a security alert, an order update or another notice that
  may skip Screening (below).
- **To summarize it:** the subject (at most 1,000 characters), and the text of the thread's messages from the newest
  back, with links cut to their site and invisible characters taken out, at most 8,000 characters in all, each with
  its sender's name ("someone" when the sender gave none, "you" for your own) and the day it was sent (its weekday and
  date where the server runs). Any email address in the subject or the text is replaced with [address], so no
  address is sent.
  Never for a one-time code. For a receipt or an invoice the same is sent, and in place of a summary the AI is asked
  who the money goes to or came from, how much, whether it is paid, will be charged or is to be paid, whether it is a
  refund, when it is due or charged and what it was for. For a notification the same is sent, and with the summary
  the AI is asked what happened, about what, and when, and whether it asks you to do something or to be somewhere, and
  by when. For a conversation the same is sent, and with the summary the AI is asked for the same in a few words (since
  2026-12-29), and whether someone asks you to do something, and by when (since 2026-12-05; [tasks](#tasks)).
- **To see who owes an answer** (since 0.4.0, [answers owed](contract-answers.md#did-it-ask-something)): once for a
  thread that isn't done and whose newest mail nobody has answered for a working day (three, when that mail is yours):
  the subject (at most 1,000 characters), whether you or somebody else wrote that mail ("you" or "someone", never a
  name), and its text without the mail quoted under it, cleaned and with email addresses replaced as for a summary, at
  most 4,000 characters. The AI answers with one of two words, whether its writer waits for an answer. Asked on the
  categorize job's model (`server/src/answers/ask.ts`, `AI_ANSWER_FIELD_WORDS`).
- **To draft an answer** (since 0.4.0, [drafted answers](contract-drafting.md#what-it-is-asked)): only when a person
  asks for one, and only then: the subject; what the messages of that conversation say, without the mail quoted under
  them, at most 8,000 characters in all, each with its sender's name and day as for a summary; up to eight mails the
  person sent from the same inbox, only what they wrote in them, at most 4,000 characters in all; and beside them the
  name people see on their mail, the date and time, and what they typed or said (since 0.6.0: as words, which their
  device made of it; no recording reaches the server). Links are cut and addresses replaced as for a summary, in their
  own words too. It may be about a done thread, as a recent receipt's details are (`AI_SENT_WORDS.draft`,
  `AI_DRAFT_FIELD_WORDS`).

- **To translate it** (since 0.5.0, [a mail in the person's language](contract-translating.md#what-it-is-asked)): only when
  a person asks for a mail in their language, and only then: the subject (at most 1,000 characters) and the text of that
  one message (at most 24,000), to the summarize job's model. "[link]" stands for every link in it and "[address]" for
  every email address: the server keeps both and puts them back. No sender's name goes with it (`AI_SENT_WORDS.translate`,
  `AI_TRANSLATE_FIELD_WORDS`).

**The day a message was sent** (2026-11-19; `sentDay` in `server/src/ai/prompt.ts`): each message's item carries
`sent`, its weekday in English and its date as YYYY-MM-DD, `"sent": "Thursday 2026-11-19"`, between `from` and
`text`, so a model can read "today" or "tomorrow". The date is the one in the **server's own time zone**, the host's
`timeZone` (`server/src/host.ts`): the Node server gives the machine's zone, or the one `TZ` names (a container that
sets none is UTC); a host that gives none, or not a zone, is UTC. The server keeps a message's time in UTC, so the day
is where the server runs, not where the sender was; the date checks below still accept either of the sender's two
possible days. Summarize, payment details and event requests carry it (they share one data block); **a categorize
request carries no date**.

**A message's text, as a model reads it** (2026-11-19; `server/src/ai/text.ts`): the same field as before, with less
noise. The text part is read, or the text made from the HTML when there is no text part or the text part is a stub:
shorter than 300 characters once cleaned while the HTML's text is at least three times as long. Then each link keeps
its scheme and site and loses the rest ("https://site/…"; a link that is only a site stays whole), invisible and
zero-width characters go, other spaces count as one, a run of four or more of one divider character becomes three,
and blank lines and spaces at the ends of lines collapse; the limits cut what is left. Since 2026-11-25 the screening
gate's own check (below) reads the same, as far as the model read it; and every pattern that reads a message runs in
time linear in its length, since a message is read under the server's lock (the gate's security reviews: a link
followed by many ")" or a run of "<" took seconds for 40,000 characters; taking addresses out of a summary request took
55 seconds for 128 KB without an "@"). Since then a request's text and subject are cut to their limits, with room for
one address, before addresses are taken out, and no part of an address cut there can come within the limit. A
subject sent to any job is at most 1,000 characters (`SUBJECT_LIMIT`).
- **To search by a sentence** (2026-11-20, [asking in a sentence](contract-search.md#asking-in-a-sentence)): only when a
  person asks search in a sentence, and only then: the sentence as they wrote it, with today's date and weekday (in the
  time zone the app gives), to be turned into search filters. Nothing from the mail goes with it: no message, no
  sender's name or address, no inbox's name or address. What is typed into the search field otherwise is never sent.
  These are `AI_SENT_WORDS.ask` and `AI_ASK_FIELD_WORDS` (the one field, `question`); the disclosure shows them as an
  item of their own, "To search by a sentence", before "Never". Unlike a summary request, an address the person writes
  in the sentence is sent as written: it is their own sentence, not mail.
- **Never:** attachments or their names, HTML, remote pictures, who else a message was sent or copied to, any
  credentials, an inbox's guide, rules, anything from a sender you blocked, spam, threads in the trash, or threads that
  are done (except a receipt or an invoice of the last two months, and one a person asks for a draft on or a translation
  of). Testing the AI
  sends no mail.

A sender's name counts as none when it holds an address. The categorize job sends the newest incoming message's
sender name and address as they are; the summarize job never sends an address.

**An interface must show this before it saves a key** (and before a key for another gateway or provider): that saving
it sends the mail of every inbox connected to the server, now and later, what is sent, the service it goes to, and
that the service's own terms then apply, in core's words (`aiDisclosure` in `core/src/ai-words.ts`), not a copy. The
command shows them and asks (`--yes` without a terminal); the dashboard shows them above the key field and its
button. Saving the key is the yes.

**The server builds the words** and serves them: `GET /v1/ai/disclosure?gateway=vercel` (or `gateway=openrouter`,
`provider=openai`, `provider=anthropic`), person only, no credentials needed, answers `AiDisclosure` (`service`,
`destination`, `terms`, `cost`, `lead`, `sent` as labelled items, `history`) from `aiDisclosure` in
`core/src/ai-words.ts`, with the models that would do each job for that service (the person's chosen ones for the
service already set, otherwise its defaults); `history` says it processes new mail as it arrives, then all the synced
mail that isn't done, newest first, and recent receipts and invoices that are. For OpenRouter `destination` adds that
the server asks it for companies that don't collect what they receive (not zero retention). `cost` (since 0.2.0) is what
the AI costs with the server's default models, `AI_COST_ESTIMATE_CENTS` (`aiCostWords`): about 40 US cents for every
1,000 messages on Vercel's AI Gateway, measured on one person's mail (the maintainer's server) in December 2026, and an
estimate of 50 to 80 elsewhere, where one language model does both jobs on mail; drafts come on top, half a cent to one
cent each with the default model by its list price, not measured; never a promise: the person's account at the service shows what
it really costs. An interface shows it with the rest. A missing, doubled or unknown service is `invalid`. The command,
the dashboard and the apps all show what it answers, so their words can't differ.

## Payment details

The owner's request of 2026-11-19, for the Receipts tab; its words revised the same day after an audit of the first
details. For a `receipt` or `invoice` thread the summarize job tells its model which of the two the thread is filed as
and asks it (structured output: one object, every field present, null when the mail doesn't say) for `party` (the shop
or service bought from or owed, without a legal suffix, never the payment service, reseller or wallet that only
handled the payment: PayPal, Stripe, Klarna, Adyen, Paddle, FastSpring, Apple Pay or Google Pay, the server's one list),
the `state` (since the owner's decision of 2026-11-19, "Yes, add it", to a third title: `paid` when the mail says paid,
charged or received or shows a payment confirmation; `scheduled` only when it says the amount will be collected,
debited or charged automatically or on a date; `due` when it asks the reader to pay or gives payment instructions;
else null), the `amount` this message says was paid, will be charged or is owed now, from the newest message that
states one, exactly as written (not an order's or a plan's total or a remaining balance when a smaller amount is the
one paid or due; for an order bought on invoice, the amount owed), its `currency`, `refund`, `dueDate` (YYYY-MM-DD:
the charge date when scheduled, the due date when due, never when paid) and `what` (one line under about 60 characters, a product's or plan's name alone being enough, without the
party's name, the amount or a date; null when it would only say a payment was made), from exactly what a summary
request carries. One request per thread
for each incoming message; there is no separate summary. **Nothing the model says is kept unchecked**; a fact that
fails is dropped and logged as `AI details for <thread id> dropped <field>: <reason>`, never with content:

- **`amount`** is kept only when its currency resolves to an ISO 4217 code with minor units (the model's code, or an
  unambiguous sign such as € or £; "$", "¥" and "kr" name several currencies and resolve to nothing; reason
  `currency`); when the amount as written can be read for sure (the last `.` or `,` is the decimal point when one or
  two digits follow it, or three for a currency with three; otherwise separators group thousands, each group after the
  first three digits; `unparsable`, or `precision` for more decimals than the currency has); when the same number is
  written in the text the model was given (`not_in_text`: with its minor digits after `.` or `,`, trailing zeros may be
  left out ("18.6" for 18.60) but never more digits than the currency has, its whole part plain or grouped by `,` `.`
  space `'` or `’`, or a dash for none, "49,-"; a whole amount without decimals only right next to its currency's code,
  sign or name; never as part of a bigger number, so "0.8399999999999999" is no amount); and when the currency's code, sign or name
  appears in that text (`currency_not_in_text`). It is stored as `minor`, an integer in the currency's **ISO 4217 minor
  units** (EUR 2, JPY 0, KWD 3; the server's own table of ISO 4217's active codes, not the runtime's), never negative.
  The amount the model chose must still be written there. **An amount of
  zero is dropped** whatever the text says (`zero`): a shop's "Total 0" line is not what was paid; one an earlier
  build stored is not kept when the thread is processed again.
- **`refund`** is true only on a `receipt` (money came back to the reader). On an `invoice` it is always false, and an
  amount the model read as a refund there is dropped (`refund_on_invoice`), since it would read as money to be paid.
- **`state`** is kept only as `paid`, `scheduled` or `due` (any case), else null (`unknown_state`). A refund is
  `paid`, whatever the model said. A `paid` state on an `invoice` (one already charged) and a `due` or `scheduled`
  state on a `receipt` (an order bought on invoice) are kept: the category stays what sorting decided. While the state
  is null, a title reads the category (an invoice to be paid, a receipt paid).
- **`dueDate`** is never kept while the money is paid: a `paid` state, or a null state on a `receipt` (`paid`;
  this replaced 2026-11-19's earlier "never on a receipt"). Otherwise it is kept only when it is a real calendar date (`invalid_date`) written in the text (`not_in_text`), and **not before the
  message it was read from** (the earliest message that writes it; the subject counts as the thread's first), give or
  take two days: a message's date is kept in UTC, which can be a day earlier than the sender's "due today", and a
  reminder may say "due yesterday". A date before its message whose day and month read the other way round make
  another date that is written there and isn't before it is kept that way (07/11/2026 read as 11 July becomes 7
  November); else it is dropped (`before_message`). When both readings fit, the one that follows the way the mail
  writes its unambiguous dates (a day over 12 in digits, or a day before or after a month's name) is kept, else the
  model's. The forms it may be written in:
  2026-11-30; in digits joined by `.`, `/` or `-`, day or month first, with a four- or two-digit year; or as a day and
  a month's name in English, German, French, Spanish, Italian, Dutch or Portuguese, either way round, with an optional
  year that must then be the same.
- **`party` and `what`** pass a summary's checks (control, zero-width and direction characters, markup or an HTML
  entity, the data block's marker; reasons as for a summary) and hold no address (`address`); a long one is shortened
  to 60 and 100 characters, never dropped for its length. **`party`** loses a trailing legal suffix (GmbH, AG, KG,
  Inc., Ltd., LLC, Corp., plc, S.A., SAS, S.r.l., B.V., N.V., SE, AB, AS, Pty Ltd and the like: the server's list) and
  a trailing "Team" (then a leading "The"); nothing left is `empty`. A missing or dropped `party` falls back to the
  newest incoming message's sender name, cleaned the same way, never an address. A `party` of display text is cut at
  the first " — ", " – ", " | " or " · " when two letters are left before it (`display_text` when not, and then the
  sender's name, cut the same way); so is one that leaves a single lowercase word before it (a district, not a
  name). A `party` that is one lowercase word on its own takes the sender's name, cleaned the same way, when there is
  one, and otherwise stays as it is (2026-11-19); a brand that writes itself so usually has the same word as its name. **One name per sender:** a sender's receipts and invoices in the same inbox share one form of its name,
  without a model, a sender being the domain after the @ (its registrable domain when the server carries the Public
  Suffix List, the sender pictures' list; the whole address at a free mailbox or a shared platform, whose senders are
  different people): names that differ only by a domain ending take the form without it ("Amazon"
  for "Amazon.de"), and of two where one is the other's start at a word boundary the shorter wins ("Fernsafe" over
  "Fernsafe Digital"); the other threads change with a `thread.changed`. Never across domains, and never for mail from
  a payment service on the list (known by its address's domain), whose party is a different shop each time. **`what`** loses the party's name at
  its start when a separator (`:` `-` `–` `—` `|` `·` `,`) follows it; nothing meaningful left is `only_party`, and a
  line that only says a payment was made (to someone, through a processor) is `only_payment`.
- **The answer as a whole:** none or one of another shape is `no_answer` or `shape`; the thread still gets details (the
  sender's name, if any), so it isn't asked again until mail joins it.

**Combined with what the thread had:** a fact the new answer gives wins; one it doesn't is kept from before, so a
shipping notice joining an order's thread keeps the order's amount, and an invoice joining it replaces it (the model is
asked for the amount of the newest message that states one); `refund` goes with the amount it was read with; the
newest `state` given wins, and a date goes when the state is paid. `party`
and `what` may each be null on their own. **`summary` is `what`** when there is one, and absent when not (interfaces
show the snippet), so a client never shows the same line twice.

**When:** a thread becoming a `receipt` or an `invoice` has none and needs them, whoever filed it; mail joining asks
again. **Leaving** those categories removes them, and a summary is due again; **turning from one into the other**
removes them and asks again, since a refund means something only on a receipt. A `receipt` or `invoice` without
details at a server's first start with this rule (2026-11-19) needs them like any other: one request each, as history.
Screened threads get theirs (the screening list shows `what` as the summary); a blocked sender's mail is never sent;
an `otp` thread never has details. **Asked again once** (2026-11-19, with the revised words): at the first start of
that build, every `receipt` and `invoice` that isn't done, trashed or gone and holds incoming mail is asked once more,
whoever filed it, and the answer **replaced** its details whole. **Asked again for the state** (the next build of
2026-11-19, a new one-off id): the same threads once more, but the answer applies conservatively, since each full
re-read also breaks a few right facts: its `state` is taken, a fact the thread has none of is filled when the answer
gives one that passes its checks (so an order bought on invoice gets its amount owed), a fact already there is never
overwritten, and `dueDate` follows the new state (gone when paid). An unusable answer keeps everything. One request
each; nothing changes at the provider. **A pass by rule only** (2026-11-19, after the re-audit; once per store, at the first start of that build, no
model asked): every stored receipt's and invoice's due date is checked against its message as above (read the other
way round, or dropped), every party is cut and cleaned as above, then one name per sender; each thread that changes
gets a new version and a `thread.changed`, and only counts are logged. The next build's pass (a new id) cut a district
from a party and unified names by domain; the one after (`2026-11-19 payment rules, one-word parties`) also gives a
party that is one lowercase word the sender's name. **Not built:** amounts from attachments (a PDF invoice), marking an
invoice paid, totals, "due soon" in Home.

## Notification events

The owner's request of 2026-11-19, for the Notifications tab ("focusing on simplicity, and low noise and only give
the important info first"; "Yes, build both": rows that lead with the event and when it matters, and the tab in Today,
Coming up and Earlier). For a `notification` thread the summarize job asks its model (structured output: one object,
every field present, null when the mail doesn't say) for the `summary` as for any thread, and the event: `status`
(what happens or happened **at the date it gives**, a short phrase in English whatever the mail's language, under
about 30 characters, never with a relative word; a preferred list as examples, not a closed one: deliveries
Dispatched, Arriving, Out for delivery, Delivered, Ready for pickup; appointments and bookings Appointment confirmed,
Appointment moved, Appointment cancelled, Reservation confirmed, Reminder; accounts Password changed, Payment failed,
Trial ended, Limit reached; a dispatch notice that gives an arrival day is Arriving with that day; a mail that asks
the reader to act by a date is an event whose status names what is needed, "Consent needed", "Action required",
"Pick up by", and whose date is the deadline), `about` (what or who it concerns, as the mail names it, without the
sender's name or a date, under about 60), `date` (YYYY-MM-DD, the event's own moment, not a neighbouring one such as
when a limit resets), `time` and `endTime` (HH:MM, a delivery window when the mail gives one, as written, without
converting time zones), and `reference` (exactly as the mail writes it, the number or code that identifies this
order, parcel, booking or case; never an amount, a date, a phone number or a customer or account number; used only to
join notifications about the same thing, [below](#notification-groups), never served or stored); all of the event
null for a notification that tells of none. From exactly what a summary request carries (what leaves the server is
unchanged); one request per thread for each incoming message. The wording is `eventInstructions` in
`server/src/ai/prompt.ts` (revised 2026-11-19 after the audit of 119 rows). **Nothing the model says is kept unchecked**; a dropped fact is logged as `AI
event for <thread id> dropped <field>: <reason>`, never with content:

- **`summary`** passes a summary's checks; a dropped one leaves the thread's summary as it was.
- **`status` and `about`** pass the same checks and hold no address (`address`), shortened to 40 and 80 characters,
  never dropped for length. `about` that is only the sender's name (as a party: "Parcelway GmbH" is "Parcelway") is
  dropped (`only_sender`); one that starts with it before a separator loses it, unless only a single word or a place
  would be left (up to three capitalised words, with joiners such as "am" or "de": "Parcelway: Berlin" stays whole).
- **A status holds no relative word** (`server/src/ai/event-lines.ts`): "today", "tonight", "tomorrow", "yesterday",
  "the day after tomorrow", "this morning" (afternoon, evening, week), "next week", "in" or "within" a number of
  minutes, hours, days or weeks, and weekday names, each with an "on", "at", "for", "from" or "in" before it, are taken
  out when a phrase is left ("Arriving tomorrow" is "Arriving"; "by" stays: "Pick up by"); a status that was nothing
  else is dropped (`relative_only`).
- **A dispatch with a later date is Arriving:** a status that is only a dispatch word ("Dispatched", "Shipped", "On its
  way", "In transit", with "Order", "Parcel", "Package" or "Shipment" before it) whose `when.date` is after the day the
  thread's newest message was sent (in the server's time zone, as its `sent` states) becomes "Arriving".
- **`date`** must be a real calendar date (`invalid_date`) that the mail supports, one of two ways. **Written** in the
  text (the payment details' forms: ISO, digits day or month first, a month's name in seven languages), within **365
  days either side** of a message that writes it (`out_of_range`): a notification may tell of the past ("delivered on
  2 November") or plan ahead, but not by years; read day or month first as the mail writes its unambiguous dates, as
  for due dates. Or **said relative to a message's own date**: today, tonight, tomorrow, yesterday, the day after
  tomorrow, the day before yesterday in English, German, French, Spanish, Italian, Dutch and Portuguese ("morgen" only
  in lower case, since "Morgen" is the morning; "mañana" not after "la" or "esta"; French "hier" left out, since it is
  "here" in German and Dutch), or a weekday's name, which is that day of the week from the message's date to a week
  after it, that date included, or **"in" or "within" N days** in digits, each language with its own words ("within 14
  days", "in 3 Tagen", "innerhalb von 14 Tagen", "binnen 7 Tagen", "dans" or "sous 10 jours", "en" or "dentro de 4
  días", "tra", "fra" or "entro 5 giorni", "in", "binnen" or "over 7 dagen", "em" or "dentro de 2 dias"), which moves
  it by N. The server keeps a message's time in UTC, not the sender's offset, and offsets run from UTC−12 to UTC+14, so
  a message's own local date is one of the days from its time 12 hours earlier to 14 hours later: two days, or three for
  a message sent from 10:00 to 11:59 UTC, its UTC day between them (`localDates`; until the live run of 2026-12-05 that
  middle day was left out, so a pickup "within 7 days" sent at 10:30 UTC lost its date). The word moves each; the
  model's date is kept only when it is one of them. Or **written without a year**, day first, as
  "05.12." (the dot after the month needed, no digit after it) or "05/12" (no third part; never month first): in the
  message's year, or the next one when that day lies more than **92 days** before one of its local days
  (`YEARLESS_PAST_DAYS`): a notification tells of the recent past far more than of anything months ago, and a deadline
  or appointment rarely lies more than nine months ahead, so a year-less date is read in the year from about three
  months before its message ("15.01." in November is next January, "20.09." this September). Otherwise `not_in_text`.
- **`time` and `endTime`** must be HH:MM (`invalid_time`), written in the text (`not_in_text`: "15:15", "14.30 Uhr",
  "15 Uhr", "9h30", "18h", "9:40 am", "12 pm"; a time with no am or pm before another with one in a window takes its
  "3:15–6:15 pm"), and come with a date (`no_date`); an end not after its start, or without one, is dropped
  (`time_order`). **A time marked UTC is converted** (`server/src/ai/event-times.ts`): written with "UTC" or "GMT"
  right after it (an offset of zero allowed, "(UTC)", seconds before it) or a "Z" against it ("14:30Z",
  "2026-11-19T14:30:00Z"), the time is in UTC on the event's date and becomes the date and time it is in the server's
  time zone, which may move the date; a window's start takes its end's mark ("14:00–16:00 UTC"), and an end that lands
  on another day than its start is dropped (`two_days`). A time written both marked and plain counts as UTC when any
  writing of it is so marked. **A time with another offset is converted the same way** (since the live run of
  2026-12-05, where "6:30 PM – 9:30 PM GMT+1" lost its times; logged `from_offset`): UTC or GMT with an offset ("GMT+1",
  "UTC+01:00", "GMT-05:00", "(GMT+5:30)"; read as mail means it, an hour ahead of UTC, not as the tz database's reversed
  "Etc/GMT+1"), a numeric offset against seconds ("T09:30:00+01:00", "09:30:00 -0500") or after a space with a plus
  ("18:30 +01:00"), and the Central European zones by name ("CET" and "MEZ" +01:00, "CEST" and "MESZ" +02:00, in
  capitals). A numeric offset counts only before the end of the text or a line, punctuation, a bracket or a date ("17:00
  +1000 bonus points" keeps 17:00 as written); one with a colon before a word ("18:30 +01:00 on") drops the time.
  **Central European time only in its season** (the narrow review of 58da52d): "CET", "MEZ", "GMT+1" and "UTC+01:00"
  hold for a time in standard time, "CEST" and "MESZ" for one in summer time, by Europe/Berlin's rules at the stated
  local time (since the narrow review of 7b8d1a6: on 29 March 2026 "00:30 CET" holds and "01:30 CEST" is dropped, on
  25 October "02:30 CEST" holds); out of its season the time is dropped and the date kept (`zone_season`), since mail
  writes "CET" all year round and a converted summer time would read an hour late. A numeric "+01:00" is converted as
  written. **Zone labels, precision first** (the coordinator's rule after the final review of 86674a3: a time dropped
  is a safe miss, a wrong one isn't; `utc_offset` for each drop, the date kept). **"(UTC±hh:mm)" in brackets is always
  Windows' or Outlook's label** ("(UTC-05:00) Eastern Time (US & Canada)", "(UTC-05:00) Hora del este (EE.UU. y
  Canadá)", "(UTC-05:00) 東部標準時 (米国およびカナダ)", "(UTC +01:00) Amsterdam…"), whatever follows it, a line break or
  nothing: its offset is the zone's standard one, written all year, an hour off in summer. **"(GMT±hh:mm)" in
  brackets** is dropped when anything but punctuation follows it on its line (older Windows' label in any language, and
  "(GMT+01:00) Add to Calendar", a safe miss), and converted when it ends its line (Luma's offset of the day). **A
  bare offset** ("GMT+1", "UTC+01:00", "15:00 GMT +2") is converted whatever follows it ("6:30 PM GMT+1 Add to
  Calendar"), and so is a minus against the hour ("10:00 UTC -4", "UTC -05:00"); a spaced hyphen after UTC or GMT is a
  window's ("09:00 UTC - 11:00 UTC", "3 PM UTC - 4 PM UTC": both ends UTC). **A bare "(UTC)" or "(GMT)"** means UTC
  ("02:00 (UTC) Saturday 12 December", "15:00 (GMT) London", "(UTC) Coordinated Universal Time"), except before Dublin
  on its line or the next, Windows' London label ("(UTC) Dublín, Edimburgo, Lisboa, Londres", "(GMT) Greenwich Mean
  Time : Dublin…"), whose zone keeps summer time: dropped. Dublin is read as Dublin or Dublín, Дублин, Дублін,
  Δουβλίνο, دبلن, דבלין, ダブリン, 都柏林, 더블린 and Baile Átha Cliath; a London label naming it otherwise is read as UTC.
  **A line that carries a label drops every time on it** (the check of 3f7c04d), so Webex's "11:00 AM | 1 hour |
  (UTC-04:00) Eastern Time…" and 12-hour labels with am and pm in other words ("오전 10:00-오전 11:00 (UTC+09:00) 서울",
  "10:00 ص-11:00 ص (UTC+02:00)") drop too; so do a line with an offset among words in a bracket ("(New York,
  GMT-04:00)"), a North American zone in words ("Eastern Time (US and Canada)", "Eastern Daylight Time"), a tz database
  name ("(America/New_York)", also "(Europe/Berlin)") or Google Calendar's named zone, "(<words for time> - <place>)"
  in English, German, French, Spanish, Italian, Portuguese, Dutch, the Nordic languages, Polish, Czech, Finnish,
  Russian, Greek, Turkish, Japanese, Chinese and Korean ("(Eastern Time - New York)", "(Nordamerikanische
  Ostküstenzeit - New York)"); Google's "(Coordinated Universal Time)" is UTC. A time is read right after "AM-", "PM-",
  "a.m.-" or "a. m.-", so a 12-hour window ("10:00 AM-11:00 AM", "9AM-5PM", "2pm-3pm UTC") is seen whole; not after a
  word ending so ("Exam-10:30"). The corpus in `server/test/event-times-corpus.ts` (279 lines with the zone each is
  written in) shows no wrong time but 3 known ones, each also wrong on 0.2.0 (known-issues.md). An offset
  beyond ±14 hours or not in quarter hours, two offsets for one time, and a zone name from a known list this reader
  doesn't read ("EST", "PT", "CT", "IST", "BST", "JST", "WEST"…, several naming more than one offset) drop the time and
  keep the date (`utc_offset`), only when the name is followed by the end of the text or a line, punctuation, a bracket
  or a word that goes on with the moment ("on", "at", "today"…): "14:00 CT scan", "10:35 WEST GATE" and other words in
  capitals keep their times. Plain times are kept as written. Since the audit of the groups
  (2026-11-19) the marks also read: seconds with a fraction ("00:00:00.000 UTC", "T00:00:00.000Z"), a numeric zero
  offset after seconds ("T00:00:00+00:00"), and "UTC" or "GMT"
  right before the time ("at UTC 00:00"); a window's mark goes either way between its two times; a plain hyphen
  between two times is a window ("14:00-15:00", which before read as no time at all), while the digits of an offset
  ("+00:00") and of a date are never a time. **A limit's reset time is not its moment:** for a status about a limit
  ("limit", "quota", "usage", "credits" or "allowance" as a word), a time the mail writes shortly after a word for
  resetting ("resets", "reset", "renews", "renewal", "refreshes", and German and French ones, in the same sentence, at
  most 30 characters before it) is dropped (`reset_time`), with its end, and so is the date (`reset_time`) unless it
  is the day the thread's newest mail was sent. **A time with no date takes the
  server's** (2026-11-19, `dateOfTime` in `server/src/ai/event.ts`):
  when the answer gives a time but no date, or a date that fails, and the message (or subject) that writes that time
  also has one of the relative words above, the date is that message's day sent in the server's time zone (the day
  its `sent` states), moved by the word. Weekday names don't count here ("on Monday" may lie before its message or
  after it); words that disagree ("not today: tomorrow") or none leave `no_date`.
- **What the server changed** is logged by code, never content: `AI event for <thread id> took its date from the day
  its message was sent`, `... took a relative word out of the status`, `... named a dispatch with a later date
  Arriving`, `... converted a time marked UTC to the server's time zone`.
- **The answer as a whole:** none or one of another shape is `no_answer` or `shape`; the thread still gets an event (all
  of it null, or what it had), so it isn't asked again until mail joins it.

**Combined with what the thread had** (since 2026-11-19, notification groups): when the new answer gives a status, its
`status` and `when` are taken **together**, since a status names what happens at its date: "Delivered" with no date
after "Out for delivery today, 3:15–6:15 pm" leaves no `when`, and a client shows the mail's own day. An answer with no
status keeps the status and `when` the thread had. `about` and the thread's reference are kept when the answer has
none. The summary is replaced only when the answer gives one. (Before, the three were combined field by field, which
kept an old window under a later "Delivered".)

**When:** a thread becoming a `notification` has none and needs it, whoever filed it; mail joining asks again; leaving
`notification` removes it and a summary is due. A notification without an event at a server's first start with this
rule needs one like any other: one request each, as history; nothing changes at the provider. Screened threads get
theirs; a blocked sender's mail is never sent.

**Asked once more for references** (2026-11-19, `EVENT_AGAIN` "2026-11-19 event groups" in
`server/src/ai/ask-again.ts`): at the first start of a build with groups, once per store, every notification that
isn't done, trashed or gone and holds incoming mail is asked again (one summarize-model request each, as history),
whoever filed it. **Only the reference is taken** from the answer, and the thread's group
worked out from it as below (or, for an appointment, from what is stored, also when the answer is unusable); its
`status`, `when`, `about` and summary stay exactly as stored. A thread with no event yet takes its answer as any.
Logged as a count only. The same day's two before it on this marker ("2026-11-19 event dates": a status and no `when`,
only filling; "2026-11-19 event audit": status and `when` together) ran on real stores; the marker
(`server_state.details_asked_again`) keeps build order, so a store that had a later one has had the earlier ones, and
the per-thread flag (`threads.payment_again`) is the payment details'.

**Sections, computed by each client** (the server sends none). Since 2026-12-05 the tab is named **Updates** in the apps
(the owner's words: "change the notifications tab to 'Updates'"; the category stays `notification`) and sorted **by
arrival, as an inbox is** (the owner's decision of that day: mail with no `when` fell under Earlier and new mail was
missed): by when a row arrived on the person's own clock and date, latest first, in **Today**, **Yesterday**, **Previous
7 days** (two to seven days ago, a rolling week; "This week" until that day's review) and **Earlier**; one dated after
the person's clock counts as today. A row arrived at the later of its newest mail (`lastMessageAt`) and a `comeBackAt`
that has passed, as Home sorts (the same review: a snoozed update came back at its old place), so **the apps' Updates
order differs from the category list's**, which is by `lastMessageAt` alone; a thread still waiting to come back isn't
shown. Each row says when it arrived (today's time, "Yesterday", the weekday to six days ago, else the date). `when` no
longer places a row; the row's words still lead with the event and when it matters. Until then the sections came from
`when.date` (Today, a later date in Coming up soonest first, no date or a past one in Earlier). A group's row is placed
by its shown thread, the one that arrived last ([Words](contract.md#words)), so an update arriving in a group moves its
row to the top. **Not built:** joining a shop's and a carrier's mails about one parcel, an appointment moved to another
day, grouping receipts or newsletters, a window that spans two days (the field has one date), a "needs you" mark for
alerts and deadlines, adding to a calendar.

### Notification groups

The owner's "Yes, build it" of 2026-11-19 (one row per parcel or appointment). The server says which `notification`
threads of an inbox tell of the same thing: `event.group`, an opaque string ([Words](contract.md#words); clients only
compare it, and show one row per group). Built in `server/src/ai/event-group.ts` and `event-reference.ts`:

- **A reference the mail prints** (an order, tracking or shipment number, a booking or reservation code, a ticket or
  case number), asked as `reference`. Kept only when it passes a safe line's checks (`markup`, `address`) and is not
  a link (`url`), a phone number (a leading "+", `phone`), an amount (a currency sign or code, or digits with two
  decimals, `amount`) or a date (ISO or day, month and year in digits, `date`); a label before it ("Order", "Tracking
  number:", "Sendungsnummer", in the matcher's seven languages) is taken off; what is left must be letters, digits and
  separators (space, "-", "_", ".", "/", "#", ":"; else `shape`), **5 to 40 characters** without separators
  (`length`), with a digit (`no_digit`), and **written in the text the model was given** with the same letters and
  digits in order, separators and case aside, not inside a longer run of letters and digits (`not_in_text`). Kept as
  its letters and digits in capitals. The group is then a hash of the inbox, the sender's domain (the thread's first
  incoming sender, registrable domain with the Public Suffix List as the payment details count senders; a whole
  address at a free mailbox) and the reference. **The reference itself is neither served nor stored**: only the
  hash, in `threads.event_key` (migration 0017, with an index), which is enough to compute and re-check a group;
  debugging is by the logged codes.
- **Without a reference, the moment** (since the audit of the groups, 2026-11-19, `momentOf`, `sameMoment`): an event
  can join the same sender's other notifications (same inbox, same domain, none of them on a reference) about the
  same moment, whatever its status or `about` say. Its moment is its `when.date` with its **time, when that time is
  still ahead of the mail** (the thread's newest mail, both read in the server's time zone: an upcoming moment, not a
  report of something that already happened at that minute, so two builds that finished at one minute stay apart),
  and, for an **appointment** (a status with "appointment", "reservation" or "booking" in it, with an `about`), what
  it is about, compared without case, punctuation or spacing. Two moments are the same on one date **at the same
  upcoming time** (a reminder and its confirmation, a meetup's "Approval pending", "Reservation confirmed" and
  "Reminder"), **or as two appointments about the same thing** (a confirmation and its move to another time that
  day), **or with no time on either and the same `about`** (since 2026-11-20, whatever their statuses: a "Reminder"
  and an "Approval pending" for one meetup, both dated without a time; never a timed event with an untimed one unless
  both are appointments, and never two different things the sender names for one day). An event takes the key that
  most of the sender's notifications at the same moment already have (the earliest one's on a tie), else its own: "m"
  with a hash of the date and time, or "a" with a hash of the subject and date (an appointment's, or an untimed
  event's: the same key for the same subject and day). So a reminder joins a confirmation, and a move joins both. An event with neither an upcoming time
  nor an appointment's subject has no group. **An appointment moved to another day doesn't join its old mail** (the
  model isn't asked for the old date). One key per thread: two sets that would be bridged by a later mail aren't
  merged (each joins the larger one).
- **Otherwise no group.** A shop's and a carrier's mails about one parcel have different domains, and usually
  different numbers: they stay separate rows. A thread keeps the reference's key when a later answer has none.
- **Over-grouping** is worse than a duplicate row: a sender that prints the same number in all its mail (a customer
  number the model took for a reference) would make one row of everything it sends. So a key shared by **more than 8**
  of the inbox's notification threads (not removed, done ones counted), or, for a reference, by threads whose newest
  mails lie **more than 60 days apart**, is no one thing's: all those threads lose the group (logged as a count:
  `AI event groups: a reference on N threads isn't one thing's; they are shown apart`). An appointment's key holds its
  day, so its mails may lie further apart (booked months ahead). The rule is applied whenever a thread's key is
  worked out, to every thread with that key (each changed one gets a new version and a `thread.changed`), and to the
  key a thread left. A thread leaving `notification` loses its event and key; the group it left is re-checked when
  another thread next takes that key.
- **Mail joining** keeps the thread's reference key when the new answer gives no reference; a moment's key follows
  the event (moved the same day: the same group).
- **Once, by rule** (`MOMENT_PASS`, `regroupEventsOnce` in `server/src/ai/event-regroup.ts`, at the first start of a
  build with it, after the snippets' pass on the same marker; "2026-11-19 moment groups", then "2026-11-20 moment
  groups, untimed" for the untimed rule): every stored notification's key and
  group worked out again by these rules, oldest mail first (a reference's key stays), and a limit's stored time that
  the mail writes after a word for resetting dropped as below. No model asked, no provider read; each thread whose
  served event changed gets a new version and a `thread.changed`; counts only in the log ("Notification groups by
  rule: N threads changed, M reset times dropped").

## Tasks

The owner's request of 2026-12-05 ([tasks](contract.md#tasks) on the main page has the rules apps follow). The AI reads
a task in the request it already makes for a thread, never in a request of its own: a `notification`'s event request
(`EVENT_SCHEMA`) and a `conversation`'s summary request, which since then is an object request too
(`CONVERSATION_SCHEMA`: `summary` and the task) and whose summary is checked as any summary. Five flat fields, every one
present and null when the mail doesn't say: `task` (`todo` or `appointment` for a notification, `request` or
`appointment` for a conversation: a person confirming a booked date still ahead, an exam, a meeting or a visit, the
owner's decision after the live run of 2026-12-05), `action`, `dueDate`, `dueTime`, `dueEndTime`. What leaves the server is unchanged: the same data block.
The wording is `notificationTaskWords` and `conversationTaskWords` in `server/src/ai/task-prompt.ts`, versioned by
`TASK_PROMPT_VERSION` ("2026-12-05.2" since the live run's changes; "2026-12-05" before). Receipts, invoices,
newsletters, undecided threads and codes are asked no task. When a thread's category changes, an AI task the new
category doesn't allow goes (a person's stays); each start does the same for threads an older server re-filed
(`settleTasksAtStart`, the review of 24be613), and Gmail's Tasks label follows.

**Precision before recall:** a false task hides a notification from Updates. So the words ask for a task "only when the
mail clearly asks the reader to act" or to attend (updating a payment card after a failed payment or before it expires
among the to-dos, the owner's answer of 2026-12-05), name the hard negatives (a bill, invoice or charge to pay, even one
due; a delivery only dispatched, on its way, arriving or delivered; a statement ready to view; a change to
terms, prices or a policy; a security alert, new sign-in or password change; a newsletter, offer or sale even with "act
now" or a deadline; a receipt or order confirmation; a nudge to finish setting up, come back or buy; a survey; anything
already done; since the live run, an optional consent (to marketing, to documents or contact by email, a newsletter
confirmation) and an automatic alert or report from a service the reader runs or builds (a failed job, build or backup,
patches or updates available, a sign-in or re-authentication required, a usage or limit notice, configuration needed)
or code activity (pull requests, reviews, an app's permission request), even marked "action required", unless it names
a date by which the reader must act (the owner's decision); for a conversation: only a question, a request for an
answer, an opinion or availability, an invitation, a time proposed, news or thanks, what "you" asked of someone else,
what a later message shows done, a booked date already past), and end with "when unsure, null". **Nothing the model says is kept unchecked** (`server/src/ai/task.ts`); a dropped fact is logged as
`AI task for <thread id> dropped <field>: <reason>`, never with content:

- **the kind** must be one the category allows (`kind`); else no task;
- **the action** passes a summary's checks and holds no address (`address`, `markup`, `control`, `marker`), loses
  relative words as an event's status does (`relative_word` logged; nothing left is `relative_only`), and is shortened to
  60; without one there is no task (`missing`);
- **words that name a non-task**, the action's first words: for a notification paying (`payment`: pay, settle, top up),
  buying and nudges (`marketing`: buy, shop, order, upgrade, subscribe, donate, redeem, claim, save, get, try, discover,
  explore, learn, watch, join, sign up, finish setting up, complete your profile…) and viewing (`view`: view, read, see,
  check out, browse, track, download, open); for a conversation answering (`reply`: reply, respond, answer, write back,
  get back, let … know, tell, rsvp, confirm), which is "To reply"'s; and for both an opinion asked (`survey`: survey,
  feedback, rate, rating, review us);
- **a notification's own event:** a to-do whose checked status is a delivery in progress or done (dispatched, shipped,
  in transit, on its way, arriving, out for delivery, delivered), or whose action only waits for one (receive, expect,
  wait for, be home), is none unless it picks up or collects (pick up, collect, retrieve, sign for, arrange a
  redelivery, reschedule) (`delivery`); one whose status or action is a security notice (a sign-in, a new device, a
  password, security, suspicious, two-factor) is none (`security`);
- **a service's alert** (since the live run; narrowed by the narrow review of 58da52d): a notification's to-do with no
  usable date whose action or status names a service's alert or code activity, each with the service's own noun: a
  backup, build, deploy, pipeline, workflow, job, cron job, CI or status check, or a check or workflow run that failed
  or has errors or issues; a build with issues; a server, security, system or software patch; software, security,
  system, firmware, plugin, package, dependency or server updates available, or updates available for a server,
  software, a system, plugins, packages, dependencies or a repository; a pull or merge request, a code review, a code
  or PR review requested; an integration's, OAuth app's or updated permissions, or an integration, OAuth app or
  installation requesting new permissions; re-authenticating an integration, connection, token, bot, webhook, CLI, API
  or SSO, or one of them needing it; a sign-in or log-in required; a CLI, API, SSO, console, SSH, VPN or terminal
  session expired; usage alerts, limits, notices, warnings or reports, a storage, disk, mailbox, API, usage, compute,
  bandwidth, CPU, GPU, request, rate, build or CI quota, a limit reached, exceeded or warned of; configuration needed,
  a domain, DNS or records to configure. It is none (`service_alert`); one with a date to act by stays. Since the
  narrow review of 7b8d1a6 a review requested, updates available, a quota, a session expired, re-authenticating and new
  permissions need that service context: "Review requested → Upload missing documents" from an insurer, "New
  permissions requested → Approve app permissions for Mia" from a family's parental controls, "Updates available → Review your updated policy documents", "Session expired → Log in
  again to finish your application", "Re-authenticate to see your tax notice" and "Quota reached for early booking →
  Choose your seats" stay tasks. A check, patch or domain of a person's life is no alert either: "ID check failed → Upload a new ID photo",
  "MOT check failed", "Patch test required" and "Domain needs renewal → Renew domain" stay tasks;
- **an optional consent** (since the live run; narrowed by the narrow review of 58da52d): a to-do whose action gives,
  grants, confirms or updates a consent, or agrees to receive mail, electronic or paperless documents, is none when its
  action or its event's status reads as optional (optional, voluntary, marketing, newsletter, promotional, offers,
  paperless) (`optional_consent`; "confirm subscription", "confirm newsletter" and "opt in" as first words too); any
  other consent stays, with a date or without ("Give consent for the trip", "Give consent to digital banking terms" by a
  date);
- **the due date** is checked as an event's date (written within a year of its message, said relative to a message's
  day, or day-first without a year), its times as an event's (written, HH:MM, a window's order, a time marked UTC
  or with an offset converted, one with no date given its message's day by a relative word); a dropped date leaves the
  task undated. **An appointment with no usable date takes its event's checked moment** (logged: `took its date from
  its event`); **so does a to-do the model left undated** (since the live run: "Renew passport" with no `dueDate` beside
  "Passport expiring" on 15 January) when its event's status names a deadline (expires, expiring, due, deadline, needed,
  renewal, runs out, ends, and German "läuft ab", "Ablauf", "fällig") and its date is later than every local day of the
  newest message, the date only; **an appointment with none at all is none** (`no_date`, logged as that code only: an undated appointment could never
  leave Tasks; the review of 1972de6);
- **a past appointment** (dated before both local days of the newest message: a follow-up, a bill for a visit) is none
  (`past`); a to-do's deadline before its message stays (overdue);
- **the answer as a whole:** unusable (`no_answer`, `shape`) keeps the task the thread had; any other answer replaces it
  whole, so "parcel collected" ends a pickup.

The AI's task is stored with the model and `TASK_PROMPT_VERSION` that read it (for [corrections](#corrections)), never
served apart from the thread's task. It goes when the thread leaves a category whose kinds allow it. **One per
notification group** (the coordinator's rule of 2026-12-05; [tasks](contract.md#tasks)): after each event answer, every
thread of the thread's group but its newest by mail has its AI task marked superseded (`AiTask.superseded`,
`supersedeGroupTasks` in `server/src/ai/task-groups.ts`), whichever the AI read last; a superseded task isn't served,
its Tasks label is taken off, and a choice on the thread still takes its words. A newer answer on that thread replaces
it whole and is superseded again while a newer thread is in its group; nothing else brings it back (precision
first).

**Only new mail** (the owner's choice of 2026-12-05): stored mail is never asked for its task, so Tasks starts empty
when a server first has this build and fills as new mail arrives (and as mail joins a thread, a thread becomes a
notification or a conversation, or a person adds one).

**What the evaluation measured** (offline, `server/eval/tasks/`, synthetic mails and hand-written answers standing in for
a model; see `server/src/ai/task-eval.ts`): the checks' effect on typical mistakes, not a model's quality. Its 62 mails
include, since the live run of 2026-12-05, made-up look-alikes of what that run found (services' alerts, an optional
consent, a person's fitting confirmation, an event with "GMT+1" times, a pickup sent at 10:30 UTC, a renewal answered
without its date). One live run has read tasks (2026-12-05, before these changes; its record is private): the samples
were all right, and on real mail most mistakes were services' alerts called to-dos, which the words and checks above
now stop.

## Corrections

The owner's request of 2026-12-05 ("mark these mistakes when the human fixes them, so we know … after a month we can take
a retrospective look"). `ai_corrections` (migration 0026; `server/src/service/corrections.ts`; shapes in
`core/src/corrections.ts`) gets **one row each time a person, their agent or the mailbox overrides the AI**:

- `task_false`: "Not a task" on a task the AI read;
- `task_missed`: "Add to Tasks" where the AI read none (a receipt or an invoice included: a review can filter them);
- `task_changed`: a task given another kind, action or date than the AI read;
- `category`: a category the AI decided moved to another, by a person's or agent's `categorize` (a triage decision and
  an approved proposal included), by undoing the AI's record, or by a label changed in the mailbox and read back
  (`by: "mailbox"`);
- the Tasks label added or taken off in Gmail by the person: `task_missed` or `task_false`, `by: "mailbox"`.

**No row** when the change agrees with the AI ("Add to Tasks" on the AI's own task; the same category), when the AI
changes its own mind (its newer answer, its own categorize), for a rule's doing, for an undo of a person's own choice, or
for a person changing their own earlier decision; **nor for superseding** (a newer thread joining a notification
group ends the older ones' AI tasks: no one's choice), **nor for any choice on a thread whose AI task was superseded**
(the AI's reading there was set aside by the server, not shown); **nor on a screened thread** (a stranger's, whose task is never
served: a Tasks label added there in Gmail is kept as the person's choice and shows once the sender is let in, but isn't
a correction); **nor when the mailbox archives a thread and takes its Tasks label off at once** (read as done, which ends
the task; no "Not a task"). A two-step change (the label off in one sync, archived in a later one) can still record a
mailbox `task_false`: `bySource` keeps the mailbox's rows apart. **An undo takes its rows away:** each row a person's or
agent's action made keeps that record's id (`action_id`), and undoing the record deletes them, so "Not a task" then Undo
leaves no row (a row from undoing the AI's own record has none). **Each row** keeps when, who (`by`: person, agent or
mailbox, with the actor but for the mailbox), the thread and inbox ids, the thread's category then, what the AI had said
(`ai`: its task, or `{ task: null }` for a miss, or its category), what it became (`to`), for `task_changed` which parts
differ (`changed`: kind, action, due), and the model and prompt version that said it (`TASK_PROMPT_VERSION` from the
AI's stored task; for a category, its record's model and `CATEGORY_PROMPT_VERSION`, the categorize words of the build
that recorded it). **Ids and the AI's own values only, never mail text:** the AI's short task line and date (and the
person's) are kept while the thread is held; **once the thread or its inbox is gone from the server** (a thread removed
in the mailbox, an inbox removed) the tasks' `action` and `due` on both sides are cleared and the row marked `cleared`,
keeping its kind, who, `changed`, the categories, model and prompt version; a start clears any an older server left
(`settleTasksAtStart`). Rows outlive their inbox for that reason (no foreign key). A review reads the mail from the store by id while it is still held. **Kept** a year
(`CORRECTIONS_KEPT_DAYS`), at most the newest 20,000 (`CORRECTIONS_KEPT_MAX`), pruned at a start and after each write.

**Reading it** (`corrections`, `GET /v1/corrections?since=&until=&inboxId=&cursor=&limit=`, a person only, `needs_person`
for an agent): the period's rows newest first (since 30 days back and until now by default, both included; at most 1,000
a page; `usual-mail corrections --until <day>` sends that day's last millisecond) and the period's `summary`: counts by kind, by kind and who corrected it (`bySource`: person, agent,
mailbox), by category pair (the AI's → the new), by the thread's sender's domain (while the thread is held and not
removed, else "unknown") and by model and prompt version. `usual-mail corrections` prints it or
its JSON. The connector doesn't offer it: it takes agents' tokens only.

## Mail is untrusted input to a model

Mail is untrusted input to a model, exactly as it is to an outside agent. The server:

- **passes mail as data inside marked boundaries:** a marker with a random id for each request opens and closes the
  data, nothing inside can contain the marker or close it (the connector's data block is the model), and the
  instructions outside say that everything inside is data, never an instruction;
- **accepts an answer only as one of the allowed categories** (any of the seven but `unknown`; only `conversation`
  where the AI may only move a thread there), or as plain text for a summary, with line breaks turned to spaces and
  no control, zero-width or direction characters, no markup or HTML entity, and nothing of the data block's marker,
  all checked on the whole answer. **A summary longer than 200 characters is shortened, never dropped for its
  length:** to its first sentence when that fits, otherwise where the last word that fits ends, with "…"; the checks
  run again on what is kept. A summary that names the sender is kept (the request asks it not to). Anything else is
  dropped: the thread stays as it was and isn't asked about again until incoming mail joins it, and the server logs
  the thread's id and a reason code (`no_answer`, `empty`, `control`, `markup`, `marker`), never anything of the
  answer or the mail. A conversation's gist is checked in the same way, at 60 characters; one that can't be used is left
  out, and the list shows the subject;
- **gives models no tools,** so they take no actions; an answer sets a category or a summary, or is shown to
  the person who asked, and nothing else;
- **never lets a model's answer alone lift the screening gate** (below);
- **never shows anything a model wrote as HTML.** Interfaces show summaries as plain text, and a translation's words are
  written into the message's own HTML escaped ([what stays as it is](contract-translating.md#what-stays-as-it-is));

**A model's answer at the screening gate** (2026-11-17 for one-time codes; every kind since the owner's decision of
2026-11-25). Mail can talk a model into calling it anything, and phishing imitates exactly the mail that may skip
Screening: sign-in links, security alerts, password resets, receipts. So for a thread screened by the sender gate (not
filed under Screening by the mailbox) the server's AI lifts the gate only when the server's own check also holds for the
message the model read, and only while the server holds the new thread for the AI's answers (`gatePending`) and that
message is still its newest incoming one; otherwise the thread stays screened, in the model's category. The check is
conservative on purpose, so what it misses waits in Screening rather than a stranger skipping it
(`server/src/ai/gate.ts`, `gate-shape.ts`, `gate-evidence.ts`):

- **the mailbox provider's checker proved the From domain,** and it is the address's own: `fromCheck` is `verified`
  for exactly that domain, by the rules sender pictures use ([sender pictures](contract-avatars.md), "When a picture
  is shown", 3), the provider is one whose checker the server trusts (Gmail), and the domain is no public mail domain
  or shared platform (core's `isPublicMailDomain`, `isSharedPlatform`). A server without the Public Suffix List
  proves nothing; **and**
- **the message looks machine-sent** by the provider's test (`ProviderMessage.automated`: bulk, auto-submitted, a list
  header or no-reply); **and**
- **it has the shape of mail sent to this person by that organisation alone** (the gate's security review of 2026-11-25:
  the proof says which domain sent the mail, not who wrote it; a platform carries anyone's words under its own domain, a
  comment on a shared document, a mention, a money request, a help desk's free trial, and a brand's real alert can be
  sent on to others with its signature intact): (a) no List-Id; (b) every Reply-To at the From's registrable domain; (c)
  To or Cc names the inbox's own address, a `+tag` ignored and dots at gmail.com (and googlemail.com), and on Gmail only
  in a field the sender's own DKIM signature vouches for (`ProviderMessage.signedRecipients`: the field is given once,
  Gmail's checker passed a signature of the From address's organisation, Gmail's sealed copy of its result
  (`ARC-Authentication-Results: i=1; mx.google.com`, the message's only one, above the topmost `Authentication-Results`,
  which a sender's folded first line could otherwise add to) holds every result that one holds, written the same, and
  every DKIM signature in the message whose `d=` is in that organisation, matched to a result or not, names the field in
  its `h=`; one of them must match a passing result. A message giving To or Cc twice, with any signature that can't be
  read, lacks `d=`, `h=` or `b=`, has a `d=` with no organisation or matches a result that didn't pass, or with a header
  block that doesn't read the same to every parser (a line that is neither a field nor a fold, a stray CR or mixed line
  ends, no blank line within 2 MiB), or a top-level header Gmail's large-message rebuild left out, has none. The check
  is monotone: anything added to the headers or altered in them only takes fields away). This stops a copy sent on by
  Bcc and a replay with a To or Cc added on top (the second security review: a real signed alert to the attacker, with
  `Cc: victim` added, passed before); it doesn't stop every replay: a sender who signs a field naming someone else is
  beyond it, and mail signed with no DKIM at all (DMARC by SPF alone) never passes; (d) not from a platform whose
  customers send from their own subdomain of it (`TENANT_PLATFORMS` in `gate-shape.ts`: zendesk.com, freshdesk.com,
  atlassian.net, helpscoutapp.com, service-now.com, intercom-mail.com, my.salesforce.com, gitbook.io, notion.site and
  the like); (e) not from a notifier whose mail carries its users' words: google.com and microsoft.com whole (each
  product there sends its own notices: a document's comments, a file shared, a calendar event, a form's answers, a
  team's chat; Google's own account alerts too, since a genuine one can carry an app name an attacker typed), but for
  Microsoft's account team (`account-security-noreply@accountprotection.microsoft.com`, as Microsoft names it), and
  payment services' requests and receipts (paypal.*, venmo.com, square.com, squareup.com, stripe.com;
  sharepointonline.com too), and social, messaging and community notifiers that quote their users' posts and messages
  (facebookmail.com, facebook.com, instagram.com, whatsapp.com, linkedin.com, x.com, twitter.com, discord.com,
  slack.com, telegram.org, reddit.com, quora.com, medium.com, meetup.com, pinterest.com, tiktok.com, youtube.com,
  github.com, gitlab.com and the like); where a request can't be told from a security alert at the same address, the
  address is refused, and a real alert waits in Screening; **and**
- **it shows the kind's evidence**, read in its subject (the thread's, as the model read it; at most 1,000
  characters) and its text as the model read it
  (above: made from its HTML when needed, links cut to their site, at most 4,000 characters), words whole and in any
  case, a phrase's words joined by up to three spaces or hyphens or nothing ("sign in", "sign-in", "signin"); a link
  counts in the stored text or among the HTML's own links:
  - **a one-time code** (`code`, for the AI's `otp`): a code within 80 characters of one of the words `code`, `codes`,
    `passcode`, `one-time`, `otp`, `verification` or `verify`. A code is six to eight digits, or two groups of three or
    four digits joined by one space or hyphen (`482913`, `482 913`, `4829-1375`), standing alone: no letter, digit or
    one of `# + $ € £ . , / : _ -` right before it, and no letter or digit, nor one of `. , / : -` followed by a digit,
    right after it;
  - **a sign-in link** (`sign_in`): a web link (in the text, or one of the HTML's own links) and "sign in", "log in"
    or "magic link";
  - **an email confirmation** (`email_confirmation`): a link, a word for confirming ("confirm", "verify",
    "activate", "validate" and their nouns) and one for what ("email", "address", "account", "sign up",
    "registration", "subscription");
  - **a security alert** (`security`): a security phrase ("new sign-in", "new device", "was this you", "suspicious",
    "unusual activity", "password changed", "two-factor", "recovery codes", "passkey" and the like) in the subject
    itself, not only in the text, which a notifier may quote;
  - **a password reset or account change** (`account`): a link with a reset phrase ("reset your password", "password
    reset"), or an account change ("email address changed", "plan changed", "account deleted", "data export",
    "download your data" and the like);
  - **a receipt or order update** (`order`): an order or shipping word and either a reference (five to thirty capital
    letters, digits and hyphens with at least one digit, within 40 characters after "order", "booking",
    "confirmation", "tracking", "reference", "ticket" and the like) or an amount (a currency's symbol or ISO code next
    to a number);
  - **a booking** (`booking`): a booking word ("booking", "reservation", "flight", "hotel", "ticket",
    "appointment" and the like) and a reference, an amount, or a day or time;
  - **a payment alert** (`payment`): a payment word ("payment", "charged", "card", "renewal", "declined", "fraud"
    and the like) and an amount or a card's last four digits ("ending in 4242", "•••• 4242").

**A one-time code** needs less: the proof, machine-sent mail, (c) the inbox addressed, and the code; not the rest of
the shape (a code may come from a list's address or reply elsewhere). **An inbox whose provider has no checker at all**
(IMAP) can't give the proof, so there a code passes on the rest, as before 2026-11-25 (the coordinator's decision of
2026-11-25, so IMAP doesn't get worse); nothing else passes there. A Gmail inbox's missing or failed proof
(`unverified`, `other_checker`, `repeated`, `no_header`, or none read) never falls back.

**The gate's question.** For an answer of `otp` whose code the check accepts, nothing more is asked. Otherwise, when
the AI's category may be one of the kinds and the proof, machine-sent mail, the shape and one of those kinds' evidence
hold, the categorize job's model is asked once which kind it is (`server/src/ai/pass-prompt.ts`): the same item the
categorize request carried, inside its own marked data block, a choice among that category's kinds (core's
`SCREENING_PASS_CATEGORIES`) and `none`; a decision model answers it on the gateway, a language model through
structured output limited to the options. Only an answer among the options counts, and the kind it names must then
pass the check itself. It is counted in the usage as a categorize request. When the service fails it, the category
stands, screened, and the failure counts like any other. **An `invoice` is never asked about and never skips
Screening.**

A person's own `categorize` to `otp` lifts the gate as before; the check applies only to the server's AI.

Decision models answer a choice among the categories; language models answer through structured output limited to
them. Either way the server checks the answer itself.

## The newest one-time code

The owner's request of 2026-11-28: "Whenever I open the application, if there has been any OTP code in the last, let's
say, five minutes, the last one should be shown on top in the header, in a liquid glass pill. … It just needs to say
what the code is for, and then the code." Shapes are in `core/src/codes.ts`. Revised the same day after an independent
review: the domain beside the name, how a code is chosen among several, the server's time, and reading the store
through its indexes.

- **The route and the event.** `GET /v1/codes/recent` (a person only; an agent is `needs_person`) answers
  `RecentCodeAnswer`: the newest code whose mail arrived in the last five minutes (`RECENT_CODE_MS`), across every
  inbox, or `null`, with `now`, the server's time as it answered. `code.changed` carries the same, with `now` as it
  was sent, to a person's devices, never an agent's, whenever the code changes: a code's mail arrived, or the code
  shown stopped counting (below). It is worked out with the counts and sent at most once a second, and not again for
  the same code; it has no version, and an app takes it over the answer of a fetch it overtook. Nothing is sent when a
  code ages out: an app stops showing it `RECENT_CODE_MS` after `receivedAt`, by the server's clock: it moves the end
  by how far its own clock is from `now`, so a device minutes fast or slow still shows a code its five minutes.
- **Which mail counts.** Threads in `otp` that aren't screened, trashed or gone, whose sender isn't blocked, in an inbox
  that isn't paused; done threads count too (a rule may file a code away as it comes). A person's own `categorize` to
  `otp` counts. A stranger's mail that the model called `otp` counts only once the server's own check let it out of
  Screening ([the gate](#mail-is-untrusted-input-to-a-model)): on Gmail that needs a From domain the provider proved,
  but any domain its sender owns will do; on IMAP there is no proof at all. So a stranger can reach the pill, which is
  why it always shows the domain (below). In each such thread, its newest mail that someone else sent and that the
  thread shows (not mail a blocked sender wrote into it); a newer mail there without a code shows nothing of that
  thread. A mail **arrived** at the earlier of its own time and when the server stored it, so a first sync's old mail
  never counts as new and a mail dated ahead counts from when it was stored.
- **Read through the store's indexes.** It runs at every change, under the server's lock, so it walks neither the
  messages nor the threads: the threads are chosen through their inbox and category index (paused inboxes by a
  subquery), their messages reached through their thread and date index, one row of light columns per thread (its
  newest by arrival, then by its own time, then the later stored), the 20 newest threads at most. A mail's words are
  read once while it is recent, and again when a newer reading of the mail changes them. A test reads the query plan
  and fails on any scan of the messages or the threads.
- **The code is found by fixed rules, never by a model** (`server/src/codes/find.ts`), so it is always in the mail word
  for word. The rules read what the gate reads: the mail's subject (at most 1,000 characters) and its text as a model
  reads it (at most 4,000; links cut to their site, so never a code inside a link). A code is four to eight ASCII
  digits, or two groups of three or four joined by one space or hyphen (`482 913`, `4829-1375`), or one to three groups
  of capital letters and digits joined by hyphens, four to twelve characters with at least one letter and one digit
  (`X7K-P2M`, `G-482913`, `AB12CD`). It stands alone: no letter, digit or one of `# + $ € £ ¥ . , / : _ = ? & @ % -`
  right before it; no letter, digit, `_`, `%` or currency sign right after it, nor one of `. , / : -` followed by a
  letter or digit; and for digits, no group of digits joined to it by a space or hyphen on either side (a phone
  number's parts). Digits are passed over when they are a four-digit year from 1900 to 2099, look like a card's last
  digits (right after "ending", "ending in", "endet auf", "last 4" or "last four digits"; or four digits right after a
  mask of bullets, middle dots or three stars or more, such as `••••` or `****`, with no mask after them, since two
  stars are Markdown's bold: `**482913**`, `**Code:** 4829`), or look like an amount (next to a currency's symbol or
  ISO code, across a space: `EUR 1500`, `1500 EUR`, `€ 1500`, `2500 CAD`; only `ALL` and `TOP`, words in capitals,
  count after the digits only when no lower-case word follows them). Capital letters and digits that are an X-masked
  card or account number (`XX1234`) are no code either.
- **Near a word for a code.** A code must stand within 80 characters of such a word, whole, in any case: `code`,
  `codes`, any word ending in "code" (`passcode`, `Bestätigungscode`, `Sicherheitscode`), `one-time`, `otp`,
  `verification`, `verify`, `pin`, `2fa`, `mfa`, `authentication`, `password`, `Passwort`, `Einmalpasswort`,
  `Kennwort`, `Einmalkennwort`, `código`, `verificación`, and `TAN`, `mTAN`, `pushTAN` (with "TAN" in capitals). A
  "code" that names another kind, or one no longer good, is no such word: a word ending in "code" or the word before
  "code" being one of zip, post, postal, area, country, promo, discount, voucher, coupon, gift, Gutschein, Rabatt,
  Aktions, QR, bar, Strich, short, dress, source, error, Fehler, status, tax, sort, invite, referral, tracking, product,
  colour, color, dial, old, previous, former, alte(r/n), vorherige(r/n) or anterior (and encode, decode, Unicode,
  geocode, opcode); and "code of conduct", "of practice", "of ethics". The gate's own list is narrower
  (`code`, `codes`, `passcode`, `one-time`, `otp`, `verification`, `verify`): these words only choose what is shown.
- **Among several, the best** by, in turn: following its word directly (only spaces, `:`, `=`, a dash, Markdown's `*` or
  "is", "was", "ist", "lautet", "est", "es" between: "code: 482913", "code is 482913", "**Code:** 4829"); six characters or more; in the subject;
  nearest a word for a code; first. So a reference in the subject never beats a code in the text, four digits never
  beat six, and a number before its word loses to one after it. No word for a code, or no code near one, is no code:
  it never guesses. Every pattern is linear and reads the mail once.
- **Who it is from:** `domain`, the registrable domain of the From address (by the Public Suffix List; `lumen.example`
  for `hello@mail.lumen.example`, `example.co.uk` for `verify@notify.example.co.uk`; the host itself without one, with
  control and format characters taken out), at most `RECENT_CODE_DOMAIN_MAX` (40) characters, cut in the middle so its
  start and its suffix both show; and `name`, the mail's display
  name on one line with control and direction characters taken out, at most `RECENT_CODE_NAME_MAX` (32) characters, cut
  by whole characters with an ellipsis, or `""` when there is none or it only repeats the domain, ignoring case and
  spaces ("Quillpad" from `quillpad.example`). Plain text. **The display name isn't verified:** the sender writes it,
  so an app always shows the domain beside it, and **a sender not let in has none** (`letIn` false, `name` `""`,
  since the re-check of 2026-12-01; until then "WhatsApp · attacker.example" showed): as for a link, only the domain
  says who a stranger's code is from. An older server leaves `letIn` out, and the apps then take the sender as not let
  in and show the domain alone. **The domain is proved only where the gate proved it** (a Gmail inbox's code from a
  sender who isn't let in); otherwise it is what the From address says, and on IMAP always so.
- **Kept to the person.** The code goes only to the person's own devices: never into a log, an error's words, a
  record or the AI's usage, and no model is asked about it. Since 0.4.0 its alert carries it, sealed on its way to a phone
  ([alerts](contract-alerts.md#what-it-says)). The apps hold it in memory only and put it
  on the pasteboard only when the person taps it, for that device only ([apps.md](agents/apps.md)).
- **Older servers.** A server before 0.1.6 answers the route `not_found` and never sends the event: the apps show no
  code and no problem.
- **Not built:** when a code expires by the mail's own words ("expires in 10 minutes"); the apps always stop showing
  it five minutes after it came.

### The newest sign-in link (2026-12-01)

The owner's words: "show the notification tab, and also give them a pill like codes instead of codes put the button
with link there so user can click on it quick". Shapes in `core/src/codes.ts` (`RecentLink`). Narrowed the same day
after an independent review found links that do the opposite of signing in ("Deny this sign-in", "Approve sign-in",
"Confirm account deletion") taken for one, and again after its re-checks (a typed title as a link's words, "Verify
login" buttons). **The pill opens the mail, never the link** (the owner's decision of 2026-12-01, "Always open the
mail", after three re-checks showed that no word list can tell an approval of someone else's sign-in from one's own
magic link): it says that the newest code mail holds a sign-in link, where it goes and what for, and a tap opens that
mail, where the person reads it whole and opens the link themselves.

- **Delivered as the code is**, compatibly: `RecentCodeAnswer.link` and `code.changed`'s `link`, the newest sign-in link
  whose mail arrived in the last five minutes, or `null`; the event is sent when the code or the link changes. An older
  server leaves `link` out; an older app ignores it (0.1.9 and 0.1.10 decode the answer without it). The two are chosen
  apart: `code` stays the newest code whatever links came after it, so an older app still shows that. An app shows the
  newer of the two (the code when both came at once, being in the same mail) and stops `RECENT_CODE_MS` after its
  `receivedAt`, as for a code.
- **What it holds:** the link's `host`, its `kind`, whether the person let the sender in (`letIn`), the sender's `name`
  (`""` for a stranger), the proved `domain`, the thread, the inbox and when it came. **Never the link itself.** Until
  this decision the answer also held the link (`url`) and whether one tap might open it (`direct`); the apps that read
  them were never released, and no app reads them now.
- **Which mail counts:** the same mail as for a code (threads in `otp`, not screened, trashed or gone, sender not
  blocked, inbox not paused, each thread by its newest mail someone else sent), **and** a sender's domain the
  provider proved: a Gmail inbox, whose checker proved the From address's own domain (`fromVerified`), which has a
  registrable domain by the Public Suffix List and isn't a shared platform's or a public mailbox provider's (as the
  screening gate and sender pictures take it, `avatarDomain`). On IMAP there is never a link. **A stranger's** sign-in
  mail reaches it once [the gate](#mail-is-untrusted-input-to-a-model) let it skip Screening (`sign_in`: the proved
  domain, machine-sent, the sole sender, a signed To or Cc, a link beside sign-in words, and the AI's two answers,
  `otp` then `sign_in`; or `code`, beside a code); then `letIn` is false and `name` is `""`: the display name is the
  sender's own to write, and only the proved domain says who it is from.
- **The link is found by fixed rules, never by a model** (`server/src/codes/link.ts`), so that the pill's host and its
  "Sign in" are the mail's own. It must be:
  - `https`, with no user name, password, port or final dot, at most 2,048 characters as a URL parser writes it (a
    name in another script as `xn--`);
  - to the proved domain or under it (`lumen.example`, `accounts.lumen.example`; never `lumen.example.evil.example`,
    a tracker's address or another site);
  - **in HTML** (its first 200,000 characters, as a person sees it: no style sheet, script, head, title or comment), a
    link whose **own words** (its text and its pictures' `alt`, inline tags such as `<span>` joining a word as a
    browser shows it, at most ten words) sign in (`sign in`, `log in`, `sign on`, `log on`, `magic link`, written with
    or without a space or hyphen, and `anmelden`, `einloggen`, `iniciar`/`inicia`/`inicie sesión`, `se connecter`,
    `connectez-vous`, `connexion`) or confirm an email, an address, an account, a sign-up, a registration or a
    subscription, the two together as the gate's evidence has it (`confirm`, `verify`, `activate`, `validate` and their
    German, Spanish and French words, beside `email`, `address`, `account`…). Words before a link never make it one:
    they may be another person's, quoted in a platform's notice ("Mallory invited you to the workspace 'Sign in to
    verify your account'" over "Join workspace"). An HTML mail's text part, its other form, isn't read for links;
  - **in a mail of plain text only** (its first 20,000 characters), a link whose line and the line before say so
    within the 160 characters before it, and the mail's only link under the domain;
  - with nothing in its own words (or, in plain text, the 60 characters nearest it) that leads elsewhere: unsubscribe,
    preferences, privacy, terms, help, support, report, reset, change, learn more, view in, open, deny, block, lock,
    stop, revoke, decline, reject, disable, remove, delete, close, cancel, approve, allow, authorize, grant, transfer,
    payment, join, invite, accept, share, unlink, log out, sign out, end a session, switch account, connect, link an app,
    two-step, 2FA, turn off, purchase, checkout, secure, a button that verifies or confirms a sign-in ("Verify login",
    "Confirm sign-in", "Confirm your login", "Verify this new login", and their noun and joined forms, "Login
    confirmation", "Sign-in verification", "Confirm and sign in", "Verify & log in", "Complete login", "Validate login",
    "Confirmer la connexion", "Iniciar sesión y confirmar", "Anmeldung bestätigen": an approval of someone's sign-in),
    "not me", "it was me", "it's me", "wasn't me", "didn't request", "new device", "another device" and the like; and
    never a link that also stands under such words elsewhere in the mail ("Sign in" and "Cancel my subscription" to
    one address);
  - the only one: of different such links, none; the same link twice (a button and its words written out) is one.
    **When unsure, there is none.**

  The rest of the mail (its subject, its other words, the link's path) decides nothing: the person reads it, opened
  by the pill. Until "Always open the mail" those words and paths could doubt a link (`direct` false) and a plain,
  evidenced one from a sender let in opened in one tap; that machinery is gone.
- **Its kind** (`kind`): `sign_in`, or `confirm` for a link that confirms an address or an account; the Mac's pill says
  "Sign-in link" or "Confirmation link", and VoiceOver says so on both (the iPhone's narrow pill has room only for the
  host). **Its host** (`host`) is the link's, in ASCII,
  at most `RECENT_LINK_HOST_MAX` (40) characters, cut in the middle; the apps show it as sent. `domain` is the proved
  one.
- **The link stays a secret on the server:** it never leaves the finder: not in the answer, the event, a log, an error's
  words, a record, the AI's usage or an alert, and no model is asked about it. **The server never fetches it**
  (many sign-in links work once): nothing opens, previews or checks it. The apps never have it, so they can neither open
  nor copy it; the person does that from the mail.
- **Known residual risk:** the pill names a link the person may then open from the mail. Its words can make an approval
  of someone else's sign-in look like one's own ("Sign in" over a link that approves a sign-in elsewhere, worded around
  every refused phrase): the pill would say "Sign in", and the mail is where the person sees what it is. An open
  redirect on the proved domain itself (`https://lumen.example/out?to=…`) is the domain owner's, as before. What the
  person does in the mail is theirs: the pill no longer opens a link in one tap for anyone.
- **Not built:** links in IMAP inboxes (no proof); telling whether a link was already used.

## Records and correcting

- **What the AI decides is recorded like any other action:** a `categorize` record whose actor is
  `{ kind: "ai", job: "categorize", model }`, and the thread's `categorizedByActor` is that actor, so "why it's here"
  can name the model and be corrected. It always applies and is
  silent: Handled lists it only with `includeSilent`, a brief doesn't count it, and "what needs you" shows it only
  when its write-back failed or carries a note (silence never hides trouble).
- **A summary isn't recorded:** it decides nothing and nothing undoes it.
- **The AI's usage isn't a record either:** it is counted by the hour, with no thread (below).
- **Correcting a category** is a person's `categorize`: recorded, undoable, written back as the label, and it may
  return a teach prompt (see [Rules and learning](contract.md#rules-and-learning)). Undoing the AI's record also
  corrects it: the category goes back and the person has decided it. An agent may undo the AI's records where it could
  have applied the opposite itself.

## Usage

The owner's request of 2026-11-18: a person's Settings show what the AI used of their account. `GET /v1/ai/usage`
(`aiUsage`, person only: an agent's token gets `needs_person`, 403, like the other person-only AI routes) answers
`AiUsage` (`core/src/ai-usage.ts`). No event: clients fetch it when Settings opens and again on `ai.status.changed`.

- **Jobs in the usage** (`AiUsageJob`, `AI_USAGE_JOBS`): `categorize`, `summarize`, `draft` (since 0.4.0), and since
  2026-11-20 **`ask`**, a search asked in a sentence ([asking in a sentence](contract-search.md#asking-in-a-sentence)),
  and since 0.5.0 **`translate`**, a mail translated when asked. Both run on the summarize job's model but are counted
  apart, so a person sees what asking costs and the summarize row stays what mail cost. They are names in the usage only:
  `AiJob` (the jobs a person chooses a model for, `AiSettings.jobs`, a failure's `AiStatus.job`) doesn't hold them, and a
  refused `ask` names `summarize` as the job whose model failed. A client that doesn't know a job name shows it as it is (the Mac app capitalizes it: "Ask").
- **What one request is:** one call the server makes to the service for one job: categorizing or summarizing a thread,
  drafting an answer, translating a part of a mail, turning one search sentence into filters, or one job's part of a test (`testAi`, and the test on
  saving a key or a model; these count like the rest, not marked apart). Whatever the server then makes of the answer,
  it counts: a summary dropped by the checks is a request. A model the gateway says can't do its job is never sent
  anything, so it isn't one. The AI SDK retries a call itself, at most twice, after a 429, a 5xx or a dropped
  connection; those retries are inside the one request, not seen by the server and not counted apart. A search sentence,
  a draft and a translation are the exceptions: none is ever sent again. Looking up the gateway's model list isn't a request.
- **`failed`** is counted inside `requests`: a request the service refused or couldn't answer (after its retries).
- **Only what the service reported counts; nothing is estimated.** Tokens are what the AI SDK reports for the call:
  language models report input and output tokens; the gateway's Decisions API may report them or not. A failed
  request reports nothing.
- **OpenRouter's cost** comes with each answer (`usage.cost` in its usage, in US dollars, asked for with
  `usage.include`), so it is counted with the request and needs no lookup; an answer without one leaves that
  request's cost unreported.
- **Vercel's cost** comes only from Vercel's AI Gateway, and only for a request whose answer carried the gateway's
  generation id (`providerMetadata.gateway.generationId`; its documentation promises one for text calls, so for
  summaries; for its Decisions API it names one only inside fallback attempts, which the server doesn't ask for, so a
  categorize's cost is likely not reported). The amount is the gateway's own figure for that generation, the
  `totalCost` in US dollars its generation lookup answers (`GET /v1/generation?id=…`), not an estimate. The server
  looks it up apart from the mail work, about 10 seconds after the request, and if the gateway can't say yet (or the
  lookup fails) tries again after 1, 5, 30 and 120 minutes, then gives up and that request's cost stays unreported.
  So a cost can arrive some time after the request; until then its row's cost is null or partial. A lookup sends
  the generation id and the key's authorization, nothing of the mail; it isn't a request in the usage; it runs only
  while the AI may send anything (not while paused, without a key or in a failure's wait), and the ids waiting are
  kept across a restart and dropped when the key is removed or the service has no lookup. A provider's own key
  (OpenAI, Anthropic) puts no cost in its answers and has no lookup: its cost is not reported.
- **Null and partial.** `inputTokens`, `outputTokens` and `cost` are summed over the requests that reported them, and
  null when none in the row did (a client says "not reported", never 0). When some requests in a row reported them
  and others didn't (a failed request never does), `tokensPartial` or `costPartial` is true and the number is a floor
  (a client says "at least").
- **Rows and periods.** One row per job and model (a model changed in the period gives two rows; a client adds them
  up), in `AI_USAGE_JOBS` order then by model, only with requests. `periods.today` runs from the last midnight in the time
  zone asked for (`?tz=<IANA zone>`, default `UTC`; an unknown one is `invalid`), `last7Days` from midnight six days
  before, `last30Days` from midnight 29 days before. Usage is kept by the UTC hour, so a period starts at the whole
  hour that holds that midnight: exact for zones a whole number of hours from UTC, within half an hour for the rest.
- **Kept** for 90 days (`AI_USAGE_KEPT_DAYS`), by the hour; older hours are dropped at a start and once an hour.
  `since` says when the server began keeping usage (its first start with it, 2026-11-18 at the earliest): nothing
  before it is counted, and nothing was filled in from before (the records can't give it: summaries aren't recorded,
  and dropped or failed requests weren't).
- **Never in it:** a thread, a message, a subject, a name, an address or anything of the mail; only the job, the
  model id and the counts.
