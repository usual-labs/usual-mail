// The server's checks on what a model says a thread asks of the reader (docs/contract-ai.md, "Tasks"; the owner's
// request of 2026-12-05). Precision before recall: a false task hides a notification from Updates, so nothing the model
// says is kept unless it holds up. The kind must be one the thread's category allows (core's `TASK_AI_KINDS`); the
// action must be a safe plain line without relative words, and not one that names a non-task (paying, buying, viewing,
// replying); a notification's to-do is no task when its own event says it is a delivery on its way or a security
// notice; the due date and times are checked as an event's (event-dates.ts, event.ts), an appointment with none taking
// its event's moment; and an appointment with no date, or already past when the mail came, is no task. A fact that
// fails is dropped with a reason code, never anything of the mail. Pure.

import { TASK_ACTION_LIMIT, TASK_AI_KINDS, type Category, type NotificationEvent, type TaskDue, type TaskKind } from "@usualmail/core";
import type { AiTask } from "../db/index.ts";
import { checkDate } from "./event-dates.ts";
import { withoutRelativeWords } from "./event-lines.ts";
import { checkMoment, type EventChange, type EventDrop } from "./event.ts";
import { localDates, type DatedText } from "./payment-dates.ts";
import { plainLine } from "./payment.ts";

/** A fact the server dropped from a task, and why: a reason code only. */
export interface TaskDrop {
  field: "answer" | "task" | "action" | "dueDate" | "dueTime" | "dueEndTime";
  reason: string;
}

/**
 * What the server changed in a task, logged by code: a relative word taken out of the action (`relative_word`), an
 * appointment's date taken from its event (`from_event`), a time given the day its message was sent (`dated`), or a time
 * marked UTC converted to its time zone (`from_utc`).
 */
export type TaskChange = "relative_word" | "from_event" | "dated" | "from_utc";

/**
 * What `checkTask` keeps: the task (null when the answer gives none, or none holds up), whether the answer could be read
 * at all (`usable`: an unusable one keeps the task the thread had), and what was dropped and changed.
 */
export interface CheckedTask {
  task: AiTask | null;
  usable: boolean;
  drops: TaskDrop[];
  changes: TaskChange[];
}

/** What the checks read beside the answer: the thread's category, its event as just checked, and the text it was given. */
export interface TaskContext {
  category: Category;
  /** A notification's event from the same answer, as the server kept it; null for a conversation. */
  event: NotificationEvent | null;
  /** The text the model was given, and each part of it with its message's date. */
  text: string;
  sources: readonly DatedText[];
  /** The server's time zone, in which messages' days were stated. */
  timeZone: string;
}

interface RawTask {
  task: string | null;
  action: string | null;
  dueDate: string | null;
  dueTime: string | null;
  dueEndTime: string | null;
}

const FIELDS = ["task", "action", "dueDate", "dueTime", "dueEndTime"] as const;

/** The task's fields of the model's object, if they have the shape asked for (a missing one reads as nothing), else null. */
function readRaw(value: unknown): RawTask | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const raw: Partial<RawTask> = {};
  for (const field of FIELDS) {
    const given = record[field];
    if (given === undefined || given === null) raw[field] = null;
    else if (typeof given === "string") raw[field] = given.trim() || null;
    else return null;
  }
  return raw as RawTask;
}

/**
 * The first words of an action that name something else than a task, as `reason: phrases`. A notification's: paying
 * (bills stay in Receipts), buying, nudges and other marketing, and viewing or reading. A conversation's: answering,
 * which is "To reply"'s. Either way an action that asks for an opinion (`SURVEY_ACTION`) is none.
 */
const NOTIFICATION_NOT_TASKS: ReadonlyArray<[string, readonly string[]]> = [
  ["payment", ["pay", "settle", "top up", "make a payment", "make payment"]],
  ["marketing", ["buy", "shop", "order", "upgrade", "subscribe", "donate", "redeem", "claim", "save", "get", "try", "discover", "explore", "learn", "watch", "join", "sign up", "finish setting up", "finish signing up", "complete your profile", "complete your setup", "complete your account"]],
  ["view", ["view", "read", "see", "check out", "browse", "track", "download", "open"]],
];
const CONVERSATION_NOT_TASKS: ReadonlyArray<[string, readonly string[]]> = [
  ["reply", ["reply", "respond", "answer", "write back", "get back", "let", "tell", "rsvp", "confirm"]],
];

/** An action that asks for an opinion: a survey, a rating, feedback (a request for a review is no task; a reply isn't either). */
const SURVEY_ACTION = /(?<![\p{L}])(?:surveys?|feedback|rate|rating|review us)(?![\p{L}])/iu;
/** An action about one's security (a notice, not a task). */
const SECURITY_ACTION = /(?<![\p{L}])(?:passwords?|sign-?in activity|log-?in activity|secure (?:your|the) account|two-factor|2fa)(?![\p{L}])/iu;
/** An event status that is a security notice. */
const SECURITY_STATUS = /(?<![\p{L}])(?:sign(?:ed)?[- ]?in|log(?:ged)?[- ]?in|passwords?|security|suspicious|new device|two-factor|2fa)(?![\p{L}])/iu;
/** An event status that is a delivery on its way, or done. */
const DELIVERY_STATUS = /^(?:(?:order|parcel|package|shipment)\s+)?(?:dispatched|shipped|in\s+transit|on\s+(?:its|the)\s+way|arriving|out\s+for\s+delivery|delivered)\b/iu;
/** An action that only waits for a delivery. */
const DELIVERY_ACTION = /(?<![\p{L}])(?:receive|expect|wait\s+for|be\s+(?:at\s+)?home)(?![\p{L}])/iu;
/** An action that picks something up: a delivery that waits for the reader is a task ("ready for pickup", "pick up by"). */
const PICKUP_ACTION = /(?<![\p{L}])(?:pick\s*-?\s*up|pickup|collect|retrieve|sign\s+for|arrange\s+(?:a\s+)?(?:re)?delivery|reschedule)(?![\p{L}])/iu;

