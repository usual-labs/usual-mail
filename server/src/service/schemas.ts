// Input shapes, checked by the service itself so every interface (REST now, the chat connector later) gets
// the same answers. Valibot strips nothing silently: unknown fields in bodies are refused.

import {
  AGENT_LEVELS,
  ANSWER_OWED_BY, CATEGORIES, DRAFT_POINTS_LIMIT, INBOX_ICONS, RULE_ACTIONS, SEARCH_ASK_MAX, SEARCH_KINDS, SEND_ALIASES_MAX, SENDER_ACTIONS, ServiceError, SIGNATURE_MAX_LENGTH, STACKS, TASK_ACTION_LIMIT,
  TASK_KINDS, TRUST_LEVELS, UNDO_SEND_MAX_SECONDS,
} from "@usualmail/core";
import type { TaskDue } from "@usualmail/core";
import * as v from "valibot";
import { serverTimeZone } from "../ai/payment-dates.ts";

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(200));
const time = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
/** A category someone can decide: any but `unknown`, which nobody chooses. */
const decidedCategory = v.picklist(CATEGORIES.filter((category) => category !== "unknown"), "A category is conversation, newsletter, invoice, receipt, notification or otp; nobody chooses unknown");
const stack = v.picklist(STACKS);
/** Control characters (C0, DEL, C1) and the line and paragraph separators: never part of a single line. */
export const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const EVERY_CONTROL_CHARACTER = new RegExp(CONTROL_CHARACTERS.source, "g");

/** `text` as one line: control characters and line separators as spaces, then every run of white space one space, trimmed. */
export function asOneLine(text: string): string {
  return text.replace(EVERY_CONTROL_CHARACTER, " ").replace(/\s+/g, " ").trim();
}

/**
 * One line of text that names something (a device, an inbox) or matches mail: trimmed, then refused when anything in it
 * would break a line. A device's name reaches the log, where a newline could forge a line of its own; a rule's list id or
 * subject words changed quietly would match other mail.
 */
export const line = (max: number) => v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(max),
  v.check((text) => !CONTROL_CHARACTERS.test(text), "Can't hold line breaks, tabs or other control characters"),
);

/**
 * One line of prose an agent or a person writes (a decision's or an action's reason, a brief's highlight, a rule's
 * text): made one line (`asOneLine`) rather than refused, so one reason with a line break doesn't refuse a whole batch
 * of 200 decisions, and a teach prompt stored before names were cleaned still makes its rule. None of these reaches the
 * log.
 */
export const prose = (max: number) => v.pipe(v.string(), v.transform(asOneLine), v.minLength(1), v.maxLength(max));

const address = v.strictObject({
  name: v.optional(v.pipe(v.string(), v.maxLength(300))),
  email: v.pipe(v.string(), v.trim(), v.email(), v.maxLength(320)),
});
const addresses = v.pipe(v.array(address), v.maxLength(100));

/** A calendar date, YYYY-MM-DD, that exists. */
const calendarDate = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}$/, "A date looks like 2026-12-05"),
  v.check((date) => !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date), "Not a calendar date"),
);
/** A time of day, HH:MM in 24 hours. */
const clock = v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time looks like 14:30"));

/** When a task a person or an agent adds is due: a date, and a start and an end time (absent reads as none). */
const taskDue = v.pipe(
  v.strictObject({ date: calendarDate, time: v.optional(v.nullable(clock)), endTime: v.optional(v.nullable(clock)) }),
  v.check((due) => due.endTime == null || (due.time != null && due.endTime > due.time), "A task's end time comes after its start time"),
  v.transform((due): TaskDue => ({ date: due.date, time: due.time ?? null, endTime: due.endTime ?? null })),
);

/** "Add to Tasks"'s details, each optional: their own words, never checked against the mail (docs/contract.md, "Tasks"). */
const taskInput = v.strictObject({
  kind: v.optional(v.picklist(TASK_KINDS, "A task's kind is todo, appointment or request")),
  action: v.optional(prose(TASK_ACTION_LIMIT)),
  due: v.optional(v.nullable(taskDue)),
});

