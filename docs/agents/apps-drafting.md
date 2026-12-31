# Apps: drafted answers (`Compose/DraftButton.swift`, `Compose/ReplySessionView.swift`)

An answer the server's AI writes when the person asks, and answering the mails that wait one by one (0.4.0). What is
asked and checked is the server's ([the contract](../contract-drafting.md), [server-drafting.md](server-drafting.md));
the composer itself is in [apps-compose.md](apps-compose.md). Since 0.6.0 a reply starts with what the person says, and
the AI writes it out here: [apps-speaking.md](apps-speaking.md).

## What a person sees

- **Draft** (`DraftButton`, ⌘D), first in the composer's foot of any reply. On the empty page it writes an answer, from
  a few typed words it writes those out, and on its own words it writes another. While it writes it is "Stop".
- **Under the answer** (`DraftedNote`): "Fill in [price]" for each gap (more than three are one line), which selects it;
  what the answer decided for the person; other answers as chips, while nothing has been changed; and what it was
  written from, with Undo.
- **Send with a gap still open** asks "[price] isn't filled in" first. "Keep writing" selects it; Return presses
  neither button, Escape that one.
- **Answer one by one:** a button on top of To reply when at least two mails wait for the person. A window on the Mac
  (`AnswersWindow`), a sheet on the iPhone. The mail on top, the answer under it, already written. Send, "No reply
  needed" or "Archive" goes on to the next; ‹ and › (⌘[ and ⌘]) skip and go back; the last page says how it went. A
  second ⌘Return within a second of the next mail, or the key held down, sends nothing.
- **Reply all** stands at the end of the To line when the answered mail had others in it.
- **Settings › AI › Replies** has the model that writes, to choose from those the server offers or by its id, and under
  it why it doesn't work, when it alone doesn't (`RepliesSection`, `DraftModelSetup`; since 0.6.0). A model is tried out
  as it is chosen.
- **On an older server, or without a key,** Draft isn't there, and the session has empty answers to write in.

## How it holds together

- `Drafting` (Kit) is the AI's part in one composer: the answer, the one that waits because the person went on typing,
  the steps back. `isAsDrafted` says whether the words are still the AI's own; only words about to be replaced are
  dimmed (`isBeingReplaced`).
- `ReplySession` (Kit) goes through the mails: a composer for each, the shown one made ready first, then one ahead. Each
  mail is asked about once, so an answer the person emptied stays empty. Opened before the server was heard from, right
  after the app, it waits for that and asks then. An answer nobody touched isn't saved (`keepsUnchangedAnswer`); what
  the person changed is a draft like any other.
- A mail that was answered, trashed or settled elsewhere meanwhile is passed over.
- **A send taken back** (Undo) opens in the session it came from: `MailWindow` and `PhoneWindow` offer a target to
  `ComposeDesk.session` first (`take`).
- **The window closed in the middle:** `ComposeDesk.closed(session)` ends it, and an answer that couldn't be saved comes
  back in a composer of its own.
- The mail over the answer takes at most 42 percent of the height (`SessionMail.share`). On the iPhone it is cut there
  with "Show the whole mail", and is one line while the keyboard is up. Earlier mails are one line
  (`MailMessages(brief:)`).
- `-UsualMailCompose all` opens the session at launch.

## Gotchas

- **A `TextEditor` doesn't grow with its words** under `fixedSize` on the iPhone. The session's page scrolls as one
  there, so the editor's height comes from a hidden `Text` in the same type.
- **The Mac's window must not be restored:** after a restart there is no session to show. The scene has restoration off.

## Tests

Kit: `DraftingTests` and `ReplySessionTests`; 30 rules were broken one at a time, and all but one failed a test (that
one covers a press in the instant between a send and the next mail). UI: `DraftedNoteTests` (the words, the note's
lines, a gap selected and typed over in a hosted window), `ReplySessionViewTests`, and cases in `ToReplyTests`,
`ComposeDeskTests` and `ComposeWordsTests`.

Tried on 2026-12-24 against the demo server. iPhone Simulator: a session of three mails sent, skipped, archived and
brought back, a gap asked about at Send and typed over, a long mail opened whole, "Reply all"; in an ordinary reply
Draft, Stop, the chips, Undo, and typing on while it wrote. Mac: the session's window, To reply and an ordinary reply
were looked at, nothing pressed. Not tried: a real model.
