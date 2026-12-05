# Apps: the card's lists

Split out of [apps.md](apps.md) on 2026-11-25 to keep it under 500 lines: what each list in the card shows and how, in
`UsualMailUI` (`Home/` and `Lists/`), on the Mac and, through the same views, the iPhone
([apps-phone.md](apps-phone.md)). The rail, the window, navigation, Settings and the rest of the screens are in
[apps.md](apps.md); the data they read is in [apps-kit.md](apps-kit.md).

- **Home** (`Home/`): `HomeList` takes `MailLists.home` (conversation and uncategorized mail, core's
  `HOME_CATEGORIES`, that is let in, not done,
  on no stack and not snoozed) in the chosen profile, and splits it into New (unread) and Seen (read), newest first; empty sections are left out, and an
  empty Home says "Nothing needs you." Each item (`HomeItem`): the sender's initials on one of the design's six
  colour pairs (`Avatar(name:key:avatar:)`; when the server sends a sender picture, an organisation's site icon, it fades
  in over the initials at the same 16 points, `fill` clipped to the circle or `inset` on a white disc, and the row then
  takes both picture and name from `thread.sender` (`HomeWords.shownSender`); outgoing lines and Screening keep
  initials; keyed on the address, else the display name, else the subject, never the thread id; the
  same in every run; initials by `Pieces/Initials.swift`: words split at spaces only, so "Shop.de" is S; an address
  alone uses its local part; titles, lowercase leading particles and suffixes skipped; "Last, First" swapped; emoji
  and symbols skipped; at most two characters, never grown by uppercasing; CJK one character; "?" with no letters), the subject, and under it "Sender - what it
  is about" in two lines at most, cut with an ellipsis after the second (owner's correction of 2026-11-18: the
  ellipsis at two lines, while the server's AI aims for a one-line summary): the server's `summary`, shown only as
  plain text, or the snippet while there is none, its line breaks and runs of spaces made single spaces
  (`HomeWords.oneLine`). A summary that arrives later (`thread.changed`) shows at once. When something
  shown has no summary, one quiet line under the list says why (`AIWords`, from the AI status): not set up, paused,
  the key refused, the model unknown, out of credit, unavailable, with how many mails wait. The time ("now", "6m ago", "3h ago", "Yesterday", "Sat", "3 Nov") shows
  only on hover.
