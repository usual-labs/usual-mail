# Server: Tasks, the corrections log and the Tasks label

The owner's requests of 2026-12-05: a Tasks tab for what needs doing or has a date, Notifications sorted by arrival as
Updates, notifications' Gmail label renamed to `Usual Mail/Updates` and a new `Usual Mail/Tasks` label, and a log of what
people change of the AI's decisions. The contract is [contract.md, "Tasks"](../contract.md#tasks),
[contract-ai.md, "Tasks" and "Corrections"](../contract-ai.md#tasks) and
[contract-sync.md, "Providers"](../contract-sync.md#providers). **Built and tested with fake models and mail's fake of
Gmail** (released in 0.3.0); two live runs of the task words on samples and real mail (2026-12-05; changes below), and
the apps show it (Tasks, Updates, the menus and the mail page). **The label's rename seen on real Gmail accounts** at a
server's update to 0.3.0 (2026-12-05): each inbox logged that it holds its notifications under `Usual Mail/Updates`
(renamed), with no refusal or conflict and every later sync ending ok; read from the server's own logs, not from
Gmail. Renaming back hasn't been tried on a real mailbox.

## The task on a thread

- **Stored** (migration 0026): `threads.task_ai` (the AI's checked task with the model and `TASK_PROMPT_VERSION` that
  read it), `threads.task_choice` (the newest `task`/`not_task` choice and who made it; `by: null` is the mailbox, the
  Tasks label in Gmail), `threads.task` (the task served, worked out from both), and a partial index `threads_tasks` on `(inbox_id, last_message_at) WHERE task IS NOT NULL` for the list and its count.
- **Kept in step in one place:** `ThreadState` carries `taskAi` and `taskChoice`; `stateColumns` (`service/state.ts`)
  drops the AI's task when the category no longer allows its kind (`TASK_AI_KINDS`) and writes `task` from
  `servedTask` (`service/tasks.ts`). Every write goes through `saveThreadState`, which also writes the thread back when
  the task served changes (Gmail's label) and asks for a summary when a thread becomes a conversation.
- **At a start, when marked** (`settleTasksAtStart`, `service/tasks-settle.ts`, under the start's lock before syncing;
  the review of 24be613, gated since the narrow review of 58da52d): what an older server left. It reads
  `server_state.tasks_unsettled` (migration 0028) and returns at once when it is false, so a start reads one row. Two
  triggers set it, on what this build never writes: `threads_tasks_unsettled` (an update leaving a removed thread with
  any word from its mail, `NOT_FORGOTTEN_SQL`'s columns, participants included since 0029, or an AI task its category
  doesn't allow, `TASK_AI_KINDS` spelled out in SQL) and `inboxes_tasks_unsettled` (an inbox deleted while its
  corrections aren't cleared, or, since 0029, while a brief's sections name it). True when 0028 is applied, so the
  first start settles once. When set: a removed thread still holding words is forgotten
  (`forgetThread`, no event); a live thread with an AI task its category doesn't allow loses it and `task` is worked
  out again, a Gmail one whose task went this way having its messages' placements without `task` marked `task: true`,
  so the repair takes the label off; corrections whose thread is gone or removed lose their words; briefs lose the
  highlights of threads removed or gone and the sections of inboxes gone (`settleBriefs`); the marker is cleared. Logs `Tasks settled at start: N threads changed`. This build keeps clear of the triggers by design:
  every thread write starts from the thread's current state, which names its task, so `stateColumns` drops a
  disallowed one (undoing a record from before Tasks included, tested), `forgetThread` blanks in the same statement
  that marks removed, and `removeInbox` clears corrections and the briefs' sections in the batch that deletes the
  inbox (`correctionWordsClearing`, `sectionsForgetting`). If a new write path could leave either state, a start after it would settle once more
  (harmless, logged).
- **A removed thread forgets its mail** (`forgetThread` in `sync/forget.ts`, from `refreshThread` when no message is
  left, and from `deleteMessage` in `sync/rows.ts` when the message deleted is the thread's last; the narrow reviews of
  58da52d and 7b8d1a6): **one batch** (`runBatch`) of the caller's statements (`with`: the last message's delete), the
  corrections' words (`correctionWordsClearing`), the records' patches, the briefs' highlights (`highlightsForgetting`,
  unless `briefs: false`), its `search_docs` and `search_people` rows (the FTS row goes by trigger, overwritten since
  0029's `secure-delete`), and **last** the thread's row: `FORGOTTEN` blanks the subject, snippet, participants,
  counts, summary, payment, event and its key, the three task columns, avatar, reason and sender and sets `removed`.
  Then `emitRecords` (`service/records.ts`) sends `action.recorded` for the records changed. The records
  (`recordsForgetting`): the thread's own (`actions_thread`) and its sender's allow and block records (`senderPicture`,
  matching `before.sender.email` through the `actions_sender` expression index of 0029) lose the summary, reason and
  AI task of its `before` pictures and a choice's words (`choiceWithoutWords` keeps `task`, `by`, `kind`), its own
  `task` record's action words, and its own records' `reason`. Kept: ids, `threadKey`, category and who decided it,
  done, screened, stack, come-back, `need`, `skippedScreening`, timestamps.
- **Mail joining a removed thread** (`reviveThread` in `sync/rows.ts`, from `ingest.ts`; the narrow review of 7b8d1a6):
  the row takes `freshColumns` (what `createThread` writes: unfiled, not done, trashed, screened, kept out, no stack or
  come-back, no `need`, `removed` false), a new version and revision, `retireUndo` on every part (`EVERY_PART`), and
  counts as created, so the rules, Screening and the AI read it as new mail. Briefs: `settleBriefs` (at a settle) drops
  highlights of threads removed or gone and sections of inboxes gone; `removeInbox` drops the inbox's sections in its
  delete batch (`sectionsForgetting`). Tests: `e2e-gmail-removed` (a receipt deleted in the fake Gmail; mail joining
  it after it was archived or trashed; a stranger's allow record; a failure injected by trigger; briefs; the FTS
  shadow table; the index's query plan; the markers) and `e2e-imap-removed` (a conversation archived or trashed,
  deleted at the server, then a reply).
- **Served** by `toThread` only while the thread isn't screened.
- **One AI task per notification group** (`ai/task-groups.ts`, the coordinator's rule of 2026-12-05): `applyEvent`
  calls `supersedeGroupTasks` after `saveEvent`. It reads the thread's served group (`event.group`; a group too big or
  too spread has none) by `event_key`, sorts its live notification threads by `lastMessageAt` then id (descending, as
  `tabRows` breaks ties), and on every one but the newest marks the AI's task `superseded: true` (`AiTask` in
  `db/schema.ts`, kept in the JSON, so no migration) through `saveThreadState`, with a new version, `thread.changed` and
  the log line `AI task for <id> superseded by <id>, newer in its group`. `settleGroup` (`ai/event-group.ts`) calls it
  too when it gives threads their group back (the final review of 86674a3: a group too spread or too shared supersedes
  nothing, and coming back it didn't either); it marks only what isn't marked, so a second call changes nothing. `servedTask` serves a superseded AI task only
  under a choice (which takes its words); `taskCorrection` returns null whenever the AI's task is superseded. A newer
  answer on the thread replaces the task whole (no mark) and the pass marks it again if it isn't the newest. Nothing
  unmarks: a newest whose mail goes (`forgetThread` drops its key) or that leaves the group brings nothing back. The
  sample (`core/fixtures/sample.json`) follows it (thr_20, the check-up's confirmation, has no task; `check-sample.mjs`
  checks that only a group's newest carries the AI's task). Tests: `tasks-groups` (the check-up archived, trashed or
  snoozed alone, the confirmation snoozed and back with core's rows, either reading order, a person's task kept, "Not a
  task" no correction, a parcel collected, a removed newest).
- **Write-back when the task served ends** (`saveThreadState`): the comparison read `columns.task ?? row.task`, so a
  task going to null (the AI's newer answer, superseding) looked unchanged and the Tasks label stayed until another
  write; it now tells a state that names no task (the row's stands) from one that ends it. Test: `e2e-gmail-tasks`'s
  "the AI's newer answer with no task takes it off".
- **Actions:** `task` and `not_task` are a part of their own (`Group` "task"; `task` also touches "done", since it clears
  it), so undo, approve, a refused write-back and retiring undo work as for any action. `applyAction` takes the actor to
  name who chose. Not in `WHERE`: a task changing doesn't end an allow's or a block's undo. `RULE_ACTIONS` holds both.
  Details are checked in `service/schemas.ts` (a real date, HH:MM, an end after its start, one line of at most 60).
- **Lists and counts:** `tasksWhere` (`service/lists.ts`), `views.tasks`, `counts.tasks`, `GET /v1/tasks`,
  `ServerInfo.tasks: true`. Time-independent: the apps apply the date rules (core's `tasks.ts`). Core's `compareTasks` and
  `tabRows` order by `threadArrival` (the later of `lastMessageAt` and a passed `comeBackAt`), as the apps do since
  the Updates review of 2026-12-05, so a snoozed update that came back is new again; tested in `tasks-rules`. The
  server's own lists stay by `lastMessageAt`. **A group is a Tasks row when any of its threads has an open task** (the
  coordinator's rule after the narrow review of 7b8d1a6): `tabRows` gives a Tasks row a `carrier` (the latest arrival
  with an open task: its task line, date, section and place, by `compareTasks` on it), keeps `shown` as the latest
  arrival, and leaves the group out of Updates when any of its threads is `takenByTasks`. Tests: `tasks-rules` (an
  older thread snoozed and back, a done older thread, "Not a task" on the live one, two open tasks) and `tasks-groups`
  (core's rows over the server's lists equal `counts.tasks`). No server code changed: the server serves one AI task per
  group already.
- **The sample's tasks** (`core/fixtures/sample.json`, the coordinator's request after the review of 1972de6): all
  three kinds as the AI would read them, and no bill: the renewal terms (a request, This week), Moor Dental's check-up
  (an appointment, its moved group), the walking boots at a locker ("Pick up the walking boots", Tomorrow) and a meter
  reading reminder ("Submit your meter reading", Overdue). Kestrel's invoice has none. Each passes `checkTask` as
  written. The apps' copy of the sample and their tests that name its tasks (four before, five now) follow when the
  app builder copies it.

## The AI's reading (`src/ai/task-prompt.ts`, `task.ts`, `process.ts`, `prompt.ts`)

- **No new request.** `EVENT_SCHEMA` gains `TASK_FIELDS`; `eventInstructions` appends `notificationTaskWords()`. A
  conversation's summary is now `conversationRequest` (an object request named `conversation`, `CONVERSATION_SCHEMA`),
  applied by `applyConversation`; newsletters and undecided threads keep the plain text request.
- **Checks** in `checkTask` (pure): kind per category, a safe action without relative words (event-lines.ts), the
  first-word lists (`NOTIFICATION_NOT_TASKS`, `CONVERSATION_NOT_TASKS`, `SURVEY_ACTION`), the notification's own event
  (`DELIVERY_STATUS`, `DELIVERY_ACTION` unless `PICKUP_ACTION`, `SECURITY_STATUS`, `SECURITY_ACTION`), the due date by
  `checkDate` and the moment by the exported `checkMoment` (event.ts), an appointment's date from its event, a past
  appointment dropped, and an appointment with no date at all (none written, none from its event) dropped as `no_date`
  (the review of 1972de6). Logged as `AI task for <id> dropped <field>: <reason>` and `AI task for <id> <change>`.
- **After the live run (2026-12-05; `TASK_PROMPT_VERSION` "2026-12-05.2"):** `TASK_AI_KINDS.conversation` holds
  `appointment` too (core, and `core/scripts/check-sample.mjs`'s copy); the words name services' alerts, code activity
  and optional consents among non-tasks, with the exception of a date to act by, and a person's confirmed date ahead as
  an appointment. `checkTask`, after the due date: an undated to-do takes its event's date when the model gave no
  `dueDate`, the event's status matches `DEADLINE_STATUS` and the date is after every `localDates` day of the newest
  message (`from_event`); a notification's undated to-do whose action or status matches `SERVICE_ALERT` (whole words,
  `serviceAlert`; each pattern names a service's noun since the narrow review of 58da52d, so "ID check failed", "Patch
  test" and "Domain needs renewal" stay) is dropped (`service_alert`); a to-do whose `CONSENT_ACTION` or event status
  has `OPTIONAL_CONSENT` words (optional, voluntary, marketing, newsletter, promotional, offers, paperless) is dropped
  (`optional_consent`; also first words in `NOTIFICATION_NOT_TASKS`), dated or not, any other consent kept. `from_offset` joins the changes (event.ts converts
  offset times; `event-times.ts`).
- **Combined:** a usable answer replaces the AI's task whole; an unusable one keeps it. A person's choice is never
  touched by the AI.
- **Only new mail** (the owner's choice of 2026-12-05): nothing asks stored mail for its task; a one-off built first
  (90 days, task only) was taken out before release, with its column and marker in migration 0026.
- **A failed payment's card to update is a to-do** (the owner's answer of 2026-12-05): the words name it among to-dos
  and call bills "a bill, invoice or charge to pay"; no first-word list or status check drops "Update payment card".
- **The fake models** answer a conversation request with `write`'s summary and no task, so tests that set `write` still
  set conversations' summaries. Tests that counted `write` requests for conversations now count `extract`.
- **A fix on the way:** the queue was woken whenever a category change entered or left a payment category or
  notifications, the AI's own categorize included, which skipped history's pace (a thread a pause) for those; now only
  someone else's change wakes it (`service/store.ts`), since the AI's categorize is summarized in the same pass.

## The corrections log (`src/service/corrections.ts`)

- `taskCorrection` and `categoryCorrection` (pure) decide a row from the state before and after and who changed it
  (`correctorOf`: a person, an agent, or null for the mailbox; rules, the AI and the system make none). No task row
  for a screened thread (before or after), so a Tasks label added in Gmail to a stranger's thread makes none.
  `task_changed` notes which parts differ (`changed`). `recordCorrections(ctx, drafts, actionId)` writes and prunes (a
  year, the newest 20,000).
- **Hooks:** `commit` in `service/actions.ts` (a person's or agent's `categorize`, `task`, `not_task`, also an approved
  proposal and a triage decision) collects the drafts and writes them after the record, with its id (`action_id`);
  `undoRecord` deletes the undone record's rows (`dropCorrectionsOf`), and failing records drop theirs; undoing the AI's
  categorize writes a row with no action id; `movedAtProvider` in `sync/placement.ts` (a category label changed in the
  mailbox, the Tasks label added or taken off; `followTaskLabel` runs after the done rules, so archiving with the label
  off is done only).
- **Clearing the words** (`clearCorrectionWords`, or `correctionWordsClearing` for a caller's batch): a thread removed
  in sync (`sync/forget.ts`), an inbox removed (`service/inboxes.ts`, in its delete batch), or one an older server removed (at the start, `settleTasksAtStart`) nulls the tasks' `action` and `due` on both sides and sets `cleared`. `ai_corrections` has no
  foreign key to `inboxes`, so rows outlive their inbox, cleared.
- **Reading:** `readCorrections` (person only; every row, a removed inbox's too, `inboxId` filters),
  `GET /v1/corrections` (`since`, `until` both included, 30 days by default, at most 1,000 a page), the summary over the
  whole period (`bySource` too), the sender's domain joined from `threads.sender`
  while the thread is held and not removed, else "unknown". `--until <day>` sends the day's last millisecond. `usual-mail corrections` in the CLI. Not in the connector (agents only).
- **Prompt versions:** `TASK_PROMPT_VERSION` (task-prompt.ts) and `CATEGORY_PROMPT_VERSION` (prompt.ts). Change them with
  their words.

## The labels (mail's `names.ts`, `gmail/labels.ts`, `gmail/apply.ts`; the server's `sync/writeback.ts`, `sync/placement.ts`)

- **Which name, per inbox:** `inboxes.notification_label` (`updates`, `notifications`, or null while undecided) goes
  to the provider as `ProviderOptions.notificationLabel`; the provider reports what it decided through
  `onNotificationLabel` (`service/labels.ts`'s `notificationLabelFound` keeps it and logs it once; a refusal is logged
  once per inbox and process, by id only; awaited, so the name is saved before the provider goes on). **Report first**
  (the narrow review of 7b8d1a6): `#settle` reports `renamed` before the PATCH and `ensure` reports `created` before
  the POST. A failed save (`#kept` false) changes nothing in Gmail: the book keeps the old name until the provider next
  opens (`#rename` refused), and the server logs it once per inbox and process and rethrows. A PATCH Gmail refuses
  after the report reports `{ refused: true }`, and the server clears `notification_label` where it says `updates`
  (logged once). A stop between report and PATCH leaves `updates` saved with only the old label in Gmail: `Updates` is
  made at the first write and the old one read as `notification_old`.
  `LabelBook.#settle`, at an undecided book's first listing: only the old name → `PATCH /labels/{id}` (`renamed`); any
  `Updates` → the person's, never adopted, the old name kept or made (`not_ours`; since the review of 24be613 only the
  server's own state says an `Updates` is its own, so `found` is gone); neither → made when needed (`created`, from
  `ensure`). After a rename back, `server_state.notifications_renamed_back` (migration 0027) makes the engine's
  `#createProvider` give an undecided inbox `notifications`, so none renames forward until `rename-forward` clears it; refused → the old name for writes and reads until the provider next opens;
  409 → list again. `notification_old` (state bit 16384) reads an older server's remade old label as notifications
  only while the inbox holds `updates`. Only with the default names. IMAP keeps `Usual Mail/Notifications`
  (`IMAP_NAMES`).
- **Rename back and forward** (`renameNotificationLabels`, `PUT /v1/labels/notifications`, CLI `usual-mail labels
  rename-back` / `rename-forward`): `GmailProvider.renameNotificationLabel(to, { merge })` → `LabelBook`'s: in place
  (`renamed`), merged onto an existing target (`messages.list` by label, 500 a page, `messages.batchModify` 1,000 at a
  time, then `DELETE /labels/{id}`; back only), `taken` (forward onto an existing name), `nothing`. The server then
  keeps the asked name and reopens the provider. Back only where the inbox holds `updates`; forward only where it
  doesn't. Each inbox's rename runs in its sync queue (`SyncEngine.exclusive`), so its sync and write-back wait; the
  inbox's name is read again inside. A merge lists the old label again until it is empty (`MERGE_ROUNDS`, 5; then it
  throws without deleting, `failed`). The CLI waits up to 30 minutes (`RENAME_TIMEOUT_MS`) and says running it again
  is safe. The fake Gmail gained `batchModify`, label `DELETE` and a refusable `PATCH`.
- **Tasks label:** `labelledTask` (served task, not done, not screened, not an appointment past where the server runs)
  in `belongsAt`; `placedRight` compares it in Gmail; `recordResults` stores it unless `withoutTask`. Every Gmail
  placement this build stores says `task: true|false` (`withTaskKnown` in ingest, `recordResults`); one without is an
  older server's: `takeProviderState`'s `knownTask` takes it as `false` on a thread without task data (this build never
  labelled it), else it stays unknown, a baseline for `placementMoved`, `followLabels` and `followTaskLabel` (no move,
  no choice, no correction), and `placedRight` writes such a thread (`taskTouched`), so the start repair puts the label
  in step;
  `labelledPastAppointments` after each sync writes back appointments whose day has passed. Read back by
  `followTaskLabel`, only as a move; the label added also files a done thread (`filedThere`). The memory provider keeps
  it for Gmail.
- **Going back** to 0.2.0: `usual-mail labels rename-back` first, while this build runs (the steps:
  known-issues.md). Tested in `tasks-older-build` (a stop, the store and fake Gmail changed as 0.2.0 does, a new
  server on the same store).
- **A screened thread** keeps a Tasks label the person put there: `labelledTask` leaves off only the AI's task on a
  screened thread.

## Evaluation (`server/eval/tasks/`, `src/ai/task-eval.ts`, `scripts/eval-tasks.ts`)

- 62 synthetic mails (26 tasks; to-dos, a failed payment's card and an expiring one among them, appointments, requests,
  and hard negatives by kind, a plain bill with a deadline and a booking with no date among them; since the live run,
  made-up look-alikes of its patterns: seven services' alerts and one with a deadline, an optional and a required
  consent, a person's fitting confirmation ahead and past, a "GMT+1" event, a pickup sent at 10:30 UTC, and the
  passport renewal answered without its `dueDate`), `recorded/hand-written.json` (answers written by hand with typical
  mistakes on purpose; the alerts and the optional consent called to-dos, as the live model did). Generated by a scratch
  script (not kept); edit both files together. `node scripts/eval-tasks.ts` prints the report;
  `test/tasks-eval.test.ts` holds it. On 2026-12-05 (after the live run's changes): as recorded precision 49.0% recall
  96.2% (TP 25, FP 26, FN 1, TN 10); after the checks precision 92.6% recall 96.2% (TP 25, FP 2, FN 1, TN 34); kind and
  action words 100%, due dates 95.7% (22 of 23); the two false tasks left (`terms-update`, an invitation) are mistakes no
  word list catches, kept to show the checks' limits; the miss (`confirm-appointment-de`) is an answer with no task.
  **These measure the checks, not a model.** The live run (private record in the workspace's design note): samples
  100%/100%, real mail about 19 of 30 right before these changes. The second live run (prompt "2026-12-05.2", the
  same model and gateway, about $0.05; a private record too): the 62 synthetic samples 100% precision and recall over
  two runs; one person's real mail over 30 days, 20 tasks with none false: the first run's 17 right tasks kept, its 13
  wrong ones gone (12 automatic alerts or code activity, one optional consent), each by the model's own answer, and
  the appointment it missed now caught, with two more conversation appointments; the checks dropped nothing.
  Likely misses left: a developer-programme renewal notice, a calendar invite and an agreement. One check-up shows
  twice (a conversation's appointment and a notification's for the same visit don't group); joining them is left
  for later ([improvement ideas](improvement-ideas.md)).
- `--record <service>:<model> --out recorded/<name>.json` with `USUAL_MAIL_EVAL_KEY` records a real model through
  `sdkModelAccess` (never run; needs the owner's OK); `recordAnswers` is tested with the fake models.

## Checks (2026-12-05, this Mac, Node 22.23.2)

After the check of 3f7c04d (UTC windows with a spaced hyphen, a label dropping its whole line, the Dublins named,
the reviewer's 179 probes merged into a corpus of 279 lines, reading linear in a line): the table below; server both
type checks and `npm test` (1,987 tests, 1,981 pass, 6 skipped, 0 fail); core's check; `check:cloudflare` (30 migrations, workerd 94 of 94); the offline
evaluation unchanged (92.6% / 96.2%). Each rule fails the corpus when it is undone.

| Build | Right | Wrong | Dropped | Newly wrong vs 0.2.0 |
|---|---|---|---|---|
| 0.2.0 (`1f49ee3`) | 79 | 91 | 109 | 0 |
| `0d74195` | 106 | 61 | 112 | 12 |
| `3f7c04d` | 92 | 34 | 153 | 9 |
| this build | 99 | 3 | 177 | 0 |

After the check of 0d74195 (the zone labels decided by their bracket, precision first, and the times corpus): server
both type checks and `npm test` (1,796 tests, 1,790 pass, 6 skipped, 0 fail; the corpus 91 lines plus its "no wrong
time" test); core's check; `check:cloudflare` (30 migrations, workerd 94 of 94); the offline evaluation unchanged
(92.6% / 96.2%). The corpus against 0.2.0 (`1f49ee3`), counted by the corpus's one method since: 0.2.0 25 right, 29
wrong, 37 dropped; this build 35, 0, 56; 0 newly wrong. Each rule fails the corpus when it is removed.

After the final review of 86674a3 (Outlook's 12-hour window, Windows' label shape only, the privacy pages' "who chose
it", a group coming back supersedes): server both type checks and `npm test` (1,706 tests, 1,700 pass, 6 skipped, 0
fail); core's check; dashboard 226; `check:cloudflare` (30 migrations, workerd 94 of 94); the offline evaluation
unchanged (92.6% / 96.2%). Each fix's test fails when it is undone.

After a group with any open task became a Tasks row (core's `tabRows`): core's check (the sample's rows unchanged on
every day tried); server both type checks and `npm test` (1,703 tests, 1,697 pass, 6 skipped, 0 fail); dashboard 226,
connector 138, CLI 193; `check:cloudflare` (30 migrations, workerd 94 of 94); the offline evaluation unchanged. The new
tests fail on the old `tabRows`. The apps' random parity fixture changes in 18 of its 210 cases.

After the narrow review of 7b8d1a6 (Windows zone labels dropped, the season at the stated time, mail joining a removed
thread starts it anew, forgetting in one batch, briefs and the privacy pages, `secure-delete`, the service alerts
narrowed, migration 0029, the label reported before its rename): server both type checks and `npm test` (1,698 tests,
1,692 pass, 6 skipped, 0 fail); mail's check (742, 714 pass, 28 skipped); dashboard 226; connector 138; CLI 193;
design 38; core's check; `check:cloudflare` (30 migrations prepared; the workerd tests 94 of 94, wrangler `--dry-run`
only). The offline evaluation is unchanged (92.6% / 96.2%). 0.2.0 ran against 0028 and 0029 in the multi-process round
trip (known-issues.md). Each fix was checked to fail its test when undone. Before it, after one AI task per group:
server 1,688 (1,682 pass), workerd 94 of 94.

After the narrow review of 58da52d (a removed thread forgets its mail, the checks narrowed, Central European time in
its season, the start's settling gated by migration 0028, a failed label save fails the rename): server both type
checks and `npm test` (1,679 tests, 1,673 pass, 6 skipped, 0 fail); mail's check (741, 713 pass, 28 skipped); dashboard 226; core's check;
Cloudflare's two type checks (29 migrations prepared). The offline evaluation is unchanged. Each fix was checked to
fail its test when undone; a defensive fill for states from before Tasks in `saveThreadState` was found unreachable
(undo starts from the thread's current state) and left out, its test kept.

After the review of 24be613 (returning from 0.2.0, the merge race, removed threads;
known-issues.md): server both type checks and `npm test` (1,667 tests, 1,661 pass, 6 skipped, 0 fail); mail's check
(738, 710 pass, 28 skipped); connector 138; dashboard 226; CLI 193; core's check; Cloudflare's two type checks. The
round trip simulated again, one process each (rename back → 0.2.0 checks a task off, re-files one as a receipt, a
Tasks label added to a notice → this build → a later change → rename forward), and the merge race; known-issues.md has
what they showed. Each fix was checked to fail its test when undone.

After the live run's changes (`a6f31d0`): core's check (the sample consistent); server both type checks and `npm test`
(1,656 tests, 1,650 pass, 6 skipped, 0 fail; `ai-payment-pipeline`'s "nothing of the mail in the log" can fail by
chance: known-issues.md); Cloudflare's two type checks; connector 138; dashboard 226; CLI 193; mail and design not
affected. Before that, after the review of 1972de6 and the arrival and sample change: server 1,648 (1,642 pass);
Cloudflare's two type checks (`check:cloudflare`'s workerd tests not run: they build with wrangler); mail 735 (707 pass,
28 skipped; unchanged by the last change); connector 138; dashboard 226; CLI 193; design's check (38, its output
unchanged). The going-back simulation (0.2.0's server and this one on one store
and one fake Gmail, one process each; the reviewer's script, not kept) is described in known-issues.md. `npm run check` (the bundle and its smoke) wasn't run. Each new suite:
`tasks-rules`, `tasks-checks`, `tasks-pipeline`, `tasks-actions`, `tasks-eval`, `corrections`, `migration-0026`,
`e2e-gmail-tasks`, `tasks-older-build`, `e2e-gmail-removed`, `e2e-imap-removed`, `tasks-groups` (server), `labels-rename` (mail), `corrections` (CLI), and cases in the connector's read and write
tests.

## Not built

A teach prompt after "Not a task"; bookings filed as receipts read as appointments; a midnight pass (past appointments
lose their label at the next sync, and stay in the list for apps to leave out); a Tasks label on IMAP; marking a
correction seen; the corrections log in the connector or on the dashboard.
