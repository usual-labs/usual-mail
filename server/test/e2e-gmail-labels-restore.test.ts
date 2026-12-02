// Gmail, label only: spam, restores and the person's labels around the trash (the review of 74a5447, its probes taken
// in). "Not spam" never makes the server trash a message, restoring one message never untrashes others the person
// deleted in Gmail, a label the person brings a message out of the trash with is theirs, and a message restored to the
// inbox stays there. Against mail's fake of Gmail's REST API, every write recorded.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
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
let n = 0;
const mid = (s: string) => `${s.replace(/\W+/g, "-")}-${++n}@probe.example`;
const msgs = (subject: string) => [...fake.mailbox.messages.values()].filter((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))
  .sort((a, b) => a.internalDate - b.internalDate);
const names = (subject: string) => msgs(subject).map((m) => [...m.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).filter((name) => !name.startsWith("CATEGORY_") && name !== "UNREAD").sort().join("+"));
const label = (name: string) => [...fake.mailbox.labels.values()].find((l) => l.name === name) ?? fake.mailbox.createLabel(name, {})!;
const trashWrites = () => writes.filter((x) => x.path.endsWith("/trash") || x.path.endsWith("/untrash"));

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
async function state(id: string) { const t = (await w.ok("GET", `/v1/threads/${id}`)).thread; return { trashed: t.trashed ?? false, done: t.done }; }