export const ActionSchema = v.variant("kind", [
  v.strictObject({ kind: v.literal("categorize"), category: decidedCategory }),
  v.strictObject({ kind: v.literal("done") }),
  v.strictObject({ kind: v.literal("not_done") }),
  v.strictObject({ kind: v.literal("read") }),
  v.strictObject({ kind: v.literal("unread") }),
  v.strictObject({ kind: v.literal("stack"), stack }),
  v.strictObject({ kind: v.literal("unstack") }),
  v.strictObject({ kind: v.literal("come_back"), at: time, ifNoReply: v.optional(v.boolean()) }),
  v.strictObject({ kind: v.literal("cancel_come_back") }),
  v.strictObject({ kind: v.literal("allow_sender") }),
  v.strictObject({ kind: v.literal("block_sender") }),
  v.strictObject({ kind: v.literal("trash") }),
  v.strictObject({ kind: v.literal("task"), task: v.optional(taskInput) }),
  v.strictObject({ kind: v.literal("not_task") }),
  v.strictObject({ kind: v.literal("no_answer") }),
]);

export const ActInputSchema = v.strictObject({
  threadIds: v.pipe(v.array(id), v.minLength(1), v.maxLength(200)),
  action: ActionSchema,
  reason: v.optional(prose(500)),
});

/** Actions a rule may take (core's `RULE_ACTIONS`). The others change nothing on brand-new mail or need a time. */
const ruleAction = v.pipe(
  ActionSchema,
  v.check((action) => RULE_ACTIONS.includes(action.kind), `A rule's actions can only be ${RULE_ACTIONS.join(", ")}`),
);

export const RuleMatchSchema = v.pipe(
  v.strictObject({
    from: v.optional(v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email())),
    domain: v.optional(v.pipe(v.string(), v.trim(), v.toLowerCase(), v.regex(/^[a-z0-9.-]+\.[a-z0-9-]+$/, "A domain looks like example.com, without @"))),
    listId: v.optional(line(300)),
    subjectContains: v.optional(line(300)),
    to: v.optional(v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email())),
    automated: v.optional(v.boolean()),
  }),
  v.check((match) => Object.values(match).some((value) => value !== undefined), "A rule must match on at least one field"),
);

const ruleThen = v.pipe(v.array(ruleAction), v.minLength(1), v.maxLength(10));

export const RuleDraftSchema = v.strictObject({
  inboxId: id,
  text: prose(500),
  match: RuleMatchSchema,
  then: ruleThen,
});

export const RulePatchSchema = v.strictObject({
  text: v.optional(prose(500)),
  match: v.optional(RuleMatchSchema),
  then: v.optional(ruleThen),
  enabled: v.optional(v.boolean()),
});

/** How much of an inbox's mail a match fits, and sorting it (docs/contract-rules.md). */
export const RuleMatchesSchema = v.strictObject({ inboxId: id, match: RuleMatchSchema });
export const ApplyRuleSchema = v.pipe(
  v.strictObject({
    threadIds: v.optional(v.pipe(v.array(id), v.minLength(1), v.maxLength(200))),
    all: v.optional(v.boolean()),
  }),
  v.check((input) => input.threadIds !== undefined || input.all === true, "Name threads, or ask for all of the rule's mail"),
);

const color = v.pipe(v.string(), v.regex(/^#[0-9A-Fa-f]{6}$/, "A colour is #RRGGBB"), v.toUpperCase());

export const ConnectInboxSchema = v.strictObject({
  name: line(100),
  color,
  provider: v.picklist(["imap", "gmail", "outlook"]),
  credentials: v.unknown(),
  trust: v.optional(v.picklist(TRUST_LEVELS)),
  icon: v.optional(v.picklist(INBOX_ICONS)),
});

/** "HH:MM" by a 24-hour clock. */
const clockTime = v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time is HH:MM"));

export const InboxPatchSchema = v.strictObject({
  name: v.optional(line(100)),
  color: v.optional(color),
  icon: v.optional(v.picklist(INBOX_ICONS)),
  position: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  trust: v.optional(v.picklist(TRUST_LEVELS)),
  guide: v.optional(v.pipe(v.string(), v.maxLength(20_000))),
  agentAccess: v.optional(v.boolean()),
  paused: v.optional(v.boolean()),
  credentials: v.optional(v.unknown()),
  sending: v.optional(v.strictObject({
    name: v.optional(v.nullable(line(100))),
    signature: v.optional(v.pipe(v.string(), v.maxLength(SIGNATURE_MAX_LENGTH, `A signature is at most ${SIGNATURE_MAX_LENGTH} characters`))),
    aliases: v.optional(v.pipe(v.array(address), v.maxLength(SEND_ALIASES_MAX, `An inbox can have at most ${SEND_ALIASES_MAX} added addresses`))),
  })),
  alerts: v.optional(v.strictObject({
    people: v.optional(v.boolean()),
    codes: v.optional(v.boolean()),
    newSenders: v.optional(v.boolean()),
    hours: v.optional(v.nullable(v.strictObject({
      days: v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(7))), v.minLength(1, "Choose at least one day"), v.maxLength(7)),
      from: clockTime,
      to: clockTime,
      timeZone: v.pipe(v.string(), v.maxLength(64), v.check((name) => serverTimeZone(name) === name, "No such time zone")),
    }))),
  })),
});

