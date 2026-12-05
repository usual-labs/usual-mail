# Server: Tasks, the corrections log and the Tasks label

The owner's requests of 2026-12-05: a Tasks tab for what needs doing or has a date, Notifications sorted by arrival as
Updates, notifications' Gmail label renamed to `Usual Mail/Updates` and a new `Usual Mail/Tasks` label, and a log of what
people change of the AI's decisions. The contract is [contract.md, "Tasks"](../contract.md#tasks),
[contract-ai.md, "Tasks" and "Corrections"](../contract-ai.md#tasks) and
[contract-sync.md, "Providers"](../contract-sync.md#providers). **Built and tested with fake models and mail's fake of
Gmail only** (branch `tasks`, not released): no real model has read a task, no real Gmail account has had its label
renamed, and the apps don't show any of it yet.

## The task on a thread

- **Stored** (migration 0026): `threads.task_ai` (the AI's checked task with the model and `TASK_PROMPT_VERSION` that
  read it), `threads.task_choice` (the newest `task`/`not_task` choice and who made it; `by: null` is the mailbox, the
  Tasks label in Gmail), `threads.task` (the task served, worked out from both), and a partial index `threads_tasks` on `(inbox_id, last_message_at) WHERE task IS NOT NULL` for the list and its count.
- **Kept in step in one place:** `ThreadState` carries `taskAi` and `taskChoice`; `stateColumns` (`service/state.ts`)
  drops the AI's task when the category no longer allows its kind (`TASK_AI_KINDS`) and writes `task` from
  `servedTask` (`service/tasks.ts`). Every write goes through `saveThreadState`, which also writes the thread back when
  the task served changes (Gmail's label) and asks for a summary when a thread becomes a conversation.
- **Served** by `toThread` only while the thread isn't screened.
- **Actions:** `task` and `not_task` are a part of their own (`Group` "task"; `task` also touches "done", since it clears
  it), so undo, approve, a refused write-back and retiring undo work as for any action. `applyAction` takes the actor to
  name who chose. Not in `WHERE`: a task changing doesn't end an allow's or a block's undo. `RULE_ACTIONS` holds both.
  Details are checked in `service/schemas.ts` (a real date, HH:MM, an end after its start, one line of at most 60).
- **Lists and counts:** `tasksWhere` (`service/lists.ts`), `views.tasks`, `counts.tasks`, `GET /v1/tasks`,
  `ServerInfo.tasks: true`. Time-independent: the apps apply the date rules (core's `tasks.ts`).

## The AI's reading (`src/ai/task-prompt.ts`, `task.ts`, `process.ts`, `prompt.ts`)

- **No new request.** `EVENT_SCHEMA` gains `TASK_FIELDS`; `eventInstructions` appends `notificationTaskWords()`. A
  conversation's summary is now `conversationRequest` (an object request named `conversation`, `CONVERSATION_SCHEMA`),
  applied by `applyConversation`; newsletters and undecided threads keep the plain text request.
- **Checks** in `checkTask` (pure): kind per category, a safe action without relative words (event-lines.ts), the
  first-word lists (`NOTIFICATION_NOT_TASKS`, `CONVERSATION_NOT_TASKS`, `SURVEY_ACTION`), the notification's own event
  (`DELIVERY_STATUS`, `DELIVERY_ACTION` unless `PICKUP_ACTION`, `SECURITY_STATUS`, `SECURITY_ACTION`), the due date by
  `checkDate` and the moment by the exported `checkMoment` (event.ts), an appointment's date from its event, a past
  appointment dropped. Logged as `AI task for <id> dropped <field>: <reason>` and `AI task for <id> <change>`.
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
  (`correctorOf`: a person, an agent, or null for the mailbox; rules, the AI and the system make none);
  `recordCorrections` writes and prunes (a year, the newest 20,000).
- **Hooks:** `commit` in `service/actions.ts` (a person's or agent's `categorize`, `task`, `not_task`, also an approved
  proposal and a triage decision), `undoRecord` (undoing the AI's categorize), `movedAtProvider` in `sync/placement.ts`
  (a category label changed in the mailbox, the Tasks label added or taken off).
- **Reading:** `readCorrections` (person only), `GET /v1/corrections` (`since`, `until` both included, 30 days by
  default, at most 1,000 a page), the summary over the whole period, the sender's domain joined from `threads.sender`
  while the thread is held. `usual-mail corrections` in the CLI. Not in the connector (agents only).
- **Prompt versions:** `TASK_PROMPT_VERSION` (task-prompt.ts) and `CATEGORY_PROMPT_VERSION` (prompt.ts). Change them with
  their words.

## The labels (mail's `names.ts`, `gmail/labels.ts`, `gmail/apply.ts`; the server's `sync/writeback.ts`, `sync/placement.ts`)

- **Rename:** `LabelBook.#renameOnce` on its first listing: the old name and not the new → `PATCH /labels/{id}`; both →
  adopt the new, read the old as notifications (`notification_old`, a later state bit); refused → the old stays
  notifications' label for writes and reads (`ids().notification` is the old id; `ensure` makes no new one); 409 → list
  again and adopt. Only with the default names. A write to a message under the old name moves it to the new one. IMAP
  keeps `Usual Mail/Notifications` (`IMAP_NAMES`).
- **Tasks label:** `labelledTask` (served task, not done, not screened, not an appointment past where the server runs)
  in `belongsAt`; `placedRight` compares it in Gmail; `recordResults` stores it unless `withoutTask`;
  `labelledPastAppointments` after each sync writes back appointments whose day has passed. Read back by
  `followTaskLabel`, only as a move; the label added also files a done thread (`filedThere`). The memory provider keeps
  it for Gmail.
- **Rolling back** to 0.2.0: rename `Usual Mail/Updates` back in Gmail first (contract-sync.md says why).

## Evaluation (`server/eval/tasks/`, `src/ai/task-eval.ts`, `scripts/eval-tasks.ts`)

- 47 synthetic mails (21 tasks; to-dos, a failed payment's card and an expiring one among them, appointments, requests,
  and hard negatives by kind, a plain bill with a deadline among them), `recorded/hand-written.json`
  (answers written by hand with typical mistakes on purpose). `node scripts/eval-tasks.ts` prints the report;
  `test/tasks-eval.test.ts` holds it. On 2026-12-05: as recorded precision 55.6% recall 95.2%; after the checks precision
  90.9% recall 95.2%; kind and action words 100%, due dates 94.4%; the two false tasks left (`terms-update`, an
  invitation) are mistakes no word list catches, kept to show the checks' limits. **These measure the checks, not a model.**
- `--record <service>:<model> --out recorded/<name>.json` with `USUAL_MAIL_EVAL_KEY` records a real model through
  `sdkModelAccess` (never run; needs the owner's OK); `recordAnswers` is tested with the fake models.

## Checks (2026-12-05, this Mac, Node 22.23.2)

Core's check; server both type checks and `npm test` (1,637 tests, 1,631 pass, 6 skipped, 0 fail; `ai-payment-pipeline`'s
"nothing of the mail in the log" failed once by chance, when a random thread id held "59": known-issues.md); Cloudflare's
two type checks (`check:cloudflare`'s workerd tests not run: they build with wrangler); mail 729 (701 pass, 28 skipped);
connector 138; dashboard 226; CLI 194. `npm run check` (the bundle and its smoke) wasn't run. Each new suite:
`tasks-rules`, `tasks-checks`, `tasks-pipeline`, `tasks-actions`, `tasks-eval`, `corrections`, `migration-0026`,
`e2e-gmail-tasks` (server), `labels-rename` (mail), `corrections` (CLI), and cases in the connector's read and write
tests.

## Not built

A teach prompt after "Not a task"; bookings filed as receipts read as appointments; a midnight pass (past appointments
lose their label at the next sync, and stay in the list for apps to leave out); a Tasks label on IMAP; marking a
correction seen; the corrections log in the connector or on the dashboard.