/** The reason an action names something else than a task, by its first words, or null. */
function notATask(action: string, list: ReadonlyArray<[string, readonly string[]]>): string | null {
  const words = action.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
  for (const [reason, phrases] of list) {
    if (phrases.some((phrase) => words === phrase || words.startsWith(`${phrase} `))) return reason;
  }
  return null;
}

/**
 * The task an answer gives that checks out against the text the model was given (`context`), or none, with what was
 * dropped and changed. An answer that can't be read at all is `usable: false`.
 */
export function checkTask(value: unknown, context: TaskContext): CheckedTask {
  const none = (drops: TaskDrop[], usable = true, changes: TaskChange[] = []): CheckedTask => ({ task: null, usable, drops, changes });
  if (value === null || value === undefined) return none([{ field: "answer", reason: "no_answer" }], false);
  const raw = readRaw(value);
  if (!raw) return none([{ field: "answer", reason: "shape" }], false);
  if (raw.task === null) return none([]);
  const kinds = TASK_AI_KINDS[context.category] ?? [];
  const kind = raw.task.toLowerCase() as TaskKind;
  if (!kinds.includes(kind)) return none([{ field: "task", reason: "kind" }]);
  const changes: TaskChange[] = [];
  // The action: a safe plain line without relative words. Without one there is no task.
  const line = plainLine(raw.action, TASK_ACTION_LIMIT);
  if (line === null) return none([{ field: "action", reason: "missing" }]);
  if ("dropped" in line) return none([{ field: "action", reason: line.dropped }]);
  const kept = withoutRelativeWords(line.line);
  if ("dropped" in kept) return none([{ field: "action", reason: kept.dropped }]);
  if (kept.changed) changes.push("relative_word");
  const action = kept.line;
  // What the words name, and what the notification's own event says.
  const named = notATask(action, context.category === "conversation" ? CONVERSATION_NOT_TASKS : NOTIFICATION_NOT_TASKS);
  if (named) return none([{ field: "task", reason: named }], true, changes);
  if (SURVEY_ACTION.test(action)) return none([{ field: "task", reason: "survey" }], true, changes);
  if (kind === "todo") {
    const status = context.event?.status ?? "";
    if (SECURITY_ACTION.test(action) || SECURITY_STATUS.test(status)) return none([{ field: "task", reason: "security" }], true, changes);
    if ((DELIVERY_STATUS.test(status) || DELIVERY_ACTION.test(action)) && !PICKUP_ACTION.test(action)) {
      return none([{ field: "task", reason: "delivery" }], true, changes);
    }
  }
  // When it is due, checked as an event's date and times.
  const drops: TaskDrop[] = [];
  let date: string | null = null;
  if (raw.dueDate !== null) {
    const verdict = checkDate(raw.dueDate, context.text, context.sources);
    if ("dropped" in verdict) drops.push({ field: "dueDate", reason: verdict.dropped });
    else date = verdict.date;
  }
  const eventDrops: EventDrop[] = [];
  const eventChanges: EventChange[] = [];
  const when = checkMoment({ time: raw.dueTime, endTime: raw.dueEndTime }, null, date, context.text, context.sources, context.timeZone, eventDrops, eventChanges);
  for (const drop of eventDrops) drops.push({ field: drop.field === "time" ? "dueTime" : drop.field === "endTime" ? "dueEndTime" : "dueDate", reason: drop.reason });
  for (const change of eventChanges) if (change === "dated" || change === "from_utc") changes.push(change);
  let due: TaskDue | null = when;
  // An appointment's moment is its event's: when its own date fails, the event's checked one stands.
  if (kind === "appointment" && due === null && context.event?.when) {
    due = { ...context.event.when };
    changes.push("from_event");
  }
  // An appointment with no date at all could never leave Tasks by itself: precision first, it is no task.
  if (kind === "appointment" && due === null) return { task: null, usable: true, drops: [...drops, { field: "task", reason: "no_date" }], changes };
  // An appointment already past when its newest message was sent (a follow-up, a bill for it) is no task.
  if (kind === "appointment" && due !== null && context.sources.length > 0) {
    const newest = Math.max(...context.sources.map((source) => source.at));
    if (localDates(newest).every((day) => due!.date < day)) return { task: null, usable: true, drops: [...drops, { field: "task", reason: "past" }], changes };
  }
  return { task: { kind, action, due }, usable: true, drops, changes };
}

/** How a change the server made to a task is logged: its code's words, never content. */
export const TASK_CHANGED: Record<TaskChange, string> = {
  relative_word: "took a relative word out of the action",
  from_event: "took the appointment's date from its event",
  dated: "took its date from the day its message was sent",
  from_utc: "converted a time marked UTC to the server's time zone",
};
