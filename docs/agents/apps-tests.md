# Apps: tests worth knowing

Which tests guard what in `apps/` (UsualMailKit and UsualMailUI). The apps themselves are described in
[apps.md](apps.md); `apps/scripts/check.sh` runs them all but the four that show something on the screen.

- **A list stays where it is scrolled to** while a mail on it is marked or archived or the undo strip comes
  (2026-12-28): `ScrollStaysTests`, on Home, Receipts, Updates, Tasks and the Inbox page. `KeptPlaceTests` has coming back.
- **On the screen, opt in:** four tests show a question or a sheet on the Mac's screen for a second or so, since AppKit
  pulls a sheet onto it whatever its window (known-issues.md). They run only with `USUAL_MAIL_ONSCREEN_TESTS=1`, for
  instance `USUAL_MAIL_ONSCREEN_TESTS=1 swift test --filter RuleSheetTests` in `Packages/UsualMailUI`. Run them after
  changing what they are about, while nobody uses the Mac: a swipe's question
  (`TrackpadHostedTests.escapeCancelsTheQuestionAndReturnPressesNothing`), throwing away all of a sender's mail
  (`SenderPageLoadingTests.throwingAllOfItAwayAsksFirst`), removing a rule
  (`RuleSheetTests.removingItAsksFirstAndClosesOnceItIsGone`) and opening one (`RulesTabTests.aRuleOpensToChange`).
- **A month's receipts and invoices** (2026-12-25; [apps-papers.md](apps-papers.md)): the tests are listed there.
  `PRINTED_MAILS=<folder> swift test --filter MailPrinterTests` keeps the PDFs they print, to look at.
- **The size of the text** (2026-12-25; [apps-text-size.md](apps-text-size.md)): the tests are listed there. For a view
  that has to hold at every size:
  - `ClickedWindow` hosts it off the screen; `fit()` makes the window as large as what it shows asks to be, as a sheet's
    is; `views(NSSwitch.self)` finds the system's controls in it, and `mouse(…)` drags.
  - `Picture(window)` draws it as it is on the screen, `Picture(of:)` a view alone (no glass, no forms). `ink(in:)`,
    `lines(in:)` and `parts(in:)` say where something is drawn, down and across. Say `.colorScheme` light, or the window
    follows the Mac's.
  - Register the fonts first (`Theme.registerFonts()`), or words are measured in another face.
  - `OwnDefaults` are settings of a test's own.
- **Never press a control with `performClick`** (2026-12-25): it runs the main loop inside itself, and a run of many
  tests then ends without a word and with exit code 0. `ClickedWindow.click` presses as a mouse does. A run that
  doesn't say how many tests passed didn't pass.
- **A press can be lost while the suites start** (2026-12-25): the main thread stands still for up to some 14 seconds
  then, and SwiftUI drops a press torn in two by it. "Archive all" failed so, only with all 1,190 tests in one process.
  `ClickedWindow.click(…, until:)` presses again when nothing came of it. A pause is `pause(_:)`, counted in turns of
  the main actor, not `Task.sleep`.
- **On a busy Mac** the suites hold the main actor for seconds, and a test that waits by the clock ends too soon
  (2026-12-25). `waitUntil`, `holds` and `pause` count turns of the main actor instead; what has a time of its own gets
  a long one (`ListCursor(settlesAfter:)`, `UndoStrip(stays:)`); a layout is read without its animations
  (`.unanimated()`). All in `HeldStore.swift`.
- **When whole runs fail in another test each time,** run them one at a time: `swift test --no-parallel` in
  `Packages/UsualMailUI`, ten minutes instead of three. On 2026-12-31 three runs of the 1,244 failed one test each: a
  scroll and a web page's size (both tests wait for them since) and a sheet's height. Each passed alone, and all of them
  one at a time.
- **Agents** (2026-12-24; [apps-agents.md](apps-agents.md)), **rules** (2026-12-24; [apps-rules.md](apps-rules.md)) and
  **many mails at once** (2026-12-24; [apps-bulk.md](apps-bulk.md)): the tests are listed there.
- **The Mac's keys** (2026-12-24; [apps-keys.md](apps-keys.md)):
  - Kit: `UndoNewestTests` (one thing after another, mail sent in its turn, what is still on its way, too late, failed,
    undone elsewhere), `BlockedSendersTests` (unblocking taken back) and `MailStoreOpeningTests` (a mail left at once).
  - UI, plain values: `MailKeyTests` (which key asks for what), `KeyStepTests` (what it does at each place),
    `KeyDeskTests` (the panels, G's wait), `KeyHandTests` (each key at work on the sample), `ListCursorTests` (which row
    the keys are on as rows come, go and move), `KeyWatchTests` (events as the Mac sends them, other keyboards, when it
    listens) and `KeysPanelTests` (both panels fit the smallest window, the strip's words); `FeedSeenTests` (posts a key
    went past).
  - UI, in windows far off screen: `ChosenGroundTests` (the mark, by its pixels), `KeyScrollerTests` (pages, ends, a
    second press on the way, a hand taking over, SwiftUI's own scroll) and `KeyedWindowTests` (the real pages driven by
    key events). The last two take 80 seconds.
- **A reply by voice** (2026-12-31; [apps-speaking.md](apps-speaking.md)): the tests are listed there. **A view hears
  nothing in a test,** clicked or not: it has `NoListener` unless an app's scene says `.hearsSpeech()`. A test that wants
  to be heard gives `FakeListener` (Kit) or `HeardListener` (UI) and says the words itself. The real recognizer is tried
  on sound files only, with `USUAL_MAIL_SPEECH_TESTS=1 swift test --filter DeviceListenerTests` in the Kit; it may fetch
  a language from Apple.
- **Translations and short titles** (2026-12-29; [apps-translating.md](apps-translating.md)): `TranslationTests` in the
  Kit, `TranslationViewTests` in the UI.
- **Drafted answers** (2026-12-24; [apps-drafting.md](apps-drafting.md)): `DraftingTests` (what is asked, typing wins,
  Undo, Stop, gaps, why there is none) and `ReplySessionTests` (one ahead, sending goes on, skipping, taking back, what
  is kept, its window gone) in the Kit; `DraftedNoteTests` and `ReplySessionViewTests` in the UI.
- **Answers owed** (2026-12-24; [apps-answers.md](apps-answers.md)): `AnswersTests` (both lists read and kept, an older
  server, `no_answer` at once and undone, a done thread that left its list) and `NudgeTests` (a nudge answers one's own
  newest mail to everyone it went to; a mail not opened since its newest came is asked for first) in the Kit;
  `ToReplyTests` in the UI (the sections, a thread once, the days, what each button opens, the menus, the count).
