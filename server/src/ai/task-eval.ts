// The offline evaluation of tasks (the owner's Tasks, 2026-12-05; the private design's "Evaluation"): sample mails, each
// labelled task or not with its kind, action words and due date, scored against recorded model answers through the
// server's own request builders and checks. It reports precision and recall of "is a task" for the answers as recorded
// and after the server's checks, with kind, due-date and action accuracy and every miss by id. Recording answers goes
// through the `AiModels` seam, so it is tested with the fake models; a live recording needs a key and the owner's
// say-so (scripts/eval-tasks.ts). Pure apart from that seam: nothing here reads files or the network.

import type { Category, TaskKind } from "@usualmail/core";
import { checkEvent } from "./event.ts";
import type { AiModels } from "./models.ts";
import { conversationRequest, eventRequest, summarizeSender, type SummarizeMessage } from "./prompt.ts";
import { senderParty } from "./payment.ts";
import { checkTask, type TaskDrop } from "./task.ts";
import type { DatedText } from "./payment-dates.ts";
import type { ObjectRequest } from "./models.ts";

/** One sample mail: a notification or a conversation, its messages oldest first, and what it should give. */
export interface EvalMail {
  id: string;
  category: Extract<Category, "notification" | "conversation">;
  subject: string;
  /** Oldest first. `from` is the sender's display name; `you` marks the mailbox's own message. */
  messages: Array<{ from: string; sent: string; text: string; you?: boolean }>;
  expect: {
    /** The kind it should be, or null for no task. */
    task: TaskKind | null;
    /** Words of which at least one should be in the action, any case. */
    actionAny?: string[];
    /** When it should be due: the date, and the time when the mail gives one. */
    due?: { date: string; time?: string };
  };
  /** For a negative, what makes it hard: "terms", "statement", "security", "marketing", "delivery", "bill"… */
  hard?: string;
}

/** The sample set: the time zone the mails' days are read in, and the mails. */
export interface EvalSet {
  timeZone: string;
  mails: EvalMail[];
}

/** Model answers by mail id, in the shape each request asks for, with what made them. */
export interface EvalRecording {
  /** Who or what gave the answers: a model id, or "hand-written" for answers written to stand in for one. */
  model: string;
  about: string;
  answers: Record<string, unknown>;
}

/** What one mail gave: the answer's task before and after the checks, and why the checks dropped it. */
export interface EvalOutcome {
  id: string;
  category: EvalMail["category"];
  expected: TaskKind | null;
  /** The kind the answer named, before any check (null when none, or no answer). */
  raw: TaskKind | null;
  /** The task the server keeps. */
  kept: { kind: TaskKind; action: string; due: { date: string; time: string | null } | null } | null;
  drops: TaskDrop[];
  kindRight: boolean;
  dueRight: boolean | null;
  actionRight: boolean | null;
  hard?: string;
}

/** Precision and recall of "is a task", from a confusion count. Null where it is undefined (nothing predicted). */
export interface EvalScore {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  trueNegatives: number;
  precision: number | null;
  recall: number | null;
}

export interface EvalReport {
  model: string;
  mails: number;
  positives: number;
  /** As the answers were recorded: any task kind named. */
  raw: EvalScore;
  /** After the server's checks: the task the server would keep. */
  checked: EvalScore;
  /** Per category, after the checks. */
  byCategory: Record<EvalMail["category"], EvalScore>;
  /** Of the true positives after the checks: the kind right, the due date right (where one is expected), the action's words. */
  kindAccuracy: number | null;
  dueAccuracy: number | null;
  actionAccuracy: number | null;
  /** Hard negatives that still came out as a task after the checks. */
  hardNegativesKept: string[];
  outcomes: EvalOutcome[];
}

const KINDS = new Set<string>(["todo", "appointment", "request"]);

