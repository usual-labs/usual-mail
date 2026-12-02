// Gmail, label only: a message leaving the trash or spam files its thread only by a label it didn't carry there (the
// review of f72d533, its probes taken in). A trashed message keeps its labels, so one it carried into the trash is old:
// a sender let in since, a stack or a category the person changed after, isn't put back by restoring it. Several labels
// at once file by `FILED_CATEGORIES` order, decided by the mailbox; a one-time code loses its summary. Against mail's
// fake of Gmail's REST API, every write recorded.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import { eq } from "drizzle-orm";
import { messages, threads } from "../src/db/index.ts";
import { rawMail } from "./e2e/imap-server.ts";
import { startWorld, type Json, type World } from "./e2e/world.ts";

const ADDRESS = "me@gmail.example";
let fake: FakeGmail;
let w: World;
let writes: Array<{ path: string; body: Json }>;
beforeEach(async () => {
  fake = new FakeGmail({ address: ADDRESS });
  writes = [];
  const recording = async (input: Json, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? input.href);
    if ((init.method ?? "GET") !== "GET" && url.host === "gmail.googleapis.com") {
      writes.push({ path: url.pathname.replace("/gmail/v1/users/me", ""), body: init.body ? JSON.parse(String(init.body)) : undefined });
    }
    return fake.fetch(input, init);
  };
  w = await startWorld({ gmail: (credentials, options) => createGmailProvider(credentials, { ...options, fetch: recording, quotaPerSecond: 1_000_000 }) });
});
afterEach(async () => {
  await w.close();
  assert.deepEqual(w.errors, [], "nothing went wrong in the background");
});

const DANA = "Dana Whitfield <dana@lumen.example>";
const LEE = "Lee <lee@corp.example>";
const STRANGER = "Tomas <tomas@brightfield.example>";
let n = 0;
const mid = (s: string) => `${s.replace(/\W+/g, "-")}-${++n}@probe.example`;
const msgs = (subject: string) => [...fake.mailbox.messages.values()].filter((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))
  .sort((a, b) => a.internalDate - b.internalDate);
const names = (subject: string) => msgs(subject).map((m) => [...m.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).filter((name) => !name.startsWith("CATEGORY_") && name !== "UNREAD").sort().join("+"));
const label = (name: string) => [...fake.mailbox.labels.values()].find((l) => l.name === name) ?? fake.mailbox.createLabel(name, {})!;
const trashWrites = () => writes.filter((x) => x.path.endsWith("/trash") || x.path.endsWith("/untrash"));
const inboxRemoved = () => writes.filter((x) => x.body?.removeLabelIds?.includes("INBOX"));
const inboxAdded = () => writes.filter((x) => x.body?.addLabelIds?.includes("INBOX"));
const nameOf = (id: string) => fake.mailbox.labels.get(id)?.name ?? id;
const show = () => writes.map((x) => `${x.path.replace(/^\/messages\/[^/]+/, "/m")} ${x.body ? JSON.stringify({ add: (x.body.addLabelIds ?? []).map(nameOf), remove: (x.body.removeLabelIds ?? []).filter((l: string) => !l.startsWith("Label_") || true).map(nameOf).filter((s: string) => s === "INBOX" || s === "TRASH") }) : ""}`);

