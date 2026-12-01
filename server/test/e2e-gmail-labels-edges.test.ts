// Gmail, label only, at its edges (the review of 63d93b7, its tests F1 to F7 taken in): the server never changes a
// message's INBOX label unless the person acts in Usual Mail. Filtered mail joining a done thread, a label written just
// after the person archived in Gmail, labels added in Gmail to an archived thread (Gmail's "Move to" seen in two
// syncs), untrash in Gmail, and a Snoozed label Gmail refuses. Against mail's fake of Gmail's REST API, every write
// recorded.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import { rawMail } from "./e2e/imap-server.ts";
import { HOUR, startWorld, type Json, type World } from "./e2e/world.ts";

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
let n = 0;
const mid = (s: string) => `${s.replace(/\W+/g, "-")}-${++n}@edges.example`;
const msgs = (subject: string) => [...fake.mailbox.messages.values()].filter((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`));
const inInbox = (subject: string) => msgs(subject).map((m) => m.labelIds.has("INBOX"));
const names = (subject: string) => msgs(subject).map((m) => [...m.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).filter((name) => !name.startsWith("CATEGORY_")).sort());
const label = (name: string) => [...fake.mailbox.labels.values()].find((l) => l.name === name) ?? fake.mailbox.createLabel(name, {})!;
const inboxWrites = () => writes.filter((x) => x.body?.addLabelIds?.includes("INBOX") || x.body?.removeLabelIds?.includes("INBOX"));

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

describe("Gmail, label only: the server never moves mail into the inbox on its own", () => {
  test("F1 new mail a person's skip-inbox filter keeps out, joining a done thread, stays out of the inbox", async () => {
    const inbox = await connect();
    const own = label("Bank");
    const first = mid("statement");
    await fake.deliver(rawMail({ from: "Bank <alerts@bank.example>", to: ADDRESS, subject: "Statement", messageId: first }), [own.id, "UNREAD"]);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Statement")).done, true, "filtered out without a Usual Mail label: done");
    const news = mid("weekly");
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Weekly", messageId: news }));
    await w.sync(inbox.id);
    const weekly = await w.thread("Weekly");
    await act(weekly.id, { kind: "categorize", category: "newsletter" });
    await act(weekly.id, { kind: "done" });
    assert.deepEqual(inInbox("Weekly"), [false]);
    const later = w.clock.now() + 120_000;
    await fake.deliver(rawMail({ from: "Bank <alerts@bank.example>", to: ADDRESS, subject: "Statement", messageId: mid("statement-2"), inReplyTo: first, date: new Date(later) }), [own.id, "UNREAD"], later);
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Weekly", messageId: mid("weekly-2"), inReplyTo: news, date: new Date(later) }), [label("Usual Mail/Newsletters").id, "UNREAD"], later);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual({ statement: inInbox("Statement"), weekly: inInbox("Weekly") }, { statement: [false, false], weekly: [false, false] },
      `the server added INBOX: ${JSON.stringify(inboxWrites())}`);
    const [statement, back] = [await w.thread("Statement"), await w.thread("Weekly")];
    assert.deepEqual([statement.done, back.done, back.category], [false, false, "newsletter"], "brought back by the new mail, kept out");
  });

  test("F2 a stack's label added in Gmail to an archived thread puts it on the stack, and leaves it out of the inbox", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Trip plan", messageId: mid("trip") }));
    await w.sync(inbox.id);
    const [m] = msgs("Trip plan");
    fake.mailbox.modify(m!, [], ["INBOX"]);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Trip plan")).done, true);
    fake.mailbox.modify(m!, [label("Usual Mail/Reply Later").id], []);
    await w.sync(inbox.id);
    await w.idle();
    const thread = await w.thread("Trip plan");
    assert.deepEqual([thread.stack, thread.done], ["reply_later", false]);
    assert.deepEqual(inInbox("Trip plan"), [false], "the person only added a label");
  });

  test("F3 a label written just after the person archived in Gmail doesn't undo the archive", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Lunch?", messageId: mid("lunch") }));
    await w.sync(inbox.id);
    const thread = await w.thread("Lunch?");
    const [m] = msgs("Lunch?");
    // The person archives it in Gmail; before the server's next sync, a label is written (the AI's categorizing writes
    // the same op).
    fake.mailbox.modify(m!, [], ["INBOX"]);
    await act(thread.id, { kind: "categorize", category: "newsletter" });
    assert.deepEqual(inInbox("Lunch?"), [false], `the label write re-added INBOX: ${JSON.stringify(writes.at(-1))}`);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(inInbox("Lunch?"), [false]);
    assert.equal((await w.thread("Lunch?")).done, true, "the archive in Gmail reads as done");
  });

  test("F4 the Snoozed label added in Gmail to a kept-out thread is taken away once, no loop", async () => {
    const news = label("Usual Mail/Newsletters");
    await fake.deliver(rawMail({ from: "Paper <news@paper.example>", to: ADDRESS, subject: "Edition", messageId: mid("ed") }), [news.id]);
    const inbox = await connect();
    const [m] = msgs("Edition");
    const snoozed = label("Usual Mail/Snoozed");
    writes.length = 0;
    fake.mailbox.modify(m!, [snoozed.id], []);
    for (let i = 0; i < 4; i++) await w.sync(inbox.id);
    await w.idle();
    const modifies = writes.filter((x) => x.path.endsWith("/modify"));
    assert.equal(modifies.length, 1, JSON.stringify(modifies));
    assert.deepEqual([...m!.labelIds].sort(), [news.id].sort());
  });

  test("F5 the first sync changes no INBOX of filed mail or mail under the person's own label", async () => {
    const first = mid("hist");
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Old talk", messageId: first }), []);
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Old talk", messageId: mid("hist-2"), inReplyTo: first }), ["INBOX"]);
    const news = label("Usual Mail/Newsletters");
    await fake.deliver(rawMail({ from: "Paper <news@paper.example>", to: ADDRESS, subject: "Filed", messageId: mid("f") }), [news.id]);
    await fake.deliver(rawMail({ from: "Air <trips@air.example>", to: ADDRESS, subject: "Trip", messageId: mid("t") }), [label("Travel").id]);
    await connect();
    // A thread Gmail shows in its inbox (its reply is there) gets INBOX on its older message too, as before label only:
    // in Gmail's conversation view nothing moves.
    assert.deepEqual({ old: inInbox("Old talk").includes(true), filed: inInbox("Filed"), trip: inInbox("Trip") }, { old: true, filed: [false], trip: [false] });
  });

  test("F6 Move to a person's own label in Gmail is done; nothing is written", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Receipt PDF", messageId: mid("r") }));
    await w.sync(inbox.id);
    writes.length = 0;
    const [m] = msgs("Receipt PDF");
    fake.mailbox.modify(m!, [label("Taxes").id], ["INBOX"]);
    await w.sync(inbox.id);
    await w.idle();
    const thread = await w.thread("Receipt PDF");
    assert.deepEqual([thread.done, writes.length, inInbox("Receipt PDF")], [true, 0, [false]]);
  });

  test("F7 a Usual Mail category's label taken off a kept-out thread in Gmail: a conversation in Home, not done, still out", async () => {
    const news = label("Usual Mail/Newsletters");
    await fake.deliver(rawMail({ from: "Paper <news@paper.example>", to: ADDRESS, subject: "Edition 2", messageId: mid("e2") }), [news.id]);
    const inbox = await connect();
    const [m] = msgs("Edition 2");
    fake.mailbox.modify(m!, [], [news.id]);
    await w.sync(inbox.id);
    await w.idle();
    const thread = await w.thread("Edition 2");
    const home = (await w.ok("GET", "/v1/home")).items.some((item: Json) => item.id === thread.id);
    assert.deepEqual([thread.category, thread.done, home, inInbox("Edition 2")], ["conversation", false, true, [false]]);
  });

  test("Move to a Usual Mail label seen in two syncs, the archive first, files it there, kept out", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Statement 7", messageId: mid("s7") }));
    await w.sync(inbox.id);
    const [m] = msgs("Statement 7");
    fake.mailbox.modify(m!, [], ["INBOX"]);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Statement 7")).done, true);
    writes.length = 0;
    fake.mailbox.modify(m!, [label("Usual Mail/Invoices").id], []);
    await w.sync(inbox.id);
    await w.idle();
    const thread = await w.thread("Statement 7");
    assert.deepEqual([thread.category, thread.done], ["invoice", false], "filed under Invoices, in its list");
    assert.deepEqual([inInbox("Statement 7"), inboxWrites().length], [[false], 0], "left out of the inbox");
  });

  test("untrash in Gmail: back where Gmail puts it, its labels its category, nothing moved by the server", async () => {
    const inbox = await connect();
    const keeps = await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Kept digest", messageId: mid("kd") }));
    const loses = await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Lost digest", messageId: mid("ld") }));
    await w.sync(inbox.id);
    const ids = { kept: (await w.thread("Kept digest")).id, lost: (await w.thread("Lost digest")).id };
    const byId = async (id: string) => (await w.ok("GET", `/v1/threads/${id}`)).thread;
    for (const id of [ids.kept, ids.lost]) await act(id, { kind: "categorize", category: "newsletter" });
    // Gmail's untrash may restore INBOX or not (unverified): the fake keeps it for one, drops it for the other.
    fake.mailbox.trashRemovesInbox = false;
    fake.mailbox.trash(keeps);
    fake.mailbox.trashRemovesInbox = true;
    fake.mailbox.trash(loses);
    await w.sync(inbox.id);
    assert.deepEqual([(await byId(ids.kept)).trashed, (await byId(ids.lost)).trashed], [true, true]);
    writes.length = 0;
    fake.mailbox.untrash(keeps);
    fake.mailbox.untrash(loses);
    await w.sync(inbox.id);
    await w.idle();
    const [kept, lost] = [await byId(ids.kept), await byId(ids.lost)];
    assert.deepEqual([kept.trashed, kept.done, kept.category], [false, false, "newsletter"], "back in the inbox: not done");
    assert.deepEqual([lost.trashed, lost.done, lost.category], [false, true, "newsletter"], "back out of the inbox: done");
    assert.deepEqual([names("Kept digest"), names("Lost digest"), inboxWrites().length], [[["INBOX", "UNREAD", "Usual Mail/Newsletters"]], [["UNREAD", "Usual Mail/Newsletters"]], 0]);
  });

  test("a Snoozed label Gmail refuses: the snooze still holds here, and syncs go on", async () => {
    fake.refusedLabelNames.add("usual mail/snoozed");
    const inbox = await connect();
    const mail = (await w.ok("GET", "/v1/home")).items[0];
    await act(mail.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    assert.ok((await w.ok("GET", `/v1/threads/${mail.id}`)).thread.comeBackAt, "the snooze isn't refused");
    // Something else changes on the message in Gmail, so its labels are read again: no Snoozed label among them.
    fake.mailbox.modify(msgs("Earlier")[0]!, [label("Travel").id], []);
    for (let i = 0; i < 2; i++) await w.sync(inbox.id);
    await w.idle();
    const thread = (await w.ok("GET", `/v1/threads/${mail.id}`)).thread;
    assert.ok(thread.comeBackAt, "still snoozed: the label's absence isn't read as taken away");
    assert.deepEqual(names("Earlier"), [["INBOX", "Travel"]]);
    w.clock.advance(2 * HOUR);
    await w.idle();
    assert.equal((await w.ok("GET", "/v1/home")).items.some((item: Json) => item.id === mail.id), true, "back when its time came");
  });
});
