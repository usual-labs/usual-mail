# Apps: the code and link pills

Split out of [apps.md](apps.md) on 2026-12-01 to keep it under 500 lines: the newest one-time code and the newest
sign-in link, each in a glass pill at the top of the window, on the Mac and the iPhone. What the server sends is in
[the contract](../contract-ai.md#the-newest-one-time-code); the store that keeps them is in [apps-kit.md](apps-kit.md).

- **The link pill** (`Pieces/LinkPill.swift`, 2026-12-01; the owner's words: "give them a pill like codes instead of
  codes put the button with link there so user can click on it quick"): in the code pill's place, glass and size, when
  the newest sign-in link (`MailStore.recentLink`, [the contract](../contract-ai.md#the-newest-sign-in-link-2026-12-01))
  is newer than the newest code (`RecentPill`: the code when both came at once). **The pill no longer opens links:
  every tap opens the link's mail** (the owner's "Always open the mail", 2026-12-01, which replaced "Open the mail
  first" for strangers and the doubt and "direct must be earned" rules of the same day), where the person reads the
  mail and opens the link themselves. The app never has the link: the server sends its host and kind only. On the Mac,
  one line: what it is and, for a sender the person let in, who it is from, then where it goes, small ("Sign-in link
  from Lumen Bank · accounts.lumen.example", "Confirmation link · …" for a link that confirms an address or an account,
  a stranger's with no name), then "Open the mail" with an envelope, as large as a code. On the iPhone's two narrow
  lines: the host alone, small, over "Open mail" (a name or "Sign-in link" was squeezed to nothing there, and even
  "Sign in" cut the host to "quillp…ample", seen on the simulator; VoiceOver still says what it is). The host is the
  server's, cut in the middle when long. Only a kind this app knows (`RecentLink.shows`; otherwise no pill). The pill
  itself marks nothing; opening the mail marks it read, as any open does. No menu, no Open Link, no Copy Link, nothing
  on the pasteboard.
  VoiceOver: "Sign-in link from Lumen Bank, to accounts.lumen.example" (a stranger's: "Sign-in link to …"), the button
  trait and the hint "Opens the mail, with the link in it." It goes five minutes after its mail arrived, as a code does;
  held in memory only.
- **The code pill** (`Pieces/CodePill.swift`; the owner's request of 2026-11-28, "if there has been any OTP code in
  the last, let's say, five minutes, the last one should be shown on top in the header, in a liquid glass pill… It
  just needs to say what the code is for, and then the code"): the newest one-time code (`MailStore.recentCode`,
  [the contract](../contract-ai.md#the-newest-one-time-code)) in a Liquid Glass capsule (`glassControl`), who it is
  from, then the code in the system's monospace, semibold, larger than the controls' words, toned to the wallpaper
  under it as the rail's icons are (`RailTone`). Who it is from is the sender's name with the domain the mail came
  from ("Lumen Bank · lumen.example"), or the domain alone ("quillpad.example", the sample's): the name is the sender's
  own to write, so the domain is always there (the review of 2026-11-28), a sender not let in has none at all, whatever
  the server sent, as on the link pill (`RecentCode.letIn`, the re-check of 2026-12-01; an older server sends no
  `letIn`, so its codes show the domain alone), and where room is short the name gives way first and a domain shrinks,
  then loses its middle, never its start (the re-check of 2026-11-28). On the Mac one line (who at 12 points and 60%
  ink, the code at 15), centred over the card in the room above the row of tabs (`MailWindow`), on every stack; on the
  iPhone in the top row ([apps-phone.md](apps-phone.md)). It pops in and out with the code (scale and fade,
  `Motion.move`), whatever page shows, and goes five minutes after the mail arrived by the server's clock
  (`MailStore.recentCodeEnd`). **A tap copies the code** as a secret for this device only (`Pasteboard.copySecret`): on
  the iPhone `UIPasteboard` with `.localOnly` (not Universal Clipboard) and `.expirationDate` at the pill's end, or two
  minutes on if that is later (`CodePillWords.copyEnd`, so a late tap leaves time to paste); on the Mac `NSPasteboard`
  prepared with `.currentHostOnly` (not Universal Clipboard) and `org.nspasteboard.ConcealedType` and `TransientType`
  beside the text, so clipboard managers and history skip it; the Mac's pasteboard has no end of its own, so since the
  review of 2026-12-01 it is cleared at the same end unless something else was copied since (`Pasteboard.clearAtEnd`, by
  the pasteboard's change count). "Copied" takes the sender's place for two seconds (`CopyFeedback.show`). Its context
  menu copies or opens the mail (`Navigation.openCode`: in the stack showing, from Settings in the mail stack, over
  search in search). VoiceOver reads "Code from Lumen Bank, lumen.example: 4 8 2 9 1 3", the code a character at a time,
  with "Open the mail" as an action. Nothing more (the coordinator's YAGNI). Seen in the simulator and the Mac's preview
  copy on the sample, 2026-11-28 ([apps-runs.md](apps-runs.md)); never with a real code.
