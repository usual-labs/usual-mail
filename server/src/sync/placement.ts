// Changes made at the provider win (docs/contract-sync.md, "Sync"): archived there is done here; moved into the inbox
// there is not done (in Gmail, whose inbox only means that since it went label only, 2026-12-01) or in Home (IMAP); a
// filed category's label or folder is that category, the Screening label or folder screens the thread, a stack's label
// or keyword is that stack, Gmail's Snoozed label taken away ends a snooze, trashed there is trashed here, and the seen
// flag is read and unread. Runs under `ctx.lock`.

import { FILED_CATEGORIES, type FiledCategory, type ProviderKind, type ProviderPlacement, type SyncBatch } from "@usualmail/core";
import { and, eq } from "drizzle-orm";
import { inboxes, messages, threads, type MessageRow } from "../db/index.ts";
import type { Ctx } from "../service/context.ts";
import { serverTimeZone } from "../ai/payment-dates.ts";
import { categoryCorrection, recordCorrections, taskCorrection } from "../service/corrections.ts";
import { servedTask } from "../service/tasks.ts";
import { retireUndo } from "../service/records.ts";
import { BY_MAILBOX, inInboxCategory, NO_COME_BACK, sameIn, waiting, type Group, type ThreadState } from "../service/state.ts";
import { getThread, saveThreadState, threadState } from "../service/store.ts";
import { belongsAt, labelsOnly } from "./writeback.ts";
import { forgetFoundCode } from "../codes/recent.ts";

/** A stack the provider reports: the stack, null for none, or undefined when the mailbox can't keep stacks. */
function stackOf(placement: Pick<ProviderPlacement, "stack">) {
  return placement.stack === undefined ? undefined : placement.stack ?? null;
}

/**
 * A Gmail batch with every placement saying whether the Tasks label is there (`task`: true or false), as the server
 * stores it from this version on (the review of 24be613). A placement an older version stored (0.2.0, which knows no
 * Tasks label) has no `task` at all, so the label it reads next is taken as where things stand, not as the person's
 * move: 0.2.0 archives a thread and leaves the label on it, which would otherwise read as the person putting it on.
 */
export function withTaskKnown(batch: SyncBatch): SyncBatch {
  const known = <T extends { placement: ProviderPlacement }>(item: T): T =>
    (item.placement.task === undefined ? { ...item, placement: { ...item.placement, task: false } } : item);
  return { ...batch, upserted: batch.upserted.map(known), ...(batch.changed && { changed: batch.changed.map(known) }) };
}

/** Trashed, or in spam: out of every list. While a message is out, only that counts in its placement. */
function out(placement: ProviderPlacement): "trash" | "spam" | null {
  return placement.trashed ? "trash" : placement.spam ? "spam" : null;
}

function isFiled(category: unknown): category is FiledCategory {
  return (FILED_CATEGORIES as readonly unknown[]).includes(category);
}

/**
 * Whether `after` says the message moved since `before`. While a message is trashed only that counts. A category
 * is compared only when both report one: IMAP's Screening folder keeps none, and that says nothing. A stack is
 * compared only when the provider reports one: a mailbox that can't keep stacks reports none, and that says nothing.
 * Gmail reports the Snoozed label only while it is there; IMAP never does. The Tasks label only against a placement
 * this version stored, which always says (`withTaskKnown`): one an older version stored says nothing about it.
 */
export function placementMoved(before: ProviderPlacement, after: ProviderPlacement): boolean {
  if (out(before) || out(after)) return out(before) !== out(after);
  if (before.inInbox !== after.inInbox || Boolean(before.screened) !== Boolean(after.screened)) return true;
  if (Boolean(before.snoozed) !== Boolean(after.snoozed)) return true;
  if (before.task !== undefined && Boolean(before.task) !== Boolean(after.task)) return true;
  if (before.category !== undefined && after.category !== undefined && (before.category ?? null) !== (after.category ?? null)) return true;
  const reported = stackOf(after);
  if (reported === undefined) return false;
  return stackOf(before) !== reported;
}

