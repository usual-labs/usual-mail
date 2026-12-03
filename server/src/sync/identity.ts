// Which stored message a reported one is (the security review's third round, 2026-11-18; on IMAP by its bytes too
// since 0.2.0). A Message-ID is written by the sender, and everyone the person writes to learns it, so a Message-ID alone
// never lets new mail change a stored message: its content, sender, `outgoing` or placement.
//
// - The same message at the provider is its ref: a Gmail message id, an IMAP folder and UID.
// - On IMAP a message also gets a new ref when another app moves it or the folder's UIDVALIDITY changes, and the same
//   message can sit in INBOX and Sent at once. There a reported copy is the stored message when it has the same bytes
//   (`sourceHash`: a move or copy by any app keeps them, while a delivery writes its own headers, so no one else can
//   make them), or the same Message-ID and the same content (`contentFingerprint`, kept in `messages.fingerprint`).
//   Anyone who received a message knows its content, so a copy changes the stored message only when no one else could
//   have sent it: the stored copy's ref is reported removed, and the best copy held for it (`held_copies`) takes its
//   place, the one with its bytes first (`takeHeldCopy`); or one of the two is the Sent copy and the other isn't (the
//   Sent copy makes it the inbox's own; nothing else changes). Gmail ids never change, so Gmail needs no such match.
// - Anything else is a separate message, from whoever it says it is from, the inbox's own only by the evidence rule.

import type { ProviderChange, ProviderMessage } from "@usualmail/core";
import { and, asc, eq, isNull } from "drizzle-orm";
import { attachments, heldCopies, messages, threads, type InboxRow, type MessageRow } from "../db/index.ts";
import { inList } from "../db/params.ts";
import type { Ctx } from "../service/context.ts";
import { getThread, runBatch, saveThreadState, senderStatus, threadState } from "../service/store.ts";
import { doneState } from "../service/state.ts";
import { sha256 } from "../util.ts";
import { findByRef } from "./rows.ts";

/**
 * Copies held per message without its bytes (`sourceHash`): delivered again, so anyone who received the message could
 * have sent them, or the other copy of the inbox's own mail (Sent and INBOX). Past it a further such copy isn't held:
 * one per copy delivered would let a stranger grow the store without end. Copies with its bytes are always held: only
 * the person's own apps make them, by copying or moving the message.
 */
export const HELD_OTHERS = 4;

const norm = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();
const emails = (list: Array<{ email: string }>): string[] => list.map((a) => a.email.toLowerCase()).sort();

interface Content {
  from: { email: string };
  to: Array<{ email: string }>;
  cc: Array<{ email: string }>;
  subject: string;
  date: number;
  text?: string | null;
  html?: string | null;
  attachments: Array<{ filename: string; mimeType: string; size: number }>;
}

/**
 * What a message says, as a hash: who it is from and to (not Bcc, which only the sender's copy has), its subject,
 * date, text, HTML and attachments, whitespace evened out. Two copies of one message have the same; delivery adds
 * headers, but none of these. Kept in `messages.fingerprint` when an IMAP message is stored or its words change.
 */
export function contentFingerprint(m: Content): Promise<string> {
  return sha256(JSON.stringify(contentParts(m, m.date)));
}

/** The parts both hashes read; `date` is null for the sent key, which can't know the Date header the provider wrote. */
function contentParts(m: Omit<Content, "date" | "attachments"> & { attachments?: Content["attachments"] }, date: number | null) {
  return [
    m.from.email.toLowerCase(),
    emails(m.to),
    emails(m.cc),
    norm(m.subject),
    date,
    norm(m.text),
    norm(m.html),
    (m.attachments ?? []).map((file) => `${file.filename}|${file.mimeType}|${file.size}`).sort(),
  ];
}

/** A stored row's fingerprint, worked out from what it stores. */
export async function rowFingerprint(ctx: Ctx, row: MessageRow): Promise<string> {
  const files = await ctx.db.select().from(attachments).where(eq(attachments.messageId, row.id)).orderBy(asc(attachments.position));
  return contentFingerprint({ ...row, attachments: files });
}

/**
 * Stored rows without a fingerprint (stored before 0.2.0 and not yet filled at a start, or by a path that keeps none)
 * get theirs, worked out once from what they store; `rows` at a time, their attachments read together.
 */
/** What a stored row gives the fingerprint: its id and what `contentFingerprint` reads but the attachments. */
export type FingerprintRow = Pick<MessageRow, "id" | "from" | "to" | "cc" | "subject" | "date" | "text" | "html">;

