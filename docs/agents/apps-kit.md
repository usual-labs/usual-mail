# Apps: the data layer (`apps/Packages/UsualMailKit`)

Split out of [apps.md](apps.md) on 2026-11-18 to keep it under 500 lines: the models, the API client, the
on-device copy and the store the Mac screens read. The screens are in [apps.md](apps.md).

## What is implemented

- **Translations and gists** (0.5.0; [apps-translating.md](apps-translating.md)): `Models/Translating.swift`,
  `Store/MailTranslation.swift`, `MailStore.translates(_:)`, `MailThread.gist`, `ServerInfo.translating`.
- **Signing in with Microsoft** (0.4.0; [apps-onboarding.md](apps-onboarding.md#outlook-or-microsoft-365-2026-12-24)):
  `Models/MicrosoftSignIn.swift` (core's shapes; a failure this app doesn't know is kept) and
  `Store/MicrosoftSignInFlow.swift` (what the screen shows: checking, no registration, ready, signing in, finishing,
  connected, failed; the window that opens Microsoft's page is given to it, so tests use a stand-in).
  `ProviderKind.outlook`, `Connection.outlook`.
- **Drafted answers** (0.4.0; [apps-drafting.md](apps-drafting.md)): `Models/Drafting.swift`,
  `Compose/ComposeModel+Drafting.swift`, `Compose/ReplySession.swift`, `AiJob.draft` and `AiJobSetting.problem`.
- **A reply by voice** (0.6.0; [apps-speaking.md](apps-speaking.md)): the folder `Speaking/` (`Speaking`, one reply being
  said; `SpeechListener`, what hears it, and the device's own, `DeviceListener` with `Microphone`; `SpokenLanguage`),
  `ComposeModel.say`, `MailStore.startsSpoken`, `ServerInfo.spokenDrafts`, and `Store/DraftModelSetup.swift` with
  `AiJobSetting.choices`, the model that writes the answers.
- **Answers owed** (0.4.0; [apps-answers.md](apps-answers.md)): `Models/Answers.swift` (`AnswerOwedBy`), the lists read
  with a refresh (`ServerFetch`, `MailLists.answers(owedBy:inbox:)`), the copy's column (migration `v6`),
  `MailStore.hasAnswers`, `ActionInput.noAnswer`, and the composer's nudge (`ComposeTarget.nudge`, `newest`).
- **Alerts** (0.4.0; [apps-alerts.md](apps-alerts.md)): the module `UsualMailAlerts` (what an alert says, opening a sealed
  one, the iPhone's key and ticket), `Models/Alerts.swift`, `Alerts/PhonePush.swift`, `Store/MailStore+Alerts.swift` (the
  chosen senders, alerts missed while cut off, which shown ones have nothing left to tell) and `Store/AlertsForm.swift`.
  `MailStore.keepFollowing()` keeps the event stream when no window shows.
- **Models** mirror `core/src/domain.ts`, `ai.ts`, `service.ts` and `events.ts`, field for field, on the contract's
  **fifth revision** (2026-11-17, with its follow-ups: the contract in three pages, `docs/contract.md`,
  `contract-ai.md`, `contract-sync.md`). A test encodes the decoded `sample.json` back and compares it with the
  original.
  - Fifth revision (`Models/Category.swift`, `AI.swift`, `Counts.swift`): a thread's `category` (`Category`:
    `.conversation, .newsletter, .invoice, .receipt, .notification, .otp`, and `.uncategorized` for the contract's
    `"unknown"`; a value this app doesn't know stays `.unknown(raw)`, kept whole, and lists and counts treat it as
    uncategorized via `isUncategorized`/`listed`), `categorizedBy` (`CategorySource`: ai, rule, agent, person, mailbox),
    `screened` and `summary`; `pile` and `triage` are gone. An inbox's `icon` (`InboxIcon`: person, building, briefcase,
    house, shop, globe) and `position` (the per-inbox AI switch is gone: consent is the AI key). `Doer.ai(job:model:)`
    (`AiJob`: categorize, summarize). `ActionInput.categorize(Category)` replaces `move`. Brief counts by category
    (`count(in:)`, `doneCount`, `trashCount`). `Counts` (`all`, `inboxes`, `version`, `counts(for:)`) of
    `ThreadCounts` (home, unread, categories, stacks, waiting, screened). `AiStatus` (state, detail, job, lastRunAt,
    pending, version; `AiState` with `needsAPerson`), `AiSettings` (connection, credentialsSet, jobs, paused,
    version), `AiConnection` (gateway or direct, an unknown kind kept whole; `AiGateway.openrouter` since 0.2.0, which an
    older app reads as `.unknown("openrouter")`),
    `AiCredentials` and `AiSettingsPatch` (the key is sent, never stored on the device). Events `counts.changed`,
    `ai.status.changed`, `ai.settings.changed`.
  - The AI history setting is gone (2026-11-18, the server's Part B): no `historyDays`, `maxHistoryDays` or
    `beyondHistory`; the AI works through every synced thread that isn't done. The one knob for old mail is the
    first sync's window (`Models/FirstSync.swift`): `FirstSyncWindow` (days, `setBy` `FirstSyncSetter`:
    environment, settings, `serverDefault` for "default"; `changeable`) and `FirstSyncWindowPatch`; and since
    2026-11-23 how far a first sync has got: `Inbox.firstSync` (`FirstSyncProgress`: fetched, total; `count` "1,200 of
    3,400" and `words` "Fetching your mail · …", core's words mirrored; `sum` of the inboxes that have one, nil when
    none has),
    `Inbox.fetching` (the count while `connecting` or `ok`) and `Inbox.isFetching` (`connecting`, or a first sync still
    running); kept in the on-device copy with the rest of the inbox's JSON; since 0.1.2 `Inbox.statusReason`
    (`InboxStatusReason`: needsSignIn, hostSetup, providerError, notSyncing, `unknown(raw)` kept whole; nil from an
    older server), which UsualMailUI's sync notice picks its button by;
    `APIClient.firstSync()`/`updateFirstSync(_:)` (`/v1/first-sync`); `MailStore.firstSyncWindow` (filled in the
    refresh for a person), `loadFirstSyncWindow()`, `updateFirstSync(days:) -> Bool` (a refusal, `invalid` or
    `conflict`, goes to `problem`; a window saved during a refresh isn't overwritten by it). Onboarding's
    "How much old mail?" step uses it.
  - AI usage (2026-11-18, Part C; `Models/AiUsage.swift`): `AiUsage` (since, timeZone, `periods` today,
    last7Days, last30Days; `rows(in: AiUsagePeriod)`), `AiUsageRow` (job, model, requests with failures included,
    failed, input/output tokens or nil, `tokensPartial`, `cost` `AiUsageCost` {amount, currency} or nil,
    `costPartial`), one row per job and model. `APIClient.aiUsage(timeZone:)` (`/v1/ai/usage?tz=`) and
    `MailStore.aiUsage`/`loadAiUsage(timeZone:)`. Person-only: `needs_person` and an unreachable server leave it
    nil quietly; anything else goes to `problem`. No event: Settings asks again.
  - Pictures through the server (2026-11-18, `docs/contract-pictures.md`; `Models/RemotePictures.swift`):
    `Message.remotePictures` (`RemotePictures`: shown, trackersRemoved, trackers, `heldBack` `PicturesHeldBack`
    screened, blocked or unknown; absent when the HTML takes nothing from the web, encoded only when present; kept in
    the copy's message JSON, no schema change) and `APIClient.picture(messageId:pictureId:) -> AttachmentData`
    (`/v1/messages/<id>/pictures/<picture id>`, the person's token; 404 `not_found`, 502 `provider_error`, 403
    `needs_person`; a refused picture comes as a blank 200 GIF, 502 is only a site that failed).
    `Message.htmlTooLarge` (the server left out HTML over 1,000,000 characters; absent decodes as false, written only
    when true).
  - `MailStore.detail(threadID:)` (`Store/MailStore+Detail.swift`, 2026-11-18, for Feed's posts): a thread's detail
    without marking it read or touching `openThread`/`openThreadID`: the server's copy, saved as `open` saves it, or the
    on-device copy offline; failures raise no problem.
  - `MailThread.payment` (`Models/Payment.swift`, 2026-11-19; core's `PaymentDetails`): party, amount {minor,
    currency}, refund, dueDate (a calendar date), what, `state` (`PaymentState` paid, scheduled or due; unknown or
    absent is nil); `MailThread.event` (`Models/NotificationEvent.swift`, 2026-11-19): status, about, when {date,
    time, endTime}, `group` (opaque, only compared), the mail's local reading, written only when present; re-sorting a
    thread clears it; only on processed receipt and invoice threads; kept in the copy's thread JSON (no schema change);
    re-sorting a thread clears it at once in the app.
  - `MailThread.skippedScreening` (`ScreeningPass`, an open enum of core's kinds: code, sign-in, email confirmation,
    security, account, order, booking, payment): why a thread whose sender isn't let in is out of Screening; nil
    from a server before 0.1.4, written only when present (`ScreeningPassTests`).
  - Unsubscribing (2026-11-27, the owner's request; `core/src/unsubscribe.ts`, docs/contract.md, "Unsubscribing";
    `Models/Unsubscribe.swift`): `Unsubscribe` (inboxId, address, threadId, `state` `UnsubscribeState` working, done,
    needsPerson, failed; `way` `UnsubscribeWay` oneClick, email, browserAgent, page; `url` kept as the server's text,
    `detail`, askedAt, updatedAt, version; `key` its `SenderKey`; `page` the url only when it is https with a host, the
    one thing a screen may open), `BlockedSender.unsubscribe` (written only when present), the event
    `unsubscribe.changed` (`MailEvent.unsubscribeChanged`), `AiSettings.browserAgent` (`BrowserAgentSettings`: service
    `BrowserAgentService` browserUse, `state` `BrowserAgentState` working, keyRefused, outOfCredit, unavailable,
    `detail`; nil while none is set up) and `AiSettingsPatch.browserAgent` (`.set(BrowserAgentCredentials)` or
    `.remove`, sent as `null`; its key joins `secrets`). `BrowserAgentDisclosure` is core's
    `BROWSER_AGENT_DISCLOSURE` copied word for word (no route serves it); `BrowserAgentDisclosureTests` reads
    core/src/unsubscribe.ts and fails when the two differ. `APIClient.unsubscribe(threadId:)`
    (`POST /v1/threads/:id/unsubscribe`, no body, `APIClient+Senders.swift`).
  - Sender pictures (2026-11-19, `docs/contract-avatars.md`; `Models/SenderPicture.swift`,
    `Storage/SenderPictures.swift`): `MailThread.avatar`/`Message.avatar` (`SenderPicture`: picture, `fit` fill or inset
    with unknown as inset, size; written only when present). Only a picture of exactly `/v1/avatars/<32 lowercase hex>`
    has an `id`; anything else is initials. `APIClient.avatar(id:)`. `MailStore.senderPictures` caches: memory
    (`NSCache`, 400, which a critical memory-pressure event empties, and which then keeps no new stills until the
    pressure is back to normal: a row fades the picture in from disk; tests give a stand-in), disk under
    `Caches/UsualMail/Avatars/<id>` for good, one request per id at a time, a 404 or a refused picture remembered until
    the id changes or the app restarts, offline retried. Decoding: Content-Type PNG, JPEG or WebP and ImageIO agreeing,
    at most 4096 px a side read from the header, a still of the first frame at most 64 px. A `thread.changed` with a
    higher version for the open thread now refetches its detail (without marking read).
  - The amendment of 2026-11-17 (after the fifth revision, final): a thread's `sender` (the address screening, letting
    in and blocking are about) and `categorizedByActor` (who decided, by name). Letting a sender in or blocking them now
    changes, at once, every thread the copy's lists hold from that sender in that inbox (`MailLists.everyThread`;
    the named threads settle from the server's answer, the others from their events; a refusal takes all of them
    back). "Why it's here" names the agent, and a rule by its own text, looked up by its id. `APIClient.categories(_:)`
    asks for several categories as one list (`/v1/categories/invoice,receipt`), sending only known names and none
    when none are left; the paper trail will use it when its page is built. A one-time code may be screened; a
    person's own `otp` choice lifts the gate on screen, and the server's answer settles it.
  - Fourth revision, kept: `Inbox.connection` (`InboxConnection`: `.imap(imap:smtp:saveSent:)` with two `ServerLogin`s,
    `.gmail(clientId:)`, or `.unknown` kept whole for a kind a newer server sends); `Rule.version` and
    `Rule.createdBy`; the events `rule.changed` and `rule.removed`; `HandledQuery.attentionOnly`.
  - An older server's store may give an empty host, user or client id; those decode and show as "Not known". A rule
    from before rules recorded their maker has `createdBy` `system`.
  - New credentials have their own types, in core's shapes: `ImapCredentials` (with `sentFolder` since 0.2.0, sent
    only when named), `GmailCredentials` and `InboxCredentials`, whose `json` goes into `InboxPatch.credentials` and
    `ConnectInboxInput.credentials`. They are never stored on the device.
  - The onboarding release's (0.2.0, 2026-12-03; `Models/AiService.swift`): `AiSettings.services` (`AiServiceChoice`:
    connection, name, about, `keyUrl`; `keyPage` only an https address with a host and no user; `company`, whom the
    key is from; `canBeOffered`, a gateway or a provider), nil from an older server, written only when present;
    `offeredServices` (the server's offerable ones, or `AiServiceChoice.olderServer`, the three of 0.1 in core's words)
    and `service(_:)`; `AiConnection.serviceName` (core's `aiServiceName`) and `company`; `AiDisclosure.cost` (nil
    from an older server; `costWords` only when it says something). `ServerInfo.providers` (`[ProviderKind]?`) and
    `connects(_:)`, true for both kinds when no list came. `InboxConnection.imap` gained `sentFolder` (named by hand)
    and `sentFound` (`SentFolderFound`: `.found(path)`, `.notFound` for core's `null`, nil while absent; written back as
    it came), `lacksSentFolder`, and `InboxConnection.noSentFolderWords`, core's `NO_SENT_FOLDER_WORDS` word for word.
    `OwnerClaim.code` and `OwnerClaimInput.code`.
  - Signing in with Google (`core/src/google.ts`, 2026-11-17): `ServerInfo.googleSignIn` (`GoogleSignInInfo`:
    available, the redirect address, what is `missing`; nil from an older server, which can't), `.gmail(clientId:
    signIn:)` with `InboxConnection.signsInWithGoogle`, and `GoogleSignInInput`, `GoogleSignInStart`, `GoogleSignIn`
    with its open `state` and `failure`. `APIClient.startGoogleSignIn(_:)` and `googleSignIn(id:)`.
    `GoogleSignInFlow` (`Store/`) runs it: asks `/v1/info` whether the server can (else says in words what whoever
    runs it must set up), starts a sign-in (a reconnect sends only `inboxId`), opens Google's page (a web page only:
    http or https), then asks once a second until it is connected, failed (the server's words, else its own per
    failure) or `expiresAt` plus 15 s has passed; once connected it refreshes the store so the inbox appears. Leaving
    the screen cancels the asking; the server lets the sign-in expire. While `/v1/info` says the client is `missing`,
    the flow's step is `.needsClient` and the screens show the guided set-up.
  - The host's Google client from this device (`core/src/google-client.ts`, `google-setup.ts`, 2026-11-21;
    `Models/GoogleClient.swift`): `GoogleSetup` (googleSignIn, `client` `GoogleClientState` {source
    `GoogleClientSource`, clientId, changeable, reason, `note`}, prompt, promptNote, `steps` of `GoogleSetupStep` {id
    `GoogleSetupStepId`, title, lines, url, `copy` of `GoogleSetupValue`}, noAddress) and `GoogleClientSaved`
    (clientId, replaced, googleSignIn, redirectHint). `APIClient.googleSetup()` (`GET /v1/google/setup`) and
    `setGoogleClient(file:replace:)` (`PUT /v1/google/client`, `?replace=true` when asked): the file's `Data` is the
    body byte for byte, never decoded and written again, with `Content-Type: application/json`; `APIClient.Method`
    gained `put`. `GoogleClientFile` (`Store/GoogleClientFile.swift`): `maxBytes` 16,384 and `read(at:)`, a
    regular file only (opened without waiting, a link followed), at most one byte more. `GoogleClientSetup`
    (`Store/GoogleClientSetup.swift`, the onboarding session's set) runs the screen: loading and quiet re-asking, what
    it offers (`shown`: host only, or the paths), one file at a time (`isBusy`, `stop()`), the set-up asked again
    before sending and after a `conflict` (Replace it only while a device may still give a client), and `Settled`
    (`.saved`, or `.alreadyThere` for a client given elsewhere) handed back; `MailStore.googleSignInChanged` updates
    `serverInfo`. Described in [apps-onboarding.md](apps-onboarding.md).
  - The AI switch per inbox is gone (owner's decision of 2026-11-17: the key turns it on for every inbox):
    `Inbox.aiProcessing` and the patch fields were removed, so the app neither needs nor sends it. Consent is given
    when the key is saved, after showing `APIClient.aiDisclosure(for:)` (`AiDisclosure`, `GET /v1/ai/disclosure`) as
    the server words it.
  - `Thread` is `MailThread` (Foundation has a `Thread`); `Actor` is `Doer` (Swift has an `Actor` protocol).
  - String unions are enums with an `.unknown(String)` case; unknown actions, actors, connections and events keep
    their JSON.
  - `Versioned` is the protocol for things with a `version`: inboxes, threads, records, drafts and rules.
  - `ActionRecord.needsALook` is Handled's `attentionOnly` test: failed, or an `error` or a `note`.
  - `Draft.isKept` is false for a sent draft without a note, which the server doesn't keep. `Draft.sentNoteKept` is
    the day a sent draft with a note is kept.
  - `ThreadPlacement.applying(_:by:)` follows the contract's "What each action does", over category, screened, done,
    stack, come-back time, unread and trashed. It is only the guess shown before the server answers: `categorize` sets
    the category and `categorizedBy` (to the person by default; a one-time code also loses `screened` and `summary`);
    `allow_sender` clears `screened` on the named thread, the sender's other threads following through their events.
  - **Writing mail** (0.4.0; [apps-compose.md](apps-compose.md)): `Models/Sending.swift` (an inbox's `sending`, a
    draft's files, `sendAt` and undo, a person suggested), `APIClient+Sending.swift` (send with a time, unsend, a file up
    and down, people), `AddressList` (what a person types in a people line), `NewFile` (a file read once, its size
    checked against the inbox's limit before anything is sent), `ComposeTarget` (what a composer is for: an inbox, an
    answer, a forward, a draft), `Compose/ComposeModel` (a mail being written), `OpenComposers`, `Store/OutgoingMail`
    with `MailStore+Outgoing` (a send followed to its end), `SendingForm` (an inbox's name, signature and addresses).
  - `Address.parseList` reads To, Cc and Bcc fields. `DraftInput.reply(to:)` and `replyAll(to:ownAddress:)` build
    replies in the thread's inbox.
  - Times go out as whole seconds in UTC (`2026-11-16T09:30:00Z`). Times coming in may have fractions or offsets.
- **Tasks** (2026-12-05, against the design in the private `usual-mail-tasks.md` while the server's `tasks` branch is
  being built): `MailTask` (core's `Task`; Swift's concurrency has a `Task`), `TaskKind` and `TaskSource` (open enums),
  `TaskDue` and `TaskInput` (`Models/Task.swift`); `MailThread.task`, `ThreadCounts.tasks` (nil from an older server)
  and `ServerInfo.tasks`; the actions `.task(TaskInput?)` ("Add to Tasks", which also clears done) and `.notTask`, each
  applied at once as `ThreadPlacement.applying` guesses (the person's to-do, or the AI's reading kept as theirs; none)
  and put back by undo, as the task is part of the placement now; `APIClient.tasks` (`GET /v1/tasks`), which a refresh
  reads with Home, the stacks and waiting, an older server's `not_found` leaving it out; `MailLists.tasks(inbox:now:)`
  from the copy's category lists; `MailStore.hasTasks` (`ServerInfo.tasks`, or counts that count tasks). `MailTask` and
  `TaskDue` write every field, null included, as the server does; `TaskInput.due` is a double optional, so core's
  explicit `"due": null` (no date, whatever the AI read) stays apart from a due left out, both ways (the final review of
  2026-12-05). `undoLastAction` leaves out quietly a record no longer applied (failed since, its write to the mailbox
  refused and the server taking it back; or undone on another device), undoing the others (the narrow review and last
  check of that day). `perform(_:on:refusedWords:)`, for a task's check on several mails: the server's conflict (a
  thread removed or trashed meanwhile, its `assertActionable`) shows the plain words given and refreshes the copy; any
  other error keeps its own words (the final review of that day). `listsRevision` rises with every new `lists`, for the
  apps' Tasks row index (the merged sample's tasks have `"action": null` and `"time": null`, and
  `ModelTests.modelsEncodeBackToTheSampleJSON` failed while they were left out), so "Add to Tasks" sends a due date's
  missing time as null, which the server's schema reads as none. Tested in `TasksModelTests` and `ModelTests`' action
  cases.
- **`APIClient`**: one method per route in `core/src/api.ts`, the fifth revision's `home`, `category(_:_:)`, `stack`,
  `waiting`, `screening`, `counts`, `aiSettings`, `updateAiSettings(_:)`, `aiStatus` and `testAi` included; `/v1/now`
  and `/v1/piles` are gone. `handled` sends `includeSilent=true` and
  `attentionOnly=true` when asked. Errors become `APIError.server(code:message:status:retryAfter:)`. A server it
  can't reach is `APIError.unreachable` with the reason in words for the common cases (`APIError.reason(for:)`:
  "This device is offline.", "Nothing answered at its address.", …) and none otherwise, so no system error code
  shows; it keeps the system's reason as `cause` for a screen that words a case its own way. The transport is a
  protocol, so tests need no network. The sample's transport refuses with `APIError.sample` (2026-12-03), which counts
  as offline (`isOffline`, so everything waiting on a server is taken back or kept quiet as offline is) and reads
  "This is sample mail, so there's no server to ask." (`Onboarding.Sample.noServer`) wherever an error's words show.
- **Pairing's words** (`AppSession.pairingProblem(_:address:)`, the owner's approved copy of 2026-11-17 from the
  onboarding session): nothing answered at the typed address (check it, and `usual-mail status`); no secure
  connection (the scheme); a code that didn't work (mistyped, used or expired; `usual-mail pair` or
  `owner-pairing-code` in the server's data folder; on Cloudflare, the server's address opened again and Data
  Studio, or the dashboard's Devices and agents page, added 2026-11-24); "Too many wrong codes. Wait …, then try
  again." This session's own words for the Mac itself being offline.
- **The owner's password** (2026-11-24, `Pairing/AppSession+Owner.swift`, `Models/Owner.swift`; the contract's
  "The owner's password"): `ServerInfo.owner` (`OwnerInfo`, nil from an older server, `.none`); `APIClient`'s
  `signInOwner`, `claimOwner`, `owner`, `setOwnerPassword`. `AppSession.passwordStep(address:)` reads `/v1/info` and
  answers `.signIn`, `.claim`, `.claimInBrowser` (the host named an owner email: words to set it up in a browser) or
  `.codeOnly` (no password yet: words to pair with a code, then set one in Settings); `signIn(address:password:)`;
  `claim(address:email:password:again:code:)`, which refuses two passwords that differ or one under 12 characters before
  asking; since 0.2.0 `.claimWithCode` (`claim: "code"`, from another computer than the server's own): the set-up code
  goes trimmed as `code`, an empty one is refused before asking ("Enter your server's set-up code."), `unauthorized`
  reads "That set-up code is wrong, used or expired." and `claim` returns true so the screen clears the field. Pairing, signing in and claiming share `connect(address:trade:refused:)` (the address checked, the server
  checked with `speaksTo`, the token kept, the copy opened); `pair` still refuses an empty code before asking.
  Refusals: "That password is wrong. Forgot it? …", "Too many wrong codes or passwords. Wait …", and `conflict` or
  `forbidden` in words. **A password travels only where `ServerAddress.carriesPasswords` allows** (the security
  review of 2026-11-24, finding 9): https, or plain http to this machine (`localhost`, 127.0.0.0/8, `::1`) or over
  Tailscale (100.64.0.0/10, `*.ts.net`, fd7a:115c:a1e0::/48). Plain http to another private address (a LAN's
  192.168…, `.local`, a single-label name), which `ServerAddress` still accepts for pairing codes, makes
  `passwordStep` answer `.codeOnly` before anything is sent, with words saying why; `signIn` and `claim` refuse it too
  before sending, and Settings' password row says why instead of offering the fields. Tests: `OwnerPasswordTests` (7),
  the stand-in's `SampleServer+Owner.swift`.
- **`EventStream`**: reads `GET /v1/events` with its own server-sent events parser, reconnects with backoff (1 s
  doubling to 60 s, honouring `retry:`), and stops on 401. Since the review of 0.1.9, `restart()` drops the connection,
  or the wait before the next try, and connects again at once, saying nothing of the one dropped (`StreamRestart`;
  each try and each wait races it): a connection that died without a word would otherwise be noticed only by its
  90-second silence. Tests: `EventStreamTests` (a restart mid-connection connects again with no wait; one during an
  hour's wait cuts it).
- **Whether the copy may be behind** (`MailStore.mayBeBehind`, `MailStore+Behind.swift`; the post-release review of
  0.1.7 and the review of 0.1.9): set from the start, by `markBehind()` (the iPhone's background, the Mac's long return
  or wake) and `reconnect()`, and each time the event stream drops or (re)connects; cleared only by a refresh started
  after that whose fetch worked and whose lists loaded while the stream was up. So a refresh that ends before the
  stream's first connection, during its wait to reconnect, or after `reconnect()` before the new connection is up,
  leaves it set; the refresh each connection starts clears it. `reconnect()` (the return, the wake) marks behind and
  restarts the stream. While behind, a refresh that failed, or whose lists didn't load, with the stream up (a 502 or a
  timeout over a live stream) is tried again after 2, 5, 15 and 30 seconds, then every 60, until one works
  (`catchUp`); not while the stream is down, whose connecting refreshes. Calling a try off ends only its wait: the
  refresh it starts runs on its own (`startRefresh()`), so one asked for meanwhile, which runs inside it, isn't
  cancelled with it (the review of 0.1.10). Each `.connected` says how many restarts had been asked for when its
  connection began (`EventStream.Update.connected(restarts:)`); the store ignores one from before its latest
  `reconnect()` (`restartsAsked`), so the stream never counts as up for a connection restarted away. The sample is
  never behind (`markBehind()` does nothing there). The stream's updates are `MailStore.follow(_:)`. A test-only hook
  before the lists are read (`readingLists`) is in debug builds only. Tests: `BehindTests`, `BehindStreamTests` (a
  scripted stream on the stand-in server, `StreamFeed`, and a network that honours cancellation, `CancelAware`).
- **`LocalStore`** (SQLite through GRDB): the on-device copy. Schema `v5` adds `category` and `screened` columns,
  takes an inbox's `position` from the inbox, and a `state` table that keeps the counts, the AI status and the AI
  settings by version (no secret is in them). Earlier JSON doesn't decode under the fifth revision, so `v5` drops the
  tables and the next refresh fills the copy again (as `v2` to `v4` did).
  - **Lists, as the contract's "Lists" table defines them** (`MailLists`): `home(inbox:)` (conversation and
    uncategorized, not screened, not done, on no stack, not waiting; by the later of the last message and a passed
    come-back time), `threads(in: Category, inbox:)`, `threads(on: Stack, inbox:)`, `waiting(inbox:)` (soonest first)
    and `screening(inbox:)`. Every list but screening leaves out screened threads and every list trashed ones; they sort
    newest first, equal times by id descending. `inboxes` by `position`. Handled: rules', agents' and the AI's records
    in the asked states (default proposed and applied), each with its thread; silent ones only when asked, with a count
    of the ones left out. Drafts: `draft` and `failed` only, so a sent draft never shows there. Rules: each inbox's,
    oldest first.
  - **What needs a look** (`MailLists.attention`): records that failed or carry an error or a note, from every state
    and whoever made them (the person's own change the provider refused too, since the final review's decisions of
    2026-11-17), never silent, newest first. The same records Handled with `attentionOnly` gives. Handled's own list
    stays rules' and agents' records.
  - **Writes keep the higher version** for inboxes, threads, records, drafts and rules. An equal version replaces
    the copy, so the server's copy can take back a change shown before it answered.
  - **Sent drafts:** writing a sent draft without a note removes it instead. A sent draft with a note stays in its
    thread's drafts until `draft.removed`, until the thread's server copy no longer has it, or until a refresh finds
    its day over (`dropSentDrafts`, by `updatedAt`). A sent new message, with no thread, goes at the next refresh.
  - **Trashed threads stay while a record is held.** A refresh removes a stored thread that is not done (or is
    trashed) and that it didn't see in any list, except a trashed thread the copy holds a record for.
  - `thread.removed` takes the thread, its messages and its records away. `inbox.removed` takes everything of the
    inbox.
- **`MailStore`** (`@MainActor`, `@Observable`): the state the screens show.
  - `start()` shows the copy on disk, refreshes, then follows events until its task is cancelled.
  - **A refresh** fetches every not-done thread (the seven categories and screening, up to 10 × 200 each; also Home,
    the stacks and waiting), the counts, the AI status and, for a person, the AI settings (a refusal leaves them as
    they were), the newest Handled page with silent records, the newest page of what needs a look (`attentionOnly`),
    every proposal, drafts, the latest brief and each inbox's rules.
  - **`checkForMail(inboxId:)`** (a list pulled down, on the iPhone or with the Mac's trackpad): `syncInbox` for that
    inbox, or every inbox, paused ones left out, all at once and beside a refresh in a task of its own (not after them:
    they are only queued, and what they find comes as events). Returns, and puts in `problem`, why the server couldn't
    be reached when the refresh or a sync went offline; a refused sync says nothing.
  - **Counts and the AI** (`counts`, `aiStatus`, `aiSettings`): from the refresh and their events, the higher version
    kept, also on disk. Badges and Home's New count come from `counts`, so they don't move with an action until
    `counts.changed` arrives. `updateAiSettings(_:)` (the key is taken out of any error words) and `testAi()`.
  - **Events apply at once,** in arrival order, during a refresh too. `rule.changed` stores the rule by version and
    `rule.removed` deletes it, so a rule an agent suggests shows without a refresh. `draft.removed` drops the draft.
  - **What the refresh watch still does** (`RefreshWatch`): removal only. Versions settle every overwrite, rules
    included. A list that no longer has something says nothing about when it went, and a removal leaves no copy to
    compare. So a thread, record, draft, inbox or rule that changed on the device or through an event while the
    refresh fetched isn't removed for being missing from its lists, and one removed meanwhile isn't brought back. The
    brief has the same guard. Switching the watch off for rules makes two tests fail (checked in a scratch copy):
    a rule made by an event during a refresh, and a rule removed by an event during one. A thread's detail on its way
    is watched the same way for its drafts (`MailStore.keep`): one first saved meanwhile stays, one sent stays gone.
    And a detail older than the stored thread takes no message away.
  - **Actions** (`perform`, `undo`, `undoLastAction`, `approve`, `reject`) show at once. The answer's
    `ActResult.threads` and `records` replace what was shown, unless an event brought a higher version meanwhile. A
    refusal takes the change back. `PendingChanges` keeps unconfirmed changes on top of the server's newest copy, also
    of one that comes while the action is being made (`overtaken`).
  - **Readings of the copy overlap** (`reloadLists`, `showOpenThread`, `SenderPage.follow`): each has a number
    (`Readings`), and one that ends after a later one shows nothing, since every change to the copy is followed by a
    reading of its own. Tests hold a reading back with `store.haveRead` and `page.haveRead` (`ListReadingsTests`).
  - **Unsubscribing** (`Store/MailStore+Unsubscribe.swift`, 2026-11-27): `unsubscribe(threadID:)` does the person's
    `block_sender` as `perform` does (the sender's threads archived at once, the strip "Blocked. Asking them to stop."
    with Undo, which unblocks; `act` now returns whether the server took it and takes the strip's words), then, only
    once the block went through, `POST /v1/threads/:id/unsubscribe`; the answer (`working`) goes to the blocked senders
    as `unsubscribe.changed` would. A refused block asks nothing; a refused request goes to `problem` and the block
    stays; the sample asks nothing. `BlockedSenderList` keeps the newest unsubscribe per sender by version, from rows
    and events alike, and one that comes before its sender's row (the app blocks, then asks; the events can come in
    either order) is given to the row when `sender.changed` brings it. While the list loads, `unsubscribe.changed`
    waits with `sender.changed` (`BlockedSenderChange`) and is applied on top; before the list is loaded it is
    dropped, since the load brings each sender's newest. `BrowserAgentSetup` (Settings' Unsubscribing section): `save
    (key:)` (trimmed; nothing for an empty key) and `remove()` through `updateAiSettings`, `step` while it runs, and a
    refusal in `refusal`, without the key, taken out of `problem`. Tested against the stand-in server
    (`UnsubscribeStoreTests`), not against a real one: no server has answered these routes with the apps yet.
  - **Taking back further than the last** (`Store/MailStore+Undo.swift`, 2026-12-24): the strip's Undo is
    `undoLastAction()`; the Mac's Z is `undoNewest()`, which takes back the newest thing done here that still stands,
    then, asked again, the one before it, up to twenty. Mail just sent takes its turn among the actions while the server
    holds it. An action still on its way is waited for, and pressing twice takes back two, in order. `undoneStep` says
    how it went: undone (with how many, and how many had changed since), too late (the server's `undoable: false`:
    something changed the same part of the mail since), or failed, which stays to be tried again. The strip's Undo says
    it only when it didn't simply work. One undone elsewhere is passed over. Unblocking a sender is an action of its own
    here.
  - **Many mails at once** (`MailStore+Actions.swift`, `MailStore+SenderMail.swift`, `Store/SenderPage.swift`,
    2026-12-24; [apps-bulk.md](apps-bulk.md)):
    - `perform` takes any number of threads and sends them 200 at a time (`actAtOnce`). The parts the server took stand
      when a later one fails, and are one step of undo. Undoing asks once for each `batch`
      (`POST /v1/actions/undo`), and one by one for records without one.
    - **What didn't happen is said:** `refusedAsk` holds the action, how many mails, and why (offline, the server's
      words, the mailbox's, or changed meanwhile). A refusal by the mailbox that comes later takes that mail out of the
      strip's action (`forgetFromLastAction`), so its Undo is about the rest.
    - **`SenderPage`** (`senderPage(_:)`) is one sender's mail: its counts, its threads fifty at a time, and what is
      done to all of it. It follows the copy, and counts again 300 ms after their mail last changed. `act(_:onAllFrom:)`
      shows at once on what the device has; the server does the rest and its events bring it.
    - **Events that pile up are applied together** (`GatheredUpdates`, `receive([events])`). One by one, each read the
      lists again: 40 took 2.3 s in a debug build with 3,000 extra mails.
    - `hasSenderMail` is false on a server before 0.4.0. In the sample a sender's action is an ordinary one on their
      mail.
  - **Opening a thread marks it read** (`open(threadID:)`), as the person's own `read` action, without an Undo strip.
    `markingRead: false` only looks (the previews use it). A mail left again before its messages came (J held down) is
    neither shown nor marked. One opened without a connection that this device hasn't got (from an alert) is marked
    once it shows (`unreadOnceShown`, `reloadOpenThread`).
  - **Silent records:** the copy holds them; Handled leaves them out until `showSilent(true)`.
  - **Rules** (`Store/MailStore+Rules.swift`, `Store/RuleForm.swift`, `Models/RuleWords.swift`; 0.4.0;
    [apps-rules.md](apps-rules.md)): `keepRule` makes or changes one, takes the place of the person's others for the
    same mail and has the mail here sorted, all of it one step of undo; `setRule(_:enabled:)` and `deleteRule(_:)` wait
    for the server and give a refusal's words. `makesRules` is false on a server before 0.4.0.
  - **Agents** (`Store/{AgentList,AgentLog,MailStore+Agents}.swift`, `Models/{Agents,AgentWords}.swift`; 0.4.0;
    [apps-agents.md](apps-agents.md)): not in the copy, asked for when they are shown. `limitsAgents` is false on a
    server before 0.4.0.
  - **A month's receipts and invoices** (`Store/{MonthPapers,PaperFolder}.swift`, `Models/{Papers,Month}.swift`; 0.4.0;
    [apps-papers.md](apps-papers.md)): not in the copy either. `hasPapers` is false on a server before 0.4.0.
  - **Inboxes:** `updateInbox(_:_:)` waits for the server and keeps its answer. `dashboardURL(inboxId:)` is the
    dashboard's inbox page, the contract's `DASHBOARD_PATHS.inbox`: `/inboxes/<id>` under the server's root, the id
    percent-encoded, a path prefix kept.
  - **A new inbox** (since 2026-12-03, `Store/ImapConnect.swift`): `connectInbox(_:secrets:)` sends
    `POST /v1/inboxes` and answers `.connected(inbox)`, which it puts in the copy at once so the lists have it, or
    `.refused(words)`, the server's (the provider's on `provider_error`) with the secrets replaced by "•••", or why the
    server couldn't be asked; no problem is raised, a refused token still signs out. `ImapConnect` is the IMAP form's
    model ([apps-onboarding.md](apps-onboarding.md)): its fields and defaults, `canConnect`, `problem` (what is missing
    or wrong, in words, the dashboard's rules), `input` (core's `ConnectInboxInput`) and `connect()`, which empties the
    password fields as it sends.
  - **New credentials:** `changeCredentials(_:to:)` sends `InboxPatch(credentials:)` and answers `.saved(inbox)` or
    `.refused(words)`. The words are the server's: the provider's on `provider_error`, "These credentials are for …"
    on `invalid`, or why the server couldn't be asked. Any secret typed (four characters or more) is replaced with
    "•••" in them. It raises no problem alert; the form shows the answer. On success the inbox is `connecting`, or
    stays `paused`.
  - **A paused inbox** (`Inbox.isPaused`): the server answers `conflict` to sending and to fetching a file. When the
    copy holds the inbox as paused, the problem says so in words (`Inbox.pausedWords`); otherwise the server's own
    words show. Actions on its threads still apply and are recorded.
  - **Drafts:** `saveDraft`, `send(_:)` (save, then send), `send(draftID:)` and `deleteDraft`. A refused send is the
    draft in state `failed` with its `error`, not an error. A send that worked without a note drops the draft at once;
    with a note it stays in its thread.
  - **Brief:** a refresh stores the latest brief; `brief.ready` fetches the new one. Only the newest is kept.
  - **Search:** `search(_:inboxId:after:limit:)` asks `GET /v1/search` for one page. It returns nil when the server
    can't be reached.
  - **Files of mail:** `files` (`MailFiles`) fetches, keeps and copies them ([apps-files.md](apps-files.md)).
  - A 401 anywhere calls `onUnauthorized`.
- **Pairing and disconnecting** (`AppSession`): a new pairing deletes the copy kept for that server's address before
  opening a new one, as signing out does. Found pairing again with a reset demo server: the old copy's higher versions
  would have outranked the new store's (`pairingAgainStartsAFreshCopy` failed first).
- **The newest one-time code** (2026-11-28, `Models/RecentCode.swift`, `Store/MailStore+Codes.swift`):
  `MailStore.recentCode`, from `GET /v1/codes/recent` in its own task at the start of every refresh (opening,
  reconnecting, the iPhone coming back to the front; it doesn't wait for the lists, the review of 2026-11-28) and from
  `code.changed`, which wins over a fetch it overtook (`codeEvents`). It is shown until five minutes after `receivedAt`
  by the server's clock: `recentCodeEnd`, the end moved by how far the store's clock is from the server's `now` sent
  with it, so a device minutes fast or slow still shows it; then a timer sets both to nil; one already over is never
  shown. Offline, the code shown stays until its end; any other failure,
  `not_found` from a server before 0.1.6 among them, shows none and reports no problem. Never kept on disk, logged or
  put in a problem's words. The sample (`MailStore.sample`) shows `sample.json`'s `recentCode` (thr_15's code, made
  to have arrived two minutes before the sample's moment, which doesn't move, so it stays); the tour's sample has none.
  **Since 2026-12-01 the newest sign-in link too** (`RecentLink`, `RecentPill`): the route's and the event's optional
  `link` (absent from an older server), and `MailStore.recentLink`. `show(_:link:serverNow:)` keeps the newer of the two
  (the code when they came at once) and sets the other nil, so `recentPill` is that one; `recentCodeEnd` is when it
  ends, and the timer clears both. Since the owner's "Always open the mail" (2026-12-01) a `RecentLink` is the link's
  `host` and `kind`, `letIn`, `name`, `domain`, thread, inbox and time, never the link: a server that still sends
  `url` or `direct` has them ignored, so the app neither holds nor writes the link (`RecentLinkTests`). A link of a kind
  this app doesn't know (`RecentLinkKind.unknown`) counts as none (`RecentLink.shows`). `letIn` is false when missing. A
  `link` this app can't read (no `kind`, say) is no link, and the answer's and the event's code stay
  (`RecentCodeAnswer`'s and `MailEvent`'s decoders take it with `try?`); `RecentCode.letIn` (false when missing, so an
  older server's codes show the domain alone), with `shownName` and `from` naming only a sender let in. The tour's
  sample marks its code mail done, as it drops the code pill. `.codeChanged(code, link:, now:)` defaults `link` to nil.
  The sample has none; `-UsualMailLink YES` gives it one on thr_15, a minute newer than the code
  (`SampleData.signInLink`, debug builds).
- **What is new and what has been seen** (2026-11-29, `Seen/`; the owner's words, decisions.md): `ReadSplit`, a list's
  unread threads then its read ones, each in the list's order (Receipts' New and Seen, the Feed's posts above and under
  its marker); `FeedShowing`, the Feed's split held from one showing to the next (`split(_:)` places today's threads as
  then, leaves out those gone and holds back those new, `FeedSplit.waiting`; `newIDs`, the posts new when it was
  taken); `FeedSeenWatch`, when a post counts as seen from where it is on the screen over time, pure and on the
  device's clock: nothing until the person has scrolled in the showing (`scrolling`), then its end on screen for
  `dwell` (1 s), or scrolled off the top by the person's scroll after `glimpse` (0.3 s) on screen; only while looked
  at; once a showing. The views use them through `FeedSeen` (apps-lists.md). `FeedShowing` also keeps each new post's
  unread stamp (`stillNew`), and counts only unread posts that came for the capsule (`FeedSplit.waiting`).
- **Unread stamps and a refresh's end** (2026-11-29, `Store/MailStore+Unread.swift`; the second review of the Feed):
  `MailStore.unreadStamp(of:)` moves at a reload of the lists (each change to the copy reloads them: the person's
  actions, events, a refresh), right after the lists are set: when a listed thread's unread flag differs from the one
  seen at the last reload; when a thread the last reload didn't list is listed (back from done, the trash or a blocked
  sender), whatever its flag or version; and when an unread thread last seen unread is two or more versions newer (a
  read and an unread it couldn't see; known-issues.md). `refresh()` now ends only once its lists are loaded (a refresh
  asked for meanwhile runs again); `refreshed()` waits for one under way (the pull), and `refreshed(within:)` for at
  most a limit, saying whether it ended (the iPhone's return from the background, 30 seconds).
- **Sample data**: `SampleData` decodes the bundled copy of `core/fixtures/sample.json` (31 threads since 2026-11-29;
  16 in the fifth revision, over the seven categories, AI working with 5 waiting, a 30-day first-sync window and AI
  usage); `LocalStore.sample()` and `MailStore.sample()` fill a store from it, counts, AI status and settings, the
  first-sync window and usage included, for the sample mode and tests. `SampleData.detail(threadId:)` leaves out sent
  drafts without a note, as the server does.
- **The sample with no server** (`Sample/SampleTransport.swift`, `Sample/SampleStore.swift`; 2026-12-03, for the
  welcome's "Look around with sample mail", [apps.md](apps.md)): `MailStore.sample(_:openThread:keepsActions:)`'s copy is
  in memory only (`LocalStore()`), its client points at `mail.example.com` through `SampleTransport`, which answers
  search and asking from the sample (`SampleSearch`) and refuses everything else with `APIError.sample`. With
  `keepsActions` (the visitor's sample only), `POST /v1/actions` answers with an applied, undoable record of the
  person's (`dev_sample`) for each named sample thread and no thread copies, and undo, approve and reject answer with
  nothing new: the store's own change, shown at once as always, is then kept (`PendingChanges.accepted` applies it to
  the confirmed copy), with the undo strip. Without it (previews, tests, `-UsualMailSample`) every action is taken back
  as before. `checkForMail` in the sample asks nothing and answers "This is sample mail, so no new mail comes in.";
  `unsubscribe(threadID:)` blocks (kept, with its undo) and its strip says "Blocked. This is sample mail, so nobody is
  asked to stop." The sample's words are `Onboarding.Sample` (`Store/OnboardingSample.swift`).
- **Pairing links** (`Pairing/PairingLink.swift`, 2026-12-03): `PairingLink(url)` reads
  `usualmail://pair?server=…&code=…` strictly (the rules are in [apps.md](apps.md), "Pairing links") and
  `PairingLink.outcome(of:pairedWith:inSample:)` says what opening it does: `.refused`, `.fill`, `.leaveSample`,
  `.alreadyConnected` or `.askToSwitch`. `ServerAddress.isSameServer(as:)` compares two addresses however they were
  written (scheme and host in any case, the scheme's own port given or not, the path). A link's `description` never
  holds its code.
- **`OnboardingProgress.looksAround`** (2026-12-03): true from "Look around with sample mail" (`lookAround()`) until
  `stopLookingAround()`, in the app's defaults (`UsualMailLookingAround`), never the Keychain; nothing else of the
  first run moves with it.

## Decisions

- **SQLite through GRDB 7.12.0 (exact), not SwiftData.** `Sendable` value models, SQL for the lists' filters and
  sort keys, an in-memory database for tests.
- **The lists come from the copy, not from server pages.** So an action or an event shows in every list at once,
  offline too.
- **Versions decide between copies; `RefreshWatch` covers removal only,** now for rules as for everything else. The
  final review agreed: a refresh learns a missed `rule.removed` only by the rule's absence from the fetched list (no
  replay), and without the watch that absence would also remove a rule an event made mid-refresh, or bring back one
  an event removed.
- **What needs a look is its own fetch and its own list,** because Handled's default page leaves failed records
  out. It is shown first in Handled, not as a separate screen; the sidebar's Handled badge still counts proposals
  only, since a failed record stays failed.
- **New credentials** go through `MailStore.changeCredentials`, starting from `Inbox.connection`, sending the inbox's
  address only when the IMAP login isn't it, as the dashboard does. The form that used it went with the old UI.
- **A sent draft without a note is dropped at once,** without waiting for `draft.removed`, since the server never
  keeps it.
- **Paused words come from the copy:** the app still asks the server, and says the inbox is paused only when its copy
  holds it as paused; the app offers no pause or resume.
- **Inbox and rule changes wait for the server** instead of showing at once.
- **Plain http only to private hosts** (`ServerAddress`).
