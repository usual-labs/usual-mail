// What a thread whose mail is all gone keeps (the narrow review of 58da52d; docs/contract-sync.md, "Applying changes"):
// its ids, its provider key (so mail joining it again finds it), its category and who decided it, where it was (done,
// screened, a stack, a come-back time), what the AI last said it needs and whether it skipped Screening, and its
// timestamps. Everything worked out from its mail goes: the subject, snippet, participants and sender, the summary,
// payment details and event, its task, the picture, the reason it is where it is, its search rows, its corrections'
// words, the words its action records kept, and the briefs' highlights of it. In one batch, the thread's row last (the
// narrow review of 7b8d1a6): a failure or a reset part way changes nothing, and the next sync tries again. Mail joining
// it again starts it anew, as a new thread (`reviveThread`).

import type { ActionInput } from "@usualmail/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { actions, searchDocs, searchPeople, threads, type ActionRow, type TaskChoice, type ThreadRow } from "../db/index.ts";
import { highlightsForgetting } from "../service/briefs.ts";
import { correctionWordsClearing } from "../service/corrections.ts";
import type { Ctx } from "../service/context.ts";
import { emitRecords } from "../service/records.ts";
import type { Before, ThreadState } from "../service/state.ts";
import { runBatch } from "../service/store.ts";

/** A removed thread's columns worked out from its mail, emptied. */
export const FORGOTTEN = {
  subject: "",
  snippet: "",
  participants: [],
  messageCount: 0,
  unread: false,
  hasAttachments: false,
  summary: null,
  payment: null,
  paymentAgain: false,
  event: null,
  eventKey: null,
  taskAi: null,
  taskChoice: null,
  task: null,
  avatar: null,
  reason: null,
  sender: null,
} satisfies Partial<ThreadRow>;

/**
 * The SQL that holds for a removed thread whose words are still there (an older version removed it): `FORGOTTEN` undone,
 * the participants included (the narrow review of 7b8d1a6). Migration 0029's trigger says the same.
 */
export const NOT_FORGOTTEN_SQL = `(subject <> '' OR snippet <> '' OR participants <> '[]' OR summary IS NOT NULL OR payment IS NOT NULL
  OR event IS NOT NULL OR task_ai IS NOT NULL OR task_choice IS NOT NULL OR task IS NOT NULL OR sender IS NOT NULL OR avatar IS NOT NULL
  OR reason IS NOT NULL)`;

/**
 * Marks a thread removed and forgets what its mail said (above), in one batch, with the caller's own statements (`with`:
 * deleting its last message). The caller emits `thread.removed`. A caller forgetting many at once clears the briefs once
 * afterwards (`briefs: false`, then `settleBriefs`). Runs under `ctx.lock`.
 */
export async function forgetThread(ctx: Ctx, row: ThreadRow, options: { briefs?: boolean; with?: BatchItem<"sqlite">[] } = {}): Promise<void> {
  const records = await recordsForgetting(ctx, row);
  await runBatch(ctx, [
    ...(options.with ?? []),
    ...await correctionWordsClearing(ctx, { threadId: row.id }),
    ...records.map(({ id, patch }) => ctx.db.update(actions).set({ ...patch, version: sql`${actions.version} + 1` }).where(eq(actions.id, id))),
    ...(options.briefs === false ? [] : await highlightsForgetting(ctx, [row.id])),
    ctx.db.delete(searchPeople).where(eq(searchPeople.threadId, row.id)),
    ctx.db.delete(searchDocs).where(eq(searchDocs.threadId, row.id)),
    // Last: until it is written the thread isn't removed, so a sync that finds its mail gone forgets it again.
    ctx.db.update(threads).set({ ...FORGOTTEN, removed: true, version: sql`${threads.version} + 1` }).where(eq(threads.id, row.id)),
  ] as BatchItem<"sqlite">[]);
  await emitRecords(ctx, records.map((record) => record.id));
}

/** A choice without the words and date a person gave: whether it is a task, who chose, and the kind. */
function choiceWithoutWords(choice: TaskChoice): TaskChoice {
  return { task: choice.task, by: choice.by, ...(choice.kind && { kind: choice.kind }) };
}

/** A record's picture of the thread without what its mail said: the summary, the reason, the AI's task and a choice's words. */
function stateWithoutWords(state: ThreadState): ThreadState {
  const out: ThreadState = { ...state, summary: null, reason: null };
  if ("taskAi" in state) out.taskAi = null;
  if (state.taskChoice) out.taskChoice = choiceWithoutWords(state.taskChoice);
  return out;
}

/**
 * The action records that picture the thread, each with what it keeps: its own (`actions_thread`), and its sender's
 * allow and block, which picture every thread from the sender (`actions_sender`, migration 0029: the narrow review of
 * 7b8d1a6 found a scan of every record per thread made the first settle of a large store slow). Each keeps what it did
 * and who did it, so its kind and part still read in Handled; undo can't reach a removed thread, and mail joining it
 * again leaves what was cleared unrestored.
 */
async function recordsForgetting(ctx: Ctx, row: ThreadRow): Promise<Array<{ id: string; patch: Pick<ActionRow, "before" | "action" | "reason"> }>> {
  const columns = { id: actions.id, threadId: actions.threadId, action: actions.action, before: actions.before, reason: actions.reason };
  const own = await ctx.db.select(columns).from(actions).where(eq(actions.threadId, row.id));
  const theirs = row.sender
    ? await ctx.db.select(columns).from(actions).where(and(eq(actions.inboxId, row.inboxId), senderPicture(row.sender), inArray(actions.kind, ["allow_sender", "block_sender"])))
    : [];
  const records = [...own, ...theirs.filter((record) => !own.some((mine) => mine.id === record.id))];
  const out: Array<{ id: string; patch: Pick<ActionRow, "before" | "action" | "reason"> }> = [];
  for (const record of records) {
    const before: Before = {
      ...record.before,
      threads: record.before.threads.map((entry) => (entry.id !== row.id ? entry : {
        ...entry,
        state: stateWithoutWords(entry.state),
        ...(entry.after && { after: stateWithoutWords(entry.after) }),
      })),
    };
    const own = record.threadId === row.id;
    const action: ActionInput = own && record.action.kind === "task" && record.action.task
      ? { kind: "task", task: { ...(record.action.task.kind && { kind: record.action.task.kind }) } }
      : record.action;
    const reason = own ? null : record.reason;
    if (JSON.stringify([before, action, reason]) === JSON.stringify([record.before, record.action, record.reason])) continue;
    out.push({ id: record.id, patch: { before, action, reason } });
  }
  return out;
}

/** The records whose picture names this sender, as `actions_sender` indexes them (the same expression, so it is used). */
export function senderPicture(email: string) {
  return sql`json_extract(${actions.before}, '$.sender.email') = ${email}`;
}
