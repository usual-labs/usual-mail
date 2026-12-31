# Apps: writing mail (`UsualMailUI/Compose`, `UsualMailKit/Compose`)

Reply, reply all, forward and new mail on the Mac and the iPhone, files, sending as another address, a signature per
inbox, sending later and ten seconds to take a send back (0.4.0). What the server does is in [the contract's sending
page](../contract-sending.md) and [server-sending.md](server-sending.md). The AI's part (Draft, and answering one by
one) is in [apps-drafting.md](apps-drafting.md); saying a reply, which is what Reply starts with since 0.6.0, in
[apps-speaking.md](apps-speaking.md).

## What a person sees

- **Write** (`WriteButton`, ⌘N): at the top of the Mac window's right column, and beside search in the iPhone's top row
  over the lists (`Navigation.showsList`; the owner's words of 2026-12-24, "move the (write new email) button to top
  next to search button"; until then in the card's bottom corner). From "All inboxes" the composer asks "Who is this
  from?" first, so a mail never goes out from whichever inbox is first.
- **Answers** (`Answer`): Reply, Reply all (only where it reaches more people than Reply) and Forward at the foot of an
  open mail, in More, in the Mac's Message menu (⌘R, ⇧⌘R, ⇧⌘F) and first in the Mac's bar. Reply and Reply all listen
  first, where the server's AI can write. The iPhone's row has room for
  its five buttons only (six need 372 points, a 402-wide phone has 370), so there Reply is at the mail's foot and in
  More. None for a sender who still waits in Screening. At the mail's foot they are words alone with their icons, in line
  with the mail's own (`TextButtonLabel`; the owner, 2026-12-29: "transparent background", "no border, be text buttons");
  a sender's page, To reply and the composer keep the white ones (`PaperButtonLabel`). Translate stands after them
  ([apps-translating.md](apps-translating.md)).
- **The composer** (`ComposeView`): the company on top, its icon, name and address, its colour fading
  over the page's head. An
  answer is locked to the address its mail came to; a new mail's is a menu of every inbox and address. On the Mac it is a
  window of its own per mail, beside the mail being answered; on the iPhone a sheet.
- **Its look** (the owner's words of 2026-12-28, "the style is just not consistent with the rest of the application"): the
  card's grey ground (`ComposeGround`, `Theme.sheet`), and on it white with a hairline (`paper`): people, files, the
  foot's round buttons and the box of inboxes under "Who is this from?". An inbox named by its address shows it once.
  On the iPhone 14-point words, as its bars have; the name in the middle of the screen whatever stands beside it
  (`CentredLine`), 16 points round the buttons, no handle over it (a swipe down still closes), and Send only once an
  inbox is chosen.
- **People** (`PeopleField`): chips, with people from the server's mail suggested under the line. Return or Tab takes
  the marked one, the arrows mark another, and nobody is offered who doesn't fit what is typed at that moment; an
  address typed whole goes in as it is, or as the one person who has it. The lines never give way when the keyboard
  leaves little room; the words, the files and the answered mail under them do. On the iPhone everyone folds to one line
  while the words are written (`FoldedPeople`).
- **Files** (`ComposeFiles`): picked, dropped or, on the iPhone, from the photo library as JPEG. Real attachments, never
  inline. Each shows at once, before it is read, and Send waits for all of them. One that doesn't get onto the mail (too
  large, a folder, a photo that can't be read) stays in red with the reason, and Send says to take it off or add it
  again. On the Mac a file is taken wherever it is dropped, on the words too (`FileCatcher`).
- **After Send** (`SendStrip`): "Sending to Maya Kim…" with Undo for ten seconds, which opens the mail again as it was;
  then "Sent."; a planned mail says when; one that failed says why and stays until it is opened or put away, whichever
  device sent it. While a mail can still be taken back it shows before one that failed.
- **When no answer comes to Send** the app looks what became of the mail and shows it on its way, or sends it once more
  if it still waits. If the server can't be asked either, the mail stays open: "Your server didn't answer, so this mail
  may be on its way. You can press Send again: it never goes out twice."
- **Written on two devices at once,** neither loses anything: what stands here becomes a draft of its own beside the
  newer one, and a note over the words says so as long as the mail is open (`ComposeModel.note`).
- **Drafts** (`DraftsView`, a place in the rail and the iPhone's second set of tabs): what didn't go out, what goes out
  later, what isn't finished, over all inboxes. Under an open mail its own drafts (`ThreadDrafts`), an agent's with
  "Read and send". Deleting one asks first, here and there.
- **An address shows beside a name** (chip and folded line) where the name alone could mislead
  (`ComposeModel.showsAddress`): the answered mail asks for its answers at an address that is named nowhere else on it,
  or the name is itself written like another address.
- **Settings › Accounts › "Name, signature and addresses…"** (`SendingSheet`, `SendingForm`): per inbox. Gmail's other
  addresses are listed only: Gmail keeps them.

## How it holds together

- `ComposeModel` is a mail being written, apart from any window. It saves itself to the server a second after each
  change (so every device has it) and carries `threadId` and `inReplyToMessageId` on every save, as the server takes a
  draft whole.
- **What goes out is what stands on the screen** (`ComposeModel+Following`). An open mail follows its draft: an event,
  or a refresh that brings a newer version, shows it where nothing typed here is unsaved. An agent's change is said on
  the red line ("Claude Code just changed this draft. Read it again before you send it."), and Send does nothing for two
  seconds after any change, as a press that soon was about the words before. Sent or planned on another device, the
  mail says so in place of its words.
- **What became of a draft is asked, not guessed** (`standing(of:)`, `GET /v1/drafts/:id`): still open, on its way,
  sent, or deleted. Every refused save, send, close and throwing away looks there first.
  - A **save** (`ComposeModel+Saving`) names the version it was written over. Refused, it goes over words that are this
    composer's own (`known`: loaded, saved, or sent off in a save that was never answered) and over an agent's; else
    what stands here becomes a draft of its own (`part`), less the forwarded files that had been taken off. A first save
    that was never answered is looked for among the drafts before another is made (`unheard`).
  - A **send** (`ComposeModel+Sending`) names it too. No answer (`APIError.mayHaveArrived`: the connection broke, time
    ran out, a 5xx; not "offline", which never left the device) is kept in `unansweredSend` until the server says how
    the mail stands. `conflict` for a draft of this very version leaves the server's own words (a pause this device
    hadn't heard of). One deleted elsewhere is kept as a draft of its own first, and sent only when Send is pressed once
    more.
  - **Files** changed elsewhere (`noticeFiles`): a save that goes over an agent's change, and a file put on or taken
    off here, answer with the draft as it stands. Has it other files than show here, those show, the red line says so
    ("The files on this draft were just changed. Look at them before you send it.") and Send waits as after any change.
    A file still going up from here is known by its size and is no news.
  - **Closing** a mail that was emptied, or throwing one away, removes its draft only while it says what it said here.
    One closed before its first save was answered (a forward is saved as it opens) goes once that save says its id.
- **A draft is open in one composer.** A second one for it (Reply under a mail whose draft is open from Drafts) hands
  over to the first (`Phase.elsewhere`, `ComposeHost`). While the first is closing (`leaving`), the second waits, then
  opens the draft as it was left. One whose window goes while it loads, or shows a planned mail, lets go of its draft
  too (`ComposeDesk.closed`), and opens nothing later.
- **A press on Send is about the mail that stands there** (`comesTooSoon`): one that has just come up in "Answer one by
  one", or an answer the AI has just written, takes none for a second, and none from a key held down since before. An
  answer without words or files can't be sent at all; a new mail and a forward can.
- `ComposeDesk` keeps a model whose window closed before the server had its words, and opens it again. An app about to
  go finishes every open mail at once (`MailStore.saveOpenMail`): words, files going up, and a mail Send was pressed on,
  which waits for its files. One being thrown away then isn't kept after all (`isThrownAway`), unless the server
  couldn't be asked. The Mac app gives that six seconds, then asks and says what is missing (`MacDelegate`,
  `UnsavedMail`); the iPhone has the time iOS gives a leaving app.
- `OutgoingMail` follows a send by the server's events, and by a refresh when they were missed.
- `EnvironmentValues.compose` is nil on a server older than 0.4.0, whose inboxes don't say how they send
  (`MailStore.canWrite`), and nothing offers to write. In the sample the composer opens; Send says there is no
  server, also one by one, where the sample's clock stands still.
- `-UsualMailCompose new|reply|replyAll|forward|draft:<id>|all` opens it at launch, to look at without clicking.

## Gotchas

- **An alignment guide inside an `if` in an overlay is ignored** (SwiftUI, seen on macOS 27 and iOS 27.1): the
  suggestions lay over the line being typed in. The guide goes on a stack around the `if`;
  `ComposeFieldsHostedTests` measures it.
- **A frame with only a `minHeight` shrinks below its content** when its stack is short of room, and what is in it
  spills out both ways: the chips slid under the band. Lines that must keep their height are `fixedSize` vertically.
- **A text field writes its text to its binding once more as Return is pressed,** unchanged. What a change resets (the
  arrows' mark) has to look whether it is one.
- SwiftUI reads a field's keys from `NSApp.currentEvent`: a test that hands a window an arrow key has to say it is the
  current event (`ClickedWindow.strike`), or `onKeyPress` isn't called.
- `onKeyPress` hears hardware keyboards only: on the iPhone a chip goes by its x, not by Backspace.
- **A file dropped on the Mac's text was written in as its path:** AppKit gives a drag to the deepest view in front that
  is registered for its type, and a `TextEditor`'s view registers for files itself, a moment after something is typed.
  `FileCatcher` lies over the composer, is registered for files only and answers no click.
- **A line that scrolls sideways asks its views for their ideal width,** so words that wrap run over their chip: each
  chip stands in a `FlowLayout`, which measures its height at its real width.
- **Scrolling such a line to its end** (iOS): asked for as the item comes, it goes to where that one would have been,
  and inside an animation of the layout only as far as the line has grown by then. `FileStrip` asks once its content is
  wider, and keeps the composer's animation out. The Mac's scroll view doesn't show either, so look on the iPhone.

## Checked

Kit 719 tests and UI 693 on 2026-12-23. Seen on the Mac (preview copy) and on an iPhone simulator (iPhone Duo, iOS 27.1)
against the demo server: a new mail with its company asked for, suggestions, two photos attached, Send, Undo with
everything back, a planned mail, Drafts, a failed mail with its reason, a reply left half-written and found again under
its mail, the signature saved. On an iPhone 18 Pro (iOS 27.0) on 2026-12-25: photos and videos from the library as real
JPEG and MOV, and one too large with its reason. Not seen: a real mailbox, and a file dropped by hand on the Mac (tests
hand the window a drag of their own).
