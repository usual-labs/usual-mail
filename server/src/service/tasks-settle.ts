// What an older version left of tasks while it ran on this store (the review of 24be613; docs/contract-sync.md,
// "Providers"). 0.2.0 knows no tasks: it changes a thread's category, marks a thread removed, removes an inbox and
// archives in Gmail without touching a task, a choice, the corrections log or the Tasks label, and keeps a removed
// thread's words. At a start, before syncing, and only when migration 0028's triggers marked the store (the narrow
// review of 58da52d): a removed thread forgets its words, a task the category no longer allows goes, and corrections
// whose mail is gone lose their words. What Gmail shows is put in step by the repair after each inbox's first sync
// (`planOps`).

import { and, eq, isNotNull, sql } from "drizzle-orm";
import { loadState, saveState } from "../ai/state.ts";
import { aiCorrections, inboxes, messages, threads } from "../db/index.ts";
import { forgetThread, NOT_FORGOTTEN_SQL } from "../sync/forget.ts";
import { settleBriefs } from "./briefs.ts";
import { clearCorrectionWords } from "./corrections.ts";
import type { Ctx } from "./context.ts";
import { emitThread, getThread } from "./store.ts";
import { aiTaskFits, servedTask } from "./tasks.ts";

/**
 * Settles what an older version left, when `server_state.tasks_unsettled` says one may have run: the triggers set it on
 * what this version never writes (a removed thread with words, an AI task its category doesn't allow, an inbox deleted
 * with worded corrections), and it starts true, so a start reads one row unless an older version opened the store since
 * the last. Then a removed thread forgets what its mail said (`forgetThread`; it is gone from the apps already, so no
 * event); a thread whose category no longer allows the AI's task loses it, and the task served is worked out again. A
 * Gmail message of a thread whose task went this way, whose placement an older version stored (no `task`), is marked as
 * carrying the Tasks label, which this version may have put there, so the repair takes it off (taking off a label that
 * isn't there changes nothing). Corrections whose thread is gone or removed lose their words, and briefs the highlights
 * of such threads and the sections of inboxes gone. Returns how many threads changed. Runs under `ctx.lock`.
 */
export async function settleTasksAtStart(ctx: Ctx): Promise<number> {
  if (!(await loadState(ctx)).tasksUnsettled) return 0;
  let changed = 0;
  const removed = await ctx.db.select().from(threads).where(and(eq(threads.removed, true), sql.raw(NOT_FORGOTTEN_SQL)));
  // Each in its own batch; the briefs once for all of them, below.
  for (const row of removed) {
    await forgetThread(ctx, row, { briefs: false });
    changed += 1;
  }
  const rows = await ctx.db.select({ thread: threads, provider: inboxes.provider }).from(threads)
    .innerJoin(inboxes, eq(inboxes.id, threads.inboxId))
    .where(and(eq(threads.removed, false), isNotNull(threads.taskAi)));
  for (const { thread, provider } of rows) {
    if (aiTaskFits(thread.category, thread.taskAi)) continue;
    const task = servedTask(null, thread.taskChoice);
    await ctx.db.update(threads).set({ taskAi: null, task, version: sql`${threads.version} + 1` }).where(eq(threads.id, thread.id));
    if (provider === "gmail" && thread.task !== null && task === null) {
      await ctx.db.update(messages).set({ placement: sql`json_set(${messages.placement}, '$.task', json('true'))` }).where(and(
        eq(messages.threadId, thread.id),
        eq(messages.outgoing, false),
        sql`json_type(${messages.placement}, '$.task') IS NULL`,
      ));
    }
    const row = await getThread(ctx, thread.id);
    if (row) emitThread(ctx, row);
    changed += 1;
  }
  const orphaned = await ctx.db.selectDistinct({ threadId: aiCorrections.threadId }).from(aiCorrections).where(and(
    eq(aiCorrections.cleared, false),
    sql`NOT EXISTS (SELECT 1 FROM ${threads} WHERE ${threads.id} = ${aiCorrections.threadId} AND ${threads.removed} = 0)`,
  ));
  for (const { threadId } of orphaned) await clearCorrectionWords(ctx, { threadId });
  // Briefs' highlights of threads removed or gone, and sections of inboxes gone: what 0.2.0 kept of them.
  await settleBriefs(ctx);
  await saveState(ctx, { tasksUnsettled: false });
  if (changed) ctx.host.log.info(`Tasks settled at start: ${changed} threads changed`);
  return changed;
}