describe("Gmail, label only: restores and spam around the trash (the review of 74a5447)", () => {
  test("P1 conversation reported spam in Gmail, a reply lands in the inbox, the person marks the old message Not spam: never trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Junked", messageId: mid("junk") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Junked");
    // Report spam on the conversation in Gmail.
    for (const m of msgs("Junked")) fake.mailbox.modify(m, ["SPAM"], ["INBOX"]);
    await sync(inbox);
    await reply("Junked", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    writes.length = 0;
    // Not spam on the old message (Gmail moves it to the inbox).
    fake.mailbox.modify(msgs("Junked")[0]!, ["INBOX"], ["SPAM"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), [], "the server trashed a message the person just marked Not spam");
  });

  test("P1b one message spam, thread trashed in Usual Mail, a reply revives it, Not spam: never trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Half", messageId: mid("half") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("Half", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    const thread = await w.thread("Half");
    fake.mailbox.modify(msgs("Half")[1]!, ["SPAM"], ["INBOX"]);
    await sync(inbox);
    await act(thread.id, { kind: "trash" });
    await reply("Half", ["INBOX", "UNREAD"]);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Half")[1]!, ["INBOX"], ["SPAM"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), [], "the server trashed a message the person just marked Not spam");
  });

  test("P2 X1 then the reply trashed in Gmail, then only the reply restored: the old message the person trashed stays in the trash", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Offer", messageId: mid("offer") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Offer");
    fake.mailbox.trash(msgs("Offer")[0]!);
    await sync(inbox);
    await reply("Offer", ["INBOX", "UNREAD"]);
    await sync(inbox);
    fake.mailbox.trash(msgs("Offer")[1]!);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Offer")[1]!, ["INBOX"], ["TRASH"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), [], "the server untrashed the first message the person deleted in Gmail");
  });

  test("P3 after C, Move to 'Usual Mail/Receipts' of the old message from the trash: the person's label stays", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Filed", messageId: mid("filed") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Filed");
    await act(thread.id, { kind: "categorize", category: "newsletter" });
    await act(thread.id, { kind: "trash" });
    await reply("Filed", ["INBOX", "UNREAD"]);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Filed")[0]!, [label("Usual Mail/Receipts").id], ["TRASH"]);
    await sync(inbox);
    assert.ok(names("Filed")[0]!.includes("Usual Mail/Receipts"), `label taken away: ${names("Filed")[0]}`);
  });

  test("P4 race: a left-in-trash message restored in Gmail, then an action in the app before the next sync: the restore wins", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Race", messageId: mid("race") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Race");
    await act(thread.id, { kind: "trash" });
    await reply("Race", ["INBOX", "UNREAD"]);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Race")[0]!, ["INBOX"], ["TRASH"]);
    await act(thread.id, { kind: "categorize", category: "newsletter" });
    await act(thread.id, { kind: "stack", stack: "reply_later" });
    await sync(inbox);
    await act(thread.id, { kind: "unstack" });
    assert.deepEqual(trashWrites(), []);
    assert.ok(!names("Race")[0]!.includes("TRASH"));
  });

  test("P5 two replies in one batch into a trashed thread (filtered, then inbox): neither trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Pair", messageId: mid("pair") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Pair");
    await act(thread.id, { kind: "trash" });
    writes.length = 0;
    await reply("Pair", [label("Bank").id, "UNREAD"]);
    await reply("Pair", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.deepEqual(names("Pair").map((l) => l.includes("TRASH")), [true, false, false]);
  });

  test("P6 two replies in one batch, same date, into a trashed thread: neither trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Same", messageId: mid("same") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Same");
    await act(thread.id, { kind: "trash" });
    writes.length = 0;
    w.clock.advance(60_000);
    const at = new Date(w.clock.now());
    const first = msgs("Same")[0]!.messageId!;
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Same", messageId: mid("s1"), inReplyTo: first, date: at }), ["INBOX", "UNREAD"], w.clock.now());
    await fake.deliver(rawMail({ from: LEE, to: ADDRESS, subject: "Same", messageId: mid("s2"), inReplyTo: first, date: at }), ["INBOX", "UNREAD"], w.clock.now());
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
  });

  test("P7 X2 marked, then the person trashes the thread in the app and undoes it: the Gmail-deleted message stays in the trash", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Undo", messageId: mid("undo") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("Undo", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    const thread = await w.thread("Undo");
    fake.mailbox.trash(msgs("Undo")[0]!);
    await sync(inbox);
    writes.length = 0;
    const t = await act(thread.id, { kind: "trash" });
    await w.ok("POST", `/v1/actions/${t.records[0].id}/undo`);
    await w.idle();
    const d = await act(thread.id, { kind: "done" });
    await w.ok("POST", `/v1/actions/${d.records[0].id}/undo`);
    await w.idle();
    assert.ok(names("Undo")[0]!.includes("TRASH"), `${names("Undo")}`);
  });

  test("P8 crash after the person's trash, before write-back; a reply lands; restart: old mail trashed once, reply untouched", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Crash", messageId: mid("crash") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Crash");
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: true } });
    await act(thread.id, { kind: "trash" });
    await reply("Crash", ["INBOX", "UNREAD"]);
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: false } });
    await sync(inbox);
    await sync(inbox);
    assert.deepEqual(names("Crash").map((l) => l.includes("TRASH")), [true, false]);
    assert.equal(trashWrites().filter((x) => x.path.endsWith("/untrash")).length, 0);
  });

  test("P9 spam one message of an open thread, then Not spam: nothing trashed, nothing archived", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Spam1", messageId: mid("sp1") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("Spam1", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Spam1")[0]!, ["SPAM"], ["INBOX"]);
    await sync(inbox);
    fake.mailbox.modify(msgs("Spam1")[0]!, ["INBOX"], ["SPAM"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
    assert.ok(writes.every((x) => !x.body?.removeLabelIds?.includes("INBOX")));
  });

  test("P11 kept-out thread (C9), the old message restored from the trash to the inbox: not taken out again", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Kept", messageId: mid("kept") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    const thread = await w.thread("Kept");
    await act(thread.id, { kind: "trash" });
    await reply("Kept", [label("Bank").id, "UNREAD"]);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Kept")[0]!, ["INBOX"], ["TRASH"]);
    await sync(inbox);
    assert.ok(writes.every((x) => !x.body?.removeLabelIds?.includes("INBOX")), "INBOX taken off what the person put in the inbox");
  });

  test("P12 after C, the old message moved from spam to a label (not the inbox): the reply stays in the inbox", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "SpamLabel", messageId: mid("sl") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("SpamLabel", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    const thread = await w.thread("SpamLabel");
    fake.mailbox.modify(msgs("SpamLabel")[0]!, ["SPAM"], ["INBOX"]);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("SpamLabel")[0]!, [label("Bank").id], ["SPAM"]);
    await sync(inbox);
    assert.ok(writes.every((x) => !x.body?.removeLabelIds?.includes("INBOX")), "INBOX taken off");
    assert.equal((await state(thread.id)).done, false);
  });

  test("P10 X2-marked message moved to spam then Not spam (to the inbox): never trashed", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Hop", messageId: mid("hop") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("Hop", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    fake.mailbox.trash(msgs("Hop")[0]!);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Hop")[0]!, ["SPAM"], ["TRASH"]);
    await sync(inbox);
    fake.mailbox.modify(msgs("Hop")[0]!, ["INBOX"], ["SPAM"]);
    await sync(inbox);
    assert.deepEqual(trashWrites(), []);
  });

  test("P13 a message brought out of the trash under Screening's or a stack's label files its thread there", async () => {
    const inbox = await connect();
    for (const [subject, name] of [["ToScreen", "Usual Mail/Screening"], ["ToStack", "Usual Mail/Reply Later"]] as const) {
      await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject, messageId: mid(subject) }), ["INBOX", "UNREAD"]);
      await sync(inbox);
      const thread = await w.thread(subject);
      await act(thread.id, { kind: "trash" });
      await reply(subject, ["INBOX", "UNREAD"]);
      await sync(inbox);
      fake.mailbox.modify(msgs(subject)[0]!, [label(name).id], ["TRASH"]);
      await sync(inbox);
      const now = (await w.ok("GET", `/v1/threads/${thread.id}`)).thread;
      if (subject === "ToScreen") assert.equal(now.screened, true, "screened");
      else assert.equal(now.stack, "reply_later", "on the stack");
      assert.ok(names(subject)[0]!.includes(name), `the person's label stays: ${names(subject)[0]}`);
    }
  });

  test("P14 a done thread's message brought out of the trash under a stack's label: on the stack, not done, left out of the inbox", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Archived pair", messageId: mid("ap") }), ["INBOX", "UNREAD"]);
    await sync(inbox);
    await reply("Archived pair", ["INBOX", "UNREAD"], LEE);
    await sync(inbox);
    const thread = await w.thread("Archived pair");
    await act(thread.id, { kind: "done" });
    fake.mailbox.trash(msgs("Archived pair")[0]!);
    await sync(inbox);
    writes.length = 0;
    fake.mailbox.modify(msgs("Archived pair")[0]!, [label("Usual Mail/Set Aside").id], ["TRASH"]);
    await sync(inbox);
    const now = (await w.ok("GET", `/v1/threads/${thread.id}`)).thread;
    assert.deepEqual([now.stack, now.done], ["set_aside", false]);
    assert.ok(writes.every((x) => !x.body?.addLabelIds?.includes("INBOX")), "kept out: nothing put in the inbox");
  });
});