- **Signing in with Microsoft** (2026-12-24; [apps-onboarding.md](apps-onboarding.md#outlook-or-microsoft-365-2026-12-24)):
  - Kit: `MicrosoftSignInTests` (with and without a registration, the ID and the directory as typed, the redirect address
    shown, what is sent, a window closed, a refusal with the administrator's link, another registration, signing in
    again) and `OnboardingTests` (which inboxes count as connected). `SampleServer` answers the routes.
  - UI: `ConnectStepTests` lays the Outlook step out at both window sizes; `RailPlusTests` (what is offered, and when),
    `SearchPageTests` (which mailboxes the older mail's words name).
- **Alerts** (2026-12-24; [apps-alerts.md](apps-alerts.md)):
  - Kit: `AlertModelTests` (an alert sealed by the server's own code opened with its key and with another, what a push says
    once opened, the buttons of each kind), `AlertStoreTests` (chosen senders set, refused and changed elsewhere, alerts
    missed while cut off told once, which shown ones are settled, a form's hours) and `PhonePushTests` (a ticket asked for
    once, again when old, for another token or relay, or when the server had forgotten the phone).
  - UI: `AlertDeskTests` (the switch, the question asked once, nothing in front, what each press does, tidying, signing
    out), `PhoneAlertsTests` in the same file (reaching and leaving, Apple's refusal, the test, which of Apple's services a
    build uses) and `AlertWordsTests` (an inbox's choice in a line, days and hours).
- **A mail's files** (2026-12-23; [apps-files.md](apps-files.md)): `MailFileTests` (fetched once, read-only, two of one
  name, asked ahead or waited for, refusals, copies and their numbers, forgetting with one on its way, safe names) with a
  folder of its own, since tests that sign in and out empty the app's; `MailFileListTests` (which files show, what a drag
  carries, web pages by name and content); `MailFilesHostedTests` (their heights as SwiftUI lays them out).
- **Writing mail** (2026-12-23; [apps-compose.md](apps-compose.md)):
  - Kit: `ComposeTests` and `ComposePeopleTests` (what each kind of answer starts with, saving a second after a change,
    one save at a time, a mail closed while the server can't be reached, who is suggested), `ComposeFileTests` (files up
    and down), `OutgoingTests` (a send followed by events and by a refresh), `ComposeFollowingTests` (an open draft an
    agent or another device changes, sends or deletes), `ComposeUnansweredTests` (a send whose answer is lost:
    `SampleServer.loseAnswer` does what was asked and breaks the connection), `ComposeApartTests` (one draft in two
    places: saves, files, closing, throwing away, and what an app about to go waits for), `MailStoreDraftTests`,
    `SendingFormTests`, `AddressListTests` and `ReplyDraftTests`.
  - UI: `AnswerTests` (which answers a mail offers, and that at its foot they have no ground and no border),
    `SendTimeTests` (the times offered, over midnight and time zones), `SendStripTests`, `DraftWordsTests`, `ComposeWordsTests`, `ComposeDeskTests`, `LeavingMailTests` (quitting with a
    server that doesn't answer), and `ComposeFieldsHostedTests`, which lays the people line out in a hidden window and
    measures that suggestions hang under it and lines keep their height. `ComposeKeysTests` types in a window: Return,
    Tab and the arrows on the people line, ⌘Return twice and held down in a session, and which keys the question before
    Send takes. It runs one test at a time, since the windows of two would take the keyboard from each other, against
    `ComposeServer`, which keeps drafts, writes answers and has a clock moved by hand. `DroppedFilesTests` belongs to
    the same suite and hands a window drags of its own; `FileStripTests` lays out the iPhone's line of files.
  - A suite that calls a view's static function with a closure is `@MainActor`: off the main actor the whole test process
    stops, and every test after it with it.

- **The onboarding release's second apps part** (2026-12-03; [apps-onboarding.md](apps-onboarding.md), "Every AI
  service, another mailbox, the set-up code"):
  - `AiServiceTests` (Kit): OpenRouter decoded and its credentials written as core has them, a later gateway kept
    whole; the server's services in its order and written back, an older server's three; a later gateway offered by
    its own name, a new kind of connection not; only an https key page with a host and no user (not http,
    `javascript:`, `mailto:`, `file:`, no host, a user); the disclosure asked as `?gateway=openrouter` and
    `?provider=openai`, its `cost`, and none from an older server or a blank one; the names and the three of 0.1 found
    word for word in core/src/ai-words.ts.
  - `OnboardingAiServiceTests` (Kit, the stand-in server with core's four services): offered in the server's order, the
    first chosen; an older server's three; a key already set chooses its service and says its trouble in its name, and
    may be tested again; choosing OpenRouter waits for its own words (asked once), saves its credentials and says a
    refusal in its name; each service's words kept and not asked again; Anthropic saved as a direct connection; "Test
    again" only for the service the server holds; a later service asked for and saved by its own name; none offered
    when the server lists none this app can send a key for. `OnboardingTests`: the key's words per company and with
    none, the carousel's line in OpenRouter's name, the connect step's inboxes.
  - `ImapConnectTests` (Kit): `providers` (Cloudflare's Gmail alone, Node's both, an older server's none taking both, a
    later kind kept); what is missing or wrong said before anything is sent (address, ports including non-ASCII digits,
    the Sent folder's rules, empty fields); exactly what is sent (named by the address in slate, the address left out
    when it is the login, SMTP's login the IMAP one, no Sent folder); more settings as typed; a refusal in the server's
    words with the passwords as "•••", the passwords gone from the form and the rest kept; an unreachable server; the
    Sent folder found, `null` and absent, written back as they came; core's `NO_SENT_FOLDER_WORDS` word for word.
    The stand-in gained `POST /v1/inboxes` (`SampleServer+Connect.swift`), `providers` and the set-up code.
  - `OwnerPasswordTests` (Kit): `claim: "code"` decoded and asked as `.claimWithCode`; an empty code refused before
    asking; a wrong one in the app's words with the screen told to clear it; differing passwords said first; the right
    one, trimmed, sent as `code`.
  - `ConnectStepTests` (UI): the key step's label and link per service and its body naming none; the connect step's
    words, the dashboard's where it has them, and none with a dash or "error"; the key step (three services and core-
    length words) and the IMAP form laid out offscreen in the app's fonts at 1512 × 950 and 820 × 560, keeping the
    first run's margin, whole at the first, the middle scrolling at the second with Connect in view below it (read
    once the layout has stopped moving: the server's words reveal over 0.4 s, and frames read mid-way were wrong).
    `RailPlusTests`: what the plus and the sheet are called per server, `MailboxChoice.offered`, Google's page at once
    only where Gmail is all the sheet offers. `AISettingsWordsTests`: OpenRouter, and a later service by the server's
    name. `GoogleSetupLayoutTests`' stand-in now says it connects Gmail only, so the Gmail step it measures is as before.
  - The run: `apps/scripts/check.sh` exit 0, `UsualMailKit` 657 tests in 99 suites, `UsualMailUI` 607 in 81, both
    builds, no new warnings. Nothing was run on a screen or against a real server.
- **The onboarding release's apps part** (2026-12-03; [apps-onboarding.md](apps-onboarding.md), "Before pairing"):
  - `PairingLinkTests` (Kit): the dashboard's links read (https, http to a private address or this machine, a port, a
    path prefix, Tailscale; the scheme and host in any case, a slash, either order); codes trimmed and otherwise as
    written (lower case, inner spaces); other schemes, hosts, a path, user, port or fragment refused; missing,
    repeated, empty or extra items refused; `javascript:`, `file:`, `ftp:`, no scheme, plain http to the internet, a
    user, query, fragment or space in the address refused; codes with other characters (underscore, slash, markup,
    a right-to-left override, a non-ASCII letter, a line break, an emoji) refused; overlong code, address and link
    refused, the longest code taken; a link's description never holds its code; and the outcome in each state: not
    paired fills, the sample leaves for the step, the same server however written only says so (the sample too: pairing
    decides first), another server (host, port, path or scheme) asks, a malformed link is refused anywhere.
  - `SampleLookAroundTests` (Kit): the choice kept in the defaults across instances and removed on leaving, nothing else
    of the first run moving; in the keeping sample an archive leaves Home with its record and undo, and Undo brings it
    back; opening keeps a mail read; letting a sender in takes their mail out of Screening; without keeping, as before,
    an action is taken back with the sample's words as the problem; starting reads as offline in the sample's words,
    quietly; a pull says no new mail comes; unblocking puts the row back with the sample's words; unsubscribing blocks
    with the sample's strip.
  - `PairingDoorTests` (UI, real `AppSession`s in memory, a stand-in server that records what it is asked): a link that
    launches the app waits for the session; not paired the step takes the address and code once, then the door holds
    nothing, and nothing is sent; in the sample it leaves it; paired with that server, the notice and nothing else;
    another server, the question, Cancel changing nothing; yes revokes the device on the old server (`DELETE
    /v1/devices/dev_1`, nothing else asked), signs out and fills the step; a bad link's notice leaves the sample alone;
    the same notice again is a new one.
  - `VisitorSampleTests` (UI): the visitor's sample has no stopped inbox (no notice), no corner note, a summary on every
    mail and its code; core's sample unchanged, the tour without the code; it goes straight to the mail (no first run,
    the stage `.mail` before and after starting) and About says "Sample data, no server"; the marker is laid out only
    with a way out (36 high, offscreen); the sample's tab looks aren't saved, a paired window's are; the words hold no
    dash, "error" or "offline".
  - `AcknowledgementsTests` (UI): every entry's text loads from its bundle and starts as its licence does; the bundled
    AGPL is the repository's `LICENSE` byte for byte; the three `Package.resolved` files pin GRDB.swift alone, at the
    list's version; the GRDB text is the resolved checkout's `LICENSE`, the Rails notice is line for line in its
    `Inflections+English.swift`, and its `Cursor.swift` still names the Swift project's licence; every font the design
    package registers has an entry; the wallpaper is in the bundle with its entry and page; the list is exactly the
    eight entries (no npm packages). Where the texts come from: the repository's `LICENSE` (sha256 0d96a4ff…, as
    decisions-licence.md records); GRDB.swift's `LICENSE` from its checkout at 7.12.0 (revision 92a554c); swift.org's
    `LICENSE.txt`, fetched 2026-12-03 (11,753 bytes; its Apache part the same as `server/scripts/licences/Apache-2.0.txt`
    but for spacing); the Rails notice taken from GRDB's file; the Unsplash License's "Longform" paragraph, the same in
    the Internet Archive's copies of unsplash.com/license of 2 January, 1 June, 2 September, 1 October and 2 November
    2025 (the live page refused an automated read on 2026-12-03; a reader quoted its start and its last sentence the
    same); the fonts' OFL texts and Hugeicons' licence from the design package's bundle, not copied.
  - The run: `apps/scripts/check.sh` exit 0, `UsualMailKit` 630 tests in 96 suites, `UsualMailUI` 602 in 80, both
    builds, no new warnings (the four in older tests stay). Nothing was run on a screen.
- **On screen, opt in** (2026-12-01): `TrackpadHostedTests.escapeCancelsTheQuestionAndReturnPressesNothing` reads the
  swipe question's keys from the alert AppKit draws, and a titled window with an attached sheet can't be kept off the
  screen (known-issues.md), so it showed "Unsubscribe from Kestrel Roasters?" for about a second in every run. It runs
  only with `USUAL_MAIL_ONSCREEN_TESTS=1` (`USUAL_MAIL_ONSCREEN_TESTS=1 swift test --filter TrackpadHostedTests` in
  `Packages/UsualMailUI`); run it after changing the swipe's question. The other hosted tests stay offscreen.
- **Hosted pulls on a busy machine** (`ListPullTests`): each pull waits for a quiet main thread, and a check is waited
  for rather than read at once; the events' times are 16 milliseconds apart whatever the load.
- **Run the apps' check alone before a release** (2026-12-03, 0.2.0): run at the same time as the server's and mail's
  suites (Docker's mail servers included), `check.sh` failed with 10 issues, all about 8 seconds in: `ComebackTests`
  (2) and `MailDropStoreTests` (1) caught `CancellationError` at `HeldStore`'s deadline, and `ConnectStepTests`'
  key step kept moving past its 5-second settle. Run alone straight after, exit 0 with every test passing.

- **After the review of 0.1.9** (2026-11-29; each rule taken out made a test fail, 2 icon, 13 Kit and 8 UI mutations):
  - `MenuIconTests` (UI): the template's rule (the darkest whole, a much lighter fill gone, a grey drawing whole); every
    icon drawn on the Mac as the iPhone's menus draw it (18 points at 3x, through `MenuTemplate.template`) keeps its
    stroke; the person's fill goes. The old absolute rule fails it on let in, block and expand.
  - `BehindStreamTests` (Kit, a scripted stream on the stand-in server: `SampleServer.script`, `holdStreams`,
    `StreamFeed`): the stream dropping puts the copy behind and a refresh while it is down doesn't level it; a refresh
    that ends before the stream connects, a fetch that started before it, and a refresh after `reconnect()` before the
    new connection, all leave it behind; a failed refresh while behind is tried again after 2 s then 5 s, and not while
    the stream is down; the sample is never marked behind. `BehindTests`: a refresh whose lists don't load leaves it
    behind. `EventStreamTests`: a restart mid-connection connects again at once, one during an hour's wait cuts it.
  - `ComebackTests` (UI): each return (iPhone, Mac) restarts the stream; the Mac waking does too and counts its sleep as
    away; the window hears `NSWorkspace`'s sleep and wake (a hosted view, notifications on its own centre).
    `FeedViewSeenTests`: the real feed sends what it held once the copy is level. `FeedSeenTests`: held marks are
    dropped by a new showing. `TabSetTests`: VoiceOver's words for a set coming round.
  - **After the re-check of 0.1.10's fixes** (each seen failing with its rule taken out): `BehindStreamTests`, a return
    while a try again's refresh is on the network still fetches (rebuilt from the reviewer's repro, with a network that
    honours cancellation); a `.connected` from a connection restarted away says nothing; a refresh whose lists don't
    load while behind is tried again. `EventStreamTests`: a connection after a restart says so. `ComebackTests`: the
    wake starts no refresh of its own; with another app in front it leaves the window away. `TabSetTests`: the
    announcement waits its turn.
- `TabSetTests` (UI, 2026-11-29, run on the Mac), the iPhone's two sets of tabs (apps-phone.md): the sets and
  VoiceOver's words; which set shows at launch, after a swipe (also right after a page change), after a page reached
  by the switcher's menu, a tab, a profile, Settings and Screening, and through a mail opened and closed and search;
  `Navigation.show` from each stack; where the row of tabs shows and for which page; the swipe's decision (claimed up
  or down as it begins, for good; 24 points; a flick either side of it; a flick back); the drum's places (following
  the finger, the other set from the opposite side, clamped, the same numbers across a turn and settling on the same
  way, a short drag going back where it came from); the row's items, what the drum holds with a mail open, the set
  behind drawn only while it moves; the second set's badges (none on the tab lit) and the dot over it. Each rule was
  seen failing a test with it taken out (23 mutations). Not testable on the Mac: the gesture's wiring, the haptic, the
  drum's motion and glass, VoiceOver itself; those were tried in the simulator (apps-phone.md), the haptic and
  VoiceOver not at all. There is no UI test target.