/** The request one mail makes, as the server would build it, with the text and dated parts the checks read. */
export function evalRequest(mail: EvalMail, model: string, timeZone: string): { request: ObjectRequest; given: string; sources: DatedText[]; senderName: string | null } {
  const newestFirst: SummarizeMessage[] = [...mail.messages].reverse().map((message) => ({
    fromName: summarizeSender({ name: message.from }, message.you === true),
    text: message.text,
    html: null,
    at: Date.parse(message.sent),
  }));
  const subjectAt = Date.parse(mail.messages[0]!.sent);
  const id = "0123456789abcdef01";
  const built = mail.category === "notification"
    ? eventRequest(model, mail.subject, newestFirst, id, subjectAt, timeZone)
    : conversationRequest(model, mail.subject, newestFirst, id, subjectAt, timeZone);
  const newestIncoming = [...mail.messages].reverse().find((message) => !message.you);
  return { ...built, senderName: newestIncoming ? senderParty(newestIncoming.from) : null };
}

/** The kind an answer names, before any check. */
function rawKind(answer: unknown): TaskKind | null {
  if (typeof answer !== "object" || answer === null) return null;
  const task = (answer as Record<string, unknown>).task;
  return typeof task === "string" && KINDS.has(task.trim().toLowerCase()) ? task.trim().toLowerCase() as TaskKind : null;
}

/** One mail scored against its recorded answer. */
export function scoreMail(mail: EvalMail, answer: unknown, timeZone: string): EvalOutcome {
  const { given, sources, senderName } = evalRequest(mail, "eval", timeZone);
  const event = mail.category === "notification" ? checkEvent(answer, given, sources, senderName, timeZone).event : null;
  const checked = checkTask(answer, { category: mail.category, event, text: given, sources, timeZone });
  const kept = checked.task && {
    kind: checked.task.kind,
    action: checked.task.action,
    due: checked.task.due && { date: checked.task.due.date, time: checked.task.due.time },
  };
  const positive = kept !== null && mail.expect.task !== null;
  const due = mail.expect.due;
  return {
    id: mail.id,
    category: mail.category,
    expected: mail.expect.task,
    raw: rawKind(answer),
    kept,
    drops: checked.drops,
    kindRight: positive && kept!.kind === mail.expect.task,
    dueRight: positive && due ? kept!.due !== null && kept!.due.date === due.date && (due.time === undefined || kept!.due.time === due.time) : null,
    actionRight: positive && mail.expect.actionAny ? mail.expect.actionAny.some((word) => kept!.action.toLowerCase().includes(word.toLowerCase())) : null,
    ...(mail.hard ? { hard: mail.hard } : {}),
  };
}

function score(pairs: Array<{ expected: boolean; predicted: boolean }>): EvalScore {
  const count = (expected: boolean, predicted: boolean) => pairs.filter((pair) => pair.expected === expected && pair.predicted === predicted).length;
  const [tp, fp, fn, tn] = [count(true, true), count(false, true), count(true, false), count(false, false)];
  return {
    truePositives: tp,
    falsePositives: fp,
    falseNegatives: fn,
    trueNegatives: tn,
    precision: tp + fp === 0 ? null : tp / (tp + fp),
    recall: tp + fn === 0 ? null : tp / (tp + fn),
  };
}

const share = (hits: boolean[]): number | null => (hits.length === 0 ? null : hits.filter(Boolean).length / hits.length);

