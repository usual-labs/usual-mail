// The corrections log (docs/contract-ai.md, "Corrections"; the owner's request of 2026-12-05): a row each time a person,
// their agent or the mailbox overrides what the server's AI decided, so a month's review can see what the AI got wrong.
// What counts: "Not a task" on the AI's task, "Add to Tasks" where it read none, a task given another kind, action or
// date, and a category the AI decided moved to another (by `categorize`, by undoing the AI's record, or by a label
// changed in Gmail and read back). No row when the change agrees with the AI, when the AI changes its own mind, or for a
// rule's doing. Each row keeps what the AI had said (with its model and prompt version) and what it became: ids and the
// AI's own values, never mail. Callers hold the lock.

import {
  CORRECTION_KINDS,
  CORRECTIONS_KEPT_DAYS,
  CORRECTIONS_KEPT_MAX,
  ServiceError,
  type Actor,
  type Caller,
  type Category,
  type Correction,
  type CorrectionBy,
  type CorrectionKind,
  type CorrectionsAnswer,
  type CorrectionsQuery,
  type CorrectionsSummary,
  type CorrectionTask,
  type CorrectionValue,
} from "@usualmail/core";
import { and, desc, eq, gte, lt, lte, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { CATEGORY_PROMPT_VERSION } from "../ai/prompt.ts";
import { aiCorrections, threads, type AiTask, type CorrectionRow } from "../db/index.ts";
import { inList } from "../db/params.ts";
import { decodeCursor, encodeCursor, iso } from "../util.ts";
import { requirePerson } from "./access.ts";
import type { Ctx } from "./context.ts";
import type { ThreadState } from "./state.ts";
import { runBatch } from "./store.ts";
import { servedTask } from "./tasks.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 30;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 1_000;

/** Who corrected, for the log: a person's device, an agent, or the mailbox (null); anyone else's doing isn't a correction. */
function correctorOf(actor: Actor | null): { by: CorrectionBy; actor: Actor | null } | null {
  if (actor === null) return { by: "mailbox", actor: null };
  if (actor.kind === "person" || actor.kind === "agent") return { by: actor.kind, actor };
  return null;
}

const asTask = (task: { kind: CorrectionTask["kind"]; action: string | null; due: CorrectionTask["due"] }): CorrectionTask =>
  ({ kind: task.kind, action: task.action, due: task.due });

/** A row about to be written: everything but its id, time, record and clearing. */
type Draft = Omit<CorrectionRow, "id" | "at" | "actionId" | "cleared">;

/**
 * The task correction a change of choice makes, or null: "Not a task" on the AI's task (`task_false`), "Add to Tasks"
 * where the AI read none (`task_missed`), or a task served otherwise than the AI read it (`task_changed`). `actor` is
 * who chose (null: the mailbox). None on a screened thread (the AI is never asked to show a task there, so it missed
 * nothing and got nothing wrong), nor on one whose AI task a newer thread of its group superseded.
 */
export function taskCorrection(inboxId: string, threadId: string, before: ThreadState, after: ThreadState, actor: Actor | null): Draft | null {
  const who = correctorOf(actor);
  if (!who || before.screened || after.screened) return null;
  if (JSON.stringify(before.taskChoice ?? null) === JSON.stringify(after.taskChoice ?? null)) return null;
  const ai: AiTask | null = before.taskAi ?? null;
  const choice = after.taskChoice ?? null;
  if (!choice) return null;
  // A task a newer thread of its group superseded was the server's doing, not served: nothing chosen against it, or in
  // its place, says what the AI got wrong (the coordinator's rule of 2026-12-05).
  if (ai?.superseded) return null;
  const served = servedTask(ai, choice);
  let kind: CorrectionKind;
  let changed: CorrectionRow["changed"] = null;
  if (!choice.task) {
    if (!ai) return null;
    kind = "task_false";
  } else if (!ai) {
    kind = "task_missed";
  } else {
    const parts = served ? ([
      served.kind !== ai.kind && "kind",
      served.action !== ai.action && "action",
      JSON.stringify(served.due) !== JSON.stringify(ai.due) && "due",
    ].filter(Boolean) as Array<"kind" | "action" | "due">) : [];
    if (parts.length === 0) return null;
    kind = "task_changed";
    changed = parts;
  }
  return {
    inboxId,
    threadId,
    kind,
    by: who.by,
    actor: who.actor,
    category: after.category,
    aiValue: { task: ai ? asTask(ai) : null },
    newValue: { task: served ? asTask(served) : null },
    model: ai?.model ?? null,
    prompt: ai?.prompt ?? null,
    changed,
  };
}

/**
 * The category correction a change makes, or null: the AI had decided the category and someone else moved it to
 * another (a person's or agent's `categorize`, undoing the AI's record, or the mailbox). The AI's own change, or a
 * rule's, is none.
 */
export function categoryCorrection(inboxId: string, threadId: string, before: ThreadState, after: ThreadState, actor: Actor | null): Draft | null {
  const who = correctorOf(actor);
  if (!who || before.categorizedBy !== "ai" || before.category === after.category) return null;
  const model = before.categorizedByActor?.kind === "ai" ? before.categorizedByActor.model : null;
  return {
    inboxId,
    threadId,
    kind: "category",
    by: who.by,
    actor: who.actor,
    category: before.category,
    aiValue: { category: before.category },
    newValue: { category: after.category },
    model,
    prompt: CATEGORY_PROMPT_VERSION,
    changed: null,
  };
}

/**
 * Writes the corrections a change made, if any, then keeps the log to its limits. `actionId`: the person's or agent's
 * record that made them, whose undo deletes them.
 */
export async function recordCorrections(ctx: Ctx, drafts: ReadonlyArray<Draft | null>, actionId: string | null = null): Promise<void> {
  const rows = drafts.filter((draft): draft is Draft => draft !== null)
    .map((draft) => ({ ...draft, id: ctx.id("cor"), at: ctx.now(), actionId, cleared: false }));
  if (rows.length === 0) return;
  await ctx.db.insert(aiCorrections).values(rows);
  await pruneCorrections(ctx);
}

/** A record undone or refused at the provider never happened: its corrections go. */
export async function dropCorrectionsOf(ctx: Ctx, actionIds: readonly string[]): Promise<void> {
  if (actionIds.length) await ctx.db.delete(aiCorrections).where(inList(aiCorrections.actionId, [...actionIds]));
}

/** A value with its task's words and date taken out. */
function withoutWords(value: CorrectionValue): CorrectionValue {
  return "task" in value && value.task ? { task: { kind: value.task.kind, action: null, due: null } } : value;
}

/**
 * The thread is gone from the store (every message gone at the provider), or its inbox removed: its rows keep the kind,
 * who, what changed, the model and the prompt version, and lose the tasks' action words and dates.
 */
export async function clearCorrectionWords(ctx: Ctx, where: { threadId: string } | { inboxId: string }): Promise<void> {
  await runBatch(ctx, await correctionWordsClearing(ctx, where));
}

/** The statements `clearCorrectionWords` runs, for a caller that runs them in its own batch (removing an inbox). */
export async function correctionWordsClearing(ctx: Ctx, where: { threadId: string } | { inboxId: string }): Promise<BatchItem<"sqlite">[]> {
  const rows = await ctx.db.select().from(aiCorrections).where(and(
    "threadId" in where ? eq(aiCorrections.threadId, where.threadId) : eq(aiCorrections.inboxId, where.inboxId),
    eq(aiCorrections.cleared, false),
  ));
  return rows.map((row) => ctx.db.update(aiCorrections)
    .set({ aiValue: withoutWords(row.aiValue), newValue: withoutWords(row.newValue), cleared: true })
    .where(eq(aiCorrections.id, row.id)));
}

/** Drops corrections older than `CORRECTIONS_KEPT_DAYS`, and the oldest beyond `CORRECTIONS_KEPT_MAX`. At a start and after each write. */
export async function pruneCorrections(ctx: Ctx): Promise<void> {
  await ctx.db.delete(aiCorrections).where(lt(aiCorrections.at, ctx.now() - CORRECTIONS_KEPT_DAYS * DAY_MS));
  const edge = await ctx.db.select({ at: aiCorrections.at, id: aiCorrections.id }).from(aiCorrections)
    .orderBy(desc(aiCorrections.at), desc(aiCorrections.id)).limit(1).offset(CORRECTIONS_KEPT_MAX).get();
  if (edge) {
    await ctx.db.delete(aiCorrections).where(sql`(${aiCorrections.at} < ${edge.at} OR (${aiCorrections.at} = ${edge.at} AND ${aiCorrections.id} <= ${edge.id}))`);
  }
}

function toCorrection(row: CorrectionRow): Correction {
  return {
    id: row.id,
    at: iso(row.at),
    inboxId: row.inboxId,
    threadId: row.threadId,
    kind: row.kind,
    by: row.by,
    ...(row.actor ? { actor: row.actor } : {}),
    category: row.category,
    ai: row.aiValue,
    to: row.newValue,
    ...(row.changed ? { changed: row.changed } : {}),
    ...(row.cleared ? { cleared: true as const } : {}),
    model: row.model,
    prompt: row.prompt,
  };
}

function timeOf(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new ServiceError("invalid", `${name} must be an ISO time`);
  return ms;
}

/** The domain of an address, lower case, or "unknown". */
function domainOf(sender: string | null | undefined): string {
  const at = sender?.lastIndexOf("@") ?? -1;
  return sender && at >= 0 ? sender.slice(at + 1).toLowerCase() : "unknown";
}

function summarize(rows: Array<CorrectionRow & { sender: string | null }>): CorrectionsSummary {
  const byKind = Object.fromEntries(CORRECTION_KINDS.map((kind) => [kind, 0])) as Record<CorrectionKind, number>;
  const pairs = new Map<string, { from: Category; to: Category; count: number }>();
  const domains = new Map<string, number>();
  const models = new Map<string, { model: string | null; prompt: string | null; count: number }>();
  const sources = new Map<string, { kind: CorrectionKind; by: CorrectionBy; count: number }>();
  for (const row of rows) {
    byKind[row.kind] += 1;
    const sourceKey = `${row.kind}|${row.by}`;
    const source = sources.get(sourceKey) ?? { kind: row.kind, by: row.by, count: 0 };
    source.count += 1;
    sources.set(sourceKey, source);
    if (row.kind === "category" && "category" in row.aiValue && "category" in row.newValue) {
      const key = `${row.aiValue.category}>${row.newValue.category}`;
      const pair = pairs.get(key) ?? { from: row.aiValue.category, to: row.newValue.category, count: 0 };
      pair.count += 1;
      pairs.set(key, pair);
    }
    const domain = domainOf(row.sender);
    domains.set(domain, (domains.get(domain) ?? 0) + 1);
    const modelKey = `${row.model ?? ""}|${row.prompt ?? ""}`;
    const model = models.get(modelKey) ?? { model: row.model, prompt: row.prompt, count: 0 };
    model.count += 1;
    models.set(modelKey, model);
  }
  const most = <T extends { count: number }>(list: Iterable<T>) => [...list].sort((a, b) => b.count - a.count);
  return {
    total: rows.length,
    byKind,
    byCategoryPair: most(pairs.values()),
    bySenderDomain: most([...domains].map(([domain, count]) => ({ domain, count }))),
    byModel: most(models.values()),
    bySource: most(sources.values()),
  };
}

/**
 * `GET /v1/corrections`: the corrections in the inboxes the person sees from `since` (30 days back by default) to
 * `until` (now), both included, newest first, paged, with the summary of the whole period. Person only.
 */
export async function readCorrections(ctx: Ctx, caller: Caller, query: CorrectionsQuery): Promise<CorrectionsAnswer> {
  requirePerson(caller, "read the corrections log");
  const now = ctx.now();
  const until = timeOf(query.until, "until") ?? now;
  const since = timeOf(query.since, "since") ?? until - DEFAULT_DAYS * DAY_MS;
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 1)) throw new ServiceError("invalid", "limit must be a whole number from 1");
  const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
  // A person sees every row, those of an inbox since removed (cleared of words) too; `inboxId` narrows to one.
  const period = and(query.inboxId ? eq(aiCorrections.inboxId, query.inboxId) : undefined, gte(aiCorrections.at, since), lte(aiCorrections.at, until));
  // The sender's domain only while the thread's mail is kept (the review of 24be613): a removed thread's counts as unknown.
  const all = await ctx.db.select({ row: aiCorrections, sender: threads.sender }).from(aiCorrections)
    .leftJoin(threads, and(eq(threads.id, aiCorrections.threadId), eq(threads.removed, false))).where(period)
    .orderBy(desc(aiCorrections.at), desc(aiCorrections.id));
  const after = query.cursor ? decodeCursor(query.cursor) : undefined;
  const from = after ? all.findIndex(({ row }) => row.at < after.at || (row.at === after.at && row.id < String(after.tie))) : 0;
  const page = from < 0 ? [] : all.slice(from, from + limit);
  const last = page.at(-1);
  const answer: CorrectionsAnswer = {
    since: iso(since),
    until: iso(until),
    items: page.map(({ row }) => toCorrection(row)),
    summary: summarize(all.map(({ row, sender }) => ({ ...row, sender }))),
  };
  if (last && from + limit < all.length) answer.nextCursor = encodeCursor({ at: last.row.at, tie: last.row.id });
  return answer;
}

/** A value as the log keeps it, for tests and the summary: the category, or the task's kind (or none). */
export function valueWords(value: CorrectionValue): string {
  return "category" in value ? value.category : value.task ? value.task.kind : "none";
}
