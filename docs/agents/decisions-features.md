# Decisions: the features of 0.4.0

The owner asked on 2026-12-23 for twelve features, in order. Each section says what was chosen while building one and
why; what a feature does is in the contract and in the parts' own notes.

## Writing mail (2026-12-23)

- **The server holds every send for ten seconds** (`UNDO_SEND_SECONDS`), not the app: a phone that locks or loses its
  connection in those seconds still sends, and Undo works from any device. A mail planned for later is the same hold,
  only longer, so there is one way a mail goes out ([contract-sending.md](../contract-sending.md)).
- **A mail never goes out from whichever inbox is first.** An answer goes from the address its mail came to and can't be
  changed; a new mail from "All inboxes" asks "Who is this from?" before anything else. The most common complaint of
  people with several companies was the wrong sender, and a menu that is already filled in is not read.
- **The company's colour is on the composer**, as its icon is in the rail: seen before it is read.
- **Files are attached, never inline.** What a person picks arrives as a file on the other side.
- **The iPhone's photos go as JPEG.** HEIC doesn't open everywhere mail is read.
- **Gmail's other addresses are Gmail's.** They are read from Gmail and listed, not edited here: Gmail refuses to send
  from an address it doesn't know. An IMAP mailbox's are typed by the person.
- **Suggestions are the server's, from the mail it holds**, the inbox's own people first, then the other companies'.
  No address book is read or uploaded.
- **On the Mac a composer is a window, on the iPhone a sheet.** The mail being answered stays readable beside it.
- **Nothing floats in the iPhone's bottom corner.** Write left it for the top row, beside search, at the owner's word of
  2026-12-24, and Reply went on 2026-12-28: Reply, Reply all and Forward are at the mail's end, so the owner found it
  redundant. The row under an open mail holds five buttons and has no room for a sixth at 44 points, so More offers Reply
  with the others, for a long mail one doesn't scroll through.
- **The apps offer nothing to write with against an older server**, rather than failing on Send.

## A mail's files (2026-12-23)

- **Files are over the words, not under them**, where a long mail hides them.
- **One press saves on the Mac, to Downloads**, without a panel: "every file takes four clicks" is what people complain
  about. "Save As…" is in the menu.
- **Web pages aren't previewed on the Mac.** The app takes trackers out of mail, and a preview that loads a page's pictures
  would undo that ([apps-files.md](apps-files.md) has the evidence). Cleaning the page first was weighed: a policy written
  into a copy stops pictures, not every way a page can call home.
- **Kept files are read-only and what leaves is a copy**, so nobody edits a file that disappears.

## Alerts (2026-12-23)

- **Out of the box only people and codes alert.** The most common complaint is a missing or late alert, the next one is too
  many. Whoever wants more turns it on per inbox, or for one sender.
- **The server decides, once per message**, so the Mac and the phone tell of the same mail, and it waits for the AI at most
  45 seconds: long enough to keep a newsletter quiet and to say in a line what a mail wants, short enough for a code (which
  plain rules find when the AI is slow).
- **The iPhone's alerts pass a relay of ours, which can't read them.** Apple takes pushes only from the app's maker, so a
  self-hosted server can't send its own. The server seals each alert with a key only the phone has. Weighed and dropped: a
  push that says only "New mail" and lets the phone fetch the words (iOS gives no promise it will run, and a server at home
  may not be reachable from outside), and a third party's push service (it would read the mail).
- **The relay keeps nothing** ([relay.md](relay.md)): a table of phones would be a list of who uses Usual Mail.
- **The relay's address is a build setting**, not the server's: Apple's key works for one team's app, so whoever builds the
  app is who can run its relay.
