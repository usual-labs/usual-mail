# Apps: the Mac's keys (`Keys/`, `Lists/ListCursor.swift`)

Going through mail with one key at a time on the Mac, with Gmail's letters (0.4.0). The iPhone hears none of them.

## What a person sees

| Keys | What they do |
| --- | --- |
| J and K, ↓ and ↑ | The next row and the one before; with a mail open, J and K go on to the next mail |
| O, Return | Opens the row: a mail, or a draft in its composer |
| U, Esc | Back to the list, and from a sender's page; in a list, Esc lets go of what is picked, then puts the mark away |
| X | Picks the row, or lets it go ([apps-bulk.md](apps-bulk.md)) |
| ⇧↓, ⇧↑ | Picks the next row too, or the one before |
| ⌘A | Picks every mail in the list |
| Space, ⇧Space, Page Up and Down, Home, End | Move the page |
| E, B, S, T | Archive, snooze, pin, reply later; S and T again take it back |
| ⇧T, ⇧I, ⇧U, # | A task or not, read, unread, Trash |
| Y, N | In Screening: let the sender in, block |
| R, A, F, C | Reply, reply all, forward, new mail |
| Z | Takes back the last thing done here, then the one before it, up to twenty |
| G, then a letter | Goes to a page: G H to Home, G T to To reply (`MailKey.places`) |
| / and ? | Search, and the list of all these |

- **Nothing is marked until a key is used.** The first J or K marks the first row in sight. The mark is the grey ground
  search's results have.
- **A letter acts on what is picked, else on the open mail, else on the marked row,** a group's row on every mail in it,
  in Screening on the sender. It does what the bar's buttons and the row's menu do. Where they don't offer it, the Mac
  beeps.
- **The next row takes the mark** when one is archived, so "E E E" sorts three mails.
- **B asks when** (`KeysPanel`): the bar's times, each with a number; J, K and Return choose too.
- **Z says what it took back** in the strip ("Undone: Dinner on Saturday"), or that something changed the mail since. A
  mail just sent and still held comes back to its composer.
- **In the Feed** J and K bring the next post to the top, and the letters are about the post there. Posts gone by this
  way are marked seen as if scrolled by hand.
- **Off switch:** Settings › Appearance › Keys, "Sort mail with single letters". The arrows, Return, Space, Esc and the
  menus' shortcuts stay.
- **Where to find them:** ?, Help › Keyboard Shortcuts, Settings, and each control's tooltip ("Archive (E)").
- **The Message menu** (⌘R, ⇧⌘R, ⇧⌘F) answers the marked row as well as the open mail.
- **While a reply is said** (0.6.0; [apps-speaking.md](apps-speaking.md)) its card has the keys: Return has it written,
  Space pauses and goes on, Esc closes it. J, K, the arrows and the page keys still move the mail behind it; the other
  letters do nothing.

## How it holds together

- **From key to deed:** `KeyWatch` hears the window's key presses before anything in it → `PressedKey` (what was
  pressed) → `MailKey` (what it asks for) → `KeyStep` (what the window does for it at a `KeyPlace`: the page, the mail,
  what is offered) → `KeyHand` (does it). `KeyDesk` holds an open panel, and a G waiting for its letter (1.5 s).
  `KeysInWindow` puts them on the window. The middle steps are plain values, tested without a window.