/**
 * Takes a known message's flags and placement as the provider reports them. Returns whether its thread needs
 * recomputing. `listed` marks it as included in a reset listing.
 */
export async function takeProviderState(
  ctx: Ctx,
  existing: MessageRow,
  reported: { seen: boolean; placement: ProviderPlacement },
  listed: number | null,
  content: Partial<Pick<MessageRow, "ref" | "subject" | "text" | "html" | "sourceHash" | "fingerprint">> = {},
): Promise<boolean> {
  const patch: Partial<MessageRow> = { ...content };
  if (listed !== null && existing.listed !== listed) patch.listed = listed;
  const seenChanged = existing.seen !== reported.seen;
  if (seenChanged) {
    patch.seen = reported.seen;
    patch.unread = !reported.seen;
  }
  const before = await knownTask(ctx, existing, reported.placement);
  const moved = placementMoved(before, reported.placement);
  // Moved out of the trash or spam at the provider: nothing is left in the trash any more. Only a move: one the server
  // is still to trash (a trash held while the inbox was paused) keeps its mark.
  if (existing.leftInTrash && out(existing.placement) && !reported.placement.trashed) patch.leftInTrash = false;
  // Kept as the provider last reported it, so the next report compares with that.
  if (JSON.stringify(existing.placement) !== JSON.stringify(reported.placement)) patch.placement = reported.placement;
  if (Object.keys(patch).length === 0) return false;
  await ctx.db.update(messages).set(patch).where(eq(messages.id, existing.id));
  // New words: the code pill finds its code in them again (codes/recent.ts).
  if ("subject" in content || "text" in content || "html" in content) forgetFoundCode(ctx, existing.id);
  if (seenChanged && !existing.outgoing) await retireUndo(ctx, [existing.threadId], ["unread"]);
  if (moved && !existing.outgoing) await movedAtProvider(ctx, existing.threadId, before, reported.placement, existing.id);
  // How copies of it are known (`sourceHash`, `fingerprint`) shows nowhere: that alone needs no recomputing.
  return Object.keys(patch).some((key) => !["listed", "placement", "sourceHash", "fingerprint"].includes(key)) || moved;
}

/**
 * The stored placement to compare with. A Gmail one an older version stored has no `task` (Gmail's reports always do
 * here: `withTaskKnown`), so it says nothing of the Tasks label. This version labels only a thread with a task here
 * (the AI's, a choice or one served), so on a thread with none the label wasn't there: `task: false`, and a label the
 * person adds is their move, as on any upgrade from 0.2.0. On a thread with one it may be this version's label left
 * on by an older one (the review of 24be613), so it stays unknown: a baseline, not a move.
 */
async function knownTask(ctx: Ctx, existing: MessageRow, reported: ProviderPlacement): Promise<ProviderPlacement> {
  if (existing.placement.task !== undefined || reported.task === undefined || existing.outgoing) return existing.placement;
  const thread = await ctx.db.select({ task: threads.task, taskAi: threads.taskAi, taskChoice: threads.taskChoice }).from(threads)
    .where(eq(threads.id, existing.threadId)).get();
  const touched = thread && (thread.task !== null || thread.taskAi !== null || thread.taskChoice !== null);
  return touched ? existing.placement : { ...existing.placement, task: false };
}

