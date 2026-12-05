// Only a notification group's newest thread carries the AI's task (the coordinator's rule of 2026-12-05; docs/contract.md,
// "Tasks"). Every thread of a group keeps its own reading, so once the newest left the lists (done, trashed or snoozed)
// an older thread's stale task came back in its place: a check-up moved to 09:40 showed again at 12:00. When a newer
// thread joins a group, the older threads' AI tasks are marked superseded (`AiTask.superseded`): not served, so out of
// the Tasks list and its count, and their Gmail Tasks label taken off by the write-back that follows any change of the
// task served. A person's, agent's or rule's choice on an older thread stays as it is. Nothing brings a superseded task
// back: when the newest thread's mail is gone, the server can't tell whether that mail had changed the older one's (a
// moved time), so precision first; mail joining the older thread has it read anew. Callers hold the lock.

import { and, eq, sql } from "drizzle-orm";
import { threads, type ThreadRow } from "../db/index.ts";
import type { Ctx } from "../service/context.ts";
import { emitThread, saveThreadState, threadState } from "../service/store.ts";

/** Newest mail first, equal times by id descending (as core's `tabRows` breaks ties). */
function newerMail(a: Pick<ThreadRow, "id" | "lastMessageAt">, b: Pick<ThreadRow, "id" | "lastMessageAt">): number {
  if (a.lastMessageAt !== b.lastMessageAt) return b.lastMessageAt - a.lastMessageAt;
  return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}

/**
 * Supersedes the AI's task on every thread of `thread`'s served notification group (`event.group`, which a group too
 * big or too spread doesn't have) but its newest by mail (`lastMessageAt`; a come-back time passing joins nothing).
 * Each changed thread gets a new version and `thread.changed`. No correction: it isn't anyone's choice. Returns how many
 * changed.
 */
export async function supersedeGroupTasks(ctx: Ctx, thread: Pick<ThreadRow, "inboxId" | "category" | "event">): Promise<number> {
  const group = thread.category === "notification" ? thread.event?.group ?? null : null;
  if (!group) return 0;
  const members = (await ctx.db.select().from(threads).where(and(
    eq(threads.inboxId, thread.inboxId),
    eq(threads.eventKey, group),
    eq(threads.category, "notification"),
    eq(threads.removed, false),
    sql`json_extract(${threads.event}, '$.group') = ${group}`,
  ))).sort(newerMail);
  const [newest, ...older] = members;
  let changed = 0;
  for (const member of older) {
    if (!member.taskAi || member.taskAi.superseded) continue;
    const state = await threadState(ctx, member);
    const saved = await saveThreadState(ctx, member.id, { ...state, taskAi: { ...member.taskAi, superseded: true } });
    if (saved.version !== member.version) emitThread(ctx, saved);
    ctx.host.log.info(`AI task for ${member.id} superseded by ${newest!.id}, newer in its group`);
    changed++;
  }
  return changed;
}