- **When it listens:** not while a field is edited, nor with a sheet, a menu or a popover open. In full screen AppKit
  puts the title bar in a child window of its own, which counts as nothing open. Keys with ⌘ or ⌃ are the menus'. A
  letter is the one the keyboard gives the menus' shortcuts, so the keys work on a Russian or Persian keyboard; a sign
  (#, /, ?) is what is typed, wherever the keyboard has it.
- **Held down,** a key only moves; one that changes a mail does it once.
- **`ListCursor`** knows the list's rows, in order, and which one the keys are on. Every list tells it (`listRows`), and
  draws the mark (`chosenGround`). Its rules make sure no letter lands on a mail nobody chose:
  - a row scrolled out of sight isn't acted on; the next J starts at the first row in sight;
  - a row that goes by itself (archived on the phone) leaves nothing marked; its place stays for the next J;
  - a row that moves by itself keeps the mark;
  - a row the person acted on or opened passes the mark to the one in its place. If it is still there two seconds later,
    it is an ordinary marked row again.
- **From an open mail** J goes on through the rows of the list it came from. A mail that went to "Seen" as it was opened
  is remembered with its place, so J goes on from there, not from "Seen". A list comes back with the row in sight; the
  Feed starts at the post itself (`startsAt`, `FeedSeen.readOn`), since bringing it in sight a moment later went astray
  while its posts were still finding their heights.
- **`KeyScroller`** moves the largest scroll view on the card. It tells SwiftUI that a person's scroll starts and ends,
  so the Feed marks posts for it. The wheel, a finger on the trackpad or a click ends its scroll where it is (`KeyWatch`
  hears those too); the glide after a finger has left the trackpad doesn't.
- **Undo further back** is the Kit's (`MailStore+Undo.swift`; [apps-kit.md](apps-kit.md)).
- **`-UsualMailKeys "jj return I"`** (debug builds) presses keys once the lists are here, for looking at the app on a
  Mac where nothing may type.

## Gotchas

- **A scroll of SwiftUI's own pulls the page back.** `ScrollViewProxy.scrollTo` with an animation goes on after AppKit
  has moved the same scroll view. `contentView.scroll(to:)` with the place it is at ends it. Setting the bounds, or an
  empty wheel event, doesn't.
- **A lazy list only guesses its length,** and on a busy Mac corrects it up to half a second after it was scrolled. So
  End goes on to each new end, and looks for 0.6 seconds more after the last. A very busy Mac was seen to leave a list a
  few rows short for good, until something scrolls it.
- **SwiftUI's scroll view answers only `pageDown` and `pageUp`** of AppKit's scrolling actions, which is why the app has
  a scroller of its own.
- **`event.characters` of an arrow or a function key is a private character.** Only an event without a `specialKey` is
  read as a letter.
- **A key sent with `NSApp.sendEvent` in a test** reaches the app's monitors, but not a window that isn't the key one.
- **Wheel events made in a test** move nothing in a window that was ordered on screen. The scroll view's own
  `pageDown(nil)` does, and SwiftUI takes it for the person's scroll.

## Tests

Kit: `UndoNewestTests`, and cases in `BlockedSendersTests` and `MailStoreOpeningTests`. UI, without a window:
`MailKeyTests`, `KeyStepTests`, `KeyDeskTests`, `KeyHandTests`, `ListCursorTests`, `KeyWatchTests`, `KeysPanelTests`,
and `FeedSeenTests` for a key's way through the Feed. In hosted windows far off screen: `ChosenGroundTests` (the mark,
by its pixels), `KeyScrollerTests`, and `KeyedWindowTests`, which sends key events to the real pages (every list, a long
one from end to end, the Feed, search's results, sorting and taking back, reading on through a list).

## Checked (2026-12-24)

- **Rules broken one at a time,** about 140 of them, in the cursor, the keys, the scroller and what each list tells
  them: the tests notice every one, except the few points of margin over a post that a key brings up in the Feed.
- **The End key's test 144 times, 18 at once,** which is how its stopping short on a busy Mac was found.
- **The debug app on the sample server,** pressed with `-UsualMailKeys`: J, K, E, Z, O, U and B with a number; Y in
  Screening; # and /; from search's results on to the next; the Feed; G N and G T; J R into a reply; the ? panel in the
  smallest window; End on Settings; the letters switched off.
- **Not checked:** pressing on a real keyboard, and the Help menu's item, since nothing may click or type on that Mac.