- `ReadSplitTests` and `FeedSeenWatchTests` (Kit), `FeedSeenTests` and `FeedViewSeenTests` (UI), 2026-11-29, what is
  new and what has been seen in Feed and Receipts, with the rules after the review of that day; each test written for
  a review finding was seen failing with its fix taken out.
  - **Splits:** the unread first, then the read, each in the list's order; Receipts on the sample (New thr_6; Seen
    thr_17, thr_18, thr_10) and moving at once when read; the Feed on the sample (thr_8, thr_4, the marker, thr_29 to
    thr_31); the marker on top when nothing is new and gone when nothing is seen; a showing holding a post read above
    the marker, one marked unread under it, one with a new message in its place; a post that leaves going at once;
    posts that come waiting; an empty showing giving way; the showing's `newIDs`.
  - **When a post counts (the watch):** its place on the screen (a bar at the foot counted); nothing read in place
    before the person scrolls, then what was read by then at once; its end shown for a second, broken by scrolling
    back; scrolled off the top by the person's scroll after 0.3 s; never moved off the top by layout, jumped past,
    still on its way, or while the app is in the background; once a showing, and nothing after a new showing until the
    next scroll.
  - **What is marked (`FeedSeen`):** only the new posts scrolled past, together after a moment or at once when the
    person stops looking; never a post marked unread (one under the marker, one read elsewhere and marked unread, one
    the feed marked and the person marked unread); nothing for a post not laid out, in the background or under a mail;
    a view coming before the old one left; nothing after another profile until a scroll. Readiness: only the current
    version's message, measured for that message id; never a spinner or a failed fetch (`FeedPostReadiness`,
    `FeedPosts.isCurrent`).
  - **When the feed is shown afresh:** to the top each time (`toTop`); back after five minutes, only once the refresh
    has come, so what came is new rather than waiting; a shorter trip refreshing but leaving the feed; going away is the
    background, not inactive (`FeedSeen.Away`); the capsule's count and words, and pressing it showing what came first.
  - **Looking:** `FeedView.looking` on the Mac and the iPhone, a mail over the feed included, and which scroll phases
    are the person's.
  - **`FeedViewSeenTests`:** the real `FeedView` in an offscreen window as tall as an iPhone. It places its posts from
    its first layout, as text and as HTML once measured; marks nothing when looked at for over a second, then both new
    posts after a person's scroll (trackpad-phased wheel events sent to its scroll view); marks nothing when the app
    scrolls it far down by code; goes back to its top when shown afresh; and a post brought by `thread.changed` waits
    until the feed is shown afresh, then stands first. An offscreen window builds no accessibility tree, so the capsule
    itself isn't pressed there.
    Since 2026-12-05, with the headers stuck on the Mac: the person's quick scroll carrying both new posts off the top
    before they could be read in place marks them as scrolled past (seen failing with that rule taken out); the app's
    scroll goes down in 50-point steps with a layout after each, as a post jumped past by code isn't kept built and
    reads `ahead`, and checks that each new post was seen `past` and none marked. `TrackpadHostedTests` checks that
    AppKit finds a SwiftUI header drawn over a wide mail, not the mail, so a swipe begun on a stuck header swipes its
    post.
    After the review of 2026-12-05 (each seen failing with its fix taken out): ten long posts (90 paragraphs each) are
    scrolled through by the person in 60- and 90-point steps, and every one is marked, also those the list took down
    during the scroll (at 90 points some went unmarked before); `Stuck` scrolls a long post under its header and finds
    the header standing at the top while the post's top has gone above it (it fails with the headers unpinned),
    replacing `FeedTests`' check of the constants. `FeedSeenTests`: a post's lines under the stuck header aren't on
    screen, so a post whose end sits there is `past`, not `endShown`; a post taken down while the person scrolls it
    off the top counts; one taken down off the bottom, or not during the person's scroll, doesn't.
  - **After the second review** (each new test seen failing with its fix taken out):
    - `UnreadStampTests` (Kit): reading and marking unread here, events from another device and a refresh changing a
      thread's stamp; a change that leaves the flag (a summary) and a refresh one version newer leaving it; a refresh
      two versions newer, still unread, changing it; `refreshed()` waiting for a refresh under way until its lists
      are loaded.
    - `ReadSplitTests`: `stillNew` by stamp; a read thread that joins counted for no capsule. `FeedSeenWatchTests`: a
      reset mid-scroll clearing the scroll, so a layout push right after counts nothing.
    - `FeedSeenTests`: a post read and marked unread since the showing (here, in search, or by another device while
      the feed was away) never marked; a post the feed marked and the person marked unread; a showing taken when the
      old one emptied waiting for a scroll; coming back after five minutes leaving a feed the person is scrolling; a
      new showing forgetting the kept place.
    - `FeedViewSeenTests`: the review's search round trip (the feed leaves, thr_8 read and unread by events, back:
      thr_4 marked, thr_8 not); shown afresh while a mail is open, the feed back at its top even with its place
      written late; a post built again placed at once. Also, checking behaviour that was already there (not seen
      failing without a fix): a mouse wheel's phase-less events and Page Down's action counting as the person's
      scroll, and a mail over the feed stopping it counting, with the window key given by the environment
      (`appearsActive`, `scenePhase`), so `looking` comes from the view's own inputs (that one fails with `covered`
      ignored).
  - **After the third re-check** (each seen failing without its rule):
    - `UnreadStampTests`: a thread done, read, unread and back by local actions shown before the server answered (no
      version moves: only the reappearing rule sees it); the same by events (either rule sees it); a listed thread two
      versions on, still unread (the version rule at any reload).
    - `ReadSplitTests`: a list holding a thread twice (it trapped before).
    - `FeedSeenTests`: the re-check's done, read, unread and back while the feed was away, end to end by events (it
      passes with either rule, so only the Kit test with the server's answers held guards the reappearing rule alone;
      the UI tests have no stand-in server to hold); a post snoozed, read and unread in Snoozed and back (the flag rule
      sees it, as Snoozed lists it); a mark waiting in its batch dropped when the post changes; the 5-minute return
      leaving the feed when its refresh doesn't end in time.
  - **After the post-release re-check** (each seen failing without its fix):
    - `BehindTests` (Kit): a store behind until its first refresh; only a refresh started after falling behind
      levelling it; a failed refresh leaving it behind; the sample never behind; `refresh(within:)` ending within its
      limit while the refresh it started is held (awaiting the whole refresh made it fail, no longer hang); and
      `refreshed(within:)` directly.
    - `FeedSeenTests`: the re-check's case, a flick past a post before the return's refresh lands: held, and once
      level, the post the refresh changed dropped and the other sent. `FeedViewSeenTests`: the real feed holds its
      marks on a store behind. `ComebackTests`: the iPhone's background marking the copy behind, Control Center
      changing nothing, a short trip keeping the feed, five minutes showing it afresh; the Mac's long return the same.
  - The read row's look (`HomeItem.look`). Tests that wait on timers poll with a deadline, as the other suites keep the
    main actor busy.
