// Gmail, label only, and the trash (the review of d6ba865, its probes taken in): mail the person trashes in Gmail stays
// in Gmail's trash, a reply that brings a trashed thread back leaves its older mail there (`left_in_trash`), mail that
// leaves the trash moves its thread only when it lands in the inbox, filtered mail into a trashed thread is kept out
// rather than trashed, and a trash held while the inbox was paused still reaches Gmail. Against mail's fake of Gmail's
// REST API, every write recorded.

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

const trashWrites = () => writes.filter((x) => x.path.endsWith("/trash") || x.path.endsWith("/untrash"));
const reply = async (subject: string, labels: string[], from = DANA, date = new Date(w.clock.now())) => {
  w.clock.advance(60_000);
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: mid(subject), inReplyTo: msgs(subject)[0]!.messageId!, date }), labels, w.clock.now());
};
async function revived(inbox: Json, subject: string) {
  await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject, messageId: mid(subject) }), ["INBOX", "UNREAD"]);
  await w.sync(inbox.id);
  const thread = await w.thread(subject);
  await act(thread.id, { kind: "trash" });
  await reply(subject, ["INBOX", "UNREAD"]);
  await w.sync(inbox.id);
  await w.idle();
  assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.trashed, false);
  writes.length = 0;
  return thread;
}

