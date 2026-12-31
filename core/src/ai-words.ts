/**
 * What leaves the server for each of the AI's jobs, once: the numbers and names the server builds its requests with,
 * and the words every interface shows a person before it saves an AI key, which is their consent to every inbox's mail
 * going to that service (docs/contract-ai.md, "What leaves the server"). The server builds requests only from the fields named in `AI_SENT_FIELD_WORDS`, and its tests fail on
 * any other, so the words a person reads stay exactly true.
 */
import { AI_JOBS, type AiConnection, type AiGateway, type AiJob, type AiJobSetting, type AiProvider } from "./ai.ts";
import { DRAFT_SAMPLES_MAX, DRAFT_SAMPLES_TEXT_LIMIT, DRAFT_THREAD_TEXT_LIMIT } from "./drafting.ts";
import { TRANSLATE_TEXT_LIMIT } from "./translating.ts";

/** The most of one message's text the categorize job sends. */
export const CATEGORIZE_TEXT_LIMIT = 4_000;
/** The most of a subject any job sends (0.1.3: a subject had no limit, and a long one was read under the server's lock). */
export const SUBJECT_LIMIT = 1_000;
/** The most text, over all of a thread's messages, the summarize job sends. */
export const SUMMARIZE_TEXT_LIMIT = 8_000;
/** The longest summary the server keeps. */
export const SUMMARY_LIMIT = 200;
/** The longest gist (`Thread.gist`) the server keeps. */
export const GIST_LIMIT = 60;
/** How the summarize job names a sender who gave no name. Never their address. */
export const NAMELESS_SENDER = "someone";
/** How the summarize job names the mailbox's own messages. */
export const OWN_SENDER = "you";
/** What stands in a summarize request for an email address in the subject or a message's text. */
export const ADDRESS_STAND_IN = "[address]";

