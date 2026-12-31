# Apps: a reply by voice (`UsualMailUI/Speaking`, `UsualMailKit/Speaking`)

Reply listens. The person says what they want to answer, the device writes it down, and the server's AI writes the mail
from it, for them to read, change and send (0.6.0). What is asked of the AI is
[the contract's](../contract-drafting.md#what-they-said-aloud); the composer is in [apps-compose.md](apps-compose.md), the
AI's part in it in [apps-drafting.md](apps-drafting.md).

## What a person sees

- **Reply, Reply all and Nudge open a card** (`SpeakCard`) over the foot of the mail window and start to listen. The mail
  above it can be read and scrolled; one that showed its end goes on showing it (`EndStaysInSight`). The card says whom
  the reply goes to, shows the words as they are written down, and how loud it hears.
- **"Write it for me"** (Return) opens the composer, where the AI writes the mail from those words. Until it has, the
  composer says "Writing your answer from what you said…", and Send waits.
- **"Type it myself"** opens the composer with the words as they were said, not written out, or empty when nothing was.
- **The microphone's button** (Space) pauses and goes on. A silence ends nothing: the person says when they are done.
- **x or Esc** puts the card away with what was said, without a question.
- **The language** stands on the card, with a menu. Another one starts afresh. It is remembered on this device.
- **In a composer** the microphone beside Draft opens the same card, in the foot's place. What is said goes after what
  stands there, and the AI writes all of it out. Undo brings back what stood there; on an empty page, the spoken words.
- **Under the answer:** "Drafted from what you said, this mail and 8 you sent."
- **Reply opens the empty composer at once,** as before, when the server's AI writes no answers, a reply to that mail is
  begun or open, the person switched it off, or the device was found not to listen (no permission, no microphone on a
  Mac, no recognizer).
- **The first time** the system asks for the microphone. Refused, the card says so with a link to the system's settings,
  and "Type it myself" is its one button.
- **A language the device lacks** is fetched from Apple once, with its progress on the card.
- **Reply on another mail** while words stand on the card: the card stays and says "Finish this reply first, or close
  it." Without words it goes over to the other mail.
- **With VoiceOver** the card waits for the microphone's button, since it would hear VoiceOver speak.
- **Settings › AI › Replies** (`RepliesSection`): the model that writes, "Reply by voice", and the language. The model is
  the server's and holds for every device; the other two are this device's.

## The words stay on the device until they are words

- `DeviceListener` runs Apple's `SpeechAnalyzer` on the device: `SpeechTranscriber` where it knows the language, else
  `DictationTranscriber`, the keyboard's. On macOS 27 these were 45 languages and about 22 more. **Persian is in
  neither.**
- No recording is written, kept or sent. Only the microphone's permission is asked for; the speech permission belongs to
  Apple's older recognizer (`SFSpeechRecognizer`), which the app doesn't use. Its words are in the app's Info.plist all
  the same, since App Store Connect looks for them where an app links Speech.
- `DraftAskInput.spoken` tells the server that a machine wrote the words down. An older server refuses the field, so it
  goes only where `ServerInfo.spokenDrafts` is true.

## How it holds together

- **`Speaking`** (Kit) is one reply being said: a phase, the words that stay (`settled`) and those that may still change
  (`unsettled`), the loudness of the last moments, the language. `finish()` turns the microphone off, waits up to four
  seconds for the last words, and gives them. It stops by itself at the 4,000 characters the server takes.
- **`SpeechListener`** is what hears: `DeviceListener` in the apps, `FakeListener` in the tests, `NoListener` everywhere
  else. **A view hears nothing by default** (`EnvironmentValues.speechListener`); only the apps' scenes say
  `.hearsSpeech()`, the one place that makes a `DeviceListener`. So a view a test shows never turns a microphone on.
- **`SpokenReplies`** decides, for one mail window, whether Reply listens or opens the composer, and hands the words over:
  `ComposeDesk.say` gives them to the composer that is open, or keeps them for the one about to come up.
- **`ComposeModel.say`** puts the words into the mail and has them written out (`isWritingOut`). They are saved as a draft
  at once, so nothing said is lost if the app goes.
- **The microphone is off** when the card is gone, whatever took it away (`cardGone`), when the iPhone app leaves the
  screen, when a call takes the sound, and a quarter of a second after "Write it for me", for the last word.
- **`Microphone`** follows a change of microphone (earphones put in) and starts again with it. `getReady` wakes the Mac's
  sound system ahead of the first Reply, once the microphone is allowed; nothing is heard then.
- **Keys:** `KeyHand` gives the card Return, Space and Esc while it is there. J, K and the arrows still move the mail
  behind it; every other letter does nothing. In a composer the buttons have the keys themselves, and the fields are
  disabled, so that Space and Return reach them.

## Gotchas

- **An app may hold at most five languages** (`AssetInventory.maximumReservedLocales`). A sixth fails, so `Writer.fetch`
  lets one go first; having it back is quick.
- **An `AVAudioEngine` let go while its `inputNode` is in use brings the app down.** Hence `withExtendedLifetime`.
- **A tap on an input without a format** (a Mac without a microphone) raises an exception Swift can't catch: the format is
  looked at first.
- **Asking whether the microphone may be used** took 12 to 140 ms, and the first engine up to a second: neither on the
  main actor.
- **Apple writes amounts in its region's money:** "twelve hundred euros" came out as "$1,200". The server's words ask the
  AI to put that right.
- **SwiftUI reports the scroll view's smaller height before its larger bottom inset** when something comes in at its foot.
  By the time the inset grows, "is at the end" is false already. `EndStaysInSight` goes by the height.
- **What lies on a material isn't drawn** by `cacheDisplay`, nor is a whole mail window, so tests measure the card by its
  layout marks (`LayoutMark.speakCard`, `.strips`).
- **A test's window whose content has no smallest width** is measured at no width at all and grows absurdly tall. Give it
  the real window's `.frame(minWidth:minHeight:)`.

## Tests

Kit: `SpeakingTests` (phases, pausing, the last words, another language, the limit), `SpokenAnswerTests` (the words in the
composer, Undo, an older server, Send waits), `DraftModelSetupTests` (choosing the model). `DeviceListenerTests` feeds the
real recognizer from sound files and runs only with `USUAL_MAIL_SPEECH_TESTS=1`; no test uses a microphone.

UI: `SpokenRepliesTests` (when Reply listens, another mail, the hand-over), `SpeakWordsTests`, `KeyHandSpokenTests`,
`RepliesSectionTests`, and `SpeakCardHostedTests` in hosted windows (the composer's keys, both window sizes, the strip
clear of the card, R in the real `MailWindow`, the mail's last lines).