/** Every mail of the set scored against the recording. A mail with no recorded answer counts as no answer. */
export function scoreRecording(set: EvalSet, recording: EvalRecording): EvalReport {
  const outcomes = set.mails.map((mail) => scoreMail(mail, recording.answers[mail.id] ?? null, set.timeZone));
  const pairs = (list: EvalOutcome[], predicted: (outcome: EvalOutcome) => boolean) =>
    list.map((outcome) => ({ expected: outcome.expected !== null, predicted: predicted(outcome) }));
  const truePositives = outcomes.filter((outcome) => outcome.expected !== null && outcome.kept !== null);
  return {
    model: recording.model,
    mails: outcomes.length,
    positives: outcomes.filter((outcome) => outcome.expected !== null).length,
    raw: score(pairs(outcomes, (outcome) => outcome.raw !== null)),
    checked: score(pairs(outcomes, (outcome) => outcome.kept !== null)),
    byCategory: {
      notification: score(pairs(outcomes.filter((outcome) => outcome.category === "notification"), (outcome) => outcome.kept !== null)),
      conversation: score(pairs(outcomes.filter((outcome) => outcome.category === "conversation"), (outcome) => outcome.kept !== null)),
    },
    kindAccuracy: share(truePositives.map((outcome) => outcome.kindRight)),
    dueAccuracy: share(truePositives.flatMap((outcome) => (outcome.dueRight === null ? [] : [outcome.dueRight]))),
    actionAccuracy: share(truePositives.flatMap((outcome) => (outcome.actionRight === null ? [] : [outcome.actionRight]))),
    hardNegativesKept: outcomes.filter((outcome) => outcome.hard && outcome.kept !== null).map((outcome) => outcome.id),
    outcomes,
  };
}

/**
 * Asks a model each mail's request, as the server would send it (the same data block and words), and records its
 * answers. The model is the summarize job's; `models` comes from the server's model access, so a test passes the fake.
 */
export async function recordAnswers(set: EvalSet, models: AiModels, model: string): Promise<EvalRecording> {
  const answers: Record<string, unknown> = {};
  for (const mail of set.mails) {
    const { request } = evalRequest(mail, model, set.timeZone);
    answers[mail.id] = (await models.extract(request)).value;
  }
  return { model, about: `Recorded from ${model} through the server's own requests.`, answers };
}

const percent = (value: number | null): string => (value === null ? "n/a" : `${(value * 100).toFixed(1)}%`);

/** The report as lines a person reads: the scores, then each miss by id with why. Never mail content. */
export function reportLines(report: EvalReport): string[] {
  const line = (name: string, s: EvalScore) =>
    `${name}: precision ${percent(s.precision)}, recall ${percent(s.recall)} (TP ${s.truePositives}, FP ${s.falsePositives}, FN ${s.falseNegatives}, TN ${s.trueNegatives})`;
  const lines = [
    `Tasks evaluation: ${report.mails} mails, ${report.positives} tasks expected; answers from ${report.model}.`,
    line("As recorded", report.raw),
    line("After the server's checks", report.checked),
    line("  notifications", report.byCategory.notification),
    line("  conversations", report.byCategory.conversation),
    `Of the tasks kept rightly: kind ${percent(report.kindAccuracy)}, due date ${percent(report.dueAccuracy)}, action words ${percent(report.actionAccuracy)}.`,
    `Hard negatives still kept as tasks: ${report.hardNegativesKept.length ? report.hardNegativesKept.join(", ") : "none"}.`,
  ];
  for (const outcome of report.outcomes) {
    const why = outcome.drops.map((drop) => `${drop.field}:${drop.reason}`).join(" ");
    if (outcome.expected === null && outcome.kept) lines.push(`  false task: ${outcome.id} (${outcome.kept.kind})`);
    else if (outcome.expected !== null && !outcome.kept) lines.push(`  missed: ${outcome.id} (${outcome.raw ? `dropped ${why}` : "no task in the answer"})`);
    else if (outcome.expected !== null && outcome.kept) {
      const wrong = [!outcome.kindRight && "kind", outcome.dueRight === false && "due", outcome.actionRight === false && "action"].filter(Boolean);
      if (wrong.length) lines.push(`  kept with a wrong ${wrong.join(", ")}: ${outcome.id}${why ? ` (${why})` : ""}`);
    } else if (outcome.raw) lines.push(`  stopped by the checks: ${outcome.id} (${why})`);
  }
  return lines;
}
