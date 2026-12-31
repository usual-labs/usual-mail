# Apps (`apps/`)

The Swift side of Usual Mail: a package that talks to the server and keeps mail on the device (`UsualMailKit`), a
package of SwiftUI screens (`UsualMailUI`), the Mac app, and since 2026-11-20 the iPhone app
([apps-phone.md](apps-phone.md): a second target on the same packages; run in the simulator on the sample and on the
owner's server). The data layer is the first build's fourth round (2026-11-17). **The screens were rebuilt from scratch
on 2026-11-17** to the owner's Figma design: a minimal Mac app of Liquid Glass over a wallpaper, Home first, the other
tabs one at a time.

Decided by the owner on 2026-11-17: the Mac app comes first (the web dashboard later); Home holds the conversations that
need the person (notifications joined Home on 2026-11-18, "notifications should go to Home not in receipts", and left it
on 2026-11-19 once they had their own tab, "the Home should not show notifications anymore"), New (unseen) above Seen;
every AI step, including each mail's one-line summary and the labels that route newsletters and receipts elsewhere, runs
on the server with the owner's API keys, and the apps only show the result; an email opens inside the card.

The new screens were seen on this Mac on core's sample data and compared with the Figma frame (below). Nothing was
clicked or typed, because this Mac gives the session no Accessibility.

## What is implemented

### `Packages/UsualMailKit` (no UI)

Models, the API client, the on-device copy (SQLite through GRDB), the live event stream and `MailStore`, the state the
screens show: described in [apps-kit.md](apps-kit.md). Writing, on both sides: [apps-compose.md](apps-compose.md). A
mail's files: [apps-files.md](apps-files.md). Alerts, with the iPhone's notification extension:
[apps-alerts.md](apps-alerts.md). To reply's lists of answers owed: [apps-answers.md](apps-answers.md). Answers the AI
writes, and answering one by one: [apps-drafting.md](apps-drafting.md). Saying a reply:
[apps-speaking.md](apps-speaking.md). Going through mail by key, on the Mac:
[apps-keys.md](apps-keys.md). Several mails at once, and a sender's page: [apps-bulk.md](apps-bulk.md). "Always do this
for this sender", and Settings' page of rules: [apps-rules.md](apps-rules.md). The person's agents, and connecting
Claude or ChatGPT: [apps-agents.md](apps-agents.md). A month's receipts and invoices as one folder:
[apps-papers.md](apps-papers.md). A mail in the person's language, and
Home's short titles: [apps-translating.md](apps-translating.md). The size of the text, on both, and how a view follows it:
[apps-text-size.md](apps-text-size.md).

### `Packages/UsualMailUI` (the Mac's screens; what the iPhone shares is in [apps-phone.md](apps-phone.md))

The design is the Figma file "Untitled", frame "MacBook Pro 14" - 1" (node 1:2, 1512 × 982), of 2026-11-17.

- **Look** (`Theme/Theme.swift`): Geist Sans from the design package (`UsualMailDesign`, path `../../../design/swift`,
  package identity `swift`) at the design's 10 and 12 points (16 for a subject being read; the design's bold
  is the package's semibold), grown to the size a person sets ([apps-text-size.md](apps-text-size.md)); the design's
  colours: ink black, secondary black at 50%, section titles at 30%, times
  #A1A1A1, icons #141B34, the card #F7F7F7 at 85% over a material, controls white at 30%. Light only for now: the
  window asks for light.
- **Assets** (`Resources/Assets.xcassets`, compiled with the package): the design's 14 icons as SVGs downloaded from
  Figma (Hugeicons, Stroke Rounded, 16 points; drawn as they are, not tinted, since the person icon has a grey fill),
  and the wallpaper, 3840 × 2160, from the same file. The inbox icons plane, wallet, family, rocket, school, heart,
  star and leaf (2026-11-19) come from the design package's `UsualIcon` images (Airplane01, Wallet01, UserGroup,
  Rocket01, School01, Favourite, Star, Leaf01), drawn as templates. `Icon` names them (`Theme/Icon.swift`). The back
  arrow is the design package's `back`. Every icon draws with a 1-point stroke at 16 points (owner's direction of
  2026-11-18): the design's home-02 had 1.5 and was set to 1; house-03, store-01, globe-02, tag-01, delete-02 and
  arrow-turn-forward, drawn in a 24-point box, went from 2.25 to 1.5 (1 at 16).
- **Window** (`Shell/MailWindow.swift`, `MailLayout`): the wallpaper fills it under a hidden title bar, and dragging
  the wallpaper moves the window. Three columns as in the design (300, 700, 300, 10 apart, 100 from the top); in a
  smaller window the sides give way first down to 56 (the rail 12 from the edge), then the card; the top is 10% of the
  height, between 52 and 100. Opens at 1512 × 982; at least 820 × 560.