export const AlertsQuerySchema = v.strictObject({ since: v.optional(time) });

export const AlertSenderSchema = v.strictObject({
  inboxId: id,
  address: v.pipe(v.string(), v.minLength(3), v.maxLength(320)),
  alerts: v.picklist(["always", "never", "default"]),
});

/** What a phone's app gives so that alerts reach it (`PushRegistration`). */
export const PushRegistrationSchema = v.strictObject({
  relay: v.pipe(v.string(), v.maxLength(200), v.check(isRelay, "The relay is an https address without a path")),
  ticket: v.pipe(v.string(), v.minLength(1), v.maxLength(1_000)),
  key: v.pipe(v.string(), v.regex(/^[A-Za-z0-9+/]{43}=$/, "The key is 32 bytes in base64")),
});

function isRelay(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, username, password, pathname, search, hash } = new URL(address);
  return protocol === "https:" && !username && !password && pathname === "/" && !search && !hash;
}

export const ListQuerySchema = v.strictObject({
  inboxId: v.optional(id),
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
});

export const AnswersQuerySchema = v.strictObject({
  ...ListQuerySchema.entries,
  owedBy: v.picklist(ANSWER_OWED_BY, "owedBy is you or them"),
});

export const SendersQuerySchema = v.strictObject({
  inboxId: v.optional(id),
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
  state: v.optional(v.literal("blocked")),
});

/** One sender of one inbox (docs/contract-senders.md). */
export const SenderRefSchema = v.strictObject({
  inboxId: id,
  address: v.pipe(v.string(), v.minLength(3), v.maxLength(320)),
});

export const SenderThreadsQuerySchema = v.strictObject({
  ...SenderRefSchema.entries,
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
});

export const SenderActSchema = v.strictObject({
  ...SenderRefSchema.entries,
  action: v.strictObject({ kind: v.picklist(SENDER_ACTIONS, `All of a sender's mail can only be acted on with ${SENDER_ACTIONS.join(", ")}`) }),
});

/** An inbox's receipts and invoices of some time (docs/contract-papers.md). */
export const PapersQuerySchema = v.strictObject({
  inboxId: id,
  after: time,
  before: time,
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
});

export const HandledQuerySchema = v.strictObject({
  inboxId: v.optional(id),
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
  states: v.optional(v.pipe(v.array(v.picklist(["proposed", "applied", "undone", "rejected", "failed"])), v.minLength(1))),
  includeSilent: v.optional(v.boolean()),
  attentionOnly: v.optional(v.boolean()),
});

/** A search (core's `SearchQuery`, docs/contract-search.md). Whether it says enough to search is the search's own check. */
export const SearchQuerySchema = v.strictObject({
  q: v.optional(v.pipe(v.string(), v.maxLength(200))),
  inboxIds: v.optional(v.pipe(v.array(id), v.maxLength(50))),
  kinds: v.optional(v.pipe(v.array(v.picklist(SEARCH_KINDS, `A kind is one of ${SEARCH_KINDS.join(", ")}`)), v.maxLength(SEARCH_KINDS.length))),
  from: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(320))),
  to: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(320))),
  subject: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(200))),
  hasAttachment: v.optional(v.boolean()),
  after: v.optional(time),
  before: v.optional(time),
  unread: v.optional(v.boolean()),
  tz: v.optional(v.pipe(v.string(), v.maxLength(64))),
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
});

export const SearchAskSchema = v.strictObject({
  question: v.pipe(v.string(), v.maxLength(SEARCH_ASK_MAX, `A sentence is at most ${SEARCH_ASK_MAX} characters`)),
  inboxIds: v.optional(v.pipe(v.array(id), v.maxLength(50))),
  tz: v.optional(v.pipe(v.string(), v.maxLength(64))),
});

export const DraftAskSchema = v.strictObject({
  threadId: id,
  messageId: v.optional(id),
  points: v.optional(v.pipe(v.string(), v.maxLength(DRAFT_POINTS_LIMIT, `What you want said is at most ${DRAFT_POINTS_LIMIT} characters`))),
  spoken: v.optional(v.boolean()),
  tz: v.optional(v.pipe(v.string(), v.maxLength(64))),
});

export const TranslateSchema = v.strictObject({
  language: v.optional(v.pipe(v.string(), v.maxLength(35))),
});

export const TriageQuerySchema = v.strictObject({
  inboxId: v.optional(id),
  limit: v.optional(v.number()),
});

