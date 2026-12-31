# Drafted answers

Part of [the contract](contract.md). A person asks, and the server's AI writes the answer to a mail: from its
conversation, from what they typed or said aloud, and in the way they write (the owner's order of 2026-12-23, since
0.4.0; answers said aloud since 0.6.0, the owner's order of 2026-12-31). The shapes are in `core/src/drafting.ts`.

**Nothing is saved and nothing is sent.** The server gives the words to the app that asked, which puts them in front of
the person. They become a draft of the person's once kept, and go out only when the person sends them
([writing and sending](contract-sending.md)). An agent writes drafts of its own (`createDraft`) and can't ask for one
here.

## Asking

`POST /v1/drafts/ask` (`askDraft`, a person only) takes a `DraftAskInput`:

- **`threadId`**, and `messageId` when a certain message is to be answered. By default it is the newest one from
  somebody else. Under a message the inbox wrote itself the draft is a **nudge**: a short mail that asks for the answer
  it never got.
- **`points`:** what the person typed so far, or said, at most 4,000 characters. All of it is said in the answer, in full
  sentences, and it counts above every other rule.
- **`spoken: true`:** they said `points` aloud, and their device wrote it down. What comes is loose thoughts, in the order
  they came, with words the device misheard ([below](#what-they-said-aloud)). A server older than 0.6.0 refuses the
  field, so an app sends it only where `ServerInfo.spokenDrafts` is true, and else the same words as if they were typed.
- **`tz`:** the person's time zone, for what "tomorrow" means. The server's by default.

Any mail a person can see may be answered this way, done mail and mail in Screening too. A one-time code and mail in the
trash are `conflict`; a message that isn't in the conversation, or whose sender is blocked, is `not_found`. One device
may ask 20 times a minute (`rate_limited` with the wait).

`ServerInfo.drafting: true` says a server has this. An app offers it when that is there and the AI is set up.

## What it is asked

One request on the `draft` job's model, sent once and given up on after 45 seconds. It holds:

- the conversation: its subject, and what each writer wrote themselves, without the mail quoted under it (the whole
  message when that is only what they passed on), newest first, at most 8,000 characters in all, the answered message
  before the others;
- up to eight mails the person sent ([below](#how-they-write));
- the name people see on mail from that inbox, the date and time, and the person's `points`.

Links are cut to their site, and every email address is replaced with "[address]". Nothing of a blocked sender's goes
along. [What leaves the server](contract-ai.md#what-leaves-the-server) has the words an app shows before a key is saved.

The model answers only what the mails or the person's own words say. Where it needs something only they know, it leaves
a gap in square brackets that names it: "[price]". Where they are asked to agree or to come, it writes as if they will
and says so under `check`; money, and a day that has passed by now, are never agreed to that way.

## What they said aloud

The server never hears anything: the device turns the voice into words, and only the words are sent. With `spoken`, the
model is told that a machine wrote them down as the person spoke:

- It writes what they mean, in good order, without fillers, false starts and what they took back: "Thursday, no, Friday"
  is Friday.
- A word that makes no sense, or a name close to one in the messages, is what sounds like it and fits.
- An amount in another currency than the messages name is in theirs, and `check` says so ("The price is in euros.").
  Apple's recognizer writes "twelve hundred euros" as "$1,200" on a device set to the United States.
- What they say to the writer and not to the reader ("keep it short", "answer in German") is how to write it, and never
  stands in the answer.

## How they write

So that an answer from one company never sounds like another, the model reads mails the person sent **from the same
inbox**, and only what they wrote in them: first up to four to the person being answered, then the newest to others. At
most eight, 800 characters of each and 4,000 in all. Never from another inbox, from the trash, an automatic mail, one of
a word or two, or one to a blocked sender. An inbox nobody has written from gets a friendly, plain answer.

They are there for the manner alone. What only they hold mustn't come into the answer, and the server checks that.

## What is checked

The server reads what the model wrote before anybody sees it:

- **Plain text only:** no subject line, no markup, at most 6,000 characters. Something that isn't an answer is dropped.
- **Nothing from the sample mails:** a link, a number or an amount that only they hold, and the name of somebody they
  greet, are gaps instead ("[link]", "[number]", "[name]"). What stands in mails to two different people is the person's
  own, such as their phone number, and stays.
- **Nothing made up, as far as rules can tell:** a link the conversation doesn't hold becomes "[link]", and an address
  "[address]". An amount, or a number of three digits or more, that stands nowhere is named under `check`.

It can't tell whether a sentence is true, so an app says where an answer came from and to read it first.

## What comes back

A `DraftAskResult`:

| Field | Holds |
|---|---|
| `text` | The answer, without the inbox's signature. Empty when there is none; `ai` and `detail` then say why |
| `gaps` | The places left open, as they stand in `text` |
| `check` | Up to three short sentences on what the answer decided for the person, and up to two on numbers that stand nowhere |
| `instead` | Up to three other answers they may want, a few words each ("Say no"). One sent back at the end of `points` asks for it |
| `sentRead` | How many of the person's own mails were read |
| `ai`, `detail` | `working` when the service answered; else its state and why, in words for the person |

The AI not being set up, paused, refused or too slow is an answer, not an error. Trouble with drafting alone never
touches the AI's own status, so mail is sorted all the same: it is kept as the job's `problem` ([jobs and
settings](contract-ai.md#jobs-and-settings)) until a draft works again. Drafts are counted in the usage as the job
`draft`, a failed one as failed; nothing about the mail is recorded.

## In an app

- **Reply listens first** (since 0.6.0): the person says what they want to answer, the device writes it down, and the AI
  writes the mail from it, for them to read, change and send. Where the server's AI writes no answers, the device can't
  listen, or the person turned that off, Reply opens the empty answer as before.
- **Nothing goes out while loose words stand there:** Send waits until the AI has written them out, or the person has
  stopped it.
- **Typing wins.** An answer that comes after the person went on typing waits beside their words, and takes their place
  only when they say so.
- **What stood there comes back** with Undo, as long as the answer hasn't been changed.
- **A gap isn't sent by accident:** sending with one still open asks first, and names it.
- **An answer nobody touched isn't kept** when the person goes on or closes: it can be asked for again.
- **One by one:** the apps go through the mails that wait for the person's answer ([answers owed](contract-answers.md),
  and "Reply later") one after another, each with its answer written ahead while the person reads the one before. Each
  mail is asked about once.
