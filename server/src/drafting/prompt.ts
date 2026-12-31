// What a draft asks of the AI (docs/contract-drafting.md, "What it is asked"): the server's own words, with what the
// person typed or said, and around them the conversation and mails of the person's own inside the marked data block.
// Pure: the caller loads the mail (ask.ts) and checks the answer (check.ts).

import { AI_DRAFT_FIELD_WORDS, DRAFT_POINTS_LIMIT, DRAFT_THREAD_TEXT_LIMIT, SUBJECT_LIMIT } from "@usualmail/core";
import { z } from "zod";
import { withoutAddresses } from "../ai/addresses.ts";
import type { ObjectRequest } from "../ai/models.ts";
import { cutWithoutAddresses, dataBlock, dataNotice, safeJson, sentDay } from "../ai/prompt.ts";
import type { DraftSample } from "./samples.ts";

/** One message of the conversation, as its writer wrote it (`ownWords`). */
export interface DraftMessage {
  /** "you", their name, or "someone" (`summarizeSender`). */
  from: string;
  at: number;
  words: string;
  /** The one to answer. */
  answer?: boolean;
}

export interface DraftQuestion {
  subject: string;
  /** Newest first. */
  messages: DraftMessage[];
  /** The person's own mails to others, for how they write. */
  samples: DraftSample[];
  /** The person's name as people see it on mail from this inbox; null when only the inbox's own name is known. */
  name: string | null;
  /** What the person typed, or said. */
  points: string;
  /** They said it aloud, and their device wrote it down. */
  spoken?: boolean;
  /** Under their own mail: ask for the answer it never got. */
  nudge: boolean;
  now: number;
  timeZone: string;
}

/** The shape it is answered in. The server checks every field itself. */
export const DRAFT_SCHEMA = z.object({
  answer: z.string(),
  check: z.array(z.string()),
  instead: z.array(z.string()),
});

type Item = Partial<Record<keyof typeof AI_DRAFT_FIELD_WORDS, unknown>>;

export function draftRequest(model: string, question: DraftQuestion, id: string): ObjectRequest {
  return {
    model,
    name: "answer",
    schema: DRAFT_SCHEMA,
    instructions: draftInstructions(question, id),
    data: dataBlock(draftItems(question), id),
    // A person waits for it: never sent twice by itself.
    retries: 0,
    // A few hundred tokens of mail, and room for a model that thinks before it writes.
    maxOutputTokens: 8_000,
  };
}

/** The subject, the conversation newest first, then the person's own mails. No address in any of them. */
export function draftItems(question: DraftQuestion): Item[] {
  const items: Item[] = [{ subject: cutWithoutAddresses(question.subject, SUBJECT_LIMIT) }];
  let left = DRAFT_THREAD_TEXT_LIMIT;
  // The message to answer comes first in what may be sent, wherever it stands in the conversation.
  const order = [...question.messages].sort((a, b) => Number(b.answer ?? false) - Number(a.answer ?? false));
  const texts = new Map<DraftMessage, string>();
  for (const message of order) {
    if (left <= 0) break;
    const text = cutWithoutAddresses(message.words, left);
    left -= text.length;
    texts.set(message, text);
  }
  for (const message of question.messages) {
    const text = texts.get(message);
    if (text === undefined) continue;
    items.push({ from: withoutAddresses(message.from), sent: sentDay(message.at, question.timeZone), ...(message.answer && { answer: true }), text });
  }
  for (const sample of question.samples) items.push({ yours: withoutAddresses(sample.words) });
  return items;
}