export const DecisionsSchema = v.pipe(
  v.array(v.strictObject({
    threadId: id,
    category: decidedCategory,
    done: v.optional(v.boolean()),
    need: v.optional(v.picklist(["reply", "decide", "pay", "read"])),
    reason: prose(500),
  })),
  v.minLength(1),
  v.maxLength(200),
);

const timeZone = v.pipe(v.string(), v.maxLength(64));

const draftVersion = v.pipe(v.number(), v.integer(), v.minValue(1));

export const DraftInputSchema = v.strictObject({
  id: v.optional(id),
  inboxId: id,
  threadId: v.optional(id),
  inReplyToMessageId: v.optional(id),
  from: v.optional(v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email(), v.maxLength(320))),
  to: addresses,
  cc: v.optional(addresses),
  bcc: v.optional(addresses),
  subject: v.pipe(v.string(), v.maxLength(1000)),
  body: v.pipe(v.string(), v.maxLength(1_000_000)),
  quote: v.optional(v.boolean()),
  forwardOf: v.optional(id),
  version: v.optional(draftVersion),
});

/** How to send a draft (docs/contract-sending.md). Both times together, and one too far ahead, are the service's own check. */
export const SendInputSchema = v.strictObject({
  at: v.optional(time),
  undoSeconds: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(UNDO_SEND_MAX_SECONDS))),
  tz: v.optional(timeZone),
  version: v.optional(draftVersion),
});

export const PeopleQuerySchema = v.strictObject({
  q: v.optional(v.pipe(v.string(), v.maxLength(200))),
  inboxId: v.optional(id),
  limit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
});

export const BriefInputSchema = v.strictObject({
  from: time,
  to: time,
  sections: v.pipe(
    v.array(v.strictObject({
      inboxId: id,
      summary: v.optional(v.pipe(v.string(), v.maxLength(10_000))),
      highlights: v.pipe(v.array(v.strictObject({ threadId: id, line: prose(1000) })), v.maxLength(50)),
    })),
    v.maxLength(100),
  ),
});

/** What an agent may do, by inbox. */
const AgentLevelsSchema = v.pipe(
  v.record(id, v.picklist(AGENT_LEVELS, `A level is ${AGENT_LEVELS.join(", ")}`)),
  v.check((levels) => Object.keys(levels).length <= 100, "At most 100 inboxes"),
);

export const PairingCodeInputSchema = v.strictObject({
  kind: v.picklist(["person", "agent"]),
  inboxIds: v.optional(v.pipe(v.array(id), v.maxLength(100))),
  levels: v.optional(AgentLevelsSchema),
});

export const DevicePatchSchema = v.strictObject({ levels: AgentLevelsSchema });

/** An assistant's request to be connected, as it came in the page's address. Its own parts are checked in `oauth/`. */
export const AgentSignInRequestSchema = v.strictObject({
  query: v.pipe(
    v.record(v.pipe(v.string(), v.maxLength(100)), v.pipe(v.string(), v.maxLength(4_096))),
    v.check((query) => Object.keys(query).length <= 50, "At most 50 parameters"),
  ),
});

export const AgentSignInAnswerSchema = v.variant("allow", [
  v.strictObject({ allow: v.literal(false) }),
  v.strictObject({
    allow: v.literal(true),
    name: line(100),
    levels: v.record(id, v.picklist(["read", "draft"], "An assistant that signs in may read, or read and draft")),
    replaces: v.optional(id),
  }),
]);

export const AgentLogQuerySchema = v.strictObject({
  cursor: v.optional(v.pipe(v.string(), v.maxLength(500))),
  limit: v.optional(v.number()),
});

export const PairInputSchema = v.strictObject({
  code: v.pipe(v.string(), v.minLength(1), v.maxLength(40)),
  name: line(100),
});

export const IdSchema = id;
export const IdsSchema = v.pipe(v.array(id), v.minLength(1), v.maxLength(200));

/** Checks a value against a schema; anything else is `invalid` with a readable list of problems. */
export function check<const S extends v.GenericSchema>(schema: S, value: unknown, what: string): v.InferOutput<S> {
  const result = v.safeParse(schema, value);
  if (result.success) return result.output;
  const problems = result.issues.map((issue) => {
    const path = issue.path?.map((item) => String(item.key)).join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
  throw new ServiceError("invalid", `${what}: ${problems.join("; ")}`);
}

/** `PUT /v1/labels/notifications`: which name the notifications label takes. */
export const NotificationLabelSchema = v.strictObject({ use: v.picklist(["notifications", "updates"], "use is notifications or updates") });