- `RecentCodeTests` (Kit) and `CodePillTests` (UI), 2026-11-28: `code.changed` with a code and with `null`, and the
  route, with the server's `now`, as core has them; who it is from ("Lumen Bank · lumen.example", the domain alone); the sample's
  code; a refresh showing the server's and taking it away; the code showing while the lists are still on their way; a
  server without the route showing none and no problem; an event winning over a fetch it overtook; a code ending five
  minutes after its mail arrived (and one already over never shown); a device clock six minutes ahead still showing
  it, by the server's `now`; VoiceOver's words; a copy lasting until the pill's end and at least two minutes;
  "Open the mail" from a list, from Settings (to the mail stack) and from search; the tour without a code. The pill's
  look and the pasteboard's flags aren't tested.
- `SwipeActionTests` (UI, 2026-11-25): Home's swipes on the iPhone, left marking seen and right snoozing unless
  Settings says otherwise; seen following New and Seen (read, or unread again), snooze asking when first, reply
  later, pin and archive doing what the mail page's buttons do, the way back for a mail already there. Since
  2026-11-27 also Notifications' and the Feed's defaults and their own settings, a group's row acting on every thread
  in it, and block asking first and needing a sender; and the Feed's left unsubscribing: asking first in its own words
  ("Unsubscribe from Kestrel Roasters?", its red button), blocking the sender the row names, needing a sender, block
  still a choice. Since 2026-11-28 Receipts' defaults and keys too, the others' keys as they were, and Settings'
  order (the card's).
- `UnsubscribeModelTests`, `BrowserAgentDisclosureTests`, `BlockedSenderUnsubscribeListTests` (Kit, 2026-11-27):
  `Unsubscribe` decoded and written back as core has it (working without a way, page or words), every way and state
  and an unknown one kept, only an https page with a host offered to open (not http, `javascript:`, `mailto:`); a
  blocked sender carrying one only when asked; `unsubscribe.changed`; `AiSettings.browserAgent` and the patch's key or
  `null`, the key a secret; the route (`POST /v1/threads/:id/unsubscribe`, no body, the id escaped); the disclosure's
  title and four lines found word for word in core/src/unsubscribe.ts; the list keeping the higher version, and one
  seen before its row given to the row.
- `UnsubscribeStoreTests`, `BrowserAgentSetupTests` (Kit, 2026-11-27, against the stand-in server, which gained
  `GET /v1/senders`, the unsubscribe route and `block_sender` adding the sender to its blocked list):
  `unsubscribe(threadID:)` blocks first (the post done, the strip "Blocked. Asking them to stop.") then asks; the
  Blocked tab's row carries the answer and `unsubscribe.changed` moves it on, a late older copy not taking it back;
  Undo unblocks without taking the request back; the answer waiting for its row; an event during the load applied on
  top; a refused request said in `problem` with the block kept; a refused block asking nothing; the sample asking
  nothing. The Browser Use key: sent once, trimmed, the server's state kept, never in the copy on disk; a refused key
  is the server's state; a refusal said in the setting without the key and not in `problem`; removing sends `null`.
- `BlockedTabTests.howUnsubscribingGoes` and `SettingsTabsTests.theBrowserAgentsStateWords` (UI, 2026-11-27): the
  Blocked tab's line by state and way (a page that isn't https as good as none, a failure in the server's words, an
  unknown state saying nothing) and the AI tab's Unsubscribing words (the state's word, the server's detail or a
  line of its own, where a key is made).
