// The newest one-time code (docs/contract-ai.md, "The newest one-time code"): of the threads in `otp` that aren't
// screened, trashed or gone, from senders who aren't blocked, in inboxes that aren't paused, the newest mail someone
// else sent that arrived in the last five minutes, and the code in it (find.ts). Mail a blocked sender wrote into such a
// thread is hidden there (`shownIn`), so it is skipped here too. Each thread counts by its newest mail shown only: a
// newer mail there without a code shows nothing of that thread. "Arrived" is the earlier of the mail's own time and when
// the server stored it, so a first sync's old mail never counts. Done threads count: a rule may file a code away as it
// comes.
//
// It runs under the server's lock at every change (the change notifier), so it never walks a table: the threads are
// chosen through `threads_lists` (inbox and category; paused inboxes by a subquery, since a join made SQLite scan the
// threads, the re-check of 2026-11-28), their messages reached through `messages_thread` (thread and date), and only
// light columns read, one row per thread: its newest by arrival, then by its own time, then the later stored. A mail's
// words are read once while it is recent: what was found in it is kept by its id, and forgotten when a newer reading of
// the mail changes its words (`forgetFoundCode`, sync/placement.ts). The review of 2026-11-28 measured the first version
// scanning every message's body (4.9 s on 20,000 messages with a cold cache); `codes-recent.test.ts` checks the plan.

import { RECENT_CODE_MS, type RecentCode } from "@usualmail/core";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { inboxes, messages, senders, threads } from "../db/index.ts";
import type { Ctx } from "../service/context.ts";
import { blockedSenders } from "../service/store.ts";
import { iso } from "../util.ts";
import { codeSender, findCode } from "./find.ts";

/** The most threads whose newest mail is read for one answer, newest first. */
const READ_THREADS = 20;

/** What was found in each recent mail, by its id: kept from one answer to the next, for the mails still in it. */
const found = new WeakMap<object, Map<string, string | null>>();

/** A newer reading of a stored mail changed its words: what was found in them is found again. */
export function forgetFoundCode(ctx: object, messageId: string): void {
  found.get(ctx)?.delete(messageId);
}

export async function recentCode(ctx: Ctx): Promise<RecentCode | null> {
  const since = ctx.now() - RECENT_CODE_MS;
  const rows = await recentMail(ctx, since).all();
  const before = found.get(ctx) ?? new Map<string, string | null>();
  const kept = new Map<string, string | null>();
  found.set(ctx, kept);
  const blockedIn = new Map<string, Set<string>>();
  for (const row of rows) {
    let blocked = blockedIn.get(row.inboxId);
    if (!blocked) blockedIn.set(row.inboxId, blocked = await blockedSenders(ctx, row.inboxId));
    // The query leaves these out already; SQL's lower() knows ASCII only, so this says it in JavaScript's terms too.
    if (blocked.has(row.from.email.toLowerCase())) continue;
    let code = before.get(row.id);
    if (code === undefined) {
      const words = await ctx.db.select({ subject: messages.subject, text: messages.text, html: messages.html })
        .from(messages).where(eq(messages.id, row.id)).get();
      code = words ? findCode(words.subject, words.text, words.html) : null;
    }
    kept.set(row.id, code);
    if (code) {
      const { name, domain } = codeSender(row.from, ctx.avatars?.suffixes ?? null);
      return { code, name, domain, threadId: row.threadId, inboxId: row.inboxId, receivedAt: iso(row.arrived) };
    }
  }
  return null;
}

/**
 * Each thread that may hold the code, with its newest mail someone else sent that arrived after `since` and the thread
 * shows, newest first, at most `READ_THREADS`: light columns only. Of two mails of a thread that arrived in the same
 * millisecond, the later by its own time, then the later stored (ids rise with time). Exported for the plan's test.
 */
export function recentMail(ctx: Pick<Ctx, "db">, since: number) {
  const arrived = sql<number>`min(${messages.date}, ${messages.createdAt})`;
  const threadSenderBlocked = sql`exists (select 1 from ${senders} where ${senders.inboxId} = ${threads.inboxId} and ${senders.email} = ${threads.sender} and ${senders.status} = 'blocked')`;
  const mailSenderBlocked = sql`exists (select 1 from ${senders} where ${senders.inboxId} = ${messages.inboxId} and ${senders.email} = lower(json_extract(${messages.from}, '$.email')) and ${senders.status} = 'blocked')`;
  const running = ctx.db.select({ id: inboxes.id }).from(inboxes).where(eq(inboxes.paused, false));
  const codeThreads = ctx.db.select({ id: threads.id }).from(threads)
    .where(and(
      inArray(threads.inboxId, running),
      eq(threads.category, "otp"),
      eq(threads.screened, false),
      eq(threads.trashed, false),
      eq(threads.removed, false),
      // A mail's own time is no later than its thread's newest, so this keeps to threads with recent mail.
      gt(threads.lastMessageAt, since),
      sql`not ${threadSenderBlocked}`,
    ));
  const ranked = ctx.db.select({
    id: messages.id,
    threadId: messages.threadId,
    inboxId: messages.inboxId,
    from: messages.from,
    date: messages.date,
    arrived: arrived.as("arrived"),
    rank: sql<number>`row_number() over (partition by ${messages.threadId} order by ${arrived} desc, ${messages.date} desc, ${messages.id} desc)`.as("rank"),
  }).from(messages)
    .where(and(
      inArray(messages.threadId, codeThreads),
      eq(messages.outgoing, false),
      // Arrived after `since`, both ways (shown until five minutes after it came, not at that moment); the first
      // reaches the index.
      gt(messages.date, since),
      gt(messages.createdAt, since),
      sql`not ${mailSenderBlocked}`,
    ))
    .as("ranked");
  return ctx.db.select({ id: ranked.id, threadId: ranked.threadId, inboxId: ranked.inboxId, from: ranked.from, arrived: ranked.arrived })
    .from(ranked)
    .where(eq(ranked.rank, 1))
    .orderBy(desc(ranked.arrived), desc(ranked.date), desc(ranked.id))
    .limit(READ_THREADS);
}
