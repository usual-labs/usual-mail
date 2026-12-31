# Server: drafted answers

How the server does what [the contract's page](../contract-drafting.md) says (0.4.0, migration `0034_drafting`). The
apps' side is [apps-drafting.md](apps-drafting.md), and an answer said aloud (0.6.0) in
[apps-speaking.md](apps-speaking.md). Built and tested on Node and in local workerd against a model that
isn't one; the words of the request were tried on two real models with made-up mail (below). No real mailbox and no real
key yet.

## Where things are

| File | Holds |
|---|---|
| `src/drafting/ask.ts` | `askDraft`: what is refused, the message to answer, the request, what comes back when there is no answer |
| `src/drafting/samples.ts` | The person's own mails that show how they write: which, how many, how much of each |
| `src/drafting/prompt.ts` | The request: the server's words, and the mail in the marked data block. Pure |
| `src/drafting/check.ts` | What the model wrote, before anybody sees it. Pure |
| `src/drafting/fake.ts` | The stand-in for tests; demo mode's answers are in `src/demo/drafts.ts` |
| `src/ai/ask-once.ts` | A request a person waits for: so many a minute from a device, sent once, given up on after a while. Shared with search's sentence |

The job `draft` stands beside the two that work on mail in `ai/models.ts` (what kind of model it needs), `ai/sdk.ts`
(its default models), `ai/choices.ts` (the models a person is offered) and `ai/settings.ts` (its test and its `problem`,
`server_state.ai_draft_problem`).

## Choices

- **A model that writes well, not the small one:** GPT-6.1 Terra on both gateways (`openai/gpt-6.1-terra`) and with
  OpenAI's own key (`gpt-6.1-terra`), the owner's choice of 2026-12-31 (their "GPT 6 Terra": 6.1 is the version that
  has a Terra); `claude-sonnet-5-6` with Anthropic's own key. Until 0.5.0 it was Claude Sonnet 5.6 on the gateways and
  `gpt-6.2-sol` directly. A chosen model stays; only the default changed. It runs once per press and its words go out
  under the person's name. About half a US cent a draft by the list prices of 2026-12-31 (US$1 a million tokens in, US$5
  out), not measured.
- **The models offered** (`DRAFT_CHOICES`) are the strongest, middle and quick ones of OpenAI and Anthropic and one of
  Google's, each on its service's list with structured output on 2026-12-31. Any other id may be typed. The list needs a
  look when models change: one that is gone answers `model_not_found`, which stands under the choice.
- **At most 8,000 tokens to write,** its thinking included, and no effort is set: these models think by themselves.
- **The answer is an object** (`answer`, `check`, `instead`), so what the person has to look at never stands in the
  mail.
- **Its trouble is its own.** `askDraft` never calls `recordFailure`: a refused draft would stop the sorting of all mail
  for an hour. A failure the service gets over by itself is told to the person and not kept.
- **A done thread may be drafted on.** The person opened it and pressed the button. The mails that go along as samples
  of how they write may be from done threads too. Nothing else of a done thread is sent, but what the details of a
  recent receipt or invoice need.
- **What a sample is about is taken out by rules,** after the model was told to leave it out: a name, number or link
  that stands in only one correspondent's mails belongs to that person. What stands in mails to two of them is the
  writer's own.
- **The log says only the kind** of what was taken out ("number, name"), never the words.

## The request's words

Tried on 2026-12-24 on Claude Sonnet and Claude Haiku with 14 made-up conversations in four languages (a price asked
for, two questions at once, a date gone by, a reproach, an attachment promised, an instruction hidden in a mail, no
mails of one's own, a nudge). All answers could be sent after the gaps were filled. What the trials changed: the points
count above every other rule, a day that has passed is a gap, money is never agreed to, a yes or no left open is offered
as two answers.

**Said aloud** (2026-12-31; GPT-6.1 Terra through the Codex command, with made-up mail and what a recognizer makes of
speech): a yes with a day taken back, loose thoughts out of order, names and words misheard, "shorter" and "no, tell her I
can't" said over a written answer, another language, dictated punctuation, amounts. What the trials changed:

- **The spoken words come first, and how to read them after.** Named only at the end of the instructions, "yes, fine" was
  passed over and the model answered from the mail alone.
- **What they say to the writer** ("keep it short", "not too friendly") stood in the answer until it was told apart.
- **Money:** Apple's recognizer writes "twelve hundred euros" as "$1,200". The answer kept the dollars until it was told
  to go by the currency of the messages and to say so under `check`. Dollars stay where the mail names dollars, or no
  currency.

## Tests

`drafting` (what is sent, samples, refusals, limits, trouble), `drafting-prompt`, `drafting-check`, `demo-drafts` and
`cloudflare/drafting`; `ai-linear` reads the check against adversarial text. About 90 rules were broken one at a time:
all but three failed a test, and those three change nothing that can be seen.
