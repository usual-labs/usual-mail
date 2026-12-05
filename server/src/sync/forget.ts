// What a thread whose mail is all gone keeps (the narrow review of 58da52d; docs/contract-sync.md, "Applying changes"):
// its ids, its provider key (so mail joining it again finds it), its category and where it was (done, screened, a
// stack, a come-back time) and its timestamps. Everything worked out from its mail goes: the subject, snippet,
// participants and sender, the summary, payment details and event, its task, the picture, the reason it is where it is,
// its search rows, its corrections' words, and the words its action records kept. Mail joining it again fills it anew
// (`refreshThread`, and the AI as for any new mail).

import type { ActionInput } from "@usualmail/core";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { actions, searchDocs, searchPeople, threads, type TaskChoice, type ThreadRow } from "../db/index.ts";
import { clearCorrectionWords } from "../service/corrections.ts";
import type { Ctx } from "../service/context.ts";
import { updateRecord } from "../service/records.ts";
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

/** The SQL that holds for a removed thread whose words are still there (an older version removed it): `FORGOTTEN` undone. */
export const NOT_FORGOTTEN_SQL = `(subject <> '' OR snippet <> '' OR summary IS NOT NULL OR payment IS NOT NULL OR event IS NOT NULL
  OR task_ai IS NOT NULL OR task_choice IS NOT NULL OR task IS NOT NULL OR sender IS NOT NULL OR avatar IS NOT NULL OR reason IS NOT NULL)`;

/**
 * Marks a thread removed and forgets what its mail said (above). The caller emits `thread.removed`. Runs under
 * `ctx.lock`.
 */
export async function forgetThread(ctx: Ctx, row: ThreadRow): Promise<void> {
  await runBatch(ctx, [
    ctx.db.update(threads).set({ ...FORGOTTEN, removed: true, version: sql`${threads.version} + 1` }).where(eq(threads.id, row.id)),
    ctx.db.delete(searchPeople).where(eq(searchPeople.threadId, row.id)),
    ctx.db.delete(searchDocs).where(eq(searchDocs.threadId, row.id)),
  ]);
  await clearCorrectionWords(ctx, { threadId: row.id });
  await forgetInRecords(ctx, row);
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
 * The action records that picture the thread: its own (indexed by thread), and its sender's allow and block, which
 * picture every thread from the sender. Each keeps what it did and who did it, so its kind and part still read in
 * Handled; undo can't reach a removed thread, and mail joining it again leaves what was cleared unrestored.
 */
async function forgetInRecords(ctx: Ctx, row: ThreadRow): Promise<void> {
  const senderRecords = row.sender
    ? and(eq(actions.inboxId, row.inboxId), inArray(actions.kind, ["allow_sender", "block_sender"]), sql`json_extract(${actions.before}, '$.sender.email') = ${row.sender}`)
    : undefined;
  const records = await ctx.db.select({ id: actions.id, threadId: actions.threadId, action: actions.action, before: actions.before, reason: actions.reason })
    .from(actions).where(or(eq(actions.threadId, row.id), senderRecords));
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
    await updateRecord(ctx, record.id, { before, action, reason });
  }
}