async function connect(): Promise<Json> {
  await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Earlier", messageId: mid("earlier") }), ["INBOX"]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
  await w.idle();
  return inbox;
}
async function act(id: string, action: Json): Promise<Json> {
  const done = await w.ok("POST", "/v1/actions", { body: { threadIds: [id], action } });
  await w.idle();
  return done;
}
const reply = async (subject: string, labels: string[], from = DANA) => {
  w.clock.advance(60_000);
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: mid(subject), inReplyTo: msgs(subject)[0]!.messageId!, date: new Date(w.clock.now()) }), labels, w.clock.now());
};
async function sync(inbox: Json) { await w.sync(inbox.id); await w.idle(); }
async function th(id: string) {
  const t = (await w.ok("GET", `/v1/threads/${id}`)).thread;
  return { category: t.category, screened: t.screened, stack: t.stack ?? null, done: t.done, trashed: t.trashed ?? false };
}
async function stored(subject: string) {
  const rows = await w.host.db.select({ ref: messages.ref, placement: messages.placement, left: messages.leftInTrash }).from(messages).where(eq(messages.subject, subject));
  return rows.map((r) => ({ left: r.left, placement: r.placement }));
}
/** Three more syncs: nothing written (no ping-pong). */
async function settles(inbox: Json, what: string) {
  writes.length = 0;
  for (let i = 0; i < 3; i++) await sync(inbox);
  assert.deepEqual(show(), [], `${what}: writes keep coming`);
}
/** A two-message thread filed in `category` by the person. */
async function pair(inbox: Json, subject: string, category?: string, from = DANA) {
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: mid(subject) }), ["INBOX", "UNREAD"]);
  await sync(inbox);
  await reply(subject, ["INBOX", "UNREAD"], from === DANA ? LEE : from);
  await sync(inbox);
  const thread = await w.thread(subject);
  if (category) await act(thread.id, { kind: "categorize", category });
  return thread;
}
/** C: trashed in Usual Mail, a reply lands in the inbox; the old message is left in Gmail's trash. */
async function revived(inbox: Json, subject: string, before: (thread: Json) => Promise<void> = async () => {}, from = DANA) {
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: mid(subject) }), ["INBOX", "UNREAD"]);
  await sync(inbox);
  const thread = await w.thread(subject);
  await before(thread);
  await act(thread.id, { kind: "trash" });
  await reply(subject, ["INBOX", "UNREAD"], from);
  await sync(inbox);
  assert.equal((await th(thread.id)).trashed, false, "revived");
  return thread;
}