/** Applies a move made in the provider's own app to the thread. */
async function movedAtProvider(
  ctx: Ctx, threadId: string, before: ProviderPlacement, after: ProviderPlacement, messageId: string,
): Promise<void> {
  const row = await getThread(ctx, threadId);
  if (!row) return;
  const state = await threadState(ctx, row);
  const now = ctx.now();
  const inbox = await ctx.db.select({ provider: inboxes.provider }).from(inboxes).where(eq(inboxes.id, row.inboxId)).get();
  const provider: ProviderKind = inbox?.provider ?? "imap";
  let next: ThreadState = { ...state };
  if (out(after)) {
    // Trashed there: trashed here once every incoming message is.
    const rest = await ctx.db.select({ placement: messages.placement }).from(messages)
      .where(and(eq(messages.threadId, threadId), eq(messages.outgoing, false)));
    if (rest.every((m) => out(m.placement))) {
      // Its marks stay: restoring one message mustn't take out another the person deleted in Gmail (the review of
      // 74a5447).
      next.trashed = true;
    } else if (after.trashed && labelsOnly(provider)) {
      // One message the person trashed in Gmail while its thread stays out of the trash: left there (the review of
      // d6ba865: write-back untrashed it).
      await ctx.db.update(messages).set({ leftInTrash: true }).where(eq(messages.id, messageId));
    }
  } else if (out(before) && !state.trashed && labelsOnly(provider)) {
    // Out of the trash (or spam) in Gmail while its thread isn't trashed: the thread is already where it shows, so
    // only landing in the inbox moves it, back from done and into the inbox (the review of d6ba865: restoring an old
    // message elsewhere archived the reply). A label it comes out with is the person filing it: a filed category's,
    // Screening's or a stack's; one it comes out without says nothing (the review of 74a5447: the server took the
    // person's label away).
    next = fileFromTrash(next, state, before, after);
    if (after.inInbox) next = { ...next, done: false, keptOut: false };
    else if (state.done && !next.done) next = { ...next, keptOut: true };
  } else {
    // Taken out of the trash there: out here too. While it was trashed only that counted, so the rest is compared
    // with where its thread belongs.
    let was: Placed = before;
    if (out(before)) {
      next.trashed = false;
      const belongs = belongsAt({ ...state, task: servedTask(state.taskAi ?? null, state.taskChoice ?? null) }, now, provider, serverTimeZone(ctx.host.timeZone));
      was = { inInbox: belongs.inInbox, category: belongs.category, screened: belongs.screened, stack: belongs.stack ?? null, snoozed: belongs.snoozed, ...(labelsOnly(provider) && { task: Boolean(belongs.task) }) };
    }
    next = followProvider(next, state, was, after, now, provider);
  }
  const changed = (["category", "screened", "done", "stack", "comeBack", "trashed", "task"] as Group[]).filter((group) => !sameIn([group], state, next));
  if (changed.length === 0 && Boolean(next.keptOut) === Boolean(state.keptOut)) return;
  // A label changed in the mailbox that overrides the AI's category or task: the corrections log, by the mailbox.
  await recordCorrections(ctx, [
    next.categorizedBy === "mailbox" ? categoryCorrection(row.inboxId, threadId, state, next, null) : null,
    taskCorrection(row.inboxId, threadId, state, next, null),
  ]);
  await saveThreadState(ctx, threadId, next);
  // Earlier actions on these parts can't be undone exactly any more.
  if (changed.length) await retireUndo(ctx, [threadId], changed);
}

type Placed = Pick<ProviderPlacement, "inInbox" | "category" | "screened" | "stack" | "snoozed" | "task">;

/**
 * Where a thread is once the provider's own app moved one of its messages from `was` to `after` (not trashed).
 * `current` is the thread as the server had it. A category the mailbox changes is decided by the mailbox; deciding
 * it lets nobody in, and changing the Screening label lets nobody in or out either. In Gmail only a move out of the
 * inbox or into it changes done (`followLabels`); IMAP's folders say more.
 */
