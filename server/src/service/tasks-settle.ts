// What an older version left of tasks while it ran on this store (the review of 24be613; docs/contract-sync.md,
// "Providers"). 0.2.0 knows no tasks: it changes a thread's category, marks a thread removed, removes an inbox and
// archives in Gmail without touching a task, a choice, the corrections log or the Tasks label. At each start, before
// syncing: a task the category no longer allows goes, a removed thread keeps none, and corrections whose mail is gone
// lose their words. What Gmail shows is put in step by the repair after each inbox's first sync (`planOps`).

import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { aiCorrections, inboxes, messages, threads } from "../db/index.ts";
import { clearCorrectionWords } from "./corrections.ts";
import type { Ctx } from "./context.ts";
import { emitThread, getThread } from "./store.ts";
import { aiTaskFits, servedTask } from "./tasks.ts";

/**
 * Settles every thread with anything of a task (the AI's, a choice or one served): a removed thread's three go (its
 * mail is gone, as `refreshThread` clears them); otherwise the AI's task the category no longer allows goes, and the
 * task served is worked out again. A Gmail message of a thread whose task went this way, whose placement an older
 * version stored (no `task`), is marked as carrying the Tasks label, which this version may have put there, so the
 * repair takes it off (taking off a label that isn't there changes nothing). Then corrections whose thread is gone or
 * removed lose their words. Returns how many threads changed. Runs under `ctx.lock`; cheap: a handful of threads.
 */
export async function settleTasksAtStart(ctx: Ctx): Promise<number> {
  const rows = await ctx.db.select({ thread: threads, provider: inboxes.provider }).from(threads)
    .innerJoin(inboxes, eq(inboxes.id, threads.inboxId))
    .where(or(isNotNull(threads.taskAi), isNotNull(threads.taskChoice), isNotNull(threads.task)));
  let changed = 0;
  for (const { thread, provider } of rows) {
    const taskAi = !thread.removed && aiTaskFits(thread.category, thread.taskAi) ? thread.taskAi : null;
    const taskChoice = thread.removed ? null : thread.taskChoice;
    const task = servedTask(taskAi, taskChoice);
    const same = JSON.stringify([thread.taskAi, thread.taskChoice, thread.task]) === JSON.stringify([taskAi, taskChoice, task]);
    if (same) continue;
    await ctx.db.update(threads).set({ taskAi, taskChoice, task, version: sql`${threads.version} + 1` }).where(eq(threads.id, thread.id));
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
  if (changed) ctx.host.log.info(`Tasks settled at start: ${changed} threads changed`);
  return changed;
}