- **The code is in the alert** (the owner's order), and never a sign-in link, which the pill doesn't show either.
- **Hours are each inbox's**, in the time zone they were set in: a company's mail may be quiet in the evening while a
  private inbox isn't. A code and a sender chosen for "Always" ignore them.
- **What comes outside the hours is not told later.** It is in Home, unread; a pile of old alerts in the morning is what
  people turn alerts off for.
- **The Mac app stays open without its window,** as mail apps do, and offers to open at login. It doesn't turn that on by
  itself.
- **"Copy Code" opens the iPhone app**, since iOS lets an app write to the pasteboard only in front.
- **No count on the icon.** Home's unread count is already there when the app opens, and a red number is what several people
  asked to be rid of.

## Outlook and Microsoft 365 (2026-12-24)

- **Microsoft Graph, not IMAP.** Outlook.com takes no password from another mail app any more, and many organisations turn
  IMAP off. Graph also has labels (categories) beside the inbox and ids that don't change, so an Outlook inbox behaves as
  a Gmail one does.
- **The app catches Microsoft's answer, not the server.** Microsoft lets an app on the person's own device be where a
  sign-in ends. So a server at home needs no address, no HTTPS and no secret for it, where Gmail needs all three.
- **Still the person's own registration, for now.** Microsoft gives mail only to apps registered with it, and only the
  project can register one for everybody. The app walks through making one, once for each server. Shipping one shared ID,
  as other open mail apps do, would take that step away; it waits for the maintainer
  ([improvement-ideas.md](improvement-ideas.md)). Nothing in the code expects it.
- **The server remembers the registration a mailbox was connected with,** and never one Microsoft refused, so a mistyped
  ID isn't offered again.
- **The dashboard and the command don't sign in with Microsoft.** A browser page can't catch the app's address. A second
  way with a redirect to the server would bring back the address, HTTPS and secret this one avoids.
- **Sorting only labels, as in Gmail.** A mail leaves the Outlook Inbox when it is done, and goes to the Archive.
- **Mail in Outlook moves one by one, and goes back where it came from.** Gmail's inbox is a label, so putting it on every
  mail of a conversation costs nothing. In Outlook that would empty the person's folders into the Inbox at the first sync
  and at each new reply. So the server moves only what is in the Inbox, brings back only what it took out itself, and
  remembers the folder it took a mail from ([the contract](../contract-sync.md#a-threads-mail-in-outlooks-folders)).

## Answers owed (2026-12-24)

- **On the To reply page, not a page of its own.** What the person set aside to answer and what waits for an answer are one
  question, so they are read in one place, and the rail gets no new icon.
- **Working days, not hours.** A mail of Friday evening isn't late on Sunday. One day for the person, three for the others:
  a nudge after a day annoys.
- **Thirty days, then it goes.** A list that only grows is a second inbox.
- **Silence is judged late and once.** The AI is asked about a mail only when nobody has answered it by then, so most mail
  is never asked about, and one question costs less than a category.
- **The person's own sent mail goes to the AI only while its thread isn't done,** as any mail. Mail they wrote themselves is
  done from the start, so there the server reads it with plain rules. The promise about done threads is worth more than the
  few cases the rules get wrong.
- **When it isn't clear, nobody owes.** A missing row is noticed less than a list full of thank-yous.
- **"No reply needed" is remembered for that mail alone.** The next mail in the conversation is looked at anew.
- **A nudge is the person's own mail.** The app opens it, addressed and quoted, and writes nothing in it.

## Drafted answers (2026-12-24)

- **Only when asked.** Tools that draft every mail are what people complained of most: generic text to throw away, paid
  for each time. Here the person presses Draft, or goes through the mails that wait.
- **Their own mails show how they write, from that inbox alone.** No tone to choose, no setting to fill in. Eight mails
  are enough to hear a greeting and a length, and a second company's voice never comes in.
- **A gap rather than a guess.** An invented price is worse than "[price]". A mail with one still in it isn't sent
  without a question.
- **What it agreed to is said beside it,** in a line of its own, since a yes is the part people skim over.
- **Undo, not versions.** The words from before are one press away. A history of answers would be one more thing to
  read.
- **One at a time, and never in one go.** "Send all" would send mail nobody read. The next answer is written while this
  one is read, so nobody waits.
- **"No reply needed" stands beside Send there.** Half of a list of answers owed is settled by deciding that.
- **The button is the same in every company's inbox,** and the AI's own limits per company come with the agent's
  ("read" or "read and draft") when that is built.

## The Mac's keys (2026-12-24)

- **Gmail's letters, not our own.** The people who asked named Gmail's, and their hands know them. T for To reply, and Y
  and N in Screening, are the app's, where Gmail has nothing like it. Left out: `[`, `]`, V, L and `!`, which ask for
  things the app does another way or not at all.
- **On from the start, with a switch.** Someone who never presses a letter sees nothing of it. The switch is for people who
  dictate, or press letters by accident ([WCAG 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts)).
- **The mark appears with the first key,** so nobody who uses the mouse sees a row marked that they didn't mark.
- **A letter never acts on a guess.** A row out of sight, or one that took the place of a row that went by itself, isn't
  acted on: the Mac beeps, and the next J says where the person is. A mail archived by mistake costs more than one press.
- **A beep, not silence,** where a letter has nothing to do, as everywhere on the Mac.
- **Z goes back further than one step,** since a key pressed once too often is how sorting by key goes wrong. It takes back
  only what was done on this Mac since the app was opened.
- **In the Feed there is no mark.** The post at the top is the one being read.
- **Not on the iPhone.** Its rows are swiped, and few people carry a keyboard for it.

## Many mails at once (2026-12-24)

- **The sender's picture is the checkbox.** No column of boxes and no "Edit" to press first: the picture is there
  anyway, and picking one starts it.
- **While mails are picked, the row of tabs is theirs.** A second bar would cover mail, on a phone above all.
- **"All" means all.** "Archive all" takes the mails with a task or an owed answer too: an exception would be found
  later and look like a fault. It can be taken back for ten seconds, and pinned mail isn't in these lists.
- **All of a sender's mail to the trash asks first; archiving it doesn't.** Their page reaches mail the person hasn't
  looked at in years, and Gmail empties its trash after 30 days. Picked mail going there is mail they see, so it has
  Undo only.
- **Trash, not deleting.** Nothing in the apps deletes mail for good.
- **A sender is one address in one inbox.** Two companies may each hear from the same supplier, and what is done in one
  says nothing about the other.
- **Their page says what it reaches:** "This is what your server has. Older mail may still be in the mailbox." A number
  that is silently too low is worse than none.
- **What didn't happen is said, with the reason.** With one mail, seeing it come back was a hint. With forty it isn't.
- **A sender's page is a page, not a filter on a list,** so it holds what is about them: whether they are let in, their
  alerts, unsubscribing, and the rules for them.

## Rules in the apps (2026-12-24)

- **A rule begins with a mail, not with a form of conditions.** The mail in front of the person fills in whom it is for,
  and they say only what should happen. The apps ask for one sender, their domain or their list, and maybe words in the
  subject; the dashboard and an agent also take the address a mail was sent to, and whether a machine sent it.
- **Every rule is a sentence,** and it is there while the choices are being made. Whoever reads "Mail from Parcelway
  (updates@parcelway.example) is archived" a year later knows what it does without opening it.
- **The newest rule wins, and a sender has one.** Making a second one starts from the first and takes its place, so
  nobody has to find out which of two rules acted. Changing the order isn't offered.
- **A rule sorts mail that joins a thread too.** A mailbox puts a shop's weekly mail under one subject into one thread,
  and a rule for new threads alone would have worked once.
- **But only when the whole thread is the rule's mail.** Otherwise archiving a shop's notices would archive the person's
  complaint with them. A rule that archives too little is noticed; one that archives too much isn't.
- **What a person sorted by hand stays,** except the mail they made the rule from: that one is what they mean.
- **How much of the mail here it fits is said first, and sorting it is asked,** off by default. "Always" is about mail
  to come, and 91 mails moved without a word would frighten. Undo takes back the rule and the sorting together.
- **"Everyone at gmail.com" isn't offered,** nor at any domain where anybody can have an address.
- **An agent's suggestion changed is accepted.** Asking for a yes after somebody rewrote it would ask twice.
- **Removing one asks first,** since that is the one step here nothing takes back.
- **Labels of one's own wait** until people ask for them with rules there. "Label" stays in the menu, switched off.

## Your own assistant (2026-12-24)

- **Three levels, for each inbox:** read, read and draft, act. Each includes the one before, so a person picks one word
  and doesn't tick permissions.
- **The page an assistant signs in on offers only the first two.** Another company sent the person there, maybe for the
  first time. Letting it act is a step of its own, in the agent's settings.
- **Nothing is chosen for the person,** neither an inbox nor a level. Whoever clicks "Allow" without reading lets
  nothing in.
- **Codes, sign-in links and password resets are kept from every agent, and nobody can lift it.** The next mail an agent
  reads can talk it into passing one on, and it has no use for them. The rules lean to hiding: a harmless mail an agent
  doesn't see costs little, a code it sees may cost an account.
- **The agent is told that such mail exists, not which.** So it can say "look in Usual Mail" when the person asks for a
  code, instead of searching again and again.
- **An agent without a level acts,** as before 0.4.0, and `agent add` still gives that by default: whoever pairs one on
  the command line runs it themselves.
- **Choosing a closed inbox for one agent opens it, for that one alone.** With two switches to find, one would be
  forgotten, and the assistant would say there is no mail.
- **What an agent read is noted before it gets it,** and stays 90 days after the agent is removed, which is when one
  wants to look.
- **What waits for a yes is "proposed", not "did",** in the log.
- **One wording for levels and the log,** in core, for the dashboard, the command and the apps. The person meets the
  same thing in three places.
- **In the apps a choice holds at once; on the dashboard there is a Save.** The apps can take a refusal back in place.
  The dashboard has no scripts.
- **Agents stand in Settings' AI tab.** The row of tabs is full on an iPhone, and both are about who reads the mail for
  the person.
- **"Kept from your agents" shows only in an inbox agents may see.** In another it is news about nothing.
- **An app is known by its own document, not by registering.** Registration would let anybody write rows into the store.
  Only the hosts of Claude and ChatGPT are named as a company's; the page warns about every other.

## The size of the text (2026-12-25)

- **The system's setting where there is one, else our own.** On the iPhone the text follows the size a person has set
  for everything. macOS has no such size for apps to follow, so the Mac app has one, under the keys every Mac app uses
  for it: ⌘+, ⌘− and ⌘0.
- **One measure for every text.** All of it grows as iOS's body text does. Apple lets small text grow less than large;
  here the smallest words are the ones people can't read.
- **Never smaller than designed.** A size under the standard one on the iPhone changes nothing: 10 points is small
  already.
- **Bars stop at 135 %.** A bar twice as high would leave no room for the mail. iOS stops there too, and shows a bar's
  button large while it is held.
- **Up to 235 % on the Mac.** iOS has two larger steps; in the smallest window a line would hold a word or two.
- **Lines become rows only where the window has no room.** On a wide Mac window with large text a row stays a row.
- **The Mac zooms a mail, the iPhone grows its text.** A zoomed page is what the sender drew, only larger, and there is
  room for it. On a phone it would run off the side, or everything would be as small as before.
- **The slider takes the size when it is let go.** The window changes with it, and the slider would run away from under
  the pointer.
- **The system's controls stay the system's,** also where they can't grow. A picker or a date field drawn by us would
  have to be right for VoiceOver, for keys and for every language. Two that stay small (the calendar, the segments)
  become another of the system's controls instead.
- **At the standard size nothing may change,** which was checked by comparing pictures of every page with the version
  before.
- **Dark mode is a feature of its own** and not part of this.

## A month's receipts and invoices (2026-12-25)

- **One inbox at a time.** Each company has books of its own. Whoever has one inbox isn't asked which.
- **A folder of files and a list,** not a report: it is for a bookkeeper, or a program that reads files. Each amount has
  a document beside it, so a mail that brought none becomes a PDF.
- **Nothing is saved short without a word.** A forgotten receipt is the fear here. One that doesn't come stops the
  saving until the person says "without it", and the list then names it. What the list can't know (mail nobody sorted,
  mail in Screening, mail older than the server's) is said beside it.
- **Screened ones are left out,** though they may be real: a made-up invoice is a common trick, and what is in the
  folder gets paid.
- **No total.** An invoice and the receipt for it are two papers about one payment, and currencies differ.
- **It opens on the month before until the 15th.** That is when people do it.
- **A CSV, not an Excel file.** Every spreadsheet opens it, and it takes no library.
- **Links in a printed mail work,** since many an invoice is behind "Download your invoice". The folder may go to
  somebody else, and so do these links, as in a forwarded mail.
- **The server only says which and how much;** the app fetches and prints. A server that kept such folders would store
  everybody's invoices once more, and one on Cloudflare couldn't print a mail.
- **No agent gets the list.** An assistant finds receipts with a search, and what it opens is in its log.

## A mail in the person's language (2026-12-29)

- **The owner's words:** a text button beside Reply and Forward that "shows the translation of the email sent instead of
  the email text", into English by default, the language in Settings, by "any model which we use for summarization".
- **Only when asked.** No mail is translated ahead, and none is offered by guessing its language: the button is always
  there, and a mail already in the language says so, at the cost of one small request.
- **The mail's own page in other words,** not a summary under it: the layout, pictures and links stay, and only words come
  from the model, so a mail can't use the AI to put a link into the page.
- **Links and addresses never go along.** A sign-in link in a mail would be worth something to whoever reads it.
- **Nothing is kept.** Asking again costs about as much as a summary, and a stored translation would be one more copy of
  the mail to forget.
- **The language is each device's,** like the size of the text: two people may share a server, not a language.
- **No agent has it.** An assistant reads the mail and translates it itself.

## Short titles on Home (2026-12-29)

- **The owner's words:** "as title, we show a very short summary of the email", and the sender under it, to "make the
  homepage much more calm". Off until a person turns it on.
- **Written by the server for everybody,** not by request of a device: it comes with the summary, in the same answer, and
  switching the setting on shows it at once.
- **Only Home.** Updates, Tasks and Receipts already have titles of their own, and the Feed shows the mail itself.

## A reply by voice (2026-12-31)

- **The owner's words:** "when I hit reply, I want … a voice recording pop-up", to "say what I want to reply … or drop
  some thoughts"; "the default way should not be me writing the reply email".
- **Reply listens by itself.** One more button beside Reply would have left typing the default. Whoever would rather type
  has one press for it on the card, and a switch in Settings.
- **The device writes down what is said, not a service.** No recording leaves it, it works with every AI service the
  server knows, and it costs nothing. The price: languages Apple doesn't know, Persian among them, can't be spoken.
  Sending the sound to a model that hears was weighed: only some services take it, and a voice is more than its words.
- **The words are shown as they come,** so a wrong one is seen before the AI has made a sentence of it.
- **A silence ends nothing.** People think while they speak. They press when they are done.
- **Closing asks nothing.** What was said takes seconds to say again, and the question would come at every change of mind.
- **Then the composer, as with any draft.** The person reads, changes and sends there; nothing goes out by voice alone.
  While only their loose words stand there, Send waits, so nobody's "um, no, wait" is sent.
- **What was said is saved as a draft at once,** and Undo brings it back, should the AI have made something else of it.
- **It says when it can't listen, once,** and Reply then opens the empty composer until it can again.
- **Forward and a new mail open the composer as before:** there is no mail to answer. "Answer one by one" has its answers
  written already; its microphone changes one.
- **GPT-6.1 Terra writes,** the owner's "GPT 6 Terra", in every draft, spoken or not: two defaults for one job would need
  two settings. The apps offer seven models by name rather than an empty field for an id, and take any id too.