export function followProvider(
  next: ThreadState, current: ThreadState, was: Placed, after: ProviderPlacement, now: number, provider: ProviderKind,
): ThreadState {
  // A mailbox that can't keep stacks says nothing about them; the server keeps the stack itself.
  const reportedWas = stackOf(was);
  const stackWas = reportedWas === undefined ? current.stack : reportedWas;
  const stackNow = stackOf(after);
  const stackAdded = stackNow !== undefined && stackNow !== null && stackNow !== stackWas;
  const stackRemoved = stackNow === null && stackWas !== null;
  const decided = (result: ThreadState, category: ThreadState["category"]): ThreadState =>
    ({ ...result, category, ...BY_MAILBOX, ...(category === "otp" && { summary: null }) });
  if (labelsOnly(provider)) return followLabels(next, current, was, after, now, { stackAdded, stackRemoved, stackNow, decided });

  if (after.inInbox && !was.inInbox) {
    // Moved into the inbox there: in Home, so a conversation, not screened, not done, off its stack and no longer
    // waiting. A stack added at the same moment still wins, since a thread on a stack is never in Home.
    return { ...decided(next, "conversation"), screened: false, screenedByMailbox: false, done: false, stack: stackAdded ? stackNow : null, ...NO_COME_BACK };
  }
  let result = { ...next };
  if (isFiled(after.category) && after.category !== current.category) {
    // Moved to a filed category's label or folder, or that label added: its category. It isn't done by that.
    result = decided(result, after.category);
  } else if (after.category === null && isFiled(was.category) && isFiled(current.category)) {
    // Its category's label or folder taken away there: no label means a conversation.
    result = decided(result, "conversation");
  }
  if (Boolean(after.screened) !== Boolean(was.screened)) {
    // The Screening label added there is the mailbox's filing; taken away there, nothing screens it.
    result.screened = after.screened;
    result.screenedByMailbox = after.screened;
  }
  if (stackAdded) result = { ...result, stack: stackNow, done: false };
  else if (stackRemoved) result.stack = null;
  const homeKind = inInboxCategory(result.category) && !result.screened;
  if (was.inInbox && !after.inInbox && homeKind && !stackAdded) {
    // Archived there: done here. A stack added at the same moment wins instead.
    result = { ...result, done: true, stack: null, ...NO_COME_BACK };
  }
  // At the provider a conversation or undecided thread out of the inbox, not screened, on no stack and not waiting,
  // looks done; read it so.
  if (homeKind && !after.inInbox && result.stack === null && !waiting(result, now)) result.done = true;
  return result;
}

/**
 * Gmail, label only (the owner's decision of 2026-12-01): its inbox means not done, and its labels say the rest. A
 * thread archived there (out of the inbox with the labels it had) is done, whatever its category, Screening included;
 * one that comes back is not done and in the inbox from then on (no longer kept out). One moved out of the inbox to a
 * label (Gmail's "Move to": a category's, Screening's or a stack's label added at the same moment) is filed there, not
 * done, and kept out, so the server doesn't move it back, as for a filter's filing. Never by where it is, only by a
 * move: a thread the old sorting left out of the inbox stays as it is. Labels map as for IMAP's folders: a filed
 * category's label is that category, taking it away makes a conversation, the Screening label screens, a stack's
 * label is that stack. The Snoozed label taken away ends a snooze now; added there it says no time, so it does
 * nothing (the server takes it away again).
 */