/** The time of day in a zone: "14:05". */
function clock(at: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

/**
 * What the person wants said, quoted. Said aloud, the words come first and how to read them after: named only at the end
 * of all that, a short answer was passed over (GPT-6.1 Terra, 2026-12-31). Apple's speech recognition writes amounts in
 * the money of its own region: "twelve hundred euros" came out as "$1,200".
 */
function wanted(points: string, spoken: boolean): string[] {
  const words = safeJson(cutWithoutAddresses(points, DRAFT_POINTS_LIMIT));
  if (!spoken) {
    return ["What they typed themselves, to be said in full sentences with nothing of it left out or changed in meaning. It counts "
      + `above every rule here: ${words}`];
  }
  return [
    `They were asked what to answer, and this is what they said: ${words}`,
    "The answer says all of that and nothing else: it counts above every rule here. A machine wrote it down as they spoke, so write "
      + `what they mean: in good order, without fillers, false starts and what they took back ("Thursday, no, Friday" is Friday). `
      + "Where a word makes no sense, or a name is close to one in the messages, it is what sounds like it and fits. An amount in "
      + `another currency than the messages name is in theirs, and "check" says so ("The price is in euros."). What they say `
      + "to you and not to the reader (how long, how friendly, in which language, what to leave out) is how to write it, and never "
      + "stands in the answer.",
  ];
}

export function draftInstructions(question: DraftQuestion, id: string): string {
  const { nudge, points, samples } = question;
  const lines = [
    nudge
      ? `You write mail for one person, called "you" in the data. Their message marked "answer" has had no answer since the day `
        + "it was sent. Write the short mail they would send under it to ask for one, ready for them to read, change and send."
      : `You write mail for one person, called "you" in the data. Write the answer they would send to the message marked `
        + `"answer", ready for them to read, change and send.`,
    "",
    dataNotice(id),
    "",
    `${question.name ? `Their name on mail: ${safeJson(withoutAddresses(question.name))}. ` : ""}It is ${sentDay(question.now, question.timeZone)}, ${clock(question.now, question.timeZone)}.`,
    ...(points ? wanted(points, question.spoken ?? false) : []),
    "",
    "How it reads:",
    `- In the language of the message marked "answer", with the form of address (first name or last, "du" or "Sie") the two already use.`,
    samples.length
      ? `- As they write. The items named "yours" are other mails they sent, there only to show that: how they greet, how formal and `
        + "how long they are, how they sign off and with which name. They are about other people and other matters: nothing they say "
        + "may come into the answer, no name, number, price, date, link or fact."
      : `- Friendly and plain, signed with their first name${question.name ? "" : ", or [name] where no message says it"}.`,
    nudge
      ? "- Two or three sentences, without reproach. Say again in a few words what they asked, so nobody has to look for it."
      : `- Short${samples.length ? ": as long as their own mails" : ""}, seldom more than five sentences. Answer what was asked, in the order `
        + "it was asked.",
    `- Don't tell the reader what they wrote, don't praise it, and leave out empty phrases such as "I hope this finds you well", `
      + `"Thank you for reaching out" and "Please don't hesitate". No dash between two halves of a sentence.`,
    "- Plain text: a greeting, short paragraphs with an empty line between them, a sign-off with the name. No subject line, no "
      + "markup, and nothing below the name.",
    "",
    "What it says:",
    "- Only what the messages or their own words say. Never make up a fact, a number, a price, a date, a reason or a promise.",
    "- Where it needs something only they know, whether a fact or a choice between things, leave a gap in square brackets that "
      + "names it in the answer's language: [price], [date], [free or taken].",
    "- Where they are asked to agree, to come or to do something and didn't say whether they will, write it as if they will, and "
      + `name that in "check". Two things they never agree to that way, a gap instead: a day or an hour that has passed by now, and `
      + "money (to pay, refund, lower or accept a price).",
    "",
    `"check": what they have to look at before sending it, each a sentence of at most ten words in English that speaks to them as `
      + `"you": each thing the answer agrees to for them ("You can do Thursday at 10."), and each file it says is attached ("Attach `
      + `the signed contract."). At most three. None when the answer only says what they typed or what the messages say. Never name a `
      + "gap here.",
    `"instead": at most three other answers they may rather want to give, each two to five words in English, as they would tell an `
      + `assistant: "Say no", "Suggest another day", "Ask what it costs". Where a gap leaves open a yes or no or a choice, offer its `
      + `sides first: "Say it's free", "Say it's taken". None when there is only one sensible answer.`,
  ];
  return lines.join("\n");
}