- `NotificationSectionsTests`, `NotificationGroupsTests` (UI; rewritten 2026-12-05 when the tab became Updates, sorted
  by arrival): the sample's Monday in Today, Yesterday and Previous 7 days (This week until the review that day); each
  part by the day the newest mail arrived, newest first (00:30 today, 23:30 the night before yesterday, two to seven
  days the previous 7, eight earlier); an event's
  date, or none, never placing a row; read and unread mixed where they arrived; a code placed as any row; a mail from a
  clock ahead today; midnight and the week's edge in Berlin; one moment a day apart in Berlin and Los Angeles; a group
  placed by its newest mail and an update arriving moving it to the top, its count with it; the rows' event words
  unchanged. Ten mutations of the sorting and the words, all caught (two by a test trapping on a part left empty).
  After the review of 2026-12-05: a snoozed update that has come back arrives then (at the top of Today, ahead of mail
  that came since, and in a group standing for the row), but one back before its newest mail came is placed by its mail;
  the row's arrival words (today's time in 24 and 12 hours, a clock ahead, "Yesterday", the weekday to six days, the
  date at seven, Berlin and Los Angeles) and the sample's ("10:12", "08:05", "Yesterday" three times, "Sat"); Berlin's
  25-hour Sunday (25 Oct 2026): 00:30, both 02:30s and 23:30 today with their own words, 23:59 the night before
  yesterday, the whole day yesterday on Monday, in the previous 7 days a week on and earlier the day after. `TasksTests`:
  with no date, one that came back first; on a day, ahead of an older arrival. The groups' tests take a row with
  `try #require(….first)` rather than `[0]`. Five mutations (arrival as the mail alone, the sections by the mail, the
  week back to six days, the weekday to seven, the time in GMT), all caught.
- **Tasks against core, a fixture** (`TasksParityTests`, the final review of 2026-12-05): `apps/scripts/tasks-parity.ts`
runs core's own `tabRows`, `taskSection`, `takenByTasks` and `threadArrival` (`core/src/tasks.ts`, imported as it is;
nothing in core changes) on 210 seeded cases, 1,450 made-up threads (notification groups over two inboxes, codes,
conversations and invoices, every task kind with and without a date or time, snoozed threads back before or after their
newest mail, equal times, the days of Berlin's clock changes, a year's end and a leap day; real dates only, as the
server takes), and writes what core answers to `Packages/UsualMailUI/Tests/UsualMailUITests/Resources/
tasks-parity.json`, one case a line (the same seed, the same file; read by path and excluded from the target, as test
resources would change `Bundle.module` for every test, known-issues.md). The test builds the same threads and checks the
port's rows, sections, taken and arrival against it. **Run it again** after changing core's Tasks rules or the Swift
port, from the repository root: `node apps/scripts/tasks-parity.ts` (Node 22.18 or newer runs the TypeScript as it is),
then the UI tests. Three mutations of the port (the week's end, arrival as the mail alone, the time order), all caught.
- `TasksReviewTests` (the same review): the mail page's row for either mail of the check-up group, both done by its
check and back with Undo (with `MailStore.sample(keepsActions: true)`); a task shown only while live (done, snoozed and
waiting, screened, a past appointment: none; the line gone once the open mail is done); the menus' choice (none on a
screened mail or a past appointment) and the row menu following it; Home without what Tasks takes with `.conversation`
added in the test; the Tasks tab gone moving the mail stack to Updates; the tour's slide kept by identity.
`FeedSeenTests.aTallPostTakenDownHalfReadDoesntCount`: taken down with its end 2,900 points below the top, not counted;
within `takenDownReach`, counted (it fails with the end condition taken out; the long feed's fast scrolls still pass).
`ModelTests` and `TasksModelTests`: `{"task":{"due":null}}` both ways and an explicit null clearing the AI's date. Nine
mutations of these fixes, all caught; the `TaskLine` view's own wiring (passing the row's threads to its check) has no
test of its own.
- **The narrow review of 2026-12-05** (each seen failing with its fix taken out; seven mutations of the new rules, all
  caught): `TasksReviewTests` checked Archive and "Not a task" on the check-up's row from either mail and any other action
  on the mail alone (`TaskRules.together`; Archive back to the mail alone since the last check, below), Undo bringing
  the row back; the boots' first mail (no task of its own) in
  the row, offering "Not a task" for all three, and the check's hint for three; "Not a task" on the move alone leaving
  thr_20's older task in no row, with no "Not a task" offered; the index empty without Tasks (no row, no choice), and
  a mail being read staying open when the Tasks tab goes. The windows' `act` calling `together` has no test of its own.
  `FeedViewSeenTests.aFastScrollPastLongPostsMarksEachOne` now runs steps of 60, 90, 240, 330, 600 and 900 points;
  the big steps come no faster than 3,000 points a second (`scrollByHand(every:)`), as a frame's hitch in a moderate
  scroll: at 240 points every 20 ms a post is on screen for less than the 0.3 s glimpse and never counts, under any
  reach. With the old 200-point reach the 330- and 900-point runs miss posts. `MailStoreTests
  .undoLeavesOutARecordWhoseWriteFailedSince` (Kit): one undo sent, none for the failed record, no problem shown.
  `TasksParityTests`: the fixture regenerated with conversations' appointments (45 of them).