function followLabels(
  next: ThreadState, current: ThreadState, was: Placed, after: ProviderPlacement, now: number,
  stack: { stackAdded: boolean; stackRemoved: boolean; stackNow: ThreadState["stack"] | undefined; decided: (result: ThreadState, category: ThreadState["category"]) => ThreadState },
): ThreadState {
  let result = { ...next };
  if (isFiled(after.category) && after.category !== current.category) result = stack.decided(result, after.category);
  else if (after.category === null && isFiled(was.category) && isFiled(current.category)) result = stack.decided(result, "conversation");
  if (Boolean(after.screened) !== Boolean(was.screened)) {
    result.screened = after.screened;
    result.screenedByMailbox = after.screened;
  }
  if (stack.stackAdded) result = { ...result, stack: stack.stackNow ?? null, done: false };
  else if (stack.stackRemoved) result.stack = null;
  if (was.snoozed && !after.snoozed && waiting(result, now)) result = { ...result, ...NO_COME_BACK };
  // The Tasks label put on there files the thread too: a task is open, as "Add to Tasks" brings a done thread back. Not
  // against a placement an older version stored (no `task`): the label it finds is where things stand (`withTaskKnown`).
  const filedThere = stack.stackAdded || (Boolean(after.screened) && !was.screened)
    || (isFiled(after.category) && after.category !== was.category) || (was.task !== undefined && Boolean(after.task) && !was.task);
  if (after.inInbox && !was.inInbox) {
    result = { ...result, done: false, keptOut: false };
  } else if (was.inInbox && !after.inInbox) {
    // Moved to a label there: filed, kept out. Archived there: done here.
    result = filedThere ? { ...result, done: false, keptOut: true } : { ...result, done: true, stack: null, ...NO_COME_BACK, keptOut: false };
  } else if (!after.inInbox && current.done && filedThere) {
    // A Usual Mail label put on a done thread out of the inbox: filed there (Gmail's "Move to" seen in two syncs, the
    // archive first, or the person filing it later; the review of 63d93b7).
    result = { ...result, done: false };
  }
  // Whatever made a done thread out of the inbox not done (a stack's label too) leaves it where it is.
  if (current.done && !result.done && !after.inInbox) result.keptOut = true;
  // The Tasks label last, once done is known: archiving with the label taken off is done only (the review of 1972de6).
  return followTaskLabel(result, current, was, after);
}

/**
 * Gmail's Tasks label added or taken off there by the person (the owner's decision of 2026-12-05), read only as a move,
 * so the server's own writes, already in `was`, never read back: added to a thread with no task, it is a task, the
 * person's (by the mailbox: `by` null; its words and date the AI's, if any, else none, so apps show the summary);
 * taken off a thread with a task that stays not done, it is no task. Read after done: a thread archived there in the
 * same change (or already done) is done only, with no choice, since done ends its label by the server's own write.
 * Against a placement an older version stored (no `task`), nothing: the label is taken as it is, with no choice and no
 * correction, and write-back then puts Gmail in step with the thread (the review of 24be613).
 */
function followTaskLabel(result: ThreadState, current: ThreadState, was: Placed, after: ProviderPlacement): ThreadState {
  if (was.task === undefined || Boolean(was.task) === Boolean(after.task)) return result;
  const served = servedTask(current.taskAi ?? null, current.taskChoice ?? null);
  if (after.task && !served) return { ...result, taskChoice: { task: true, by: null } };
  if (!after.task && served && !result.done) return { ...result, taskChoice: { task: false, by: null } };
  return result;
}

/**
 * The labels a message brings out of Gmail's trash or spam, as the person filing it: a filed category's (that
 * category, decided by the mailbox; of two new ones, the first in `FILED_CATEGORIES` order), Screening's (screened)
 * or a stack's (on that stack, not done). Only a label it didn't carry there (`before`): a trashed message keeps its
 * labels, so one it took into the trash is old, and the person may have changed the thread since (let the sender in,
 * moved it on, re-sorted it: the review of f72d533). A label it lacks changes nothing.
 */
function fileFromTrash(next: ThreadState, current: ThreadState, before: ProviderPlacement, after: ProviderPlacement): ThreadState {
  let result = { ...next };
  const named = (placement: ProviderPlacement) => placement.categories ?? (isFiled(placement.category) ? [placement.category] : []);
  const had = named(before);
  const filed = named(after).find((category) => !had.includes(category) && category !== current.category);
  if (filed) result = { ...result, category: filed, ...BY_MAILBOX, ...(filed === "otp" && { summary: null }) };
  if (after.screened && !before.screened && !current.screened) result = { ...result, screened: true, screenedByMailbox: true };
  const stack = stackOf(after);
  if (stack && stack !== stackOf(before) && stack !== current.stack) result = { ...result, stack, done: false };
  return result;
}
