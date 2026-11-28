// The newest one-time code (docs/contract-ai.md, "The newest one-time code"): of the threads in `otp` that aren't
// screened, trashed or gone, from senders who aren't blocked, in inboxes that aren't paused, the newest mail someone
// else sent that arrived in the last five minutes, and the code in it (find.ts). Mail a blocked sender wrote into such a
// thread is hidden there (`shownIn`), so it is skipped here too. Each thread counts by its newest mail shown only: a
// newer mail there without a code shows nothing of that thread. "Arrived" is the earlier of the mail's own time and when
// the server stored it, so a first sync's old mail never counts. Done threads count: a rule may file a code away as it
// comes. Bounded: it reads at most `READ` mails, each as far as the gate reads.

import { RECENT_CODE_MS, type RecentCode } from "@usualmail/core";
import { and, desc, eq, gt, gte, sql } from "drizzle-orm";
import { inboxes, messages, senders, threads } from "../db/index.ts";
import type { Ctx } from "../service/context.ts";
import { blockedSenders } from "../service/store.ts";
import { iso } from "../util.ts";
import { codeName, findCode } from "./find.ts";

/** The most mails read for one answer, newest first. */
const READ = 20;

export async function recentCode(ctx: Ctx): Promise<RecentCode | null> {
  const now = ctx.now();
  const since = now - RECENT_CODE_MS;
  const arrived = sql<number>`min(${messages.date}, ${messages.createdAt})`;
  const blocked = sql`exists (select 1 from ${senders} where ${senders.inboxId} = ${threads.inboxId} and ${senders.email} = ${threads.sender} and ${senders.status} = 'blocked')`;
  const rows = await ctx.db.select({
    threadId: messages.threadId,
    inboxId: messages.inboxId,
    subject: messages.subject,
    text: messages.text,
    html: messages.html,
    from: messages.from,
    arrived,
  }).from(messages)
    .innerJoin(threads, eq(threads.id, messages.threadId))
    .innerJoin(inboxes, eq(inboxes.id, threads.inboxId))
    .where(and(
      eq(threads.category, "otp"),
      eq(threads.screened, false),
      eq(threads.trashed, false),
      eq(threads.removed, false),
      eq(inboxes.paused, false),
      eq(messages.outgoing, false),
      // Its own time is no later than the thread's newest, so this keeps the reading to recent threads.
      gte(threads.lastMessageAt, since),
      // Shown until five minutes after it came, not at that moment (`RecentCode.isShown` in the apps).
      gt(arrived, since),
      sql`not ${blocked}`,
    ))
    .orderBy(desc(arrived), desc(messages.date), desc(messages.id))
    .limit(READ)
    .all();
  const seen = new Set<string>();
  const blockedIn = new Map<string, Set<string>>();
  for (const row of rows) {
    let blocked = blockedIn.get(row.inboxId);
    if (!blocked) blockedIn.set(row.inboxId, blocked = await blockedSenders(ctx, row.inboxId));
    if (blocked.has(row.from.email.toLowerCase()) || seen.has(row.threadId)) continue;
    seen.add(row.threadId);
    const code = findCode(row.subject, row.text, row.html);
    if (!code) continue;
    return { code, name: codeName(row.from), threadId: row.threadId, inboxId: row.inboxId, receivedAt: iso(row.arrived) };
  }
  return null;
}