/** Each gateway's and provider's name, as a person reads it. */
export const AI_SERVICE_NAMES: Record<AiGateway | AiProvider, string> = {
  vercel: "Vercel's AI Gateway",
  openrouter: "OpenRouter",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

/** "Vercel's AI Gateway", "OpenRouter", "OpenAI", "Anthropic". */
export function aiServiceName(connection: AiConnection): string {
  return AI_SERVICE_NAMES[connection.kind === "gateway" ? connection.gateway : connection.provider];
}

/** One service a person can give the server a key for, as an interface offers it before any key is set. */
export interface AiServiceChoice {
  connection: AiConnection;
  /** "OpenRouter". */
  name: string;
  /** What the key reaches, in a few words: "one key reaches several companies' models". */
  about: string;
  /** Where a person makes a key: an https page at the service itself. */
  keyUrl: string;
}

/**
 * The services a key can be for, in the order every interface offers them (`GET /v1/ai/services`): the command, the
 * dashboard and the apps show this list, so a service added here reaches all of them. Vercel's AI Gateway comes first:
 * its default models are the ones the project's audits were made with. The key pages are the ones each service's own
 * documentation names (read 2026-11-17 for Vercel, 2026-12-03 for the others).
 */
export const AI_SERVICE_CHOICES: readonly AiServiceChoice[] = [
  {
    connection: { kind: "gateway", gateway: "vercel" },
    name: AI_SERVICE_NAMES.vercel,
    about: "one key reaches several companies' models",
    keyUrl: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys",
  },
  {
    connection: { kind: "gateway", gateway: "openrouter" },
    name: AI_SERVICE_NAMES.openrouter,
    about: "one key reaches several companies' models",
    keyUrl: "https://openrouter.ai/keys",
  },
  {
    connection: { kind: "direct", provider: "openai" },
    name: AI_SERVICE_NAMES.openai,
    about: "OpenAI's own key",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    connection: { kind: "direct", provider: "anthropic" },
    name: AI_SERVICE_NAMES.anthropic,
    about: "Anthropic's own key",
    keyUrl: "https://platform.claude.com/settings/keys",
  },
];

/**
 * What the AI costs with the server's default models, in US cents for every 1,000 messages, as a person reads it before
 * saving a key. Never a promise: the person's account at the service shows what it really costs.
 * - **Vercel's AI Gateway: measured.** On the maintainer's own server in the week to 2026-12-03 (the decision model
 *   for categorizing, Claude Haiku 5.5 for summaries, payment details and events), a summarize request averaged 2,192
 *   tokens in and 396 out, US$0.00042, and a categorize request US$0.00002: about 44 cents for 1,000 messages, and
 *   38 over the 30 days before.
 * - **Elsewhere: estimated** from those summaries at the same list prices (US$0.10 a million tokens in, US$0.50 out,
 *   for Claude Haiku 5.5 and GPT-6 Luna): the summaries' 42 cents, plus a language model categorizing (a request about
 *   half a summary's size, 15 to 30 cents), payment details and events: 50 to 80 cents.
 * A thread whose mail keeps arriving is processed again, and a model a person chooses costs what the service charges.
 */
export const AI_COST_ESTIMATE_CENTS = {
  measured: { cents: 40, on: "one person's mail in December 2026" },
  estimated: { low: 50, high: 80, pricedOn: "December 2026" },
  per: 1_000,
} as const;

/** The estimate as a sentence, for the service a key is for. */
export function aiCostWords(connection: AiConnection): string {
  const service = aiServiceName(connection);
  const { measured, estimated, per } = AI_COST_ESTIMATE_CENTS;
  const vercel = connection.kind === "gateway" && connection.gateway === "vercel";
  const amount = vercel
    ? `about ${measured.cents} US cents on your account at ${service} (measured on ${measured.on})`
    : `roughly ${estimated.low} to ${estimated.high} US cents on your account at ${service} (an estimate, at the prices of ${estimated.pricedOn})`;
  return `With the models the server chooses, sorting and summarizing ${thousands(per)} messages costs ${amount}. Your account there shows what it really costs.`;
}

/** 4000 as "4,000". */
function thousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Every field the request of a job that runs by itself carries about mail, with the words that name it. A categorize
 * request carries one item with these fields (`from` holds `name` and `email`); a summarize request carries `subject`
 * first, then one item per message with `from` and `text`. Nothing else about mail is ever sent for them; a draft's
 * fields are in `AI_DRAFT_FIELD_WORDS`.
 */
export const AI_SENT_FIELD_WORDS = {
  categorize: {
    subject: `the subject (at most ${thousands(SUBJECT_LIMIT)} characters)`,
    from: "the newest incoming message's sender name and address",
    listId: "its List-Id",
    machineSent: "whether it looks machine-sent",
    text:
      "that message's text (made from its HTML when it has no text part or only a short stub of one), with each link " +
      `cut to its site and invisible characters, padding and long divider lines taken out, at most ${thousands(CATEGORIZE_TEXT_LIMIT)} characters`,
  },
  summarize: {
    subject: `the subject (at most ${thousands(SUBJECT_LIMIT)} characters)`,
    text:
      "the text of the thread's messages from the newest back, with links cut to their site and invisible characters " +
      `taken out, at most ${thousands(SUMMARIZE_TEXT_LIMIT)} characters in all`,
    from: `each with its sender's name ("${NAMELESS_SENDER}" when the sender gave none, "${OWN_SENDER}" for your own)`,
    sent: "the day it was sent (its weekday and date where the server runs)",
  },
} as const satisfies Record<Exclude<AiJob, "draft">, Record<string, string>>;

/**
 * The one field a search asked in a sentence carries (docs/contract-search.md, "Asking in a sentence"): the sentence.
 * Nothing about mail, senders or inboxes goes with it.
 */
export const AI_ASK_FIELD_WORDS = {
  question: "the sentence as you wrote it",
} as const;

/**
 * The fields of the question whether the writer of a thread's newest mail waits for an answer (docs/contract-answers.md),
 * asked on the categorize job's model.
 */
export const AI_ANSWER_FIELD_WORDS = {
  subject: `the subject (at most ${thousands(SUBJECT_LIMIT)} characters)`,
  from: `who wrote that mail, as "${OWN_SENDER}" or "${NAMELESS_SENDER}"`,
  text: `its text without the mail quoted under it, at most ${thousands(CATEGORIZE_TEXT_LIMIT)} characters`,
} as const;

/**
 * The fields of a draft the person asks for (docs/contract-drafting.md): `subject` first, then one item per message of
 * the conversation, then one per mail of the person's own. Beside them, in the server's own words, the person's name as
 * people see it, the date and time, and what they typed or said.
 */
export const AI_DRAFT_FIELD_WORDS = {
  subject: `the subject (at most ${thousands(SUBJECT_LIMIT)} characters)`,
  text: `what the messages of that conversation say, without the mail quoted under them, at most ${thousands(DRAFT_THREAD_TEXT_LIMIT)} characters in all`,
  from: `each with its sender's name ("${NAMELESS_SENDER}" when the sender gave none, "${OWN_SENDER}" for your own)`,
  sent: "the day it was sent",
  answer: "which of them you answer",
  yours:
    `up to ${DRAFT_SAMPLES_MAX} mails you sent from the same inbox, only what you wrote in them, at most ` +
    `${thousands(DRAFT_SAMPLES_TEXT_LIMIT)} characters in all, so the answer reads like you`,
} as const;

/**
 * The fields of a mail the person asks to have translated (docs/contract-translating.md): `subject` first, then one item
 * per line of the message.
 */
export const AI_TRANSLATE_FIELD_WORDS = {
  subject: `the subject (at most ${thousands(SUBJECT_LIMIT)} characters)`,
  line: `the text of that one message, at most ${thousands(TRANSLATE_TEXT_LIMIT)} characters`,
} as const;

const C = AI_SENT_FIELD_WORDS.categorize;
const S = AI_SENT_FIELD_WORDS.summarize;
const D = AI_DRAFT_FIELD_WORDS;
const T = AI_TRANSLATE_FIELD_WORDS;

/** What each job sends, and what is never sent, as sentences. The same for every inbox and service. */
export const AI_SENT_WORDS = {
  categorize:
    `${C.subject}; ${C.from}, ${C.listId} and ${C.machineSent}; and ${C.text}. For machine-sent mail from a sender you ` +
    "haven't let in, the same may be sent once more, to ask whether it is a sign-in link, a security alert, an order " +
    "update or another notice that may skip Screening.",
  summarize:
    `${S.subject}, and ${S.text}, ${S.from} and ${S.sent}. Any email address in the subject or the text is replaced with ` +
    `${ADDRESS_STAND_IN}, so no address is sent. Never for a one-time code. For a receipt or an invoice the same is ` +
    "sent, and in place of a summary the AI is asked who the money goes to or came from, how much, whether it is " +
    "paid, will be charged or is to be paid, whether it is a refund, when it is due or charged and what it was for. " +
    "For a notification the same is sent, and with the summary the AI is asked what happened, about what, and when, " +
    "and whether it asks you to do something or to be somewhere, and by when. For a conversation the same is sent, and " +
    "with the summary the AI is asked for the same in a few words, and whether someone asks you to do something, and by when.",
  answer:
    "once for a thread whose newest mail nobody has answered for a working day (three, when that mail is yours), to ask " +
    `whether its writer waits for an answer: ${AI_ANSWER_FIELD_WORDS.subject}; ${AI_ANSWER_FIELD_WORDS.from}; and ` +
    `${AI_ANSWER_FIELD_WORDS.text}, with links cut and any email address replaced as for a summary.`,
  draft:
    `only when you ask for a draft, and only then: ${D.subject}; ${D.text}, ${D.from} and ${D.sent}, and ${D.answer}; ` +
    `${D.yours}; and beside them the name people see on your mail, the date and time, and what you typed or said. Your ` +
    "device turns what you say into words itself: no recording is sent. Links are cut and any email address is replaced " +
    "as for a summary. Never a mail from another inbox.",
  translate:
    `only when you ask for a mail in your language, and only then: ${T.subject} and ${T.line}, to the model that ` +
    `summarizes. "[link]" stands for every link in it and ${ADDRESS_STAND_IN} for every email address: the server keeps ` +
    "both and puts them back. No sender's name goes with it.",
  ask:
    `only when you ask search in a sentence, and only then: ${AI_ASK_FIELD_WORDS.question}, with today's date and ` +
    "weekday, to be turned into search filters. Nothing from your mail goes with it: no message, no sender's name or " +
    "address, no inbox's name or address. What you type into the search field otherwise is never sent.",
  never:
    "attachments or their names, HTML, remote pictures, who else a message was sent or copied to, any credentials, " +
    "an inbox's guide, rules, anything from a sender you blocked, spam, threads in the trash, or threads that are done " +
    "(except a receipt or an invoice of the last two months, to read its amount, and what a draft or a translation you ask for needs). " +
    "Testing the AI sends no mail.",
} as const;

/**
 * The words an interface shows before it saves an AI key (or one for another service): what leaves the server and to
 * whom. Saving the key is the person's consent, for every inbox connected to the server, now and later. The server
 * builds them (`GET /v1/ai/disclosure`) with this file's `aiDisclosure`, and every interface shows what it answers, so
 * they can't differ.
 */
export interface AiDisclosure {
  /** The service the mail goes to: "Vercel's AI Gateway". */
  service: string;
  /**
   * A whole sentence: "Saving this key sends the mail of every inbox connected to this server, now and later, out of
   * your server to Vercel's AI Gateway, which passes it on to the company that runs each model (categorize: …;
   * summarize: …; draft: …)." The models are named when the builder is given them, as the server always does.
   */
  destination: string;
  /** "Vercel's AI Gateway's own terms then apply to what it receives." */
  terms: string;
  /**
   * What it costs, roughly, on the person's own account at the service (`aiCostWords`): an estimate for the server's
   * default models. Since 0.2.0; a server older than that sends none, and an interface then shows nothing for it.
   */
  cost?: string;
  /** "For each thread the AI processes, the server sends:" */
  lead: string;
  /**
   * To categorize it, to summarize it, to see who owes an answer, to draft an answer, to translate it, to search by a
   * sentence, and never, in that order.
   */
  sent: Array<{ label: string; words: string }>;
  /** What it works through: new mail as it arrives, then the synced mail that isn't done and recent receipts that are. */
  history: string;
}

/**
 * What leaves the server and to whom, for a key for `connection`, with `jobs` the models that would do each job there
 * (the server passes the person's chosen models for the service already set, otherwise that service's defaults).
 * Without `jobs` the words name no models.
 */
export function aiDisclosure(input: { connection: AiConnection; jobs?: readonly AiJobSetting[] }): AiDisclosure {
  const service = aiServiceName(input.connection);
  const model = (job: AiJob) => {
    const setting = input.jobs?.find((item) => item.job === job);
    return setting?.model ?? setting?.defaultModel ?? "";
  };
  const models = input.jobs ? ` (${AI_JOBS.map((job) => `${job}: ${model(job)}`).join("; ")})` : "";
  const gateway = input.connection.kind === "gateway";
  // OpenRouter passes a request to one of several companies that run a model; the server asks for those that don't
  // collect what they receive, by OpenRouter's account of each (`data_collection: "deny"`; docs/contract-ai.md, "What
  // leaves the server"). That isn't zero retention: OpenRouter's own retention for abuse checks may still apply.
  const careful = input.connection.kind === "gateway" && input.connection.gateway === "openrouter"
    ? ` The server asks ${service} to use only companies that, by ${service}'s data policies, don't collect what they receive (keep it beyond answering, or train on it).`
    : "";
  return {
    service,
    destination:
      `Saving this key sends the mail of every inbox connected to this server, now and later, out of your server to ${service}` +
      (gateway ? `, which passes it on to the company that runs each model${models}.${careful}` : `${models}.`),
    terms: `${service}'s own terms then apply to what it receives.`,
    cost: aiCostWords(input.connection),
    lead: "For each thread the AI processes, the server sends:",
    sent: [
      { label: "To categorize it", words: AI_SENT_WORDS.categorize },
      { label: "To summarize it", words: AI_SENT_WORDS.summarize },
      { label: "To see who owes an answer", words: AI_SENT_WORDS.answer },
      { label: "To draft an answer", words: AI_SENT_WORDS.draft },
      { label: "To translate it", words: AI_SENT_WORDS.translate },
      { label: "To search by a sentence", words: AI_SENT_WORDS.ask },
      { label: "Never", words: AI_SENT_WORDS.never },
    ],
    history: "It processes new mail as it arrives, then every thread of each inbox's synced mail that isn't done, newest first, and the receipts and invoices of the last two months that are.",
  };
}