- **Rail** (`Shell/Rail.swift`; rearranged at the owner's request of 2026-11-19): glass buttons of 32, top to bottom:
  search; the profile switch in one pill (a circle for every
  inbox, then one icon per inbox, the design's person, building and briefcase in turn, until a person picks; the name
  shows on hover; it filters Home and the screening count); the classic inbox; settings. Profiles are the inboxes in
  `position` order, each with its own `icon`; house, shop and globe, which the Figma file lacks, were drawn from the
  same Hugeicons free set at the same size and stroke. Last in the pill, a plus (`plus-sign`; owner's request of
  2026-11-19) opens a sheet (`Shell/AddMailbox.swift`, `AddMailboxButton`, `AddMailboxSheet`; a sheet because a popover
  would close when the browser comes forward and the step stops following the sign-in). Where the server connects only
  Gmail (Cloudflare), or before the app has heard what it connects, it is "Add a Gmail account" with the shared
  `GoogleSignInStep`, opening Google's page at once: connected, signed in again in place for an account already there,
  the server's reason on failure, or its explanation when Sign in with Google isn't set up (without a Google client,
  the guided set-up of [apps-onboarding.md](apps-onboarding.md), here, in Settings and in search's sheet). Since
  2026-12-03, where the server takes IMAP too (`ServerInfo.providers`, or no list from a server before 0.2.0), it is
  "Add a mailbox": "Gmail" and "Another mailbox (IMAP)", Google's page waiting for its button, the second the IMAP
  form ([apps-onboarding.md](apps-onboarding.md)). The new inbox joins the switch; the profile doesn't change. Then To reply, Pinned and Snoozed (own `Place` cases, the launch values unchanged; selected like the
  inbox button, the glass tinted), the classic inbox, and settings pinned to the rail's foot as far from the bottom as
  the rail's top is from the top. Four inboxes fit in the pill at the smallest window (820 × 560), 16 at 1512 × 982;
  beyond that the inboxes scroll inside the pill, the all-inboxes circle and the plus fixed, their tooltips drawn
  outside it (`hostsTooltips()`); `Shell/RailFit.swift`. The profile pill's glass is clear like the other rail buttons
  at rest (owner's direction of 2026-11-20; it was tinted, which read as selected), and not interactive, as it holds
  several buttons. Every rail icon takes the wallpaper's tone under it (`Shell/RailTone.swift`, `RailIcon`, the
  coordinator's decision of 2026-11-19): the design's own colours over light wallpaper, white at 92% over dark, worked
  out from the button's frame and the window's size each time either changes (`WallpaperTone`, as the corner note); the
  glass is unchanged. **It opens** (owner's words of 2026-11-20; `Shell/RailOpening.swift`, `RailLabel.swift`): the
  pointer resting 0.35 s on it (the tooltip's wait) widens every capsule to 184 with the app's spring, icons in place,
  names beside them in the wallpaper's tone; leaving narrows it at once; a mail drag opens it at once from its start
  (see drag and drop). The card never moves: below 1092 wide (1292 on the classic inbox) the open rail lies over the
  card's edge, its buttons white at 70% with dark icons. Reduce Motion: no spring. To reply, Pinned and Snoozed carry
  the server's counts (`counts(for: nil)`, every inbox, since the stacks: `reply_later`, `set_aside`, `waiting`; never
  from the copy): open, at the name's right in the time colour; narrow, a 14-high white capsule at the top-right with a
  9-point number, drawn above the rail's glass container (`railBadges()`; see known-issues); none hidden, "99+" above
  99. The all-inboxes circle, picked, has a dot in it (`radio-button`, `.allInboxesChosen`).
- **Tabs** (`Shell/TopBar.swift`, `Shell/Place.swift`; since 2026-12-05 in the order Home, Tasks, Updates, Feed,
  Receipts, Tasks only on a server with it, apps-lists.md): Home, Feed (newsletters; the design's name, frame 8:71, so
  the raw value and launch option stay `reads`), Receipts (invoices and receipts; the design says "Fax", kept
  Receipts), Updates (named Notifications until 2026-12-05, apps-lists.md; owner's request of 2026-11-19; icon
  `notification-square` from the Hugeicons free set,
  a square with a badge dot, so it isn't taken for Snoozed's bell), shown only in the mail stack (see Navigation);
  glass capsules 32 high, the selected one lit (see Navigation) and named, the others icons with the name on hover; at
  the right the screening queue with how many wait (`counts.screened`, or the copy's screening list before the first
  counts).
- **The trackpad** (2026-12-01; in [apps-mac-trackpad.md](apps-mac-trackpad.md)): two fingers swipe a row as a
  finger does on the iPhone (`Home/TrackpadSwipe.swift`, the owner's "also the swipe controls on iphone should also
  be on mac"), and pull a list down to check for mail (`Shell/ListPull.swift`, `Shell/TopWord.swift`, the owner's
  "also pull to refresh?"), with one capsule at the top of a list saying one thing at a time.
- **The code and link pills** (in [apps-pills.md](apps-pills.md)): the newest one-time code (`Pieces/CodePill.swift`,
  2026-11-28) or sign-in link (`Pieces/LinkPill.swift`, 2026-12-01) in a glass pill at the top of the window; a tap
  copies the code, or opens the link's mail.
- **Navigation** (`Shell/Navigation.swift`, `ScrollPlaces.swift`; the owner's words of 2026-11-20, "the stuff from
  sidebar will each be their own stack", which replaced their earlier request the same day for one "← {previous}"
  capsule on the rail pages): six stacks, `Destination`: mail (the switcher's profiles), To reply, Pinned, Snoozed,
  the Inbox page and Settings, each kept as left for the session (the mail stack its profile, tab and open mail; each
  list its open mail and the row at its top, `keepsTopRow`, or the row now in its place once that one has gone, as a
  lazy list's distances are only estimates; Settings its tab). The mail stack shows the tabs; Settings only its own
  tabs; the four others one quiet title capsule (icon and name, clear glass, not clickable), which becomes "← {page}"
  with a mail open (on the iPhone the row of tabs instead, in two sets a swipe on them turns, To reply, Pinned, Snoozed
  and Inbox the second: [apps-phone.md](apps-phone.md)). No stack has a way back; the current stack's rail button is lit
  and does nothing pressed again. **Chosen is lit** everywhere (2026-11-20, after captures showed tints 2–9 levels apart
  over the sky): the current rail button, the chosen tab, Settings' chosen tab and the mail page's chosen buttons get
  white at 80% under clear glass with dark ink (`GlassControl`'s `lit`, `RailLook.lit`; the owner kept it on the main
  tabs: "Keep it lit"), pinned by pixel tests. The switcher marks a profile only in the mail stack; a profile clicked
  elsewhere goes to the mail stack at its last tab. Outside the mail stack the lists take every inbox and the rail's
  counts are overall (always). Esc closes an open mail; in a list it puts the keys' mark away. Search (magnifier or ⌘K)
  opens over any stack with "← {page}", leaving it untouched: [apps-search.md](apps-search.md).
- **Keys** (`Keys/`, 0.4.0): Gmail's letters, in every list and on an open mail: [apps-keys.md](apps-keys.md).
- **Motion** (`Theme/Motion.swift`, owner's direction of 2026-11-17: Apple's animations, everything appearing in a
  blur reveal): one spring (`Motion.move`, 0.42 s, little bounce) for switching tabs and places, the profile switch and
  opening or closing a mail; a reveal (`BlurReveal`: 10 points of blur and no opacity to sharp and whole, 0.4 s) for
  anything appearing; a quicker blur-out (0.18 s) for anything leaving. Switching tabs, the last tab's name blurs out
  as its capsule narrows and the new one's comes into focus as it widens; the screening count reveals. A screen
  (`handOver`) only fades out while the next reveals its own parts: Home's section titles and items one after another
  (35 ms apart, none waiting more than 0.3 s; the lists are lazy since 2026-11-27, so this is only as a list first has
  rows, and a row built later as it is scrolled to is simply there: `revealsFirstScreen`; another profile keeps the
  list, so its rows come in through their insertion's blur together, not one after another), the reading view's back
  button, header and each message, a placeholder, Settings, the pairing card. The hover time reveals and blurs out in
  place. Under Reduce Motion only the opacity changes. The owner clicked through it on 2026-11-17 and said it "feels
  right"; this session never watched it run (no pointer, and the capture tool finds the window after the reveal ends).
- **The card** (`Card`): the content's frosted panel, 700 wide, rounded at the top only, running to the window's
  bottom edge.
- **The card's lists** (Home, Feed, Notifications, To reply, Pinned and Snoozed, Receipts, the Inbox page, a row's
  right-click menu): in [apps-lists.md](apps-lists.md).
- **Drag and drop onto the rail** (`Pieces/MailDrag.swift`, `Shell/RailDrop.swift`, owner's request of 2026-11-20):
  a row (Home, Receipts, Notifications with a group row carrying the group, To reply, Pinned, Snoozed, Feed post
  headers, the Inbox page) drags as a small glass pill with its sender and subject (an app-only type declared in
  `Config/Info.plist`; drags from outside are refused). The rail opens the moment a drag starts (owner's words of
  2026-11-20, "the side bar items should extend … to make drop easier"; `Pieces/MailDragState.swift`): when SwiftUI
  makes the drag item with a button held (after 6 pt of movement if made on mouse-down, so a click doesn't flash it).
  The three list buttons take the chosen tint and the one under the pointer grows to 1.1×; search, the switcher, Inbox
  and Settings dim to 45% (icons and names, fading). A drop on To reply or Pinned stacks the mail (nothing on its own
  stack) and the rail narrows 0.35 s later; on Snoozed it opens the five snooze choices in a popover (closing it
  leaves the mail) and narrows when they close; through `store.perform` with the undo strip. The drag ends on a drop,
  the row's session ending, or a watchdog that looks at the mouse every 100 ms during a press or drag and ends it after
  two looks with no button held (drops elsewhere, outside the window, Esc); then it narrows at once, unless the pointer
  rests on the rail (`Shell/RailPointer.swift` reads it from the window, rechecked every 100 ms until a hover reports).
  Over the card in a narrow window the open rail takes no drops; only its column up to the card's edge does. Rows have
  no text selection. The real gesture is covered only by tests (no pointer).
- **The mail page** (`Reading/`, Figma frame "MacBook Pro 14" - 9", node 8:961, the owner's direction of 2026-11-17):
  clicking an item opens it in the card, and the row above the card (`TopBar`) changes as the owner set out on
  2026-11-17: the chosen tab stays where it is and becomes the back button, its name kept and only its icon turning to
  the arrow in a blur (Esc too); the tabs that share an action's icon (To reply, Pinned, Snoozed) slide to the right on
  the spring and become reply later (`reply_later`), pin (`set_aside`) and snooze, their glass turning frosted as
  buttons are; archive (`done`) and more (`…`), which no tab stands for, pop in as glass from small to full size
  (`glassEffectTransition(.materialize)` and `glassPop`, no blur), and Reads, Receipts and the screening queue pop out
  the same way. Each capsule keeps its glass (`glassEffectID`) while it stays. From a tab that is itself an action's
  (Pinned), that action's button pops in on its own. Snooze and more open glass popovers (`Shell/BarMenus.swift`) whose
  rows each carry an icon (the system menus showed none): snooze offers later today 18:00, tomorrow 08:00, Saturday
  09:00, next Monday 08:00 and tomorrow if nobody has answered (`SnoozeChoice`; the menu is at least 260 pt and as wide
  as its longest choice, which a fixed 260 cut by a point, 2026-11-29); more starts with "why it's here" (for a mail
  that skipped Screening, `Thread.skippedScreening`, a second line in core's words, "Skipped Screening: a one-time code"
  (`WhyWords.skipped`), and "Let in" and "Block sender" for its sender, as a screened mail offers, when it has one
  (`WhyWords.senderChoices`; Let in left out once a sender picture shows, known-issues.md: docs/contract.md, "Skipped
  Screening"; the sample's thr_15 has it; since 0.4.0 also "Kept from your agents", `WhyWords.kept`, in an inbox agents
  may see), then "Move to feed" (`categorize` newsletter), "Move to paper trail", which opens to "As an invoice" and "As
  a receipt", "Forward" and "Label" (both disabled: forwarding comes with writing mail, and the contract has no labels),
  and "Remove" (`trash`). Each action takes the mail out of Home, so the card goes back to Home, and an undo strip
  (`UndoStrip`) at the card's foot says what happened ("Archived.", "Moved to the feed.") with Undo for six seconds;
  when the server returns the teach question, the strip asks it with Yes and No instead. In the card (`MailPage`): the
  subject (Geist Medium 16) with when on the right, the sender as "Name (address)" with initials (owner's choice of
  2026-11-20), the summary as "Sender - summary" in a white box with a #E5E5EA edge (only when there is one), then the
  mail as its sender wrote it: HTML set in Geist 12 at 75% black with underlined links (the fonts travel in the page as
  `data:`, which the policy allows, since the web view's process can't see the app's fonts), or text with its web and
  mail addresses as links. Pictures from the web show at once, through the person's server (below); a quiet 10-point
  line in the time colour above the mail says "2 trackers removed" (hover: "From HubSpot and Mailchimp"), "Pictures show
  once you let this sender in." or "Pictures from blocked senders aren't shown." (`Reading/PictureWords.swift`), joined
  with " · " (only the last keeps its full stop). When the server left out HTML over 1,000,000 characters
  (`Message.htmlTooLarge`), the text shows with "This message is too long to show as designed" first in that line.
  Earlier messages of a thread are folded to a line (who, first words, when) that opens on a click; the newest is open.
  Since 2026-12-05 (the owner's request: "sometimes I want to know to which email address this has been sent. Or to see
  other CCs") the sender line ends in the design's grey chevron, and pressing the line or the chevron opens that
  message's details under it as an accordion (`Reading/MessageDetails.swift`, `MessageDetailsWords`), on the page's
  spring; with Reduce Motion a quick fade, and the chevron flips without turning. It lists From (name and address; "you"
  only on the inbox's own sent mail, by `Message.outgoing`), then To, Cc and Bcc, each only when it names someone (Bcc
  only shows on the inbox's own sent mail, as received mail doesn't carry it): a person's name in ink and the address in
  grey, or the address alone, and the address of any of the person's inboxes tagged "you" (exactly as written; no plus
  or dot aliases; the review of 2026-12-05). A line of more than four shows three and "and N more", which opens the
  rest. Then the full date and time where the person is, the inbox it came to with its icon ("Northwind Studio ·
  hello@northwind.example", which answers which of five inboxes got it), and the List-Id when there is one. Every
  address has Copy Address in its menu (a long press on the iPhone, a right click on the Mac, a VoiceOver action); the
  Inbox line copies its address and the List line its id. The header's line opens the details of the message it shows
  (the newest someone else wrote); they come first in what scrolls, right under the bar, so a long list scrolls with the
  mail rather than filling the bar, and opening them scrolls to the top (`ScrollPosition`; another mail opens at its
  top). In a thread each open message's line has its own chevron, except that message's. An earlier message's line still
  folds it, so there its chevron alone opens the details; the newest's line opens them itself. An earlier message's
  chevron is 44 points to press and named for whose message ("Details of Maya Kim's message", "Details of your
  message"). Another mail starts closed, also one opened in place (`Navigation.open`, the code pill), and a newer
  message that folds the newest closes the newest's details (`MailPage.ownDetails` says which lines have their own).
  VoiceOver hears the line, "Expanded" or "Collapsed", and a hint; the Mac's tooltip says "Show details" or "Hide
  details". The header's line is a button now, so its words no longer select. The details' Date, Inbox and List words
  select on the Mac, where a click on "and N more" beside them still lands (`MessageDetailsHostedTests`, through
  AppKit's hit-testing); not on the iPhone, where selection took that button's taps (known-issues.md), so there the
  Inbox and List lines copy from their menus. Copy Address is on every person's line. "Reply to" shows when answers go
  somewhere other than the sender (since 0.4.0). Tried on an iPhone 18 Pro simulator and the Mac with the sample
  (`-UsualMailRecipients YES` sends thr_16 to two people and copies it to five): opening, "and 2 more", Copy Address
  (the simulator's pasteboard held the address), closing, VoiceOver's value; not with VoiceOver itself, a real trackpad
  or a phone.
- **Reading, before the mail page** (replaced): clicking an item turned the card into the email: a glass "Home" button
  (Esc too), the subject, the summary (plain text), "why it's here" (`WhyWords`: the category and who decided it, with
  a rule's or agent's reason: "Invoice, sorted by the AI", "Receipt, as your mailbox files it", "Not sorted yet"),
  then each message with its sender's initials, name ("You" for your own) and time, and its text, or its HTML on the
  card's ground (no page colour of its own, the system font at 13, remote pictures held back). Opening marks it read, so
  it is under Seen on the way back. Its drafts show under it ([apps-compose.md](apps-compose.md)); actions don't.
- **Screening** (`Screening/`, Figma frame "MacBook Pro 14" - 8", node 8:833, built 2026-11-17): the screening
  capsule at the top right is chosen, tinted and named "Screening" (elsewhere it shows how many wait), and every tab
  is plain. The card says how many new items wait ("16 New Items", 12-point bold #C7C7CC; the server's
  `counts.screened`), then one row per sender in an inbox (`ScreeningList`, by `sender`, newest first): initials,
  "Name (address)" with the time beside it in #AEAEB2, then what it is about (the summary, or the opening words; never
  the sender again), and on the right, grey as drawn, a chevron when the sender sent more, let in (✓,
  `allow_sender`) and block (✕, `block_sender`). The chevron opens the sender's older mail beneath, indented, and
  turns over; they carry no buttons, since letting in and blocking are about the sender. Both actions show at once on
  every thread of that sender (the data layer's sibling change), and the undo strip says "Let in." or "Blocked." with
  Undo. Clicking a row (its words, not its buttons) opens the mail page (owner's yes of 2026-11-17): the Screening
  capsule travels to the left and becomes the back button, "← Screening", only its icon changing, in a blur; every
  tab pops out, and let in, block and more pop in on the right as glass buttons (the grey screening icons drawn in the
  icon colour there). Letting in or blocking from the mail page goes back to Screening with the undo strip.
- **Hover and the pointer** (`Pieces/Glass.swift`, owner's direction of 2026-11-18: "should react to hover", "all
  clickable elements should change the mouse cursor to pointer"):
  - `PlainControlStyle` shows the pointing hand while a button is enabled, and tells its label when the pointer is
    over it (the `isControlHovered` environment value), so each control answers in its own way:
    - glass controls (`GlassControl`: the rail, the tabs and bar buttons) brighten: a clear one takes white at 15%,
      a tinted one goes to 45%;
    - the dark button lightens;
    - the Undo pill brightens;
    - an unpicked profile comes half-way up;
    - rows (Home, Screening's read area, earlier messages on the mail page) get a soft 3.5% highlight (`rowHover()`)
      reaching 8 points past their edges;
    - Screening's icon buttons turn the icon colour on a soft circle.
  - Link-style and system buttons take the hand with `.pointer()`. Menu rows keep their own highlight.
  - Tooltips (`Pieces/Tooltip.swift`, `.tooltip(_:edge:)`, owner's direction of 2026-11-18) replace `.help` on the
    icon-only controls:
    - the label comes 0.35 s after the pointer rests, in a blur reveal, and goes when it leaves;
    - it is a small frosted label, not glass, so it doesn't melt into the glass tabs;
    - it sits under the unopened tabs, the screening button and the mail page's buttons;
    - it sits to the right of the rail's buttons and profiles, the rail drawn above the card for it;
    - an open tab, already named, has none.
    `-UsualMailShowTooltips YES` (debug) shows them all at once for captures; placement was checked that way, the
    hover itself not.
  - Not seen on screen: nothing here can move the pointer.
- **What the server is doing** (`Shell/ActivityNote.swift`, owner's direction of 2026-11-18): a line of 10-point text
  in the window's bottom-right corner, in the right column when it has room (at least 120 points): "Fetching mail
  from {inbox}…" (or "{n} inboxes") while an inbox is fetching (`Inbox.isFetching`: `connecting`, or a first sync
  still running), with how far it has got once the server says, "Fetching mail from {inbox} · 120 of 340" (several
  inboxes add up those that have a count, "…" only when none has; 2026-11-23, `FirstSyncProgress.sum`), and "Sorting and
  summarizing · {n} left" while the AI works with threads pending (its status comes at most once a second, a first
  sync's count at most every two). No container: the words are black where the wallpaper under them is light and white
  where it is dark (`Shell/WallpaperTone.swift` reads a 160-pixel grey copy of the wallpaper and works out which part
  lies under the words in a window of that size; above 0.55 counts as light), with a faint shadow of the other colour.
  They come in a blur reveal and leave when nothing is happening; AI problems stay in Home's note.
- **An inbox that stopped syncing** (`Shell/SyncWarning.swift`, owner's words of 2026-11-25: "lets show a warning to
  user if an account stopped syncing, in the menu show a warning icon next to that inbox"): status `needs_attention`
  only; paused and connecting don't warn. The switch carries a red triangle (`exclamationmark.triangle.fill`,
  `UsualColor.danger`) at the inbox icon's top right, at full strength while the icon is faint; its tooltip and
  VoiceOver say "stopped syncing". Over every list that shows its mail (the mail stack on that inbox or every inbox;
  To reply, Pinned, Snoozed and the Inbox page), not on Settings, search or an open mail, a notice tops the card
  (`Pages`, fixed while the list scrolls): "Personal stopped syncing.", the server's `statusDetail` in three lines at
  most (Google's 265-character reason ran to six on the iPhone; Accounts and VoiceOver have it whole; without words,
  "New mail from it won't arrive here until it syncs again.", which fits every reason; for `notSyncing`, "If it stays
  like this, restart the server." added unless the words say it), and the dark button, chosen by `statusReason`
  (`SyncNotice.Action.step`, 0.1.2; the server's sorting is in [server.md](server.md)): `needsSignIn` is "Sign in
  again" for Gmail (Settings' Accounts tab, scrolled to that inbox, its Google sign-in started at once:
  `Navigation.accountsSignIn`, dropped once the tab took it and on leaving) and "Reconnect on the dashboard" for IMAP
  (the inbox's dashboard page in the browser, `MailStore.dashboardURL(inboxId:)`, whose Reconnect form takes new IMAP
  details, which the apps don't); `hostSetup`, and a reason this app doesn't know (a later server's), "Open
  Accounts", starting nothing; `providerError` and `notSyncing` "Try again". No reason (a server before 0.1.2) acts as
  a refused sign-in did. What the button does is `SyncNoticeDispatch` (`Shell/SyncRetry.swift`), out of the view.
  Try again (`SyncRetry`, the review of 2026-11-25): the server only queues a sync, so a good answer says "Asked your
  server to sync." and the button stays busy until the inbox's status, words or last sync change or 30 seconds pass
  (a change while the request is on its way ends it once the server answers: the final review of 2026-11-25);
  a refusal says "Your server couldn't be asked to sync." and why, in the refusal's red; each line is said to
  VoiceOver. The notice is one view per action (`.id(notice.action)`), so a busy button never carries over to another
  inbox's notice. Two inboxes are named, more counted, with "Open Accounts". Seen on the sample in a preview copy
  (`labs.usual.preview`) on 2026-11-25, and Google's long reason and "Sign in again" with the sample's Gmail inbox
  stopped for the check only; the dashboard and Try again buttons not pressed (the sample has no server).
  `SyncWarningTests`, `SyncRetryTests`.
- **The first run** (the onboarding session's `Onboarding/`, described in [apps-onboarding.md](apps-onboarding.md)):
  `MailWindow` shows `OnboardingView(session:)` over the whole window, with no rail or tabs, while
  `Onboarding.isNeeded(store)`: once the server has answered, while it has no inbox, no AI key, or this Mac hasn't
  finished the first run with it. Before a Mac with no copy hears from the server, only the wallpaper shows
  (`MailWindow.Stage`). The store runs underneath either way. Sign in with Google's button (`GoogleSignInStep`) is
  also used in Settings. Since 2026-12-03: IMAP, every AI service the server takes, and the set-up code.
- **Settings** (`Settings/`, owner's request of 2026-11-20 for tabs; the coordinator's approved spec): its own stack,
  the top row only its five glass tabs, Accounts · AI · Appearance · Blocked · About
  (`SettingsTab.swift`; icons user-account, ai-magic, paint-board, user-block-01, information-circle from the
  Hugeicons free set); the chosen one lit with icon and name, the others named once the card is its full 700 wide
  (windows from about 840), icons with tooltips below; the tab remembered for the session in `Navigation`. No tab
  title; one file per tab, `SettingsView.swift` a small shell. Since 2026-11-25 (the owner's words: "the settings
  pages are not structured both in mac and iphone, I mean the titles and items are not balanced and have no good data
  architecture. also the buttons and controls in iphone should be mobile friendly and should be different than mac
  os") each tab is a grouped `Form` of sections (`SettingsView.page`, `group(_:footer:)`): a section's title over its
  rows, a row a name at the left and its value or control at the right (`SettingsView.row`), actions as the
  system's buttons (`SettingsView.action`; Disconnect in red, alone), and the explanations as the section's footer.
  The system draws it each platform's way: on the Mac as System Settings, grouped boxes at the app's 12 points; on
  the iPhone inset rows a finger can press at 15 points (`SettingsType`), full-size switches, menus and whole-row
  buttons. Seen on the sample in both preview copies the same day.
  - **Accounts** (`AccountsTab.swift`): the inboxes, each with its icon picker (`InboxIconPicker.swift`, the contract's
    fourteen icons; a save waits for the server, a refusal shows in red), name, address, state ("Needs you" and the
    reason in red, and the notice over the lists, above; while a first sync runs, core's "Fetching your mail · 120 of
    340", `InboxWords.status`) and, for Gmail, "Sign in with Google again…"; for an IMAP inbox whose Sent folder the
    server found none of (`sentFound: null`, 0.2.0), core's `NO_SENT_FOLDER_WORDS` in red and "Open its connection
    details on the dashboard" (the inbox's dashboard page, which names the folder; the apps don't change an inbox's
    credentials); "Add a Gmail account…", or "Add a mailbox…" where the server takes IMAP (the shared sheet,
    `Shell/AddMailbox.swift`); the paired server, its password (`ServerPassword.swift`, 2026-11-24: "Password set …" or
    "No password yet", and "Set a password…"/"Change the password…" opening two secure fields inline, saved with `PUT
    /v1/owner/password`; since 2026-11-25 a Password row, "Set 24 Nov 2026" or "Not set", "Not known" when `GET
    /v1/owner` can't be read; over plain http to a local network it says to set the password from a device on https, the
    server's machine or Tailscale) and "Disconnect from this server…" at the foot. It doesn't set the AI key; if it ever
    does, it must first show the server's disclosure, as onboarding does. In the sample (2026-12-03), the Server section
    is the row "Address: Sample data, no server" alone: no password, nothing to disconnect.
  - **AI** (`AITab.swift`, `AIUsageSection.swift`, `UsageTable.swift`, `BrowserAgentSection.swift`): Service (the
    connection, by the name the server's list of services gives it, else core's, "OpenRouter" since 0.2.0, then a row
    per job with its model), Status with how many wait, and Usage: the period in the system's
    segmented control ("Today", "7 days", "30 days"), on the Mac one table of requests, tokens and cost per job, on the
    iPhone a row per job and one for the total ("not reported", "at least …"), asked of the server while Settings is
    open, at most every 5 seconds, hidden until it answers. Then **Unsubscribing** (2026-11-27, the owner's request;
    docs/contract.md, "Unsubscribing"), on a person's device only (where the AI's settings are): the optional browser
    agent, Browser Use, that opens a sender's unsubscribe page when their mail offers nothing cheaper. Without one: a
    line saying it is optional and only for a page, "Get a key from Browser Use" (cloud.browser-use.com), core's
    `BROWSER_AGENT_DISCLOSURE` word for word above the field (`BrowserAgentDisclosure`, "What Browser Use is sent" and
    its four lines, checked against core/src/unsubscribe.ts by a test), the key in a secure field and Save
    (`PATCH /v1/ai` with `browserAgent`; the field is emptied as it is sent; `BrowserAgentSetup`). With one: a Browser
    Use row, "Working", "Key refused", "Out of credit" or "Unavailable", the server's `detail` under it as it is (else a
    line of its own unless it works), and "Remove the key" in red (`browserAgent: null`). A refusal shows in red in the
    section, without the key, not over the lists. Built for the Mac and the iPhone (Settings is shared) and tested on
    its words and its store calls; not run against a server yet.
  - **Appearance** (`AppearanceTab.swift`, `Shell/Background.swift`, `BackgroundPicture.swift`), an app setting on
    this Mac: "Choose a picture…" (the system picker; the sandbox's user-selected read-only entitlement) copies it at
    once into Application Support/UsualMail/Background, its first frame, at most 3840 px on the long side, JPEG or
    PNG; an undecodable file is refused in words and nothing changes. "Use the default" removes the copy. "Soften the
    background" (off by default): a 10-point blur and 12% black. A small square preview, 96 points on the Mac and 88
    on the iPhone (the owner's words of 2026-11-25: "make it square"; it had followed the window's shape, 200 wide,
    and on the iPhone ran down the page). `WallpaperTone` is rebuilt from the
    picture and the softening; a busy picture's worst case is about 3.1:1, so the corner note gets a stronger halo.
  - **Blocked** (`BlockedTab.swift`; kit `BlockedSenderList`, `MailStore+Senders.swift`, `APIClient+Senders.swift`):
    the server's blocked senders in the profile, newest block first: initials, name and address, the inbox under all
    inboxes (the address kept whole and the inbox's name cut at its end on a narrow screen, since 2026-11-29; cut as one
    line in its middle, the iPhone lost the sender's domain), "Blocked 12 Nov by you · 3 messages since" (by the agent's
    or rule's name; no count for zero), Unblock (`POST /v1/senders/allow`; "Unblocked." with Undo, no strip when no
    record came back). `sender.changed` keeps it current; it reloads on reconnect. "No blocked senders."; the server's
    explanation once under the list. Under a sender the person unsubscribed from (2026-11-27;
    `BlockedSender.unsubscribe`, moved on by `unsubscribe.changed`), one quiet line (`BlockedWords.unsubscribe`):
    "Unsubscribing…"; once done, "Unsubscribed" (one-click), "Asked by email to stop" or "Unsubscribed by Browser Use";
    "Their page is left to open" with a secondary "Open their page" (the system's browser, only on the tap, only an
    https page: `Unsubscribe.page`); when it failed, the server's `detail` as it is. Tested on its words; not seen with
    a server's answers yet.
  - **About** (`AboutTab.swift`): the manifesto (`WelcomeStep.manifesto`, as it is), mail.usual.dev, the source link
    (`ProjectLinks.repository`) shown now that the repository is public, the app's version and build, and the
    server's and API version (`/v1/info`; "Sample data, no server" in the sample). Since 2026-12-03 (the onboarding
    release), **Licence** (Usual Mail, AGPL-3.0-only: "Usual Mail is free software: you may share and change it under
    the GNU Affero General Public License, version 3 only. It comes with no warranty."; no copyright line, its holder
    not settled) and **Acknowledgements** of what the apps ship from others (`Acknowledgements.swift`: GRDB.swift
    7.12.0, the Swift project's code and Rails' inflections inside it, the fonts, Hugeicons, the wallpaper), each row
    opening its full text, offline, in a sheet (`LicenceSheet.swift`); where each text comes from is in
    [apps-tests.md](apps-tests.md) (`AcknowledgementsTests`). Not the server's npm packages nor SF Symbols, which the
    apps don't ship. Not seen on screen.
- **Pairing** (`Onboarding/PairingView.swift`): a frosted card on the wallpaper: the Prociono wordmark, one
  line, the server's address and the code, a black "Pair" pill (`DarkButtonLabel`, shared with Sign in with Google);
  the problem in words. The onboarding session is turning it into Welcome, then the choice of server, then this.
- **Looking around with sample mail and pairing links** (2026-12-03, the onboarding release): before pairing, the
  mail window on the visitor's sample, in release builds too, with a marker that leads back to pairing; and
  `usualmail://pair` links that fill in "Connect to your server". Both in [apps-onboarding.md](apps-onboarding.md).
- **Mail page edges** (`Reading/ReadingView.swift`, owner's direction of 2026-11-18: Apple's native effect): the
  header (subject, when, who) is pinned as a bar over the scroll view (`safeAreaBar`), and the summary and the mail
  scroll beneath it under the system's own scroll edge effect in its default style
  (`scrollEdgeEffectStyle(.automatic, for: .top)`), so no line shows at rest (owner: "hide the line"). Measured on
  the captures: the `.soft` style draws the header area a shade lighter with a dark one-pixel line along its foot
  even at rest; `.automatic` draws nothing at rest and that backing and line only once mail lies under the header,
  as under a toolbar. Hiding the effect removes the line for good but leaves mail showing behind the header's words.
  Tried and removed the same day at the owner's word ("looks awful"): stacked materials, then a private-API variable
  blur (`CABackdropLayer` with `variableBlur`) in several tunings. Nothing at the bottom edge.
- **HTML mail** (`Thread/HTMLMail.swift`, `Thread/HTMLMailView.swift`): kept from the first build (the sanitizer's
  output in a locked-down web view). New: a transparent page, 13-point text, no outer margin, and on the Mac the web
  view draws no background of its own (WebKit's `drawsBackground`, set only when WebKit answers to it). No scroll
  bars anywhere in a mail (`*::-webkit-scrollbar{display:none}` and `scrollbar-width:none` in the base style, owner's
  direction of 2026-11-18); a part wider than the card still scrolls sideways. The web view
  is as tall as its page, so on the Mac it hands scrolling up and down to the mail page around it
  (`MailWebView.scrollWheel`); WebKit kept those events, so the page didn't scroll with the pointer over a mail
  (owner's report, 2026-11-18). Sideways scrolling stays with a mail wider than the card.
  - **Pictures through the server** (owner's choice of 2026-11-18, "what HEY does"; `docs/contract-pictures.md`):
    the server's HTML holds no web address for a picture, only `/v1/messages/<id>/pictures/<picture id>`, and drops
    trackers and remote fonts. `HTMLMail.document(for:)` maps this message's paths (in `img src`, `background`,
    style attributes with `&quot;` and `<style>` url/image-set) to `usualmail-attachment://picture/<id>/<picture id>`;
    another message's path, or a malformed one, stays as it is and loads nothing. The page's policy is always
    `img-src usualmail-attachment: data:` and `font-src data:`, never http or https. `AttachmentSchemeHandler` serves
    a picture only for the message on show and only an id its HTML shows, fetched with the device's token
    (`APIClient.picture`), with the server's Content-Type; a 404, 502 or no connection fails it, and WebKit shows the
    alt text or the empty space. The web view reloads when the message's HTML changes, so letting a sender in brings
    its pictures. The "Show them" bar is gone. An app from before shows no web pictures from such a server, and this
    one none from an older server: update both together.
- **Launch options, debug builds only** (`Shell/LaunchOptions.swift`, `LaunchOptions.current`): `-UsualMailSample
  YES` shows core's sample with no server (`SampleMailView`, `Shell/SampleMail.swift`; offline, so opening doesn't
  stick; no marker, so captures look as a paired app does);
  `-UsualMailPairServer <address> -UsualMailPairCode <code>` pairs at launch when the Mac isn't paired (`pairIfAsked`);
  `-UsualMailPlace home|reads|receipts|reply|pinned|snoozed|screening|search|inbox|settings`, `-UsualMailInbox <id>`
  (the profile) and `-UsualMailThread <id>` (read in the card) say where the window opens; `-UsualMailWindowSize
  <w>x<h>` gives the window that content size once it opens; `-UsualMailSettingsTab
  accounts|ai|alerts|appearance|rules|blocked|about`, `-UsualMailRule new` or a rule's id (the sheet for
  `-UsualMailThread`'s sender, 0.4.0), `-UsualMailSearch <text>` (searched at once, never Ask or older mail),
  `-UsualMailRailOpen YES` (the rail held open), `-UsualMailRead thr_8,thr_4` (those sample threads read, for the Feed
  with nothing new) and `-UsualMailArrive thr_8` (done at launch, then brought by a `thread.changed` three seconds
  later, for the Feed's "new posts" capsule; both 2026-11-29); `-UsualMailRecipients YES` (thr_16 sent to two and
  copied to five, for the mail page's details; 2026-12-05). They exist so screens can be looked at and captured on a
  Mac where nothing may drive the window.
  - The sample option, pairing at launch and the sizing are inside `#if DEBUG`; in a release build
    `LaunchOptions.current` reads nothing (a Release binary held none of the option names, 2026-11-17). The sample's
    window (`SampleMailView`) and the visitor's sample (`SampleData.visitor`) are in every build since 2026-12-03.
  - The pairing code is used once and kept nowhere: not in a file, not in a log. It is visible in the process's
    arguments while the app runs. Only the token pairing gives is saved, in the Keychain.
- **Removed on 2026-11-17** (kept outside the repository as a backup in the session's scratch area, which a reboot may
  clear): Now, Brief, Handled, Drafts, the inboxes and their pages, the credentials sheet, rules, compose and the reply
  sheet, search, the old thread view and its actions, the status strip and Undo, the menu commands and shortcuts, the
  hats and the four pieces' views, the words for them, the iPhone tabs and previews. The data layer behind them
  (actions, undo, drafts, credentials, rules, search) is still in `UsualMailKit`.

### App target

`App/UsualMailApp.swift`, target `UsualMail`, bundle id `labs.usual.UsualMail` (`Config/Shared.xcconfig`): one
`Window` with a hidden title bar, light, 1512 × 982 by default, and in debug builds the launch options. macOS 26,
Swift 6 language mode. The iPhone app is the target `UsualMailPhone` (`AppPhone/`, `Config/Phone.xcconfig`), with the
notification extension `UsualMailPhoneAlerts` inside it (`AppPhoneAlerts/`, `Config/PhoneAlerts.xcconfig`). Since 0.4.0 the
Mac app goes on running when its window is closed ([apps-alerts.md](apps-alerts.md)).

## How to build and check

```sh
apps/scripts/check.sh          # format lint, both packages' tests, the Mac and iPhone builds (unsigned)
apps/scripts/check.sh --fast   # without the builds (`macos` or `ios`: one build alone)
apps/scripts/copy-sample.sh    # after core/fixtures/sample.json changes
```

- Xcode 27.1, Swift 6.4. The first build needs the network once, to fetch GRDB.
- Keep the Mac unlocked while the tests run: one test saves, reads and deletes a Keychain item.
- `SampleFreshnessTests` fails when the bundled sample differs from core's. Run `copy-sample.sh`.
- Format with `swift format format --in-place --recursive` on the same paths `check.sh` lints.
- To sign or run on a device, copy `Config/Local.xcconfig.example` to `Config/Local.xcconfig` (gitignored).

**Build and launch the Mac app by hand** (2026-11-18): `scripts/run-mac.sh` builds Debug signed with this Mac's
"Apple Development" certificate and opens it. A plain `xcodebuild` of Debug signs the same way through the gitignored
`Config/Local.xcconfig`. Every build then keeps one signature, so one "Always Allow" at the Keychain prompt lasts.
Never pass `CODE_SIGN_IDENTITY=-`, `CODE_SIGN_STYLE` or `DEVELOPMENT_TEAM` for a build that gets launched: an ad hoc
build brings the password prompt back. Only `check.sh`'s unsigned build, which launches nothing, may skip signing.

```sh
cd apps
scripts/run-mac.sh                                                    # build, sign, quit the old one, open
open build/DerivedData/Build/Products/Debug/UsualMail.app --args -UsualMailSample YES   # the sample, no server
```

Several sessions launch the owner's app: say so to the others before launching, and reopen it at 1512 × 982 on the
owner's own server when a capture is done.

In zsh, pass each launch option as its own words; a variable holding `-UsualMailSample YES` arrives as one argument
and the app then shows pairing. The app's data lives in its container, `~/Library/Containers/labs.usual.UsualMail`.

**A download outside the App Store** (since 0.2.0): `scripts/mac-download.sh` archives the Mac app in Release, exports
it signed with the team's Developer ID (the resource bundles' development signatures taken off first and every
signature checked to be the app's own afterwards, as for TestFlight: `scripts/mac-signing.sh`, which both scripts
source), has Apple notarize it through the account Xcode is signed in with (since 0.4.0; an App Store Connect API key
in `ASC_KEY_PATH`, `ASC_KEY_ID` and `ASC_ISSUER_ID` does it too, for a machine without that account), staples the
ticket, asks Gatekeeper (`spctl`), and zips it as `build/Download/UsualMail-<version>.zip` with its SHA-256, for the
GitHub release and the Homebrew cask. First run for 0.2.0 (2026-12-03) from `8c616cb`, the commit tagged `v0.2.0`:
build 202612032158, every signature the Developer ID's own, notarization accepted, the ticket stapled, Gatekeeper
"accepted, source=Notarized Developer ID"; a 17 MB zip of a universal app (arm64, x86_64, sandboxed, hardened runtime,
macOS 26 or later), on the release with its checksum. The cask `usual-mail` in `usual-labs/homebrew-tap` installs it
(`brew install --cask usual-labs/tap/usual-mail`); its address and checksum were checked with curl, `brew style`
passed, and nothing was installed on this Mac. Not yet opened on a Mac that downloaded it. For 0.3.0 (2026-12-05) from
`3ddbf3d`, the commit tagged `v0.3.0`: build 202612052014, notarization accepted, the ticket stapled, Gatekeeper
"accepted, source=Notarized Developer ID"; the same kind of 17 MB universal zip, on the release with its checksum
(SHA-256 `cd16175367e55420d72270ec36560f2813108aa9cfe4b44130334078fb6e0b46`). The cask moved to 0.3.0 in
`usual-labs/homebrew-tap` (`23b44c3`): the release's address checked with curl, the downloaded zip matching the
checksum, `brew style` passed; nothing installed on this Mac. For 0.4.0 (2026-12-26) from `c6b6753`, the commit tagged
`v0.4.0`: build 202612251240, notarized through Xcode's account, the ticket stapled, Gatekeeper "accepted,
source=Notarized Developer ID"; the same kind of zip, on the release with its checksum (SHA-256
`3f84ab4a9f002d4649f356610565a339478c61e5e39c761fc0570651607491fd`). The cask moved to 0.4.0 (`158d3c7`), checked the
same way. For 0.5.0 (2026-12-30) from `c174e90`, the commit tagged `v0.5.0`: build 202612292233, notarized and accepted as before
(SHA-256 `5c91bf981f21b556f393b96fc0a0a208f15baa0ed2021dd23d6ec8c7b29472f5`), fetched back from the release and checked;
the cask moved to 0.5.0 (`d2bcbc0`), `brew style` passed. For 0.6.0 (2026-12-31) from `8fe2c44`, the commit tagged
`v0.6.0`: build 202612311743, notarized and accepted, its signature allowing the microphone
(`com.apple.security.device.audio-input`; SHA-256 `4c298417938318dcd2bfa7f0b88c3051dad51e6b1aa5ae8cf5e1a7c4560c365e`),
fetched back from the release and checked; the cask moved to 0.6.0 (`dac48cf`), `brew style` passed.

Earlier check runs are in [apps-tests.md](apps-tests.md).

## Structure

```
apps/
  UsualMail.xcodeproj     hand-written; App is a synchronized group; both packages are local
  App/, AppPhone/         the Mac's @main app, the iPhone's; each with its icon and privacy manifest
  AppPhoneAlerts/         the iPhone's notification extension, which opens a sealed alert
  Config/                 xcconfigs (iOS.xcconfig: both iPhone targets', Phone.xcconfig and PhoneAlerts.xcconfig each
                          one's own), Info.plist (ATS), entitlements
  Packages/UsualMailKit/  Models/ API/ Events/ Storage/ Store/ Pairing/ Sample/ Resources/sample.json; and the small
                          module UsualMailAlerts, all the extension links
  Packages/UsualMailUI/   Theme/ Pieces/ Shell/ Phone/ Home/ Reading/ Screening/ Lists/ Onboarding/ Settings/ Alerts/
                          Thread/ Resources/Assets.xcassets, Resources/Licences (the About tab's texts)
  scripts/                check.sh, copy-sample.sh, run-mac.sh, testflight.sh (either app), mac-download.sh (the
                          notarized Mac download), mac-signing.sh (what those two share), make-app-icon.sh and
                          make-tour.sh (the onboarding tour's clips, with tour/)
```

## Tests worth knowing

In [apps-tests.md](apps-tests.md).

## Decisions

The data layer's decisions are in [apps-kit.md](apps-kit.md) ("Decisions").

- **The look is the Figma design's,** with the design package's fonts. Its sizes and colours are written in
  `Theme.swift` and the views, since the design package's tokens don't hold them yet.
- **HTML mail is held back twice:** the server's sanitizer, then the web view's settings and the page's policy.
  The page never reaches the web; pictures come only through the person's server.
- **One Mac window,** since it holds the live connection.

## What the design package lacks for the new design

- The design's icons (search-01, circle-small, male-02, building, briefcase-07, archive-04, settings-01, home-02,
  carousel-vertical, invoice-01, message-circle-reply, pin, notification-snooze-01, entrance-stairs) and its
  wallpaper live in the apps' own asset catalog. Checked on 2026-11-23: all 38 icons there then were Hugeicons' free (MIT)
  drawings (`male-02` with a grey fill added); the wallpaper is a free Unsplash photo under the Unsplash License
  (settled 2026-11-24, [decisions-licence.md](decisions-licence.md)).
- Its sizes (10 and 12 point text, 16 point icons, 32 point controls), colours, the six avatar pairs and a bold
  Geist (the package ships up to semibold).
- **The package identity is `swift`** (from the folder name).

## Where the contract is awkward for a client

- **Removal is only by absence** (or `thread.removed`, `draft.removed`, `inbox.removed`, `rule.removed`); a
  changes-since route (open question 1) would replace the full refresh and the watch.
- **What needs a look never shrinks:** a failed record stays failed, and nothing lets a person mark it seen (the
  contract now says so; still an open question). The app shows the newest 200 from the server, plus any the copy
  holds.
- **A trashed thread kept for its record can go stale:** if it is taken out of the trash elsewhere while no event
  reaches the device, no list the refresh reads has it unless its record is on Handled's newest page.

## Not done

- **Archived mail (the owner's decision of 2026-11-19):** "archived mails only appear in search box later. when we
  implement". No list shows done mail, the Inbox page included ("like Gmail's inbox"); search, built since, is the only
  way to it (its Archived chip, [apps-search.md](apps-search.md)). So the Inbox page has no "include archived" switch
  planned.
- Screens for approve and new credentials (the data layer has them); offline and problem messages (recorded, not
  shown); dark mode. Writing mail is in [apps-compose.md](apps-compose.md).
- Choosing a profile's order (`InboxPatch.position` exists; no server change needed); changing the first sync's
  window in Settings (`updateFirstSync(days:)` exists; onboarding uses it).
- Actions taken offline are taken back, not queued (data layer).

## Onboarding is another session's (2026-11-17)

At the owner's request a second session, "Usual Mail onboarding experience", works on the first run (getting a
server, pairing, Connect Gmail, the AI key and consent per inbox, first sync, arriving in Home). Nothing was
committed then and there was no branch, so the two sessions split by file:
- **Its own:** `UsualMailUI/Onboarding/` (the pairing card, Connect Gmail and `GoogleSignInStep`), `GoogleSignIn.swift`,
  `GoogleSignInFlow.swift`, `GoogleSignInTests.swift`, test files named `Onboarding…`, and its notes in
  `apps-onboarding.md`.
- **Everything else here:** this session's. Changes elsewhere are asked for first.

The split, today's onboarding and the working rules are in the sessions' shared notes (`apps-onboarding-split.md`).
Agreed since:
- `MailWindow` shows its `OnboardingView` over the whole window (no rail or tabs) while
  `Onboarding.isNeeded(store)`; wired 2026-11-17 evening, replacing the old "Connect your mail" card.
- Its tour's clips are this package's `Resources/tour-mac-*.mp4` and, for the iPhone, `tour-phone-*.mp4`
  ([apps-onboarding.md](apps-onboarding.md)).
- The pairing words above are the owner's.

## Runs on this Mac

What was seen when the app ran (the sample, the demo server, a real server with the owner's Gmail, the Keychain prompt
after each rebuild) is in [apps-runs.md](apps-runs.md), and what was never seen under its "Not verified".
