# Apps: the Mac's trackpad (row swipes and the pull)

Split out of [apps.md](apps.md) on 2026-12-01 to keep it under 500 lines: two fingers on the Mac's trackpad swiping a
row and pulling a list down to check for mail, as a finger does on the iPhone ([apps-phone.md](apps-phone.md)). The
lists themselves are in [apps-lists.md](apps-lists.md); the choices behind both are in
[decisions.md](decisions.md) ("the iPhone's row swipes on the Mac's trackpad", "pulling a list down on the Mac").

## Swiping a row

2026-12-01; the owner's words: "also the swipe controls on iphone should also be on mac. user can swipe with
trackpad"; sharpened after its review and the re-check the same day.

- **What:** the iPhone's row swipes (`SwipeRow`, apps-phone.md) on Home, the Feed, Receipts and Notifications, with
  the same settings, now in the Mac's Settings, Appearance ("Swiping on Home"…, kept on this Mac; "two fingers on the
  trackpad, or one on a Magic Mouse"), the same thresholds (`SwipeDrag`: 88 points to act, resisting past 132, never
  past 200), the same box behind the row, the same actions and questions, and the Force Touch trackpad's tap at the
  threshold.
- **The input:** `TrackpadPan` (`Home/TrackpadSwipe.swift`): one local monitor of the app's scroll events, held while
  any row can be swiped. `TrackpadScroll` reads an event (a trackpad's: precise and with phases; a mouse's wheel only
  scrolls; the fingers' way, with natural scrolling or without). `TrackpadRouting` (no AppKit, tested) gives a
  gesture that begins over a row to that row, holds it weakly, and tells a row still out when another gesture begins,
  or when it leaves the window, to go back.
- **Deciding:** `TrackpadSwipeTracker` decides after 10 points (the first events are the noisiest about their way):
  more than 1.2 times sideways as up or down, the row's; otherwise the list's. A row's gesture that turns more than
  twice as far up or down, counted from the gesture's start, while the row has stayed within 20 points of its place
  the whole gesture goes back to the list; one that went farther keeps it, even swinging back through its place to
  the other side, as a finger does on the iPhone (the re-check). A flick counts only after 26 points of travel, so a
  brush does nothing.
- **The list:** what the row takes, its momentum included, the list still gets with every delta 0, also after the
  row has left the window by its own swipe (a flick that archives a row in Receipts or Notifications).
- **Which row:** the innermost under the pointer in the part the list shows (`visibleRect` cut to its bounds),
  unless a shield is there or a mail that keeps its sideways scroll.
  - Shields (`trackpadSwipeShield`): the undo strip, the rail at its open width, the Feed's "N new posts" capsule;
    only their frames, from `onGeometryChange`, as a view of AppKit's inside the rail changed how it renders.
  - A mail (`MailWebView.keepsSideways`): its page, measured with its height, wider than the card; a part of it that
    scrolls sideways on its own, wider inside than out with `overflow-x` auto or scroll, the search ending at the
    first; or not measured yet, again from the moment a new page starts to load, a late answer for the page before
    being dropped. The review found a wide newsletter's body in the Feed swiping its post.
- **Snooze and the questions:** snooze's times come in a popover at the row with the mail page's own `SnoozeMenu`;
  block's and unsubscribe's questions in an alert (an action sheet on the iPhone) whose Cancel is the system's:
  Escape cancels, and Return presses nothing, the red button being destructive. The review's fix had made Cancel the
  default (`.keyboardShortcut(.defaultAction)`), which gave it Return and took Escape away; the re-check read the
  alert's keys and it is gone, on the iPhone's sheet too. VoiceOver keeps the actions.
- **Tested:** `TrackpadSwipeTests` (the tracker's thresholds, speed window, hand-back counted from the start, a swing
  back through the row's place, flick travel, cancels, momentum, a removed row's momentum still held; the routing
  with fake rows; AppKit's phases, precise deltas and empty copies from `NSEvent(cgEvent:)`; a wide mail) and
  `TrackpadHostedTests` (in offscreen windows: the question's keys as AppKit draws its alert; a row leaving the
  window mid-swipe through `TrackpadSwipes.shared`; which mail keeps the gesture; WebKit's own measure of a mail of
  text, a 1,400-pixel one, a `pre` with `overflow-x: auto` and a cut-off wide part; a late answer dropped; the Feed's
  capsule's shield; since 2026-12-05, a header drawn over a wide mail is what AppKit finds there, so a Feed post's
  header stuck over its own wide mail still swipes the post).
- **Seen** on this Mac with synthetic trackpad events posted to a sample-mode preview copy (`-UsualMailSample YES`;
  `-UsualMailWide YES` widens the Feed's first post to 1,400 pixels): a right swipe on a Home row opened the snooze
  popover; a left swipe showed Seen; a short one sprang back; an up-and-down gesture left the row; a narrow Feed post
  moved header and body together from its HTML; over the wide post's body nothing moved, from its header it swiped;
  Return in "Unsubscribe from Coffee Roasters Monthly?" cancelled it, while Cancel was the default (since the re-check
  Return presses nothing there and Escape cancels: read from the alert in the tests, not seen in the app).
- **Not seen:** a real trackpad or Magic Mouse (posted events carry no window, so the app places them by their
  screen point), the list's own scroll with posted events (they reach no list even without this change), the
  shields, and the wide mail's own sideways scroll.

## Pulling a list down to check for mail

2026-12-01; the owner's words: "also pull to refresh?", after the row swipes; polished after its review.

- **What:** the iPhone's pull (apps-phone.md) on the same lists (Home, Screening, the Feed, Notifications, Receipts,
  the Inbox page, To reply, Pinned and Snoozed; `checksForMail` in `Pages`, on both), the same
  `MailStore.checkForMail` and the same words when the server couldn't be reached.
- **How:** SwiftUI's `refreshable` draws nothing on the Mac, so `pullsToCheck` (`Shell/ListPull.swift`) reads the
  list's own scroll: how far its rubber band is pulled past the top (`onScrollGeometryChange`, the room above the
  first row taken off) and whether the fingers are on it (`onScrollPhaseChange`: `tracking` or `interacting`; once
  they leave, the scroll is `decelerating` while the band springs back). As the iPhone's control, it checks the
  moment a pull passes 36 points, once a pull, not on letting go: the check starts as soon as the pull asks for it.
  A pull ends when the fingers leave or the list is back at its top; a pull meanwhile asks nothing more until the
  server has answered. A flick that bounces at the top is `decelerating`, no fingers on the list, and never checks; a
  mouse's wheel has no rubber band.
- **The threshold:** in the tests' events the band gives about a point for every 15 points scrolled, so 36 points of
  band is about 520 points of scrolling. Whether that feels right on a real trackpad is for the owner's pass to say;
  if it feels heavy, about 24 points (roughly 350 points of scrolling) is the fallback.
- **One capsule at the top** (`TopWord`, `Shell/TopWord.swift`; the review of `842aac1`: four capsules shared one
  place, 12 points under the top). It says one thing at a time: "Checking for mail…" with a spinner while a check is
  under way, then a pull's "Pull to check for mail" (past 6 points; none while a check is under way), then why the
  server couldn't be reached (for five seconds, or until tapped). The Feed's "N new posts" gives way to any of them
  (`NewPostsCapsule.shows`, from `topWord` in the environment). All four share one look (`topCapsule`). VoiceOver
  hears "Checking for mail…" as a pull starts a check, at a low priority, after what it is saying; then why the
  server couldn't be reached, if it couldn't. On the iPhone the system's control shows the check, so its capsule only
  ever says why the server couldn't be reached.
- **Tested:** `ListPullTests` (the threshold, once a pull, the fingers, the list scrolled down, the quiet first
  points, no words while a check is under way, the capsule's order, the low-priority announcement; in a window,
  AppKit's own rubber band pulled by phased trackpad events with real times: a long pull checks and the next one
  again, a short one doesn't, a two-row list pulls too, the room above the first row isn't a pull, the other way does
  nothing, a flick from 250 points down that bounces past the threshold doesn't (waiting for a quiet main thread, and
  flicking again until a bounce passes; `ListPull.fingersOn` alone too), and the pages' own modifier over a
  server held waiting asks for one sync per inbox until it answers, its top saying the pull, then the check, then
  why it failed). Not tested: the Feed hiding its capsule in the window (`shows` is tested alone).
- **Not seen:** a real trackpad, or the capsule in the app (posted events don't scroll the lists).