export async function fillFingerprints(ctx: Ctx, rows: FingerprintRow[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (rows.length === 0) return out;
  const files = await ctx.db.select().from(attachments).where(inList(attachments.messageId, rows.map((row) => row.id)))
    .orderBy(asc(attachments.position));
  const writes = [];
  for (const row of rows) {
    const fingerprint = await contentFingerprint({ ...row, attachments: files.filter((file) => file.messageId === row.id) });
    writes.push(ctx.db.update(messages).set({ fingerprint }).where(eq(messages.id, row.id)));
    out.set(row.id, fingerprint);
  }
  // One write for the lot (the 0.2.0 review: a write each made a large store's first start slow).
  await runBatch(ctx, writes);
  return out;
}

/** How a reported message was known: by its ref; by content as the other kind (Sent or not); or as a copy to hold. */
export type Known = { row: MessageRow; by: "ref" | "content" | "held" };

/**
 * The stored message a reported one is, and how it was known: by its ref; as the Sent copy of an inbox copy or the other
 * way round (`content`); or `held`, a copy of the same kind, which waits in `held_copies` until the stored copy's ref is
 * reported removed (in this batch or later). Undefined for a message new to the server. `fingerprint` is the reported
 * message's (`contentFingerprint`, as it will be stored), or null on Gmail, which matches by ref only.
 */
export async function sameMessage(ctx: Ctx, inbox: InboxRow, reported: ProviderMessage, fingerprint: string | null): Promise<Known | undefined> {
  const byRef = await findByRef(ctx, inbox.id, reported.ref);
  if (byRef) return { row: byRef, by: "ref" };
  if (inbox.provider === "gmail" || fingerprint === null) return undefined;
  // The same bytes first: the message itself, moved or copied, whatever this build makes of its words.
  const found: MessageRow[] = reported.sourceHash
    ? await ctx.db.select().from(messages).where(and(eq(messages.inboxId, inbox.id), eq(messages.sourceHash, reported.sourceHash)))
    : [];
  if (reported.messageId) {
    const same = and(eq(messages.inboxId, inbox.id), eq(messages.messageId, reported.messageId));
    found.push(...await ctx.db.select().from(messages).where(and(same, eq(messages.fingerprint, fingerprint))));
    const unfilled = await ctx.db.select().from(messages).where(and(same, isNull(messages.fingerprint)));
    const filled = await fillFingerprints(ctx, unfilled);
    found.push(...unfilled.filter((row) => filled.get(row.id) === fingerprint));
  }
  let held: MessageRow | undefined;
  for (const row of found) {
    if (row.outgoing !== reported.outgoing) return { row, by: "content" };
    held ??= row;
  }
  return held && { row: held, by: "held" };
}

/** Whether a copy has the stored message's own bytes: the person's apps made it, by copying or moving the message. */
function sameBytes(row: Pick<MessageRow, "sourceHash">, copy: { sourceHash?: string | null }): boolean {
  return typeof copy.sourceHash === "string" && copy.sourceHash === row.sourceHash;
}

/**
 * Holds a copy of a stored message while that one is still where it was (`heldCopies`), or updates it. A held copy
 * goes when its own ref is reported removed, or with its message or inbox, so what is held is what the mailbox holds.
 * A copy without the message's bytes isn't held once `HELD_OTHERS` such copies are: it then changes nothing, as before,
 * and is never taken. `moved` (the 0.2.0 review): the stored copy's own ref goes in the same batch, so this copy is
 * the other half of a move. It is held whatever the cap, and ranks above every copy held before it, as 0.1 took such a
 * copy at once; without it, four forged copies of a message stored before 0.2.0 (which has no bytes to compare) would
 * fill the cap and one of them would take the message's place when it moves.
 */
export async function holdCopy(ctx: Ctx, row: MessageRow, copy: ProviderChange & { sourceHash?: string }, moved = false): Promise<void> {
  const state = { messageId: row.id, seen: copy.seen, placement: copy.placement, sourceHash: copy.sourceHash ?? null };
  const where = and(eq(heldCopies.inboxId, row.inboxId), eq(heldCopies.ref, copy.ref));
  if (!moved && !sameBytes(row, copy) && !await ctx.db.select({ ref: heldCopies.ref }).from(heldCopies).where(where).get()) {
    const others = (await ctx.db.select({ sourceHash: heldCopies.sourceHash }).from(heldCopies).where(eq(heldCopies.messageId, row.id)))
      .filter((held) => !sameBytes(row, held)).length;
    if (others >= HELD_OTHERS) return;
  }
  // The other half of a move ranks first among copies without the message's bytes (`takeHeldCopy`: the one held last).
  const heldAt = moved ? ctx.now() + MOVED_AHEAD_MS : ctx.now();
  await ctx.db.insert(heldCopies).values({ inboxId: row.inboxId, ref: copy.ref, ...state, heldAt })
    .onConflictDoUpdate({ target: [heldCopies.inboxId, heldCopies.ref], set: moved ? { ...state, heldAt } : state });
}

/** How far ahead the other half of a move is held, so it ranks above every copy held before it. */
const MOVED_AHEAD_MS = 365 * 24 * 60 * 60_000;

/** A change the provider reports for a held copy: kept with it. False when the ref isn't a held copy's. */
export async function changeHeldCopy(ctx: Ctx, inboxId: string, change: ProviderChange): Promise<boolean> {
  const where = and(eq(heldCopies.inboxId, inboxId), eq(heldCopies.ref, change.ref));
  if (!await ctx.db.select({ ref: heldCopies.ref }).from(heldCopies).where(where).get()) return false;
  await ctx.db.update(heldCopies).set({ seen: change.seen, placement: change.placement }).where(where);
  return true;
}

/** The removal of a held copy's ref: forgotten. False when the ref isn't a held copy's. */
export async function dropHeldCopy(ctx: Ctx, inboxId: string, ref: string): Promise<boolean> {
  const where = and(eq(heldCopies.inboxId, inboxId), eq(heldCopies.ref, ref));
  if (!await ctx.db.select({ ref: heldCopies.ref }).from(heldCopies).where(where).get()) return false;
  await ctx.db.delete(heldCopies).where(where);
  return true;
}

/**
 * The stored message's ref is reported removed: the best copy held for it is where it lives now, and leaves the held
 * copies. Best is, in turn: one with the message's own bytes (it moved there; a copy delivered again, even of the same
 * content, never wins over it), one outside the trash and spam (the message is still kept where that copy is), the one
 * held last (the other half of a move made just now), then by ref. Undefined when none is held.
 */
export async function takeHeldCopy(ctx: Ctx, row: MessageRow): Promise<(ProviderChange & { sourceHash: string | null }) | undefined> {
  const copies = await ctx.db.select().from(heldCopies).where(eq(heldCopies.messageId, row.id));
  if (copies.length === 0) return undefined;
  const out = (copy: (typeof copies)[number]) => copy.placement.trashed || copy.placement.spam;
  const copy = copies.sort((a, b) =>
    Number(sameBytes(row, b)) - Number(sameBytes(row, a)) ||
    Number(out(a)) - Number(out(b)) ||
    b.heldAt - a.heldAt ||
    (a.ref < b.ref ? 1 : a.ref > b.ref ? -1 : 0))[0]!;
  await ctx.db.delete(heldCopies).where(and(eq(heldCopies.inboxId, copy.inboxId), eq(heldCopies.ref, copy.ref)));
  return { ref: copy.ref, seen: copy.seen, placement: copy.placement, sourceHash: copy.sourceHash };
}

/**
 * The key a message the server sent is remembered by: its Message-ID with a hash of everything the content
 * fingerprint reads but the date (who it was from and to, its subject, text, HTML and attachments), so a copy that
 * comes back counts only when it is exactly what was sent: not the Message-ID reused with other recipients or words,
 * nor with HTML or attachments added to a message sent as text only. The Message-ID ties it to that one sending.
 */
export async function sentKey(m: Omit<Content, "date" | "attachments"> & { attachments?: Content["attachments"] }, messageId: string): Promise<string> {
  const hash = await sha256(JSON.stringify(contentParts(m, null)));
  return `${messageId}\n${hash}`;
}

/**
 * The Sent copy of a message stored from another copy (IMAP: the inbox copy synced first) has joined it: the message
 * is the inbox's own. Its thread's sender and screening are worked out again as if it had arrived that way: a thread
 * left with only the inbox's own mail has no sender, isn't screened (unless the mailbox filed it under Screening)
 * and is done; otherwise its sender is its first incoming message's, screened while that sender isn't let in.
 * Returns whether the thread's placement changed, so it is written back.
 */
export async function becameOwn(ctx: Ctx, row: MessageRow): Promise<boolean> {
  await ctx.db.update(messages).set({ outgoing: true }).where(eq(messages.id, row.id));
  const thread = await getThread(ctx, row.threadId);
  if (!thread) return false;
  const list = await ctx.db.select({ outgoing: messages.outgoing, from: messages.from }).from(messages)
    .where(eq(messages.threadId, thread.id)).orderBy(asc(messages.date), asc(messages.id));
  const firstIncoming = list.find((m) => !m.outgoing);
  const sender = firstIncoming ? firstIncoming.from.email.toLowerCase() : null;
  if (sender === thread.sender) return false;
  await ctx.db.update(threads).set({ sender }).where(eq(threads.id, thread.id));
  const state = await threadState(ctx, { ...thread, sender });
  let next = { ...state };
  if (sender === null) {
    next = { ...doneState(state), screened: state.screenedByMailbox };
  } else if (!state.screenedByMailbox) {
    const status = await senderStatus(ctx, thread.inboxId, sender);
    next = status === "blocked" ? { ...doneState(state), screened: true } : { ...state, screened: status !== "known" };
  }
  const changed = JSON.stringify(next) !== JSON.stringify(state);
  if (changed) await saveThreadState(ctx, thread.id, next);
  return changed;
}