- **The last check of 2026-12-05** (seven mutations of the changed rules, all caught): `TasksReviewTests` checks Archive
  on the open mail alone, the boots' first mail archived without the walking boots' task, and "Not a task" on the row
  from either of the check-up's mails; the row menu offering what the page offers (`RowMenu.items(index:)`); a snoozed
  mail's and a done mail's own open task still dismissable, on themselves; the index built once per change of the copy
  and again for the next day, its sections moving on (`TaskRowIndex.Cache.builds`). Kit: `MailStoreTests` checks
  undo leaving out a record undone on another device, and a refused action on several threads showing the plain words
  given and asking for a refresh. The windows' and `HomeItem`'s wiring (the cache, the row menu's target) has no test of
  its own.
- **The independent check of 2026-12-05**: `TogetherRefusedTests` (a server refusing every action with its conflict, a
  thread in the trash): an action on a row's threads (`MailStore.perform(_:together:)`, the one helper the row menu, the
  windows and the Tasks row's check use) shows the plain words for "Not a task" and for the check and puts the threads
  back; one thread alone keeps the server's words. It fails with the helper's plain words taken out. Since the next
  check, `everyActionOnThreadsGoesThroughTheHelper` scans the UI's sources: every `perform(_:on:)` call goes through
  the helper but its own two and Screening's one-thread answer (a group row's swipe and the rail's two drops had been
  without it; it fails with either put back, a call split over lines included).