describe("Gmail, label only: the trash (the review of d6ba865)", () => {
  test("X2 one message the person deletes in Gmail stays in Gmail's trash", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Party", messageId: mid("party") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    await reply("Party", ["INBOX", "UNREAD"], "Lee <lee@corp.example>");
    await w.sync(inbox.id);
    await w.idle();
    writes.length = 0;
    fake.mailbox.trash(msgs("Party")[0]!);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(trashWrites(), [], "the server untrashed it");
    assert.ok(names("Party")[0]!.includes("TRASH"), `${names("Party")[0]}`);
  });

  test("X1 the person trashes a conversation in Gmail and a reply lands before the next sync: the old mail stays in the trash (as C)", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Offer", messageId: mid("offer") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    await w.idle();
    writes.length = 0;
    // No clock advance between the two (an advance fires the world's poll, which would sync the trash on its own).
    w.clock.advance(60_000);
    await w.idle();
    for (const m of msgs("Offer")) fake.mailbox.trash(m);
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Offer", messageId: mid("offer-2"), inReplyTo: msgs("Offer")[0]!.messageId!, date: new Date(w.clock.now()) }), ["INBOX", "UNREAD"], w.clock.now());
    await w.sync(inbox.id);
    await w.idle();
    const t = await w.thread("Offer");
    assert.ok(t, "the thread is found");
    assert.deepEqual(trashWrites(), [], "the server untrashed what the person trashed");
    assert.ok(names("Offer")[0]!.includes("TRASH"), `${names("Offer")[0]}`);
  });

  test("C3 after C, the person restores an old message (API untrash: no label back): the reply stays in the inbox", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Restore");
    fake.mailbox.untrash(msgs("Restore")[0]!);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(writes.filter((x) => x.body?.removeLabelIds?.includes("INBOX")), [], "INBOX taken off");
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.done, false, "made done");
    assert.equal(inInbox("Restore")[1], true, "the reply left the inbox");
  });

  test("C4 after C, the person moves an old message from the trash to their own label: the reply stays in the inbox", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Moved");
    fake.mailbox.modify(msgs("Moved")[0]!, [label("Bank").id], ["TRASH"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(writes.filter((x) => x.body?.removeLabelIds?.includes("INBOX")), [], "INBOX taken off");
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.done, false, "made done");
  });

  test("C5 after C, Move to Inbox of the old message in Gmail: nothing written, mark cleared", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Inboxed");
    fake.mailbox.modify(msgs("Inboxed")[0]!, ["INBOX"], ["TRASH"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(writes, []);
    const again = await act(thread.id, { kind: "trash" });
    await w.ok("POST", `/v1/actions/${again.records[0].id}/undo`);
    await w.idle();
    assert.deepEqual(inInbox("Inboxed"), [true, true], "both back after trash + undo");
  });

  test("C6 after C, a history gap (relist): no trash or untrash written, the old mail still marked", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Gap");
    fake.expireHistory();
    w.clock.advance(60_000);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(inboxWrites(), []);
    const again = await act(thread.id, { kind: "trash" });
    await w.ok("POST", `/v1/actions/${again.records[0].id}/undo`);
    await w.idle();
    assert.deepEqual(names("Gap").map((l) => l.includes("TRASH")), [true, false], "old stays in the trash");
  });

  test("C11 after C, Gmail purges the old message from its trash: the server drops it, writes nothing", async () => {
    const inbox = await connect();
    const thread = await revived(inbox, "Purged");
    fake.mailbox.delete(msgs("Purged")[0]!.id);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(writes, []);
    const now = await w.ok("GET", `/v1/threads/${thread.id}`);
    assert.deepEqual([now.messages.length, now.thread.trashed, now.thread.done], [1, false, false]);
  });

  test("C7 spam joining a trashed thread: nothing written, still trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Spammed", messageId: mid("sp") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Spammed");
    await act(thread.id, { kind: "trash" });
    writes.length = 0;
    await reply("Spammed", ["SPAM", "UNREAD"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(writes, []);
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.trashed, true);
  });

  test("C8 a blocked sender's reply landing in the inbox of a trashed thread is trashed with it (both the person's choices)", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: "King <king@spam.example>", to: ADDRESS, subject: "Blocked", messageId: mid("bl") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Blocked");
    await act(thread.id, { kind: "block_sender" });
    await act(thread.id, { kind: "trash" });
    writes.length = 0;
    await reply("Blocked", ["INBOX", "UNREAD"], "King <king@spam.example>");
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.trashed, true, "still trashed");
    assert.equal(trashWrites().length, 1, "the reply goes to the trash with its thread");
    assert.ok(names("Blocked").every((labels) => labels.includes("TRASH")));
  });

  test("C9 a filtered reply (no INBOX) into a trashed thread brings it back kept out; nothing is trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Binned", messageId: mid("bn") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Binned");
    await act(thread.id, { kind: "trash" });
    writes.length = 0;
    await reply("Binned", [label("Bank").id, "UNREAD"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(trashWrites(), [], "the server trashed new mail the person's filter filed");
    assert.deepEqual(inboxWrites(), []);
    const back = (await w.ok("GET", `/v1/threads/${thread.id}`)).thread;
    assert.deepEqual([back.trashed, back.done], [false, false]);
    const [old, filed] = names("Binned");
    assert.ok(old!.includes("TRASH") && !filed!.includes("TRASH") && filed!.includes("Bank") && !filed!.includes("INBOX"), `${old} | ${filed}`);
  });

  test("C10 paused inbox: trash held, a reply lands, resume: the old mail reaches Gmail's trash", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Held", messageId: mid("held") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Held");
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: true } });
    await act(thread.id, { kind: "trash" });
    await reply("Held", ["INBOX", "UNREAD"]);
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: false } });
    await w.idle();
    await w.sync(inbox.id);
    await w.idle();
    assert.ok(names("Held")[0]!.includes("TRASH"), `the person's trash never reached Gmail: ${names("Held")[0]}`);
  });

  test("C10b paused inbox, then a history gap: the relisted old mail, not in the trash yet, still reaches it", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Held 2", messageId: mid("held2") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Held 2");
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: true } });
    await act(thread.id, { kind: "trash" });
    await reply("Held 2", ["INBOX", "UNREAD"]);
    fake.expireHistory();
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: false } });
    await w.idle();
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(names("Held 2").map((labels) => labels.includes("TRASH")), [true, false], `${names("Held 2")}`);
  });

  test("C12 an old message restored from the trash to a label leaves a kept-out thread out; to the inbox it brings a done thread back", async () => {
    const inbox = await connect();
    // Kept out: a filtered reply brought a trashed thread back (C9); the person then restores the old message to a label.
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Statement", messageId: mid("st") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const kept = await w.thread("Statement");
    await act(kept.id, { kind: "trash" });
    await reply("Statement", [label("Bank").id, "UNREAD"]);
    await w.sync(inbox.id);
    await w.idle();
    writes.length = 0;
    fake.mailbox.modify(msgs("Statement")[0]!, [label("Bank").id], ["TRASH"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(inboxWrites(), [], "still out of the inbox");
    // Done: two messages archived; the person deletes the first in Gmail, then moves it from the trash to the inbox.
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Two", messageId: mid("two") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    await reply("Two", ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const two = await w.thread("Two");
    await act(two.id, { kind: "done" });
    fake.mailbox.trash(msgs("Two")[0]!);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.ok("GET", `/v1/threads/${two.id}`)).thread.done, true);
    fake.mailbox.modify(msgs("Two")[0]!, ["INBOX"], ["TRASH"]);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.ok("GET", `/v1/threads/${two.id}`)).thread.done, false, "landed in the inbox: back");
  });

  test("A1 the person's own mail to themselves (INBOX and SENT) into a done thread: nothing written (it stays done here)", async () => {
    // A known issue: Gmail shows it in the inbox, the app keeps the thread done (known-issues.md).
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Self", messageId: mid("self") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Self");
    await act(thread.id, { kind: "done" });
    writes.length = 0;
    await reply("Self", ["INBOX", "SENT"], `Me <${ADDRESS}>`);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(inboxWrites(), []);
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.done, true);
  });

  test("A2 late reply in the inbox into a done thread, seen through a history gap: only INBOX added to older mail", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Gapped", messageId: mid("gp") }), ["INBOX", "UNREAD"]);
    await w.sync(inbox.id);
    const thread = await w.thread("Gapped");
    await act(thread.id, { kind: "categorize", category: "newsletter" });
    await act(thread.id, { kind: "done" });
    writes.length = 0;
    const early = new Date(w.clock.now() - HOUR);
    await reply("Gapped", ["INBOX", "UNREAD"], DANA, early);
    fake.expireHistory();
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).thread.done, false);
    assert.ok(writes.every((x) => x.path.endsWith("/modify") && !x.body.removeLabelIds?.includes("INBOX")), "only adds");
  });
});
