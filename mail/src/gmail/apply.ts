/**
 * Writing Usual Mail's changes back to Gmail with labels: INBOX for "in the inbox", one label per filed category,
 * one for Screening, one per stack, one for a snooze and one for an open task under "Usual Mail/", UNREAD for seen, and
 * Gmail's own trash.
 * Gmail keeps every label on a message, so a screened message carries its category's label too, and a message in the
 * inbox carries any of them: the server's sorting only labels there (docs/contract-sync.md, "Providers"). Refs never
 * change in Gmail.
 */
import { FILED_CATEGORIES, STACKS, type OutgoingMessage, type ProviderOp, type ProviderOpResult, type SendResult } from "@usualmail/core";
import { GmailApiError, type GmailClient } from "./client.ts";
import type { LabelBook } from "./labels.ts";
import { COST } from "./limits.ts";
import { composeMessage } from "../message/compose.ts";

/** Said on a write whose Snoozed label Gmail refused to make; the snooze holds in Usual Mail alone. */
export const SNOOZED_REFUSED_NOTE = "Gmail didn't take the Usual Mail/Snoozed label, so the snooze is kept in Usual Mail only.";

export async function applyGmail(client: GmailClient, labels: LabelBook, ops: ProviderOp[]): Promise<ProviderOpResult[]> {
  labels.reset();
  const results: ProviderOpResult[] = [];
  for (const op of ops) {
    try {
      const without = await applyOne(client, labels, op);
      const result: ProviderOpResult = without.snoozed ? { ok: true, ref: op.ref, note: SNOOZED_REFUSED_NOTE, withoutSnoozed: true } : { ok: true, ref: op.ref };
      // A Tasks label Gmail won't take leaves the task in Usual Mail alone: no note, the task itself is unharmed.
      if (without.task) result.withoutTask = true;
      results.push(result);
    } catch (error) {
      results.push({ ok: false, error: describe(error) });
    }
  }
  return results;
}

/** Applies one op; says which labels it went through without because Gmail refused to make them (the snooze, a task). */
async function applyOne(client: GmailClient, labels: LabelBook, op: ProviderOp): Promise<{ snoozed: boolean; task: boolean }> {
  const path = `/messages/${encodeURIComponent(op.ref)}`;
  let withoutSnoozed = false;
  let withoutTask = false;
  if (op.op === "trash") {
    await client.request("POST", `${path}/trash`, { cost: COST.messagesTrash });
    return { snoozed: false, task: false };
  }
  if (op.op === "untrash") {
    // Google doesn't say which labels untrashing restores, so the destination is set right after it.
    await client.request("POST", `${path}/untrash`, { cost: COST.messagesUntrash });
  }
  const add: string[] = [];
  const remove: string[] = [];
  if (op.op === "seen") {
    (op.seen ? remove : add).push("UNREAD");
  } else {
    // A placed message is where Usual Mail sorted it, so not spam; as with IMAP, where it leaves Junk.
    remove.push("SPAM");
    // A write that only labels leaves INBOX alone, so it can't undo an archive the person just made in Gmail.
    if (!(op.op === "place" && op.keepInbox)) (op.inInbox ? add : remove).push("INBOX");
    const existing = await labels.ids();
    for (const category of FILED_CATEGORIES) {
      if (category === op.category) add.push(await labels.ensure(category));
      else if (existing[category]) remove.push(existing[category]!);
    }
    // Notifications' old label beside today's: a message written moves to today's name, never left without one.
    if (existing.notification_old && !add.includes(existing.notification_old)) remove.push(existing.notification_old);
    if (op.screened) add.push(await labels.ensure("screening"));
    else if (existing.screening) remove.push(existing.screening);
    for (const stack of STACKS) {
      if (stack === op.stack) add.push(await labels.ensure(stack));
      else if (existing[stack]) remove.push(existing[stack]!);
    }
    if (op.snoozed) {
      // A name Gmail won't take mustn't stop the write: the rest goes through, and the server keeps the snooze.
      const snoozed = await labels.ensureOrRefused("snoozed");
      if (snoozed) add.push(snoozed);
      else withoutSnoozed = true;
    } else if (existing.snoozed) remove.push(existing.snoozed);
    if (op.task) {
      // As for the snooze: a name Gmail won't take mustn't stop the write; the task holds in Usual Mail.
      const task = await labels.ensureOrRefused("tasks");
      if (task) add.push(task);
      else withoutTask = true;
    } else if (existing.tasks) remove.push(existing.tasks);
  }
  await client.request("POST", `${path}/modify`, { cost: COST.messagesModify, body: { addLabelIds: add, removeLabelIds: remove } });
  return { snoozed: withoutSnoozed, task: withoutTask };
}

/**
 * Sends through Gmail. A reply goes into its thread: Gmail wants the thread id, the References and
 * In-Reply-To headers, and a matching subject. The thread id is the reply's `threadKey`; without one, it is
 * looked up from the parent's Message-ID.
 */
export async function sendGmail(client: GmailClient, message: OutgoingMessage): Promise<SendResult> {
  const composed = await composeMessage(message);
  let threadId = message.threadKey;
  if (!threadId && message.inReplyTo) {
    const found = await client.request<{ messages?: { id: string; threadId: string }[] }>("GET", "/messages", {
      cost: COST.messagesList,
      query: { q: `rfc822msgid:${message.inReplyTo}`, includeSpamTrash: true, maxResults: 1 },
    });
    threadId = found.messages?.[0]?.threadId;
  }
  const body: { raw: string; threadId?: string } = { raw: composed.rawWithBcc.toString("base64url") };
  if (threadId) body.threadId = threadId;
  const sent = await client.request<{ id: string }>("POST", "/messages/send", { cost: COST.messagesSend, body });
  // Gmail may put its own Message-ID on the sent message; report the one it kept.
  try {
    const meta = await client.request<{ payload?: { headers?: { name: string; value: string }[] } }>("GET", `/messages/${encodeURIComponent(sent.id)}`, {
      cost: COST.messagesGet,
      query: { format: "metadata", metadataHeaders: ["Message-ID"] },
    });
    const header = meta.payload?.headers?.find((h) => h.name.toLowerCase() === "message-id")?.value;
    const kept = header?.trim().replace(/^<|>$/g, "");
    if (kept) return { messageId: kept };
  } catch {
    // The message is sent; fall back to the id it was sent with.
  }
  return { messageId: composed.messageId };
}

function describe(error: unknown): string {
  if (error instanceof GmailApiError && error.status === 404) return "Gmail no longer has this message.";
  return (error as Error)?.message ?? String(error);
}
