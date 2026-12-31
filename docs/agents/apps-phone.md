# Apps: the iPhone app (`apps/AppPhone`, `UsualMailUI/Phone`)

Started 2026-11-20 at the owner's request, from their concept picture (one iPhone frame, 414 points wide, of Home).
**Run once in the simulator** that day, at the owner's "Yes, run it" (an iPhone 18 Pro, iOS 27.1, on core's sample
with no server, then paired with the owner's own server): what was seen is under "Seen in the simulator". Never on
a device. The Mac
app's screens are in [apps.md](apps.md); the data layer both use is in [apps-kit.md](apps-kit.md).

## The owner's concept (2026-11-20)

"The content would be full width. The tabs and controls will come to down from top of the content container, and also
on top on left you would have the search. In middle, we would have a drop down selector, which would include all the
inboxes and also all the other pages like reply, pin, snooze, and the main inbox. And on the right would have the
setting page. Everything else would be kinda the same." The picture shows Home: search, the switcher (a person icon,
an inbox's address, a chevron) and settings as 32-point glass over the wallpaper (44 since 2026-11-25); the card as wide
as the screen, rounded at the top, running to the foot; at its foot Home (named), Feed, Receipts, Notifications (Updates
since 2026-12-05) and the
screening capsule with its count. Text and controls are the Mac's sizes (12-point text, 32-point controls; the controls
44 points since 2026-11-25, below). The text follows the iPhone's text size setting since 0.4.0
([apps-text-size.md](apps-text-size.md)).

## How it is built

- **One project, two app targets, the same packages** (the owner's "Yes, start" of 2026-11-20 to that recommendation;
  [decisions.md](decisions.md)). `UsualMail` is the Mac app (`App/`), `UsualMailPhone` the iPhone app (`AppPhone/`,
  its settings in `Config/Phone.xcconfig` over the project's `Shared.xcconfig`; iPhone only, upright, iOS 26; the same
  bundle id, display name and `Config/Info.plist`). Each has a shared scheme of its name.
- **`UsualMailUI` builds for both.** What only one platform can compile is fenced by file: the Mac's window, rail,
  rail labels and pointer reading (`MailWindow`, `Rail`, `RailLabel`, `RailPointer`, and `AddGmailButton`) are
  `#if os(macOS)`; the iPhone's shell (`Phone/PhoneWindow.swift`, `PhoneTopBar.swift`) is `#if os(iOS)`. The rest of
  the Mac's shell compiles on the iPhone unused. Small differences are one `#if` each: the wallpaper's brightness from
  a `UIImage`, `Links.open`, `linkStyle()`, `pointer()`, `Pointer.exists`, `mailDraggable` (nothing on the iPhone),
  the launch options' window size.
- **Shared between the two windows:** `Navigation` (the six stacks and what each keeps), `Pages` (the card's content
  for a place; taken out of `MailWindow`), `WindowBar` (the two `TopBar`s, one hidden; taken out of `MailWindow`),
  `MailStage` (waiting, first run, mail), `MailLayout` and `RailCount` (their own files now), and every page.

## What is implemented