describe("Gmail, label only: filing from the trash (the review of f72d533)", () => {
  test("Q1a the person adds a second category's label in Gmail, outside the trash: what changes", async () => {
    const inbox = await connect();
    const thread = await pair(inbox, "Two labels", "newsletter");
    writes.length = 0;
    fake.mailbox.modify(msgs("Two labels")[0]!, [label("Usual Mail/Receipts").id], []);
    await sync(inbox);
    assert.equal((await th(thread.id)).category, "newsletter");
    await settles(inbox, "Q1a");
  });

  test("Q1b Q1a's message deleted alone in Gmail, then restored to the inbox with no label change: the category the person didn't change stays", async () => {
    const inbox = await connect();
    const thread = await pair(inbox, "Two labels b", "newsletter");
    fake.mailbox.modify(msgs("Two labels b")[0]!, [label("Usual Mail/Receipts").id], []);
    await sync(inbox);
    fake.mailbox.trash(msgs("Two labels b")[0]!);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Two labels b")[0]!, ["INBOX"], ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(inboxRemoved(), []);
    await settles(inbox, "Q1b");
    assert.equal((await th(thread.id)).category, "newsletter", "the restore re-filed the thread");
  });

  test("Q1c a receipt thread, the person adds Newsletters (first in order) outside the trash: what changes", async () => {
    const inbox = await connect();
    const thread = await pair(inbox, "Two labels c", "receipt");
    writes.length = 0;
    fake.mailbox.modify(msgs("Two labels c")[0]!, [label("Usual Mail/Newsletters").id], []);
    await sync(inbox);
    await settles(inbox, "Q1c");
  });

  test("Q2a Screening on a let-in sender: the old message keeps Screening in the trash; restored, the thread isn't screened again", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Stranger", async (t) => {
      assert.equal((await th(t.id)).screened, true, "a stranger's thread is screened");
    }, STRANGER);
    await act(thread.id, { kind: "allow_sender" });
    assert.equal((await th(thread.id)).screened, false);
    writes.length = 0;
    fake.mailbox.modify(msgs("Stranger")[0]!, ["INBOX"], ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    await settles(inbox, "Q2a");
    assert.equal((await th(thread.id)).screened, false, "restoring an old message screened a sender the person let in");
  });

  test("Q2b a stale stack label: done after the revive, the old message restored to the person's own label: stays done", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Stacked", async (t) => { await act(t.id, { kind: "stack", stack: "reply_later" }); });
    await act(thread.id, { kind: "done" });
    writes.length = 0;
    fake.mailbox.modify(msgs("Stacked")[0]!, [label("Bank").id], ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(inboxAdded(), []);
    await settles(inbox, "Q2b");
    assert.deepEqual([(await th(thread.id)).done, (await th(thread.id)).stack], [true, null], "restoring an old message took the thread from done to a stack");
  });

  test("Q2c a stale category label: re-sorted after the revive, the old message restored to the inbox: the person's category stays", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Resorted", async (t) => { await act(t.id, { kind: "categorize", category: "newsletter" }); });
    await act(thread.id, { kind: "categorize", category: "receipt" });
    writes.length = 0;
    fake.mailbox.modify(msgs("Resorted")[0]!, ["INBOX"], ["TRASH"]);
    await sync(inbox);
    await settles(inbox, "Q2c");
    assert.equal((await th(thread.id)).category, "receipt", "restoring an old message undid the person's category");
  });

  test("Q2d a stale category label in spam: re-sorted while one message is in spam, Not spam: the person's category stays", async () => {
    const inbox = await connect();
    const thread = await pair(inbox, "Spammed", "newsletter");
    fake.mailbox.modify(msgs("Spammed")[0]!, ["SPAM"], ["INBOX"]);
    await sync(inbox);
    await act(thread.id, { kind: "categorize", category: "receipt" });
    writes.length = 0;
    fake.mailbox.modify(msgs("Spammed")[0]!, ["INBOX"], ["SPAM"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    await settles(inbox, "Q2d");
    assert.equal((await th(thread.id)).category, "receipt", "Not spam undid the person's category");
  });

  test("Q3a several labels at once out of the trash, not to the inbox: filed, kept out, nothing moved, settles", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Many");
    writes.length = 0;
    fake.mailbox.modify(msgs("Many")[0]!, ["Usual Mail/Receipts", "Usual Mail/Reply Later", "Usual Mail/Screening", "Bank"].map((x) => label(x).id), ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(inboxRemoved(), [], "the reply taken out of the inbox");
    await settles(inbox, "Q3a");
  });

  test("Q3b several labels at once out of the trash to the inbox, on a done thread", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Many b");
    await act(thread.id, { kind: "done" });
    writes.length = 0;
    fake.mailbox.modify(msgs("Many b")[0]!, ["INBOX", ...["Usual Mail/Invoices", "Usual Mail/Set Aside"].map((x) => label(x).id)], ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(inboxRemoved(), []);
    await settles(inbox, "Q3b");
  });

  test("Q3c two category labels added at once from the trash (neither the thread's): which wins", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Two new", async (t) => { await act(t.id, { kind: "categorize", category: "notification" }); });
    writes.length = 0;
    fake.mailbox.modify(msgs("Two new")[0]!, ["Usual Mail/Receipts", "Usual Mail/Invoices"].map((x) => label(x).id), ["TRASH"]);
    await sync(inbox);
    await settles(inbox, "Q3c");
    // The first new one in FILED_CATEGORIES order, decided by the mailbox (M13).
    const filed = (await w.ok("GET", `/v1/threads/${thread.id}`)).thread;
    assert.deepEqual([filed.category, filed.categorizedBy], ["invoice", "mailbox"]);
  });

  test("M14 a one-time code's label out of the trash files the thread there and drops its summary", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Code");
    await w.host.db.update(threads).set({ summary: "A summary written before" }).where(eq(threads.id, thread.id));
    fake.mailbox.modify(msgs("Code")[0]!, [label("Usual Mail/One-Time Codes").id], ["TRASH"]);
    await sync(inbox);
    const filed = (await w.ok("GET", `/v1/threads/${thread.id}`)).thread;
    assert.deepEqual([filed.category, filed.categorizedBy, filed.summary], ["otp", "mailbox", undefined]);
  });
});