- **Feed** (`Lists/FeedView.swift`, `FeedPosts.swift`; owner's request of 2026-11-18: "each mail content shown as a
  post in the feed like instagram"): every newsletter (the copy's newsletter list, in the chosen profile) as a post in
  one scrolling stream, the new ones first (below). A post: the sender's initials, name and time ago (always shown) in a header row,
  the subject (13, medium), the summary as a caption (two lines, plain text), then the newest incoming message in
  full through the mail page's `MessageBody` (HTML with the picture line, or linked text; the snippet if nothing can
  be had), no clipping. A hairline with 32 points either side between posts (`Theme.cardRule`, black at 9% since 2026-11-29: the opaque #E5E5EA all but vanished on the iPhone card's darker ground). The header and subject open the mail
  page and carry the row's right-click menu. Each post fetches its messages only as it comes near the screen
  (`LazyVStack`) through `MailStore.detail(threadID:)`; `FeedPosts`, held by `MailWindow`, fetches a thread once and
  again only when its message count or last time changes. Opening a post marks it read, and so, since 2026-11-29,
  does scrolling through it (below). Coming back from the mail page, or to the mail stack, finds the feed at the post that was at its top (its header's
  id, `scrollPosition(id:)` through `ScrollPlaces.top(_:)`; a post's height is known only once its mail is laid out).
  Each HTML post is its own web view (likely its own WebKit process; since the headers stuck on 2026-12-05 a post
  scrolled past is taken down soon after it leaves, below), not measured yet.
  **The headers stick on the Mac too** since 2026-12-05 (the owner's words: "In the desktop app, in the feeds, the
  header won't stick when we scroll. We have it on the iPhone, we don't have it on the desktop. Also put it there"): the
  iPhone's pinned section headers (`FeedView.pinned`, apps-phone.md), on the card's ground with a hairline while stuck,
  and the iPhone's 10 points above and below the header row (the Mac had 0 and 8; the hairline and the marker still put
  the next header row 32 under them). Only the Feed pins headers, on either device: Home's New and Seen, Notifications'
  days, Receipts' sections and the other lists' titles scroll with their rows on the iPhone too, and the row of tabs
  over the card stays put on both. Checked on the Mac with the tour sample (the posts' headers scrolled into view
  through accessibility, as events posted to the app never scroll a list): a header stuck over the end of its post; a
  swipe begun on it moves the header and its post, Archive behind, and springs back; the "1 new post" capsule over it,
  its shield keeping a swipe there off the post (`TrackpadHostedTests`: AppKit finds a header's hosting view over a wide
  mail, not the mail). Not checked: a real click on a stuck header (posted clicks don't reach the app either) and a real
  trackpad. With the headers stuck a post isn't kept built for long once it leaves: about 50 to 75 points after its end
  leaves the top it is taken down, so one jumped past by code reads `ahead` to `FeedSeen`, never `past`, and a fast step
  of the person's own scroll could take it down before a frame past the top came: the review of 2026-12-05 found ten
  long posts at 60-point steps 6 of 8 marked (8 of 8 before the headers stuck), at 90-point steps 4 of 8 (6 of 8
  before). Since then a post taken down while the person's scroll moves the feed, its last frame reaching above the top,
  counts as having left by the top (`FeedSeen.place`, the glimpse rule kept): all eight at both steps
  (`FeedViewSeenTests`, `FeedSeenTests`). What counts as on screen leaves out the stuck header's height
  (`FeedSeen.header(height:)`), so a post's last lines under its own header aren't seen. The header standing at the top
  is a layout mark (`.stuckHeader`) a hosted test reads.
- **The Feed's new and seen posts** (`Lists/FeedSeen.swift`, `FeedMarker.swift`; the Kit's `Seen/`; the owner's words of
  2026-11-29, [decisions.md](decisions.md)). Seen is the read state, as everywhere else, so a post seen is read on the
  server and in Gmail.
  - **Order:** the unread posts, newest first; then the marker; then the read posts, newest first (`ReadSplit`).
  - **The marker** (`FeedMarker`): the seen tick's ticked ring (20 pt, the time's grey), "You're all caught up" in the
    sections' look, and under it "Posts you've already seen" (10 pt), centred, then a hairline as a post ends. At the
    very top when nothing is new; not shown when nothing has been seen; an empty feed keeps "Nothing to read." Posts
    aren't dimmed.
  - **Only the person's scrolling marks posts seen** (`FeedSeenWatch`; the rules after the review of 2026-11-29):
    - Nothing counts until the person has scrolled the feed in this showing (`ScrollPhase` interacting or
      decelerating, `FeedView.isPersonsScroll`; a Mac's wheel reports interacting too, a scroll the app makes reports
      nothing). A feed that fits on the screen marks nothing by being looked at; opening a post still does.
    - **Scrolled past:** a post the person's scroll moves off the top (under the stuck header, since 2026-12-05) after
      at least 0.3 s on screen, or taken down during that scroll with its last frame reaching above the top and its end
      at the top or within a screen below it, at least 200 points (`FeedSeen.takenDownReach(visible:)`: a frame's hitch
      in a moderate scroll makes a 600-point step, and 200 alone missed posts at 330 to 900, the narrow review of
      2026-12-05; a post jumped past half read, its end 1,600 or more below, doesn't count, the final review). Posts
      moved off the top by layout (posts above leaving or growing, a page measured again, another profile, the feed
      going back to its kept place) never count.
    - **Read in place:** a post whose mail's end has been on screen for 1 s without a break, once the person has
      scrolled; one read in place before the first scroll counts when it starts.
    - Only while the person looks (`FeedView.looking`): the app in front (on the Mac, the window the key one), no
      mail open over the feed. The visible part is the scroll view's, between the bars over it.
    - **A post's mail must be ready** (`FeedPostReadiness`): the thread's current version is shown
      (`FeedPosts.isCurrent`; until a new message's fetch lands the post shows the one before), and an HTML message
      is measured for that message (`HTMLMailView.laidOut` carries the message id, set only by its own page's
      measure). A spinner, a 120-point placeholder, the message before, or a failed fetch never counts.
    - Each post counts once a showing.
  - **What may be marked read** (`FeedSeen.markable`, `FeedShowing.stillNew`): only a post that was new, above the
    marker, when the feed was shown, and whose unread stamp hasn't moved since (`MailStore.unreadStamp(of:)`). The store
    moves a stamp at each reload of its lists, whether the feed is on screen or not: when a listed thread's unread flag
    differs from the one it saw at the last reload; when a thread comes back into the lists after being in none (done,
    trashed, its sender blocked, and back), whatever happened meanwhile; and when an unread thread last seen unread
    comes two or more versions newer (a read and an unread it couldn't see). So a post read or marked unread since by
    the person here (in search, on the mail page, from its menu or a swipe), or on another device once that change has
    reached the store, is left alone by scrolling until the feed is shown afresh. While the copy may be behind the
    server (`MailStore.mayBeBehind`: the start, back from the background or a long time away, the Mac waking, the event
    stream dropping or connecting, until a refresh started after that has loaded its lists with the stream up;
    apps-kit.md), what counts is held, then checked again and sent once it is level (`FeedSeen.hold`, `FeedView`
    following the flag). What was held is dropped if the feed is shown afresh meanwhile (that showing's posts are
    scrolled past again), the safe side. It errs toward leaving posts alone; a change elsewhere at the very moment of the scroll can still
    cross with the mark (known-issues.md). Marking is
    silent, as opening a mail (`MailStore.markRead(opening:)`): no undo strip, no
    teach question, those counting within 0.4 s in one action, and at once when the person stops looking; each is
    checked again as the action goes, so a post changed within that moment isn't sent.
  - **Nothing moves while the feed is on screen** (`FeedShowing`): the split is taken when the feed is shown and held
    until it is shown afresh (`FeedSeen.newShowing`), which pauses marking until the next scroll and takes the feed to
    its top (the stack's own id, `FeedView.topID`), forgetting its kept place: at once while it is on screen; when it
    isn't (a mail or search open over it), as it comes back (`FeedSeen.appliedTop` behind `toTop`: the kept place isn't
    restored then). So no post that came is left above the screen. A showing taken because the one held emptied
    starts the same way, nothing counting until a scroll. Shown afresh by:
    - the tab chosen, or another profile;
    - a pull to refresh, once the refresh is done (the iPhone's, or the Mac's with two fingers on the trackpad);
    - the "new posts" capsule pressed;
    - the app back after five minutes or more away (`FeedSeen.resplitAfter`; `Comeback`): on the iPhone, in the
      background that long; on the Mac, the app or the window not in front that long, or the Mac asleep that long
      (`SleepAndWake`: its window may stay the key one through a sleep). On the iPhone each return from the background
      connects the event stream again (`MailStore.reconnect()`); on the Mac only a return after five minutes or more,
      and every wake however short. Either way a refresh starts at once and is waited for at most 30 seconds
      (`MailStore.refresh(within:)`); the feed is shown afresh once it has loaded its lists. Not if it didn't end in
      time, nor if the person has scrolled the feed since coming back: then the capsule says what came. Shorter trips leave the feed as
      it was; becoming inactive only (Control Center, the notification shade, Face ID) isn't going away and asks
      nothing.
    - Coming back from a mail, or to the mail stack from another stack, is the same showing, so the kept place stands.
    - A post read stays above the marker, one marked unread stays under it, one with a new message keeps its place; a
      post archived, blocked or filed elsewhere leaves at once.
  - **Posts that come while the feed is on screen** wait, so nothing on screen is pushed down, and a capsule at the
    top of the card says how many unread ones came (`NewPostsCapsule`, `FeedSplit.waiting`): "1 new post", "3 new
    posts", in the pull's capsule look (12 pt on glass), a button VoiceOver reads; pressing it shows the feed afresh
    from its top. Read threads that join meanwhile (moved to the feed, back from a snooze or the archive) aren't
    counted and show nothing; they join at the next showing. A showing that holds no post, or none still listed,
    gives way to the list as it is.
  - **Which scrolls count:** a finger, a trackpad, a Mac's mouse wheel and Page Down report `interacting` (tested);
    the space bar, the arrow keys and VoiceOver's scrolling weren't checked (known-issues.md).
  - **Unchanged:** opening a post, the swipes, the menu (Mark as unread puts a post back among the new at the next
    showing).
  - The sample has three read newsletters since 2026-11-29 (thr_29 to thr_31), so thr_8 and thr_4 stand above the
    marker and the three under it; `-UsualMailRead thr_8,thr_4` opens it with nothing new, and `-UsualMailArrive thr_8`
    brings thr_8 three seconds after launch, for the capsule (apps.md, launch options).
- **Updates** (named Notifications until 2026-12-05, the owner's words: "change the notifications tab to 'Updates'"; the
  raw `Tab.notifications`, the launch option `notifications`, the swipe setting's stored key and the category
  `notification` stay; the Gmail label becomes `Usual Mail/Updates` on the server (the owner's "rename label and give
  task a new label", the `tasks` branch's), and so the kind words became "Update" too, in a commit of their own: Move
  to's, the Inbox page's, search's results and why it's here's, and search's chip "Updates";
  `Lists/NotificationsView.swift`, `NotificationSections.swift`, `EventWords.swift`, owner's "Yes, build both" of
  2026-11-19): `notification` threads, and since 2026-12-01 `otp` ones (one-time codes and sign-in links, which no tab
  listed before; the owner's "show the notification tab": `Tab.notifications.categories`). **Sorted by arrival, as an
  inbox is** (the owner's decision of 2026-12-05; mail with no date of its own fell under Earlier and new mail was
  missed): sections Today, Yesterday, Previous 7 days (two to seven days ago, a rolling week; "This week" until the
  review of 2026-12-05, as it wasn't the calendar's week) and Earlier by the day each row arrived where the person is,
  latest first; a mail from a clock ahead is today. A row arrives when its newest mail does, or when it comes back from
  a snooze if that is later (`MailThread.arrival`, as Home sorts; the review of 2026-12-05: a snoozed update came back
  at its old arrival time, far down). The category lists, and so the Feed and Receipts, still sort by the newest mail
  alone. Every row says when it arrived at its title's right, always shown on the Mac and the iPhone (the same review):
  its time today ("14:30", "2:30 pm"), "Yesterday", the weekday two to six days ago ("Tue"), else the day and month
  ("19 Nov"), a week ago included, whose weekday would be today's (`NotificationSections.arrivalWords`, where the
  person is). On the iPhone that is new for an event's row, which showed no time since the owner's "remove the
  duplicate date" of 2026-11-25; its title says when the event matters, these words when the mail came. Tasks' rows
  don't take them: beside a due date ("Pay · tomorrow") a time reads as the time it's due; for the same reason the
  iPhone leaves the mail's own time off a Tasks row, as off an event's (`HomeItem.showsTime`; seen in the tour's clip
  of 2026-12-05 as "Review the renewal terms · Fri … 16 Nov"), and the Mac shows it only under the pointer. Until 2026-12-05 the sections
  came from the event's date: Today (by time), Coming up (soonest date) and Earlier (no date or a past one). Headings
  like Home's "New", an empty section not shown, re-sorted each minute (`TimelineView`), so at midnight. An unread row
  is in ink and a seen one grey with its picture at half, so the new ones stand out where they arrived. A row with an
  event status reads "{status} · {when}" ("Out for delivery · today, 3:15–6:15 pm"; "tomorrow", "yesterday", a weekday
  within six days, else "Thu 19 Nov"; times per the person's 12- or 24-hour setting, a window with an en dash) over
  "Sender - about"; a status without a date of its own takes the mail's day in the same words ("Out for delivery ·
  yesterday"), so it never reads as current; without a status, Home's row. The event's date is the mail's own reading,
  never converted. The mail page's box shows the event line over `about`. Home doesn't list them. **Code mail** has no
  event and is placed by its arrival as every row is; its row is Home's (the subject over "Sender - opening words": a
  code is never summarized), and the AI's note under the list doesn't count it as waiting for a summary
  (`AIWords.note`). The tab's dot, the row menu (Move to offers no one-time code; choosing Update moves it from `otp` to
  `notification`, still on the tab), the swipes, Mark as read and Undo treat it as any row; search's "Codes" chip is
  unchanged.
  One row per `event.group` (`Lists/NotificationRows.swift`): the group's newest thread, its section and place by that
  thread's arrival (an update arriving moves the row to the top), unread if any is; a 10 pt "N updates" button at the subtitle's right end expands the older threads inline, 22 pt in,
  remembered per group for the session; opening the row marks every unread thread in the group read as one silent
  action (`MailStore.markRead(opening:)`), an older row only itself; the row's menu acts on the whole group with one
  undo. `MailStore.now` is the clock these use (fixed in sample mode).
  **Seen tick** (`Lists/SeenTick.swift`, owner's words of 2026-11-20; seen is the read state, the coordinator's
  decision): a 24-pt button at each row's right end, an empty ring (`circle`) until seen, then a ticked ring
  (`checkmark-circle-02`), in the time colour; always shown on unseen rows, on hover for seen ones; tooltip "Mark as
  seen" / "Mark as unseen" to its left (`Tooltip` edge `.leading`, so the card's edge doesn't cut it). A click marks
  the row's unread threads read (`markRead(opening:)`) or all of them unread (`markUnread(_:)`), silently, with no
  undo; a group is seen only when all its threads are read. A seen row is dimmed: title and subtitle in `Theme.time`,
  avatar at 50%, the count in `Theme.quietTime`, fading with `Motion.reveal`; it keeps its place (the sections ignore
  read state). The menu's Mark as read/unread agrees. The tick only on Notifications (`HomeItem`'s opt-in `seen:`);
  Receipts dims its read rows the same way, without it (`dimsWhenRead`).
- **Tasks** (`Lists/TasksView.swift`, `TaskRules.swift`, `TaskCheck.swift`; the owner's request of 2026-12-05, "tasks
  need a check button"; the design in the private `usual-mail-tasks.md`, its "What the apps need"): only on a server
  with Tasks (`MailStore.hasTasks`: `ServerInfo.tasks`, or counts that count tasks, which the copy keeps, so it shows
  offline too); an older server has Updates alone, by arrival as everywhere. The tab is after Home (Home, Tasks,
  Updates, Feed, Receipts, the coordinator's suggestion; Updates moved before the Feed for every server). Its threads
  are the copy's Tasks list (`MailLists.tasks`: a task, let in, not done, not waiting, stacked ones kept; a refresh also
  reads `GET /v1/tasks`) with the notifications list, as core's `tabRows` (`TabRows`, ported): one row per notification
  group. Since the group rule of 29b37f6 a group is a Tasks row when any of its threads has an open task (a snoozed
  older thread that came back hid the newest's task before), its task words, due date, section and place its carrier's
  (`TaskRow.carrier`: the latest arrival with an open task), while its lead mail, the one it opens and shows, stays its
  latest arrival (`shown`); it leaves Updates when any of its threads is taken (a notification with an open task;
  `TaskRules.takeFrom`), and is an Updates row otherwise. The server gives a group's AI task to its newest thread only
  (`5b865a4`), so a move or a cancellation that joined an appointment's group replaces or ends its task there. A
  conversation with a task is a Tasks row and stays in Home with a small task mark (`Icon.tasks` beside the title, only
  while the mail is in a Tasks row, `TaskRowIndex`, as every task control is: its task or its group's open on the
  person's date, the mail in a live list, so not on a done mail search found nor on Snoozed's rows while they wait, and
  on a server with Tasks; not on the Tasks row itself). Home's list goes through `TaskRules.leavingTaken`, so adding
  `.conversation` to `takeFrom` (and to core's `TASKS_TAKE_FROM`) would take such mail out of Home, as documented (the
  final review of 2026-12-05). Sections Overdue (a to-do or request past its date), Today, Tomorrow, This week (two to
  six days on), Later and No date, against the person's date, re-sorted each minute (`TimelineView`), so an appointment
  whose day has passed goes back to Updates at midnight; within a section by date, then time with all day first, then
  latest arrival (a snoozed task that came back counts from then, as in Home and Updates, since the review of
  2026-12-05; core's `compareTasks` and `tabRows` the same, by `threadArrival`); Overdue oldest first. A row is Home's
  row with `TaskWords` (what to do, else the summary, else the subject, " · " when in the Updates rows' words: "Give
  consent · tomorrow, 09:30", "Check-up · Thu, 09:40–10:10"; under it Home's line, or "Sender - subject" when the
  summary is the title) and `TaskCheck` at its right end, a ring that shows its tick under the pointer: done on every
  thread of the row, with the undo strip ("Archived."). A group's row opens its newest and marks the group read. Swipes
  as Settings says (`SwipeList.tasks`: left snooze, right archive). Empty: "Nothing to do." The mail page shows an open
  task above the summary in a white box (`TaskLine`): the mark, the words and the check, which goes back to the list
  with the undo strip as the bar's buttons do (`actOnOpenMail`). Only while the mail is in a Tasks row (`TaskRowIndex`),
  with the row's words (its group's latest arrival). The index of which mails are in a Tasks row is built once per
  change of the copy (`MailStore.listsRevision`), of the server's word on Tasks and of the person's day (checked each
  minute), kept by the window (`TaskRowIndex.Cache`, `TaskRowIndexing`) and shared by every task control: a row's mark,
  the mail page's line and check, both menus and the window's actions (the last check of 2026-12-05: about 19 ms a build
  in Debug with 5,026 threads, when it was built on every redraw). The check acts on every thread of the row, as the
  Tasks row's check does, so the moved check-up's first confirmation doesn't stay behind as a Later row at the old time,
  and tells VoiceOver how many it archives ("Archives these 3 mails"); refused with the server's conflict because one of
  them was removed or trashed elsewhere, it says "Couldn't archive: one of these mails changed. Try again." rather than
  the server's words, which name an internal id, and the copy is fetched again; any other error keeps its own words. The
  same goes for every action on several threads at once, from a row's menu, a notification group row's swipe, mail
  dropped on the rail, the mail page or the Tasks row (`MailStore.perform(_:together:)`, one helper, which a test holds
  every caller to; the independent checks of 2026-12-05: the row menu's, then the swipe's and the drops', showed the
  server's words). "Not a task" on a mail in a Tasks row also acts on the row: from the page's More menu
  (`TaskRules.together`, in the windows' `act`) and from every row's menu, Home's, the Inbox page's, the Feed's and
  Search's alike, which now does what is chosen itself on the threads `RowMenu.targets` names (the final review of
  2026-12-05: Search's, the Inbox page's and the Feed's menus had taken the task off the one mail, leaving the row). The
  bar's Archive acts on the open mail alone, everywhere (for a few hours it took the whole row, until the last check:
  archiving the boots' first mail found by search also archived the walking boots' task, contrary to the contract); a
  group's older mail surfacing its stale task was fixed on the server, where only the group's newest thread carries the
  AI's task (`5b865a4`, merged in `9ee679d`). A mail of the row's group without a task of its own (the boots' first
  mail) shows the line and offers "Not a task". "Add to Tasks" (`.task()`, no details) and "Not a task" (`.notTask`) are
  in the row's menu and the mail's More on the Mac and the iPhone, through `act` as every action (undo strip "Added to
  Tasks." and "Not a task."; shown at once and put back by undo, the task being part of `ThreadPlacement`): on a row and
  on the mail page alike as `TaskRules.menuChoice` says: "Not a task" for a mail in a Tasks row; else as
  `TaskRules.choice` says, "Add to Tasks" without a task, "Not a task" while the mail's own task is open, on itself
  alone (a snoozed mail, or a done one search found, so a wrong task can always be dismissed), neither on a screened
  mail (the server never serves a task there) nor for a past appointment. The Tasks tab's dot on the iPhone counts its
  rows' threads; Updates' leaves out what Tasks takes. When the server's Tasks goes (a downgrade, pairing again with an
  older server) while the Tasks tab is chosen, the mail stack moves to Updates (`Navigation.tasksGone`), a mail being
  read staying open over it (its page is built again, as it sits in each tab's own stack in `Pages`: its scroll, details
  and animation start afresh; left so, as avoiding it would mean restructuring `Pages`); the index is empty without
  Tasks, so no mark, line or working check stays. Not built: a count on the tab, a teach prompt after "Not a task",
  editing a task's words or date. Built against the design while the `tasks` branch was being built; merged into
  `swipe-back` on 2026-12-05 with core's sample, and again with its review's fixes (`24be613`), whose open tasks show in
  the sample mode, four rows: Overdue, Riverside Energy's meter reading (thr_22, due Saturday); Tomorrow, the walking
  boots to pick up from the locker (thr_21's group); This week, Harbor & Pine's renewal (thr_1, a conversation's
  request, which stays in Home); Later, the check-up group's appointment next Monday. No bill is a task any more, and
  since the server gives a notification group's AI task to its newest thread only (`5b865a4`), the check-up's first
  confirmation (thr_20) has no task of its own: four open tasks, one a row, though it still shows in the move's row. Not
  yet run against a real server with Tasks.
- **To reply, Pinned and Snoozed** (`Lists/RailList.swift`, `RailListView.swift`, `SnoozeWords.swift`, owner's request of
  2026-11-20: "when I set something manually to snooze, reply or pin, it should appear in those lists"): the copy's
  `replyLater` and `setAside` stacks (newest first) and `waiting` (soonest come-back first);
  Home's row, money rows for receipts and invoices, event rows for notifications; Snoozed rows always show "until …"
  ("until 18:00", "until tomorrow 09:00", "until Mon 09:00", "until 3 Dec, 09:00"); empty: "Nothing to reply to." /
  "Nothing pinned." / "Nothing snoozed.". The mail page's reply-later, pin and snooze buttons turn into "Remove from
  To reply", "Unpin" and "Unsnooze" (lit) for a mail already there. Each is its own stack at the normal width, every
  inbox listed (Navigation). The row menu adds "Unsnooze".
- **Receipts** (`Lists/CategoryList.swift`, `CategoryListView.swift`, owner's request of 2026-11-18). Receipts lists invoices and
  receipts as one list, each row a money row (`Lists/PaymentWords.swift`, owner's words of 2026-11-19): the title
  "To be paid: €49.00 to Paperloop", "Paid: … to …", "Will be charged: … by …" (a bill collected automatically, the
  owner's third title of 2026-11-19) or "Refunded: … by …", the verb from `payment.state` (paid, scheduled, due), else
  the category (invoice: to be paid; receipt: paid); a date only as "on 2 Dec" (scheduled) or "due 30 Nov" (due),
  never when paid; the avatar is the sender's (its picture too) only when the title's party is the sender's own
  organisation (`Lists/PartyMatch.swift`: words of the party, case, accents and legal endings aside, the start of the
  sender's display name or its domain's name label, or the other way round, word for word; when unsure, no), else
  the party's initials on its own colour, so a marketplace's refund naming the merchant shows the merchant's initials; the amount from `payment.amount`'s minor units with ISO 4217 digits (a table, as the server's;
  Foundation is wrong for IQD, HUF and others) in the person's locale; a zero amount counts as none (a model's 0;
  the server drops it too, the app keeps it as a second guard); missing facts degrade ("Paid to …", the
  subject prefixed "To be paid · " or "Paid · "); the subtitle is `what` plus " · due 30 Nov", else the snippet; no
  kind word, the time on hover. The mail page's summary box shows the same two lines for these threads. Receipts
  lists them from the copy's category lists (the contract's: let in, not done, never trashed, stacked and
  snoozed ones included), each thread once, in the chosen profile, with Home's row (`HomeItem`) opening
  the same mail page; since 2026-11-29 (the owner's words, [decisions.md](decisions.md)) the unread under Home's "New"
  and the read under "Seen", each newest first, an empty section left out (`CategoryList.split`, `TitledRows`); a read
  row dimmed as a seen Notifications row is (title and subtitle in `Theme.time`, avatar at 50%, `Motion.reveal`), with
  no seen tick; a swipe, the menu's Mark as read or unread, or reading the mail moves the row to the other section at
  once, as Home's swipe does; each row says "Invoice" or "Receipt" in the time's place until hovered. Empty: "No receipts
  or invoices." The design's frame shows only the tab chosen over Home's card, so Home's layout stands. No unread
  badge: the counts have no per-category unread number.
- **The Inbox page** (`Lists/InboxView.swift`, `AllMailList.swift`, `Shell/Navigation.swift`, owner's words of
  2026-11-19: "a mirror of what they see in their gmail account"): the rail's inbox button widens the card by up to
  200 pt (700 → 900 at 1512 and 1320 wide, sides 300 → 200; at 1100 the sides go 190 → 90; at 820 nothing grows) and
  is its own stack with a title capsule (Navigation). The list: every thread of every inbox that isn't
  trashed or done, any kind, screened included, newest first; one compact row (avatar, sender and message count, a
  quiet label word for filed kinds, subject — snippet, a paperclip, the date: the time today, "18 Nov" this year,
  "18/11/2025" before), unread in a bolder weight; no summaries, sections or grouping; the row's menu; lazy rows, the
  list re-filtered only when the copy changes; the scroll place kept while a mail is read. Archived mail isn't listed
  (owner's decision below). The rail now keeps 12 pt from the window's edge between about 920 and 1320 wide.
- **Snoozed out of sight** (coordinator's decision of 2026-11-20): Feed, Receipts, Notifications (a group shows its
  next unsnoozed thread; a fully snoozed group disappears) and the Inbox page leave out waiting threads at
  `store.now`; only Snoozed lists them (and To reply or Pinned when also stacked). Unsnoozing brings a mail back at
  once. The server's category lists are to follow in the contract; the app's filter stays as a second guard.
- **The row's right-click menu** (`Home/RowMenu.swift`, owner's request of 2026-11-18), on Home and Receipts rows
  and Feed's post headers: Open; Mark as read or unread; Archive; Reply later or Remove from To reply, Pin or Unpin, Snooze ▸ and Unsnooze
  (the reading bar's choices); Move to ▸ Conversation, Newsletter, Receipt, Invoice, Notification with the current one
  ticked; Block sender (when the thread has a sender) and Move to Trash, destructive. Each is `store.perform`, so the
  undo strip says what happened ("Marked as read.", "Taken off its list.", "Moved to notifications." were added)
  and a category change brings the teach question. Right-clicking only shows the menu. Left out: "Always file this
  sender under" (the store has no rule creation; the teach question covers it).