- **`PhoneWindow`** (`RootView` shows it once paired): the wallpaper under everything; `PhoneTopBar`, then `PhoneCard`
  holding `Pages`; `UndoStrip` and `WindowBar` in a bottom safe-area inset, so lists end above the row and are meant
  to scroll under it. The card's ground runs under that row and the home indicator. The first run and the wait before
  the server's first answer are the Mac's (`MailStage`). Going to the background marks the copy as maybe behind
  (`MailStore.markBehind()`), since iOS stops the connection there and events aren't replayed: the Feed holds its marks
  until it is level. Coming back connects the event stream again at once (`MailStore.reconnect()`: a connection that
  died meanwhile may not have said so; since the review of 0.1.9) and starts a refresh (`MailStore.refresh(within:)`,
  waited for at most 30 seconds); becoming inactive only (Control Center, the notification shade, Face ID) keeps the
  connection and asks nothing. After five minutes or more in the background, the Feed is shown afresh once that refresh
  has loaded its lists, from its top, unless it didn't end within the 30 seconds or the person has scrolled it since
  coming back; after less, what came waits behind the Feed's "new posts" capsule (apps-lists.md). All of it is
  `Shell/Comeback.swift`, shared with the Mac so its test run checks it (until 2026-11-29 it sat in `PhoneWindow`, which
  the Mac's tests never compile).
- **`PhoneTopBar`**: the switcher at the left, search at the right (opens over the stack, its field given the focus, lit
  while its page shows), Write beside it over the lists (since 2026-12-24, [apps-compose.md](apps-compose.md)), nothing
  between (the owner's words of 2026-11-25: "remove the setting button and then move it into the center drop down menu
  ... move the search control to the right side and then the drop down menu to the left side. So center will be empty";
  until then search sat at the left, the switcher in the middle and a settings button at the right). The switcher's
  capsule names what shows (`PhoneSwitch.label`: an inbox by its address, "All inboxes", or the page, Settings too) and
  opens the system's menu: every inbox and All inboxes (the one showing in the mail stack chosen), then To reply, Pinned
  and Snoozed with the server's counts as badges and Inbox (the one showing chosen), then Settings (chosen while it
  shows). "Add Gmail" left the menu the same day: adding a Gmail account is Settings' Accounts tab's "Add a Gmail
  account…", under the inboxes ("Add a mailbox…" since 2026-12-03 where the server takes IMAP too, its sheet at half the
  screen first). The rows are plain buttons, so the menu keeps no column for ticks; the chosen row's icon is a check
  mark instead (owner's words of 2026-11-24), and every icon is drawn into the same 18-point box (`Icon.menuImage`; the
  design package's inbox icons, as the rocket, showed larger than the app's own). The menu's words are cut to one line
  in the middle before they reach it, 16 characters at most (`PhoneSwitch.menuTitle`, "someon…y.example"; owner's words
  of 2026-11-24, "dont let the items wrap, do ellipsis"; the full name stays the row's accessibility label). Tried and
  dropped the same day: the app's own popover in Geist 12 with the chosen row in bold (the owner: "its not native
  anymore"), and in the system's menu a bold title and a line limit, which it ignores, as it does any font: the system's
  menu stays, in its own type. A row shows the inbox's name only, not its address (the owner's word of 2026-11-25, "Hide
  them", once the address had begun to show under it); a row's texts and picture are the button's own label, since from
  a `Label` the menu took the first text only and the line under a name never showed. An inbox that stopped syncing
  (`Shell/SyncWarning.swift`, in [apps.md](apps.md)) has the red triangle for its icon, drawn as it is
  (`Icon.warningMenuImage`), and "Stopped syncing" under its name. On the chosen inbox the check mark takes the
  triangle's place, as it takes any icon's; its "Stopped syncing" line stays, and so does the capsule's triangle: while
  any inbox has stopped, the capsule shows it before its chevron and says so to VoiceOver (`PhoneSwitch.warning`), so
  the menu tells without being opened. The notice over the lists is the Mac's. Seen on the sample in the simulator,
  2026-11-25. Its ink follows the wallpaper under it (`RailTone`). The top row sits 16 above the card (the concept's 24,
  "a bit less" at the owner's word of 2026-11-24; `PhoneLayout.gap`). Its glass is 44 points high with 20-point icons
  and the switcher's 14-point words, larger than the Mac's 32 for a finger (`ControlSize`; owner's words of 2026-11-25,
  "make the header liquid glass controls size bigger"), so nothing takes touches beyond it.
- **The row at the card's foot** is the Mac's `TopBar` with `compact`: the tabs and the screening capsule; with a mail
  open the back button as an arrow alone and the mail's buttons; Settings' tabs as icons, the chosen one named;
  search's capsule back. On To reply, Pinned, Snoozed and Inbox it is the tabs' second set (below), so no title
  capsule there (the switcher names them too). Its
  capsules are 44 points high with 20-point icons and 14-point words, 8 apart, 16 from the screen's edges like the
  top row (`ControlSize`, `PhoneLayout.barMargin`; owner's words of 2026-11-25, "make the bottom glass tabs and
  controls bigger"). The chosen tab is named only when the row fits it (`BarFit`, measured in Geist at that size
  against the row's width): on a 402-point screen "Notifications" fit beside a count of up to two digits; "Updates",
  its name since 2026-12-05, fits every screen but a 375-point one with a three-digit count (Not done, "Narrow
  screens"); where it doesn't, the chosen tab is its lit
  icon alone. On Settings the five tabs sit in the middle of the row, not at its right as on the Mac (`TopBar.centres`;
  owner's words of 2026-11-24, "only in iphone"); for a while on 2026-11-25 a back button sat at the row's left with
  the tabs at its right, at the owner's word, then went at their next ("bring back the settings tabs to center and
  remove the back button"); Settings is left from the switcher's menu. Its chosen tab is lit and named when it fits
  (on a 402-point screen even "Appearance" does). Snooze and more are the system's menus (`PhoneBarMenu`; the
  owner's words of 2026-11-25, "this menu does not look native", of the popovers they had been): snooze's times; why
  the mail is here as the menu's title (for a mail that skipped Screening, its line under the category's,
  `WhyWords.title`, over a section of its own with Let in and Block sender in red when it has a sender), Move to feed,
  "Move to paper trail" a submenu (as an invoice, as a receipt), Forward and Label greyed, and Remove in red, apart. The
  Mac keeps its popovers. Seen in the simulator; a long reason as the title wraps whole (four lines for an agent's). Its
  times are worked out every minute and on coming back to the front (`TimelineView`), as are the swipe's when its dialog
  opens, so a phone locked over 18:00 offers no "Later today, 18:00" (the review of 2026-11-25).
- **Settings on the iPhone:** an inbox's state sits under its address, not at the row's right, so a first sync's
  words never squeeze its name. "Sign in with Google again" keeps waiting when its row scrolls off and back: a
  `Form` puts away rows out of sight, cancelling the wait, and the step asks about the same sign-in again when its
  row comes back (`GoogleSignInFlow.resume`; the review of 2026-11-25).
- **Home's swipes** (owner's words of 2026-11-25; on the Mac too since 2026-12-01, with two fingers on the trackpad,
  apps-mac-trackpad.md): a row swiped left marks it seen (read: it moves from New to Seen),
  or a seen one unseen; swiped right, it snoozes, asking when with the menu's times. Each way is a setting in
  Settings' Appearance tab, "Swiping on Home" (`SwipeList`, `SwipeAction`, `SwipeSettings`: seen or unseen, snooze,
  reply later, pin, archive, unsubscribe, block sender or nothing), kept on the iPhone (`UserDefaults`, Home's keys as
  they were before the other lists came). The row follows the finger (`SwipeRow`; a UIKit pan that starts only for a
  sideways move, so the list scrolls as before and a tap opens), then resists past 132 points, never going past 200
  (`SwipeDrag`); behind it, a rounded box at the row's edge as wide as the room the row leaves, with the action's icon
  and words at that edge, the icons' navy on a faint grey until 88 points, then white on the ink with a tap of the
  haptics. Let go past 88, or flicked fast enough to get there (the drag carried on 0.15 seconds at the finger's speed,
  as iOS judges a flick by where it would end), it acts as the row's menu does (`SnoozeChoice.input` gives snooze's
  times as the menu and the mail page give them). VoiceOver has the same two as actions, named as the menu names them
  ("Mark as read"), one when both ways do the same. Seen in the simulator on the sample: both ways moved the row and
  showed their words, and letting go of snooze opened its times; the sample takes no action (its menu's "Mark as read"
  doesn't either), so what they do there is the menu's, not seen.
- **Notifications' and the Feed's swipes** (owner's words of 2026-11-27: on Notifications "on one of them do the
  archive. So remove that notification from that list and then archive the email. And the other I don't know, choose
  something yourself, but they need to be changeable into the settings"; on the Feed, archive and unsubscribe): the
  same swipe as Home's, with its own two settings per list ("Swiping on Notifications", "Updates" since 2026-12-05 with
  the stored key kept, "Swiping on Feed"; the same
  choices). Notifications: left seen or unseen (as Home's left and as the row's tick), right archive (done: the row
  leaves the tab and the mail is archived in its mailbox). A group's row does it to every thread it stands for (seen
  marks its unread ones read, or all unread again once none is); an older row shown under its group, to its own. The
  Feed: right archive; left **unsubscribe** (since 2026-11-27, the owner's request: swiping a post "should unsubscribe
  from it, so I won't ever get that any feed from those or email from those"; docs/contract.md, "Unsubscribing"). It
  asks first in the system's dialog (`SwipeQuestion`: "Unsubscribe from Coffee Roasters Monthly?", then every effect
  named, since the security review of 2026-11-27: their mail archived now and later, and asking them to stop with their
  one-click link, an email sent from this inbox's address, or Browser Use opening their page when a key is set; "Undo
  only unblocks them; the request still goes."; a red Unsubscribe), then `MailStore.unsubscribe(threadID:)`: the row
  menu's Block sender, the strip saying "Blocked, and asking them to stop. Undo only unblocks." with Undo, then
  `POST /v1/threads/:id/unsubscribe`, which the server answers at once and carries on in the background (one-click,
  an email, the person's browser agent, or the page left to the person; how it goes shows under the sender in
  Settings' Blocked tab, apps.md). **On a server older than 0.1.5** (its version, asked on connecting, `GET /v1/info`;
  `MailStore.serverUnsubscribes`) the way set to unsubscribe blocks instead, asking as blocking, and the strip says
  "Blocked. Update your server to 0.1.5 to unsubscribe."; a server that didn't say its version and answers "No such
  route" gets those words as the problem, never a bare 404; Settings' Unsubscribing section says the server needs
  updating in place of the key's field. Block sender alone stays a choice, with its own question ("Block Coffee Roasters
  Monthly?"); the Feed's footer says both ask first. Unsubscribe's swipe shows the Blocked tab's icon
  (`user-block-01`); the free set's unsubscribe-like icons aren't in the catalog yet. A post's header and its body move
  as one (`SwipePart`, one `SwipeModel` per post): the box behind them spans the post, its words at the header, which
  stays stuck at the top; the hairline after the post stays. A swipe starting on the mail's own content moves it too.
  Seen in the simulator on the sample (2026-11-27): Archive and Seen behind a notification row, Archive behind a post
  from its header and from its HTML, and the block question; the sample takes no action, so what they do there is the
  menu's, not seen. The unsubscribe swipe and its question are tested (`SwipeActionTests`) and built for the iPhone,
  not run: no simulator was opened for it, and no server has answered its request with the apps yet.
- **The code pill in the top row** (2026-11-28, the owner's request; the pill itself in [apps-pills.md](apps-pills.md)):
  while there is a code, `PhoneTopBar` shows it in the room between the switcher and search, centred, 12 points from
  each (more than the glass container's 8, so its glass never runs into theirs), over whichever page shows. On the
  iPhone who it is from sits small (11 points) over the code (17 points), inside the same 44-point capsule: one line of
  both didn't fit beside "All inboxes" and its warning on a 402-point screen (the first build dropped the name; seen in
  the simulator). Where room is short the name gives way to the domain, which shrinks, then loses its middle, never its
  start. Since Write is in the row (2026-12-24) there isn't room for all of it on a 402-point screen, so while a pill
  shows, the switcher drops its name where less than 100 points would be left for it (`SwitcherLabel`), its icon,
  warning and chevron staying; the pill is never narrower than its large line (`noNarrowerThan`: the glass's own least
  width, a round button's, had hidden it, and a code ran out of its glass). The app's refresh on coming back to the
  front asks for it first thing, so opening the app after a code came shows it. The link pill (2026-12-01,
  [apps-pills.md](apps-pills.md)) takes the same place and the same two lines: the host alone small, "Open mail" with an
  envelope large, and a tap opens the mail, for every sender (the owner's "Always open the mail", 2026-12-01; no tap
  opens the link). The Mac's longer words ("Sign-in link from … · …", "Open the mail") ran out of the iPhone's pill on
  the simulator, and even "Sign in" before the host cut it to "quillp…ample", so its words are the shorter ones
  (`compact`): no kind and no name (VoiceOver says both), and the large line shrinks a little rather than leave the
  glass.
- **Receipts' swipes** (owner's words of 2026-11-28, "I also want the swipe right to swipe left gesture in receipts
  step", naming no actions): the same swipe as Home's on each receipt or invoice, with its own two settings
  ("Swiping on Receipts"; the same choices; `SwipeList(tab)`, so a new tab needs a choice of its own): left seen or
  unseen, as every list's left but the Feed's, right archive, filing it away (done: the row leaves the tab and the mail
  is archived in its mailbox). Settings now lists the four lists in the card's order of tabs (Home, Feed, Receipts,
  Notifications); the others keep their keys, so a choice made before stays. Tested (`SwipeActionTests`) and built
  for the iPhone, not run in a simulator.
- **A dot on a tab with mail not seen yet** (owner's words of 2026-11-27: "whenever in any of the tabs there is a new
  item which I haven't seen ... I haven't opened it and I haven't seen it, maybe. Then I need to see a dot on the
  tab"): Home, Feed, Receipts or Notifications at the card's foot gets an 8-point dot in the danger colour, ringed in
  white, at its icon's top right (`NewDot`), and VoiceOver hears "New mail", while it lists, in the profile showing, an
  unread thread that hasn't been there while the person looked at that tab (`TabNews`). Looking at a tab (its list, or
  a mail opened from it, with the app in front) counts what it lists as seen; reading a mail anywhere, or ticking a
  notification seen, takes it off too; new mail in a thread counts again. The chosen tab has none. The first time,
  everything the tabs list counts as seen, so unread mail from before lights nothing. Kept on the iPhone
  (`UserDefaults`, each tab's threads by id and newest mail's time, forgetting what the copy no longer holds); the
  server keeps none, and the Mac shows no dots. Seen in the simulator on the sample with an empty record given at
  launch: dots on Feed, Receipts and Notifications over Home, and Notifications' gone once looked at.
- **Two sets of tabs at the card's foot, turned by a swipe on them** (owner's words of 2026-11-29: "can we by swiping
  up/down on the bottom tabs themself (not the list behind it) show a second menu? I want user to be able to have two
  set of bottom tabs. currently we have Home, feed etc. I want a second set which has 'to reply' 'Pinned' 'Snoozed'
  and 'Inbox' there. they appear as user swipe on a tab item"; the coordinator's design of that day). The sets are
  Home, Feed, Receipts and Notifications, and To reply, Pinned, Snoozed and Inbox with the switcher menu's icons
  (`TabSet`); the screening capsule stays at the right of both. The Mac keeps its rail; the switcher's menu keeps all
  four pages as before.
  - **The swipe:** a drag that starts on the tabs and goes more up or down than sideways, decided as it begins
    (`TabSwipe.claims`), turns them as a drum turns (`TopBar+Sets`, `TabDrum`): the set showing follows the finger
    and fades and shrinks a little, the other comes in after it from the opposite side, up or down alike. Let go past
    24 points, or flicked faster than 300 points a second the drag's way, it turns, with a light tap
    (`sensoryFeedback(.impact(weight: .light))`); otherwise, or flicked back against the drag, it springs back. A
    drag that starts sideways does nothing for good. The drag is a `highPriorityGesture` on the tabs alone, so a tap
    stays a tap (a drag cancels it), and the list behind, its pull to refresh, its rows' swipes and the left-edge
    back never see it. With a mail open the row is the back and the mail's buttons, and doesn't turn; nor do
    Settings', search's or the mail page's rows.
  - **Swiping only changes which tabs show; a tap opens a page** (`Navigation.show`: a first-set tab or Screening
    goes to the mail stack, as it was left if it is the page it had; a second-set tab is that page's stack, as its
    rail button). The page's tab is lit, and named when the row fits it (`BarFit`, each set measured), while its set
    shows; with the other set showing, none is lit. The page changing any other way (a tab, the switcher's menu, a
    profile) shows the set holding it; Screening and Settings, in neither, leave it; a mail opened and closed, and
    search, change no page, so the set stays (`TabSets`, worked out from `Navigation` at once so the row is drawn for
    the new page in the same moment). The app opens on the set holding its first page.
  - **Counts and dots:** To reply, Pinned and Snoozed carry the server's counts (`RailCount`, as the menu and the Mac
    rail) as small white badges at the icon's corner (`CountBadge`, the rail badge's look), not on the tab lit, where
    white on white didn't read in the simulator. The first set keeps its dots; while the second set shows and a
    first-set tab has one, a 6-point dot in the same colour and ring sits just above the tabs over the gap in their
    middle (`SetNewsDot`), so it is no one tab's (centred on the group it landed over Pinned when "To reply" was named).
  - **VoiceOver:** each tab has the action "Show To reply, Pinned, Snoozed and Inbox" or "Show Home, Feed, Receipts
    and Notifications" (`TurnAction`). Since the review of 0.1.9 the action also moves VoiceOver's focus to the new
    set's first tab (`focusedTab`), as the tab it was on goes behind, and then says the set's names ("To reply,
    Pinned, Snoozed, Inbox", `TabSet.announcement`) at a low priority, so they wait until the focused tab has been
    said rather than cutting it off (the review of 0.1.10); not tried with VoiceOver.
  - **A page reached another way** (the switcher's menu, VoiceOver) turns the drum as a swipe does: the set behind is
    drawn first where it waits, then brought round (until the review of 0.1.9 it grew in where it belonged).
  - **Drawn so:** each set is its own glass container, faded, moved and shrunk from outside it (a fade on a capsule
    inside a container didn't reach its glass: the hidden set showed under the row). The set behind is drawn only
    while the drum moves, dimmed, and not at all at rest (`TopBar.drawnItems`): the simulator's accessibility tree
    lists what a glass container draws even when it is hidden from accessibility, as it lists the hidden row on
    Settings.
  - **Seen in the simulator (2026-11-29, the sample and the tour, a recording for the motion):** a swipe up and a
    swipe down turn the sets; a slow 22-point pan springs back, a slow 24-point one turns; a sideways drag and a drag
    starting above the row do nothing; no tap fires under the finger; a tap on To reply opens it lit and named, one on
    Feed from To reply's page opens the Feed; the switcher's To reply turns the row to the second set; a mail opened
    from Home with the second set showing has Home's back, and back, the second set again; the dot over the second set
    when the Feed has new mail. A swipe that starts on the mail page's back button counts as its tap (a button's own
    slop, as before) and goes back; the set stays. Not seen: the haptic, VoiceOver, a real finger on a device.
- **A swipe in from the left edge goes back from a mail** (owner's words of 2026-11-26, "slide from left to right from
  left of screen should act as back button like native ios gesture"): on the iPhone each list stays under the mail
  opened from it, hidden and untouchable (`ReadingStack`, through `Pages.stacked`; the Mac still swaps one for the
  other). A pan that starts within 30 points of the screen's left edge and moves right (`EdgePan`, `EdgeBack`; other
  pans under it, the mail's scrolling, wait for it to fail) moves the page with the finger, a shadow at its edge, on an
  opaque card ground; the list comes in from 30% of the width to its left, dimmed until the page has gone. Let go past
  35% of the width, or flicked there (0.15 s at the finger's speed; a flick back toward the edge stays unless past
  half), the page slides off and the mail closes with no fade of its own (`Pages.swipeBack`); short of it, the page
  springs back. VoiceOver's escape goes back too. Opening a mail puts the keyboard away, since search's field stays
  under it. A plain pan, not `UIScreenEdgePanGestureRecognizer`, whose start the simulator's injected touches never
  made. Seen in the simulator on the sample: a short slow pull stayed, a long one went back to Home with the list
  where it was, no flash; tapping a mail and the back button work as before.
- **Several mails at once** (2026-12-24; [apps-bulk.md](apps-bulk.md)): a tap on a sender's picture picks the mail, and
  pressing one and dragging picks every row the finger passes. While any is picked, the tabs' place holds how many, the
  buttons for them and the x that ends it; a tap on a row picks, and swipes rest. A sender's page lies over the list or
  the mail it was opened from, and a swipe in from the left edge goes back from it too (`SwipesBack`).
- **Rules** (2026-12-24; [apps-rules.md](apps-rules.md)): the same sheet as on the Mac, at full height, its sentence and
  Save above the keyboard. Settings has seven tabs since, whose row has no room for a name: the page begins with it, and
  on a 375-point screen the icons stand closer (`BarFit.spacing`).
- **Agents** (2026-12-24; [apps-agents.md](apps-agents.md)): the same section and sheets as on the Mac, at full height.
- **Pulling a list down checks for new mail** (owner's words of 2026-11-26, "Add pull down to reload on iphone"):
  Home, Screening, Feed, Notifications, Receipts, the Inbox page, To reply, Pinned and Snoozed (`checksForMail` in
  `Pages`, a `refreshable`; not a mail, search or Settings). It asks the server to sync the profile's inbox, or every
  inbox where no profile is active, and fetches everything again meanwhile (`MailStore.checkForMail`); a paused inbox
  isn't asked. The spinner shows until that refresh has loaded its lists, also when a refresh was already
  running (which then runs again for the pull; until 2026-11-29 the spinner ended at once then); what the syncs find
  comes afterwards as events, as new mail always does. The refresh is a task of its own, so leaving the list mid-pull
  doesn't cancel it. A pull that couldn't reach the server says why in a capsule at the top of the list for five seconds
  (spoken to VoiceOver too), since the store's problems aren't shown in the window; a sync refused (paused meanwhile, an
  error) says nothing, as the refresh brings the inbox's state. The Mac pulls with two fingers on the trackpad, from
  2026-12-01 (apps-mac-trackpad.md). Tested in the Kit (the inboxes asked, a refusal, offline, leaving mid-pull); not
  tried on a phone yet. On the Feed, once the refresh is done, the feed is shown afresh (`checksForMail`'s `pulled`), so
  the posts read go under the marker and those that came show at the top (apps-lists.md). Shown afresh, the feed marks
  nothing until the person scrolls it again.
- **Screening's let in and block** (and more from a sender) are a 20-point icon on a 40-point circle, always shown,
  where the Mac has a 16-point icon whose circle shows under the pointer (owner's words of 2026-11-25, "the reject and
  accept buttons should be bigger").
- **Feed's headers stick** (owner's words of 2026-11-25, "each items header should stick to the top and then scroll
  when next items comes"): each post is a section whose header (avatar, name, when; `FeedPostHeader`) is pinned while
  its post scrolls under it, until the next post's header pushes it away (`FeedView.pinned`; the Mac too since 2026-12-05,
  apps-lists.md). While
  stuck it stands on the card's ground with a hairline under it, reaching the card's edges; in its place it has none.
  Seen in the simulator on a feed made to scroll for the check (two sample posts didn't; five do since 2026-11-29).
  The Feed's marker between new and seen posts is a plain view between the sections, so the header above it scrolls
  away with its post.
- **Notifications:** the seen tick is a 24-point ring in a 36-point target (the Mac's 16 in 24), and a notification's
  row doesn't show the mail's date at its right, as its title already says when (owner's words of 2026-11-25: "the
  check mark control should be bigger, and remove the duplicate date"); a row without an event (Home's words) keeps
  it.
- **Without a pointer** (`Pointer.exists` false): a row's time always shows, and so does a seen notification's tick.
  A long press on a row shows the Mac's right-click menu (the same `contextMenu`).
- **Pages:** the card's side margin is `Theme.pageInset`, 16 on the iPhone (the concept's) and the Mac's 24.
- **The card's top corners** are 26 points (`PhoneCard.radius`; 16 until 2026-11-25), as the system's inset cards and
  buttons inside it round (the owner's words: "increase the content pane border radius, so it matches the other
  buttons and cards within the page"). Settings' first section title has 20 points more above it
  (`SettingsType.firstSectionRoom`), as far below the card's top as the other titles are below their section before.
- **Settings' Blocked tab:** Unblock is a secondary button in the middle of its row (owner's words of 2026-11-24,
  "like a button. not primary though, secondary"): since 2026-11-25 the system's bordered button, a finger's size here
  and small on the Mac (`BlockedRow`), as Settings became the system's grouped form (apps.md, Settings).
- **First run:** the cards are as wide as the screen leaves (`onboardingCard`), pairing's wordmark sits below the
  status bar, and its fields don't capitalise. The cards sit at the foot of the screen, not in its middle (owner's
  words of 2026-11-24; `OnboardingLayout.cardsAtFoot`): pairing's 24 from the screen's foot, and the screen keeps the
  keyboard's room, so "Connect to your server" rises above the keyboard whole (seen in the simulator); the steps after
  pairing at the foot of their safe area, 16 above it (not seen: the simulator's app is paired). Their two bottom
  corners follow the screen's (`OnboardingCardShape`, a `ConcentricRectangle`: the screen's radius less the card's
  distance from its edges, at least 16; the top 16; owner's words of 2026-11-24): about 31 on pairing's cards on an
  iPhone 18 Pro, 16 once the keyboard lifts the card away from the corners (both seen in the simulator). "While your
  mail comes in" plays the iPhone's own clips, the phone's screen standing up in the card (owner's words of
  2026-11-25, "in iphone, the videos should show the iphone UI not mac UI!"; [apps-onboarding.md](apps-onboarding.md)),
  and its last slide says the inboxes are switched from the menu at the top.
- **Every AI service, IMAP and the set-up code** (2026-12-03, [apps-onboarding.md](apps-onboarding.md)): the key
  step's services stand one above the other (two side by side on the Mac), and the IMAP form's TLS settings are the
  system's switches (the Mac's small checkboxes), their words at 12 points; both scroll inside the card at the foot.
  Built for the simulator; not run there.
- **The sample and pairing links** (2026-12-03, [apps-onboarding.md](apps-onboarding.md)): the welcome's "Look around
  with sample mail" sits before "Get started" and above it where a narrow screen can't hold both in a row; in the
  sample, its marker ("Sample mail", "Connect your server") stands above the row of tabs, under the undo strip, in the
  bottom inset, so the lists end above it; the tab dots aren't saved in the sample (`TabNews.update(keeps:)`). A
  pairing link from the camera's QR code opens the app (`onOpenURL` on `RootView`, the scheme in the shared
  `Config/Info.plist`); its notice sits 12 points under the top row, where a list's top capsule does. Built for the
  simulator; none of it run or seen there.

## Seen in the simulator (2026-11-20, the sample)

- **As the concept draws it:** Home (the top row, the card, New and Seen with every row's time, the tabs and the
  screening count at the foot); the card's rounded top; lists running under the home indicator.
- **Worked when tapped:** a row opens the mail page (back arrow and five buttons at the foot); more's menu; the
  switcher's menu, a profile chosen, All inboxes again, the Inbox page; each tab (Feed's HTML posts, Receipts' empty
  words, Notifications with ticks and "N updates", Screening); Settings and its tabs' row; search with the keyboard up,
  its field focused and "← Settings" riding above the keys; a long press showing the row's menu; the welcome, "Where
  should Usual Mail run?" and "Connect to your server".
- **Found and fixed:**
  - The snooze and more popovers opened downwards, off the screen: on the iPhone `arrowEdge` is the popover's own
    edge, so the Mac's `.bottom` is right for both.
  - The switcher's capsule was 44 high: the 6 points of touch room around a `Menu`'s label were drawn as glass. The
    room is gone, so the switcher takes touches on its own glass only (44 points since 2026-11-25).
  - The Inbox page's and search's one-line rows left the subject a few letters: `MailLine` (`Pieces/`) lays the same
    parts out on two lines on the iPhone and as before on the Mac.
  - The card stopped at the keyboard: its ground now runs under it.
- **Seen and left:** in the switcher's menu the Personal inbox's person icon drew solid (its grey fill, as a
  template; since 2026-11-29 a pixel much lighter than the drawing's darkest colour loses its alpha first,
  `MenuTemplate`, so it is an outline like the others: an absolute rule of darkness, `d3e1da5`, all but erased the
  grey let in and block in a screened mail's More, fixed after the review of 0.1.9); an inbox's address didn't show
  under its name there (left so: the owner hid it on 2026-11-25); no badges showed (the sample's counts weren't
  checked). The pairing card was centred and didn't move for the keyboard (since 2026-11-24 it sits at the foot and
  rises above it).
- **Not seen on the sample:** the undo strip (the sample takes actions back and shows none; seen later on the
  owner's server, below), snooze's menu, actions against a
  server, Sign in with Google, the first run after pairing, a custom or dark wallpaper, other screen sizes.

### Paired with the owner's server (2026-11-20, at the owner's "Yes, pair it")

The simulator's app was paired with the server on this Mac (a loopback address, which a simulator reaches as it is)
with a code from `usual-mail pair --json`, handed straight to `xcrun simctl launch … -UsualMailPairServer
-UsualMailPairCode` and shown or stored nowhere; the token is in the simulator's Keychain, and the server lists the
device under the simulator's name (`usual-mail devices`). It went straight to Home, with no first-run steps.

- **Seen:** Home with real summaries, a long list scrolling and ending above the row at the foot; an HTML mail on the
  mail page, its pictures coming through the server, the summary box and the tracker line; the switcher's menu with
  the real inboxes.
- **Found and fixed:** mail showed through the glass of the row at the foot as it scrolled under it. `safeAreaBar`
  brought no scroll edge effect to lists this deep, so `PhoneCard` fades its content out within the row's height.
- **Seen and left:** an inbox named by its address wrapped onto two lines in the system's menu (cut to one line
  since 2026-11-24, `PhoneSwitch.menuTitle`).
- **One action, at the owner's "Yes, pin and undo":** a read mail pinned from its long-press menu left Home, and the
  undo strip ("Pinned." with Undo) showed centred just above the row at the foot; Undo put the mail back in its
  place and Pinned read "Nothing pinned." No other action was taken on real mail, and only mail already read was
  opened.

To run it again: `xcrun simctl spawn <device> defaults write labs.usual.UsualMail UsualMailSample YES`, then install
and launch the Debug build (`build/DerivedData-ios/Build/Products/Debug-iphonesimulator/UsualMail.app`); the launch
options are the Mac's (`-UsualMailPlace inbox` and the rest), read from the app's defaults.

A build installed over the paired app must be signed as the earlier one was (the gitignored `Config/Local.xcconfig`,
which a fresh worktree lacks): the pairing token is in the simulator's Keychain under `<team>.labs.usual.UsualMail`,
and an unsigned build (`CODE_SIGNING_ALLOWED=NO`) has no `application-identifier`, so it can't read it and opens on
Welcome, its copy untouched (seen 2026-11-24). Signed again, it opens on Home; don't pair again for it.

## Sending it to TestFlight (2026-11-20)

- `apps/scripts/testflight.sh` (after Usual Bot's): archives the `UsualMailPhone` scheme in Release for
  `generic/platform=iOS` and exports with `app-store-connect`, automatic signing, `testFlightInternalTestingOnly` and
  the build number from the time (`YYYYMMDDHHMM`, UTC); `--check` signs and exports into `build/TestFlight` without
  uploading. It needs `DEVELOPMENT_TEAM`, Xcode signed in to that team, and an App Store Connect record for the bundle
  ID. The archive is signed automatically whatever `Config/Local.xcconfig` pins for the Mac's Debug builds.
- **The icon** (`AppPhone/Assets.xcassets/AppIcon.appiconset`, `ASSETCATALOG_COMPILER_APPICON_NAME` in
  `Shared.xcconfig`): the tree on its hill, as the website's icons, a 720-pixel square of the wallpaper at 1024
  (`apps/scripts/make-app-icon.sh`, ImageMagick 7). The wallpaper is a free Unsplash photo under
  the Unsplash License (settled 2026-11-24, [decisions-licence.md](decisions-licence.md)).
- **The privacy manifest** (`AppPhone/PrivacyInfo.xcprivacy`): no tracking, nothing collected, and `UserDefaults`
  for the app's own settings (CA92.1). GRDB brings its own.
- `Config/Info.plist` already says the app uses no non-exempt encryption, so App Store Connect asks nothing about
  export compliance.
- Done once, at the owner's "submit for testflight": `--check` exported a signed 0.1.0 (a 10 MB package with the
  icon and both manifests), then the upload was accepted ("Upload succeeded") and App Store Connect showed the build
  processing. The maintainer's record of it is in the workspace's private notes. On 2026-11-25 it was seen
  installed from TestFlight on the owner's Mac, where macOS runs an iPhone-only app in a phone-sized window
  (288 × 545 points, which the app can't widen): the owner found onboarding there too narrow.
- **The Mac app** (2026-11-25, the owner's choice): the same record, since both targets share the bundle ID, so a
  Mac given a Mac build installs that instead. `testflight.sh --mac` archives the `UsualMail` scheme for
  `generic/platform=macOS`. The Mac app got the iPhone's icon (`App/Assets.xcassets`, every Mac size from the same
  square, full-bleed: macOS 26 rounds it, as Finder showed) and its privacy manifest (`App/PrivacyInfo.xcprivacy`).
  `--mac --check` exported a signed 0.1.0 (a 19 MB `.pkg`, Apple silicon and Intel, sandboxed, Apple Distribution),
  and build 202611251025 uploaded ("Upload succeeded") but App Store Connect failed it in processing (ITMS-90284):
  the four Swift package resource bundles in `Contents/Resources` still carried the archive's Apple Development
  signature, which the export doesn't replace ([known-issues.md](known-issues.md)). Since then the script takes those
  bundles' signatures off in the archive before the export, and `--mac --check` fails if anything in the exported
  app is signed by anyone but the app's signer: each sealed bundle, and since the review of 2026-11-25 each Mach-O
  file wherever it sits (`machos`, by what `file` reads; the guard before taking a bundle's signature off looks for
  them too). The script's usage says to run `--mac --check` before `--mac`. Both checks were tried on a copy of an
  archived app, clean and with an unsigned binary planted in a resource bundle (each caught it), not by an export,
  which registers a build. Build 202611251405, uploaded with that fix the same day, finished
  processing as valid and went into internal testing; the record gained its macOS version by itself, nobody added
  the platform by hand. Not yet seen installed from TestFlight.
- **`--check` registers a build upload** that stays "awaiting upload" in App Store Connect (the export with
  cloud-managed signing announces each build number). Harmless: the next number is always larger.
- **The iPhone's bundles** go out the same way: at the app's root, sealed as files, still Apple Development in the
  exported `.ipa` (seen 2026-11-25). App Store Connect accepts that for iOS (build 202611201656 is valid), so the
  script leaves them alone.
- **The builds with 0.1.5** (2026-11-27, at the owner's "build the application and create a new test flight version
  for both Mac and iPhone"), from `51ae4cd` (`v0.1.5`), each after its `--check`: iPhone 202611271637 and Mac
  202611271641, both valid in App Store Connect and in internal testing. Their version is still 0.1.0, as every build's
  has been. They unsubscribe against a server at 0.1.5 or newer, and only block against an older one.
- **The builds of 2026-11-28** (the owner's "ship"), from `96d5692` on `main`, apps only (no server release, no version
  bump), each after its `--check`: iPhone 202611280805 and Mac 202611280809, both valid in App Store Connect. They
  build the lists lazily (the lag on changing tabs and scrolling, known-issues.md, Fixed), keep each list's place by
  the row at its top, and swipe on Receipts. Version 0.1.0, as before.
- **The builds with 0.1.6** (2026-11-28, the owner's "ship it once the review passes"), from `ea4a735` on `main`
  (`v0.1.6`), each after its `--check` (the Mac's signature check passed): iPhone 202611281531 and Mac 202611281535,
  both valid in App Store Connect. They show the newest one-time code in the header's glass pill
  ([apps.md](apps.md)); against a server older than 0.1.6 they show none. Version 0.1.0, as before.
- **The builds with 0.1.7** (2026-11-29, the owner's "ship" and then "fix first, then upload"), from `d165f9a` on
  `main` (`v0.1.7` and the fix of the third re-check's blocker, which changes the apps only), each after its `--check`
  (the Mac's signature check passed): iPhone 202611291450 and Mac 202611291453, both valid in App Store Connect. They
  show the Feed's new posts above "You're all caught up", marked read by the person's own scrolling, the "new posts"
  capsule and Receipts' New and Seen ([apps-lists.md](apps-lists.md)). Version 0.1.7: the first builds to say
  anything but 0.1.0.
- **The builds with 0.1.9** (2026-11-29, the owner's "ship directly after the implementation"), from `f5db49b`, the
  commit tagged `v0.1.9`, each after its `--check` (the Mac's signature check passed): iPhone 202611291752 and Mac
  202611291754, both valid in App Store Connect. They carry the two sets of tabs (above), the Feed holding its marks
  while the copy may be behind, and the screenshot pass's fixes. Version 0.1.9.
- **The builds with 0.1.11** (2026-12-02, the coordinator's ship order after the reviews), from `a72bc6d`, the commit
  tagged `v0.1.11`, each after its `--check` (the Mac's signature check passed): iPhone 202612020041 and Mac
  202612020045, both valid in App Store Connect. They carry 0.1.10's fixes (never released alone), the link pill that
  opens its mail, codes in Notifications, the Mac's trackpad swipes and pull, and the top capsule. Version 0.1.11.
- **The builds with 0.2.0** (2026-12-03, the owner's order to build everything in the onboarding review and release
  it), from `8c616cb`, the commit tagged `v0.2.0`, with the clean tree checked first: iPhone 202612032201, then the
  Mac's `--check` (202612032203, its signature check passed through `mac-signing.sh`, which `testflight.sh` now shares
  with `mac-download.sh`) and Mac 202612032205; both uploaded builds valid in App Store Connect. They carry sample mail
  before a server, pairing links, the four AI services with the cost, IMAP in the first run, the set-up code when
  claiming, and the licences in About. Version 0.2.0. The Mac app is also a notarized download since this release
  ([apps.md](apps.md)).
- **The builds with 0.3.0** (2026-12-05, the owner's approval of the release), from `3ddbf3d`, the commit tagged
  `v0.3.0`, with the clean tree checked first: the iPhone's `--check` (202612052016) and iPhone 202612052018, then the
  Mac's `--check` (202612052020, its signature check passed) and Mac 202612052022; both uploaded builds valid in App
  Store Connect. They carry the Tasks tab, Updates, "Add to Tasks" and "Not a task" in the menus, the task on the
  mail page, who a message went to, and the welcome tour's Tasks slide. Version 0.3.0.
- **The builds with 0.4.0** (uploaded 2026-12-25, the owner's order of the release), from `c6b6753`, the commit tagged
  `v0.4.0`, with the clean tree checked first: iPhone 202612251252 and Mac 202612251256, after a `--check` of each on
  the commit before; both uploads succeeded (whether App Store Connect finished processing them wasn't looked at). The
  notification extension's App ID and profiles came from Xcode's automatic signing. They carry everything 0.4.0 does
  in the apps; built without a relay's address, so the iPhone offers no alerts. Version 0.4.0.
- **The build of 2026-12-29** (the owner's "commit them and upload a TestFlight build and push"), from `097624f` on
  `main`, the iPhone app only (no Mac build, no server release, no version bump), without a `--check` before it: iPhone
  202612291648, "Upload succeeded"; whether App Store Connect finished processing it wasn't looked at. It has no round
  Reply and no "Archive all", its lists stay still while mail is checked or swiped (known-issues.md, Fixed), and its
  writing screens have the rest of the app's look ([apps-compose.md](apps-compose.md)). Version 0.4.0 again.
- **The builds with 0.5.0** (uploaded 2026-12-30, the apps of tag `v0.5.0`, `c174e90`): iPhone 202612301211 and Mac
  202612301213, "Upload succeeded" for both; whether App Store Connect finished processing them wasn't looked at. Two
  earlier rounds failed, since Xcode had no Apple Account to use ([known-issues.md](known-issues.md), Open). The second
  round's archives were sound, so once Xcode was signed in only `testflight.sh`'s export was run again, for both at once.
- **The builds with 0.6.0** (uploaded 2026-12-31, from `8fe2c44`, the commit tagged `v0.6.0`): iPhone 202612311747 and
  Mac 202612311754, after a `--check` of the Mac's; both uploads went through, and whether App Store Connect finished
  processing them wasn't looked at. They are the first that ask for the microphone
  ([apps-speaking.md](apps-speaking.md)).

## How to check

`apps/scripts/check.sh` now also builds the iPhone app for the simulator, unsigned (`check.sh ios` for that alone).
The tests run on the Mac only: `PhoneTests` covers the switcher's words and ticks and the compact row's items;
`TabSetTests` the two sets of tabs (which set shows after a swipe, a page change, a mail opened and closed, search and
launch; the swipe's decision; the drum's places; the row's items and what is drawn).

Checked 2026-11-21: `check.sh` exit 0 twice in a row (lint clean, `UsualMailKit` 496 tests in 79 suites,
`UsualMailUI` 382 in 57, the unsigned Mac build and the iPhone simulator build with no warnings). On 2026-11-20
`UsualMailKit`'s `SenderPicturesTests.twoLoadsAtOnceMakeOneRequest` had failed three runs of four, stopping `check.sh`:
the test depended on the Mac's memory pressure, not on the iPhone work, and was fixed on 2026-11-21
([known-issues.md](known-issues.md), Fixed).

## Writing mail (0.4.0)

The composer is a sheet, Drafts is in the second set between Snoozed and Inbox, and Write is in the top row beside
search ([apps-compose.md](apps-compose.md)). The row under an open mail keeps its five buttons; answering is at the
mail's foot and in More. 0.4.0 also has a round Reply in the card's bottom corner, taken out after it on 2026-12-28 (the
owner: the mail's end has those buttons, so "this one is just redundant").

## Alerts (0.4.0)

They come through Apple with the app closed, opened by the extension `AppPhoneAlerts`, in a build that names a relay
([apps-alerts.md](apps-alerts.md)). Not seen on a device yet.

## Not done, not verified

- **Never on a device;** other screen sizes unseen; of the actions, only pin and its undo were tried on a server.
- **Narrow screens:** at 44 points (since 2026-11-25) the row has 343 points on a 375-point screen, 361 on a 393 and
  370 on a 402 (seen). With Tasks (2026-12-05, five tabs in the first set, `TasksTests`) the chosen tab is named only
  where short and the phone wide: Feed needs 358 with Screening empty, Tasks 363, Home 364, Updates 380 and Receipts
  383, so on a 402 Feed, Tasks or Home with at most a one-digit count, on a 393 Feed alone with none, else the lit icon.
  Without Tasks: by `BarFit`'s sums (Geist at 14 points as CoreText measures it, `PhoneTests`), "Updates" (the
  tab's name since 2026-12-05, 54 points) needs 328 with Screening empty, 334, 340 and 346 with one to three digits, so
  it shows on every screen but a 375 with a three-digit count. Before it, "Notifications" (81 points) named needed 355 with Screening empty, 361 with a one-digit count, 367 with two and 373 with three: so on a 393-point
  phone its name shows with at most one digit, on a 402 with at most two, and never on a 375, where the chosen tab is
  its lit icon. The review of 2026-11-25 measured a little more (364 for one digit), so on a 393 the edge is that close;
  not seen on those screens.
- Drag and drop; the corner note of what the server is doing; a launch screen of its own; dark
  mode; iPad; a run on a device.
- `PhoneWindow` repeats `MailWindow`'s small helpers (read, back, act, the kept scroll places).