- **The final review of 2026-12-05**: `TasksReviewTests.everyRowMenusNotATaskTakesTheWholeRowOff` (`RowMenu.targets`:
  the older confirmation's "Not a task" from a one-thread row, as Search's and the Inbox page's are, takes the move's
  task off too; other actions keep the row's own threads; fails with the widening taken out). Kit: `MailStoreTests
  .aRefusedActionOnSeveralThreadsSaysSoPlainlyAndRefreshes` now also checks that a rate-limited answer and a 502 keep
  the words they have without the plain ones and ask for no refresh (fails four ways under the old rule).
- **The group rule of 29b37f6** (core's `tabRows`: a notification group with any open task is a Tasks row, its task
  line, section and place its carrier's, the latest arrival with an open task; out of Updates when any of its threads
  is taken): the parity fixture now holds 218 cases, the 210 seeded ones (18 of which change under the rule) and the
  Tasks agent's 8 named ones, kept in `apps/scripts/tasks-parity.ts` (`NAMED_CASES`) so regeneration keeps them, each
  expected Tasks row with its `carrier`; the named ones came out as the agent wrote them. `TasksTests
  .aGroupWithAnyOpenTaskIsATasksRowItsLatestArrivalWithOneCarryingIt` and `TasksReviewTests` (an older thread's own
  task left alone carrying the row at its own time, "Not a task" acting on the row). Planted breaks, all caught by the
  parity test: the section from `shown` rather than the carrier, the group left in Updates when only an older thread
  is taken, the rows placed by `shown`. The sample's rows are unchanged.
- After the merge of `tasks` (2026-12-05): `ModelTests.modelsEncodeBackToTheSampleJSON` failed on core's new sample
  (the task models left nulls out) and passes with `MailTask` and `TaskDue` writing them; `TasksTests` checks Updates
  beside Tasks against the sample's own tasks (since the second merge, five: Overdue, Tomorrow, This week, Later; the
  notifications taken, the conversation's request not; `TasksModelTests` pins the sample's count, 5, and 4 since a
  group's AI task is its newest thread's only; the older thread's own task is tested on a copy of the sample) and
  that the iPhone leaves the mail's time off a Tasks row (`HomeItem.showsTime`). `OnboardingTests`: the ten slides in
  the tabs' order and nine without Tasks; `OnboardingViewTests`: each clip named for its slide, and a server without
  Tasks leaving out its slide and clip together.
  `SeenTickTests`, `PhoneTests` ("Updates" named on every screen but the narrowest with a three-digit count),
  `TabSetTests`, `RowMenuTests`, `CategoryListTests` and the Kit's `OnboardingTests` say the new words.
- `TasksTests` (UI) and `TasksModelTests` (Kit), 2026-12-05, Tasks against the design: each task's section on the
  person's date (a past appointment not open, a past to-do or request overdue, a date that isn't one as none), the order
  within a section, a notification with an open task only in Tasks and a conversation's in Tasks and Home, a group's
  newest thread deciding (a moved check-up one Tasks row; a cancelled booking one Updates row; since the group rule of
  29b37f6 any open task makes a group a Tasks row, its carrier's, `aGroupWithAnyOpenTaskIsATasksRow…`), Tasks rows by
  section,
  the rows' words, the undo strip's and the menus' choices with and without Tasks, Updates without what Tasks takes only
  on a server with it, the Tasks tab's dot, and the iPhone's row with five tabs; in the Kit, the task decoding (an
  unknown kind and source kept), the counts and the server's word, "Add to Tasks" and "Not a task" as shown at once and
  as undo puts them back, the Tasks list from the copy, and a refresh reading `GET /v1/tasks` from a server with Tasks
  and going on without it from an older one (the bundled sample's).
- `LongListTests` (UI, 2026-11-27, the owner's lag on changing tabs): Home, Receipts, Notifications, Screening and
  Pinned laid out in an offscreen window as tall as an iPhone show about as fast with 3,000 threads as with 300 (under
  3 times; about 1 to 1.5 now, 8 to 10 when they were built whole, which it was seen to catch). The fastest of five
  tries each, so a busy machine doesn't decide it; it passed five full runs in a row. Home holds over 450 of the 3,000 (over 500 before the sample grew to 31 threads).
- `KeptPlaceTests` (UI, 2026-11-28, the review's kept places; since 2026-12-24 it asks Updates only for rows the page
  shows: it had asked for mail the Tasks tab takes too, which failed once the sample grew): the same five lists at 1,400 threads (1,200 until the
  sample grew to 31 threads on 2026-11-29, leaving Screening and Pinned under 40 rows), each laid out
  fresh with a kept row (on the first screen, a tenth of the way down, near the foot), come back with it at their top,
  as the scroll view itself says (`onScrollTargetVisibilityChange`, after a point's scroll). It caught rows that were
  each one of two views (Home and Notifications came back to the top for a row on the first screen) and Screening's
  count without an id (every row lost). `StacksTests.aKeptTopRowThatLeftGivesWayToTheOneInItsPlace`: a kept row that
  left gives way to the one now in its place; one that moved to the top on its own (row 150 of 300) leaves the list
  at 151, the row that was under it; 40 rows coming above it keep it, and its place is kept up to date, so it leaving
  after them is found where it was then; titles', rows' and words' ids never meet.
- `TabNewsTests` (UI, 2026-11-27): the dot on a tab with mail not seen yet: mail from before lights nothing, new
  unread mail lights its tab and not the chosen one, looking or reading puts it out, new mail in a thread counts
  again, a profile sees its own, and what is kept survives a restart and forgets what the copy no longer holds.
- `PhoneTests` (UI) also holds, since 2026-11-25, `BarFit` measuring the row as `TopBar` draws it, beside Settings'
  tabs centred on the iPhone only.
- `SyncRetryTests` (UI, 2026-11-25, the review's): `SyncNoticeDispatch` opens the dashboard, moves the window or asks
  the server, and only Try again asks it, a refusal in words; `SyncRetry` busy while asking, "Asked your server to
  sync." until the inbox changes, it goes, or 30 seconds pass, a change while asking ending it once the server
  answers (and one changed back not), and a refusal's line, the button free again.
- `SyncWarningTests` (UI, 2026-11-25): only `needs_attention` warns; the notice on every list with the inbox's
  mail and not on Settings, search or an open mail; its words for one inbox (the server's, or a line of its own when
  there are none), two and three; Gmail's "Sign in again", another single inbox's "Reconnect on the dashboard"
  (which leaves the window where it is) and several inboxes' "Open Accounts"; `Navigation.accountsSignIn` set by the
  button and dropped by another tab, stack, search or profile; the iPhone menu's line under the name and the
  capsule's words. Each inbox is looked up by its id, not its place in the sample.
- `FirstSyncProgressTests` (Kit, 2026-11-23): `Inbox.firstSync` decoded, written back and brought by `inbox.changed`;
  core's words ("1,200 of 3,400"); fetching while `connecting` or a first sync still running, not while paused or
  needing the person; several inboxes add up those that have a count (one connecting without one, just resumed or
  signed in again, doesn't hide the others'; the review of 2026-11-23, seen failing first); the first run's lines. With
  `ActivityNoteTests.fetchingSaysHowFarAFirstSyncHasGot` and `SettingsTabsTests` (UI): the corner note and the
  Accounts row.
- `SampleDecodingTests`: the fourth revision's sample (connections, rules' versions and makers, `drf_2` sent with a
  note in `thr_7` only); connections from an older store and a newer server; a rule made by `system`.
- `RuleEventTests`: `rule.changed` by version, an agent's suggestion with its name, `rule.removed`, a rule made or
  removed by an event during a refresh (the watch), a refresh removing a rule gone elsewhere, a teach answer's maker.
- `InboxCredentialsTests`, `MailStoreCredentialsTests`: the credentials' exact JSON and whole-number ports; the
  patch sent whole; `connecting` after; a changed server back in the connection; the provider's words on a
  refusal; another mailbox; a secret taken out of the words; offline; a paused inbox staying paused, then
  `connecting` when resumed; the dashboard link with a path prefix.
- `PausedInboxTests`: sending and a file from a paused inbox say so in words; another `conflict` keeps the server's
  words; an action on its thread still applies.
- `AttentionTests`: the refresh asks `attentionOnly=true`; a failed record needs a look though Handled's default
  leaves it out; a later error or note; the person's own refused change, from an event and from a refresh, though
  never in Handled's list; never a silent one.
- `SentDraftTests`: `drf_2` only in its thread; a sent draft without a note goes at once; `draft.removed`; a refresh
  dropping a sent draft whose day is over.
- `ProviderChangeTests`: a thread moved to spam (trashed, no record) leaves every list and the next refresh; new mail
  filed outside the inbox arrives done, or in its pile.
- `LocalStoreTests`, `TrashedThreadTests`, `SilentRecordTests`, `MailStoreEventTests`, `MailStoreOpeningTests`,
  `MailStoreInboxTests`, `MailStoreDraftTests`, `MailStoreSearchTests`, `APIClientTests`, `PairingTests`: as before,
  updated for the revision.
- `HomeTests`: Home follows the list's rules on the sample (New thr_14, thr_1, thr_2, thr_12; Seen thr_16; no screened
  thread, one-time code, newsletter, invoice, stacked or snoozed one); read mail is Seen; one profile shows one inbox;
  "Sender - summary", the snippet without one, markup kept as text; the times on hover; initials and stable avatar
  colours; the design's columns and a narrow window.
- `HomeItemTests`: a dimmed row and its sender's picture by their pixels; Home dark while its mail is new and without
  dark ink once all of it is seen.
- `ExplanationTests`: why there are no summaries in each AI state, with how many wait, and for an inbox not sent to
  the AI; "why it's here" for the AI, a person, the mailbox, a rule and an unsorted thread.
- `FifthRevisionModelTests`, `FifthRevisionStoreTests`: the fifth revision's sample decoded (categories, an unknown
  value kept, summaries, screened, icons and positions, the AI actor, counts, AI status and settings, brief counts);
  each list's membership and order; categorize and its undo on screen; letting in clears screened; counts and AI
  status from a refresh and from events, the higher version kept; the new routes' paths and queries.
- `AssetTests`, `FontTests`: every icon and the wallpaper are in the bundle; the fonts register.
- `LaunchOptionsTests`: the debug launch options (see "Launch options" above); since 2026-11-29 `-UsualMailRead`'s
  threads read with their messages, and nothing else changed; `-UsualMailArrive`'s threads done at launch with their
  messages kept, then a version newer and not done; since 2026-12-05 `-UsualMailRecipients`' thr_16 with two on To
  and five on Cc, and nothing else changed.
- `MessageDetailsTests` (2026-12-05): the mail page's details (`MessageDetailsWords`): a person's name and address, or
  the address alone (no name, a blank one, or the address again); the inbox's own address as "you" whatever its case, on
  To, Cc and Bcc, but on From only when the inbox sent it; which lines show (To, Cc, Bcc, List only when they say
  something; the Inbox line only for the message's own inbox); every address in its order; three shown and "and N more"
  past four, everyone once opened; the date where the person is (a day apart in Berlin and Los Angeles); the inbox's
  words; the sample's contract mail; the control's VoiceOver value and tooltip. Since the review of 2026-12-05: any of
  the person's inboxes' addresses is "you", plus and dot aliases aren't. `MailPageTests.whichMessagesHaveTheirOwnDetails`:
  every message but the header's has its own chevron, none in a mail of one message, and a newer message moves the
  header's on; the chevron's VoiceOver name for a sender and for the person's own. `MessageDetailsHostedTests`: on the
  Mac, with the words selectable, a click sent through the window (a titled, key window far off any screen; a button
  in a window that isn't key takes no first click) on "and N more" opens the rest (it fails with the click moved off
  the button).
- `UnreachableWordsTests`: an unreachable server in words for the common `URLError`s, and no system error code for
  the rest.
- `HTMLMailTests`: the web view's settings and the page's policy, unchanged.
- `SenderPicturesTests` (2026-11-19; the memory stand-ins 2026-11-21): one request for two loads at once, the still
  then in memory (`KeptStills`), and with memory keeping nothing (`ForgottenStills`, an `NSCache` after a critical
  memory-pressure event) still one request and the next load from disk; a load started while the request is out and
  unanswered joins it (the only test that sees the load in flight forgotten too early); read back from disk by a new
  instance and then in memory, a damaged file fetched again, a gone picture not asked again until its id changes, a
  server error or no connection tried again, refused bytes (wrong or missing type, SVG, undecodable, truncated, over
  4096 px) as initials, only the route's own path asked for. A test that says what is in memory gives a stand-in: a
  real `NSCache` keeps what memory pressure on the whole Mac allows, the most likely reason
  `twoLoadsAtOnceMakeOneRequest` failed three runs of four on 2026-11-20 ([known-issues.md](known-issues.md), Fixed).
- `PhoneTests` (2026-11-20, run on the Mac): the iPhone switcher's words and ticks in each stack, under search and
  Settings; the compact row's items (the Mac's, without the title capsule; on To reply, Pinned, Snoozed and Inbox the
  row of tabs shows over it since 2026-11-29, `TabSetTests`); the Mac has a pointer and a 24-point
  page margin. `MailLine`'s two-line layout on the iPhone has no test: it was only seen in the simulator.
- `GoogleClientSetupModelTests`, `GoogleClientSetupLoadingTests`, `GoogleClientGivingTests`, `GoogleClientFileTests`
  (2026-11-21, the Google client's set-up; stand-in server `Support/GoogleSetupServer.swift`): the set-up and the saved
  answer decoded as core writes them (an unknown step id, unknown fields, `client.note`); the two routes' paths, token
  and query, and the file sent byte for byte; both paths, the agent's first, or only those the server sent words for;
  host-only words for no address and a client not changeable, with nothing sent; the note; a set-up that can't be had,
  an older server, a quiet re-ask that keeps what it had; the set-up asked again before sending; a file too large or
  unreadable refused before sending; each refusal in the server's words, a 401 and an unreachable server in the
  app's; a `conflict` asking to replace, Replace it sending the same bytes with `replace=true`, Cancel dropping them, a
  `conflict` that can't be replaced (demo mode since), one when the set-up can't be asked again, and one while
  replacing; a client given elsewhere used, not overwritten; a file kept but not usable; a second file while one is
  sent, and stopping it; the whole step to the button with nothing opened and `serverInfo` updated; `recheck`;
  reading a folder, symbolic links (to a file, a folder, nothing, a named pipe), a named pipe and `/dev/null`.
  `GoogleClientSetupViewTests` (UI): the set-up's words (no dashes, the agent's line not repeating the server's note),
  only https pages on `console.cloud.google.com` open, `CopyFeedback`'s moment and a later copy keeping it, the Gmail
  step's notes held while there is nothing to sign in with, and the set-up rendered offscreen in a card offered 560
  and 420 points and in a sheet on a small window. `GoogleSetupLayoutTests` (UI): the real Gmail step laid out in the
  app's fonts in an offscreen window (never shown; the step's tasks ask a stand-in serving core's set-up,
  `GoogleSetupFixture.swift`; sizes are the windows' content under their 32-point title strip), read through
  `LayoutMarks`: at 1512 × 982 the agent's path whole with room around (the card 560 to 660 high; 598 now, about 605
  on screen); at 1100 × 620 and 820 × 592 the margin kept, the part above scrolling with a useful height and its
  content as wide as without a bar, and the file section whole and clear of the scrolling part; at all three sizes
  the agent's row with "Copy the prompt" (`LayoutMark.promptActions`) inside the scrolling part and clear of its
  24-point bottom fade (it failed at the two short sizes before the row moved first); "Do it myself"
  scrolling above a whole file section; the sheet within its window's limit with the file section in view;
  `GuideLayout`'s plans (whole, file whole, compact, sliver, scrolling file); the limits from the window;
  `FittedLayout`'s heights and the edges' fades. `GoogleClientSetupViewTests` also checks the file note's words and
  that its colour reads at more than 3.5:1 on the card (the old one under 2.5). `GoogleSignInTests` and
  `AnotherGmailTests` expect `.needsClient` for a server without a client.

## Earlier check runs

**The first run's** (moved from [apps-onboarding.md](apps-onboarding.md) on 2026-12-03):

- 2026-11-17: `apps/scripts/check.sh` exit 0 (lint, `UsualMailKit` 300 tests in 53 suites, `UsualMailUI` 52 in 11, the
  unsigned Mac build). Onboarding's own: 42 in the Kit (steps and resume, words, history, slides, progress, the gate,
  progress kept per server without the address, the key step against the sample server with the disclosure route
  stubbed, Google sign-in's 1-second asking, 15-second grace and http pages), 5 in the UI (copy, bundle, margins).
- A scratch server from `server/` (port 8797, `--dev-fake-ai`, scratch data, stopped and deleted afterwards): the real
  disclosure has the six fields and the three labels; no service is 400; the Kit's gate said Gmail for a new server;
  the words loaded before saving was allowed; a stand-in key saved, tested `working` and moved on (2026-11-17, before
  the first-sync window replaced the AI's history setting).
- 2026-11-18: the Kit's onboarding tests (33 in 3 suites) pass with the new order, resume, choices, preselection,
  the not-changeable words, and no request when unchanged. `HistoryStep` uses the Mac app session's
  `store.firstSyncWindow`, `loadFirstSyncWindow()` and `updateFirstSync(days:)`.
- 2026-11-20, with the first-sync window and the nine slides: `apps/scripts/check.sh` exit 0 (lint, `UsualMailKit` 371
  tests in 63 suites, `UsualMailUI` 214 in 32, the unsigned Mac build).
- 2026-11-21, with the Google client's set-up after the review's fixes and both layout fixes: `apps/scripts/check.sh`
  exit 0 (lint, `UsualMailKit` 495 tests in 79 suites, `UsualMailUI` 382 in 57, the unsigned Mac build and the iPhone
  simulator build, no warnings); the set-up's own: 31 in the Kit (`GoogleClientSetupModelTests`,
  `GoogleClientSetupLoadingTests`, `GoogleClientGivingTests` with one test run four times, `GoogleClientFileTests`),
  14 in the UI (`GoogleClientSetupViewTests`, and `GoogleSetupLayoutTests`, one of them run at two window sizes,
  which lays the Gmail step out in the app's fonts in an offscreen window that is never shown and reads the card, the
  scroll view, the file section, its drop area and its note from layout marks, `LayoutMarks`, that nothing in the app
  reads). (Earlier runs that day: 484 and 373, then 495 and 380.)
- 2026-11-21, with "Copy the prompt" moved first in the agent's path: `apps/scripts/check.sh` exit 0 (lint,
  `UsualMailKit` 495 tests in 79 suites, `UsualMailUI` 382 in 57, the unsigned Mac and iPhone simulator builds, no
  warnings). `GoogleSetupLayoutTests` now also checks that row (`LayoutMark.promptActions`) inside the scrolling
  part and clear of its bottom fade at 1512 × 982, 1100 × 620 and 820 × 592; on the old order it failed at the two
  short sizes.


**Checks run 2026-11-17 on this Mac, on the fifth revision:** `apps/scripts/check.sh` exited 0: lint clean,
`UsualMailKit` 252 tests in 46 suites (`FifthRevisionModelTests`, `FifthRevisionStoreTests` new; every test that used
piles, triage, `move` or `/v1/now` rewritten; the stand-in server split into `SampleServer` and
`SampleServer+Views`; `SenderTests` and the fresh-copy pairing test after the amendment: 256 in 47; with
`GoogleSignInModelTests` and `GoogleSignInFlowTests`, 266 in 49 on 2026-11-17 evening) and `UsualMailUI` 48 in 10
(`ExplanationTests`, `MotionTests`, `MailPageTests`, `TopBarTests`, `ScreeningTests` new) passed, the unsigned Mac
build succeeded with no warnings (`LocalStore.state` now asks for a `Sendable` value, which quietened the last one).
