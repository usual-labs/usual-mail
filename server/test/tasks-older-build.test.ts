// Going back to 0.2.0 and coming back (the review of 24be613): the real server and Gmail provider against mail's fake
// of Gmail, stopped and started again on the same store, with what 0.2.0 does in between written as 0.2.0 writes it
// (it knows no tasks: it archives and re-files without touching a task or the Tasks label, and stores placements
// without `task`). A thread checked off there stays done and loses its label, with no choice and no correction; on a
// thread with no task here, a label the person adds to mail 0.2.0 stored is still their task; a
// thread re-filed there loses a task its category no longer allows; a removed thread keeps no task; a merge back
// holds the inbox's sync; and after a rename back no inbox renames forward by itself.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import type { Caller, FiledCategory, ProviderFactory, ProviderPlacement } from "@usualmail/core";
import { eq, sql } from "drizzle-orm";
import { inboxes, messages, threads } from "../src/db/index.ts";
import { MailServer, ProviderRegistry } from "../src/index.ts";
import { followProvider, placementMoved } from "../src/sync/placement.ts";
import type { ThreadState } from "../src/service/state.ts";
import { subjectOf } from "./e2e/ai.ts";
import { rawMail } from "./e2e/imap-server.ts";
import { startWorld, type Json, type World } from "./e2e/world.ts";

const ADDRESS = "me@gmail.example";
const SHOP = "Parcelway <notices@parcelway.example>";
let fake: FakeGmail;
let w: World;
let beforeBatchModify: (() => Promise<void>) | null = null;
const gmail: ProviderFactory = (credentials, options) => createGmailProvider(credentials, {
  ...options,
  quotaPerSecond: 1_000_000,
  fetch: async (input, init) => {
    const url = String(typeof input === "string" ? input : (input as Request).url ?? input);
    if (beforeBatchModify && init?.method === "POST" && url.includes("/messages/batchModify")) {
      const hook = beforeBatchModify;
      beforeBatchModify = null;
      await hook();
    }
    return fake.fetch(input, init);
  },
});
let again: MailServer | null = null;
beforeEach(async () => {
  fake = new FakeGmail({ address: ADDRESS });
  beforeBatchModify = null;
  again = null;
  w = await startWorld({ gmail });
});
afterEach(async () => {
  await again?.stop();
  await w.close();
  assert.deepEqual(w.errors, [], "nothing went wrong in the background");
});

let next = 0;
const id = (name: string) => `${name}-${++next}@older.example`;
const message = (subject: string) => [...fake.mailbox.messages.values()].find((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))!;
const labelId = (name: string) => [...fake.mailbox.labels.values()].find((label) => label.name === name)?.id;
function labels(subject: string): string[] {
  return [...message(subject).labelIds].map((labelId) => fake.mailbox.labels.get(labelId)?.name ?? labelId).filter((name) => !name.startsWith("CATEGORY_")).sort();
}
const sorted = (list: string[]) => [...list].sort();
const row = async (threadId: string) => (await w.host.db.select().from(threads).where(eq(threads.id, threadId)).get())!;
const corrections = async () => (await w.host.db.all<{ kind: string; by: string }>(sql`SELECT kind, by FROM ai_corrections`)).map((x) => [x.kind, x.by]);

function program(): void {
  w.models.choose = (request) => (request.data.includes("parcelway") ? "notification" : "conversation");
  w.models.extract = (request) => {
    const subject = subjectOf(request.data);
    const task = subject.startsWith("Pick up") ? { task: "todo", action: "Pick up parcel", dueDate: null } : { task: null, action: null, dueDate: null };
    return { summary: subject, status: null, about: null, date: null, time: null, endTime: null, reference: null, dueTime: null, dueEndTime: null, ...task };
  };
}

async function connect(old: string[] = []): Promise<Json> {
  await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Welcome", messageId: id("welcome") }), ["INBOX", ...old]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
  await w.idle();
  program();
  await w.ok("PATCH", "/v1/ai", { body: { credentials: { kind: "gateway", gateway: "vercel", apiKey: "vck_made-up-e2e-key-4a1b" } } });
  await w.idle();
  return inbox;
}

async function deliver(inbox: Json, subject: string): Promise<Json> {
  await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject, messageId: id(subject.replace(/\W+/g, "-")), headers: { "Auto-Submitted": "auto-generated" } }));
  await w.sync(inbox.id);
  return w.thread(subject);
}

/** A placement as 0.2.0 stores it: no `task`. */
function olderPlacement(inInbox: boolean, category: FiledCategory | null): ProviderPlacement {
  return { inInbox, category, screened: false, stack: null, trashed: false, spam: false };
}

/**
 * 0.2.0's turn: this server stopped, `change` done to the store and Gmail as 0.2.0 would, and 0.2.0's last sync read
 * its own changes (the inbox's cursor moved to Gmail's newest history), unless `unread`. Then this version starts again
 * on the same store and works until idle.
 */
async function olderTurn(inboxId: string, change: () => Promise<void>, options: { unread?: boolean } = {}): Promise<{ server: MailServer; person: Caller }> {
  await w.server.stop();
  await change();
  if (!options.unread) {
    const stored = (await w.host.db.select({ cursor: inboxes.syncCursor }).from(inboxes).where(eq(inboxes.id, inboxId)).get())!.cursor!;
    const cursor = JSON.parse(Buffer.from(stored.slice("gmail1.".length), "base64url").toString("utf8"));
    cursor.h = String(fake.mailbox.historyId);
    await w.host.db.update(inboxes).set({ syncCursor: `gmail1.${Buffer.from(JSON.stringify(cursor)).toString("base64url")}` }).where(eq(inboxes.id, inboxId));
  }
  const registry = new ProviderRegistry();
  registry.register("gmail", gmail);
  again = await MailServer.create(w.host, { providers: registry, models: w.models });
  await again.start();
  await again.whenIdle();
  return { server: again, person: (await again.authenticate(w.personToken))! };
}

describe("checked off on 0.2.0, its Tasks label left on", () => {
  test("back here: still done, no choice, no correction, and the label goes at the first sync's repair", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up your parcel");
    assert.equal(thread.task?.kind, "todo");
    assert.ok(labels("Pick up your parcel").includes("Usual Mail/Tasks"));
    const { server, person } = await olderTurn(inbox.id, async () => {
      await w.host.db.update(threads).set({ done: true }).where(eq(threads.id, thread.id));
      await w.host.db.update(messages).set({ placement: olderPlacement(false, "notification") }).where(eq(messages.threadId, thread.id));
      fake.mailbox.modify(message("Pick up your parcel"), [], ["INBOX"]);
    });
    const after = await row(thread.id);
    assert.equal(after.done, true, "not reopened");
    assert.equal(after.taskChoice, null, "no choice by the mailbox");
    assert.deepEqual(await corrections(), [], "nothing logged");
    assert.deepEqual(labels("Pick up your parcel"), sorted(["UNREAD", "Usual Mail/Updates"]), "the label off, still archived");
    assert.equal((await server.thread(person, thread.id)).thread.done, true);
  });

  test("its next change in Gmail (read there) after the return: still done, and the label goes", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up at the locker");
    const { server, person } = await olderTurn(inbox.id, async () => {
      await w.host.db.update(threads).set({ done: true }).where(eq(threads.id, thread.id));
      await w.host.db.update(messages).set({ placement: olderPlacement(false, "notification") }).where(eq(messages.threadId, thread.id));
      fake.mailbox.modify(message("Pick up at the locker"), [], ["INBOX"]);
    });
    // Read in Gmail after the return: the first change of it this version reads.
    fake.mailbox.modify(message("Pick up at the locker"), [], ["UNREAD"]);
    await server.syncInbox(person, inbox.id);
    await server.whenIdle();
    const after = await row(thread.id);
    assert.deepEqual([after.done, after.taskChoice], [true, null]);
    assert.deepEqual(await corrections(), []);
    assert.ok(!labels("Pick up at the locker").includes("Usual Mail/Tasks"));
    assert.ok(!labels("Pick up at the locker").includes("INBOX"));
  });

  test("archived in Gmail while 0.2.0 ran, read there at once: the same", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up the boots");
    // 0.2.0 reads the archive itself only later: this version is the first to see it.
    await olderTurn(inbox.id, async () => {
      fake.mailbox.modify(message("Pick up the boots"), [], ["INBOX"]);
      await w.host.db.update(messages).set({ placement: olderPlacement(true, "notification") }).where(eq(messages.threadId, thread.id));
    }, { unread: true });
    const after = await row(thread.id);
    assert.equal(after.done, true, "archived there: done here");
    assert.equal(after.taskChoice, null);
    assert.deepEqual(await corrections(), []);
    assert.ok(!labels("Pick up the boots").includes("Usual Mail/Tasks"));
  });
});

describe("mail 0.2.0 stored, on a thread with no task here", () => {
  test("labelled Tasks in Gmail after the upgrade: the person's task, a miss by the mailbox, and the label stays", async () => {
    const inbox = await connect();
    const plain = await deliver(inbox, "Your order shipped");
    assert.equal(plain.task, undefined);
    // As 0.2.0 stored it, before this version ever ran: no `task`.
    await w.host.db.update(messages).set({ placement: olderPlacement(true, "notification") }).where(eq(messages.threadId, plain.id));
    const tasks = labelId("Usual Mail/Tasks") ?? fake.mailbox.createLabel("Usual Mail/Tasks", {})!.id;
    fake.mailbox.modify(message("Your order shipped"), [tasks], []);
    await w.sync(inbox.id);
    assert.deepEqual((await w.thread("Your order shipped")).task, { kind: "todo", action: null, due: null, source: "person" });
    assert.deepEqual(await corrections(), [["task_missed", "mailbox"]]);
    assert.ok(labels("Your order shipped").includes("Usual Mail/Tasks"), "not taken off again");
  });
});

describe("what 0.2.0 changed of a thread with a task", () => {
  test("re-filed as a receipt there: the AI's task goes at the start, and so does the label", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up and pay");
    assert.equal(thread.task?.source, "ai");
    await olderTurn(inbox.id, async () => {
      await w.host.db.update(threads).set({ category: "receipt", categorizedBy: "person" }).where(eq(threads.id, thread.id));
      await w.host.db.update(messages).set({ placement: olderPlacement(true, "receipt") }).where(eq(messages.threadId, thread.id));
      const receipts = labelId("Usual Mail/Receipts") ?? fake.mailbox.createLabel("Usual Mail/Receipts", {})!.id;
      fake.mailbox.modify(message("Pick up and pay"), [receipts], [labelId("Usual Mail/Updates")!]);
    });
    const after = await row(thread.id);
    assert.deepEqual([after.category, after.taskAi, after.task], ["receipt", null, null]);
    assert.deepEqual(labels("Pick up and pay"), sorted(["INBOX", "UNREAD", "Usual Mail/Receipts"]), "the Tasks label off, the receipt's kept");
    assert.deepEqual(await corrections(), []);
    assert.ok(w.infos.some((line) => line === "Tasks settled at start: 1 threads changed"));
  });

  test("a thread whose mail went keeps no task, and its corrections lose their words and their sender", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up from the counter");
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "task", task: { action: "Fetch it from the counter" } } } });
    await w.idle();
    assert.deepEqual((await w.ok("GET", "/v1/corrections")).summary.bySenderDomain, [{ domain: "parcelway.example", count: 1 }]);
    fake.mailbox.delete(message("Pick up from the counter").id);
    await w.sync(inbox.id);
    const gone = await row(thread.id);
    assert.deepEqual([gone.removed, gone.task, gone.taskAi, gone.taskChoice], [true, null, null, null]);
    const log = await w.ok("GET", "/v1/corrections");
    assert.equal(log.items[0].cleared, true);
    assert.deepEqual(log.summary.bySenderDomain, [{ domain: "unknown", count: 1 }], "no sender for a thread whose mail is gone");
  });

  test("a thread 0.2.0 marked removed: its task and its corrections' words go at the start", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up before noon");
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "not_task" } } });
    await w.idle();
    await olderTurn(inbox.id, async () => {
      await w.host.db.update(threads).set({ removed: true }).where(eq(threads.id, thread.id));
      await w.host.db.delete(messages).where(eq(messages.threadId, thread.id));
    });
    const gone = await row(thread.id);
    assert.deepEqual([gone.task, gone.taskAi, gone.taskChoice], [null, null, null]);
    const left = await w.host.db.all<{ cleared: number }>(sql`SELECT cleared FROM ai_corrections`);
    assert.deepEqual(left.map((r) => Number(r.cleared)), [1]);
  });
});

describe("the placement an older version stored says nothing about the Tasks label", () => {
  const base: ThreadState = {
    category: "notification", categorizedBy: "ai", screened: false, screenedByMailbox: false, summary: null, done: true, stack: null,
    comeBackAt: null, comeBackIfNoReply: false, comeBackSetAt: null, unread: false, unreadMessageIds: [], readMessageIds: [], trashed: false,
    need: null, reason: null, keptOut: false, taskAi: { kind: "todo", action: "Pick up parcel", due: null, model: "m", prompt: "p" }, taskChoice: null,
  } as unknown as ThreadState;
  test("no move, and a done thread stays done with no choice", () => {
    const older = olderPlacement(false, "notification");
    const now = { ...olderPlacement(false, "notification"), task: true };
    assert.equal(placementMoved(older, now), false);
    const next = followProvider(base, base, older, now, Date.now(), "gmail");
    assert.deepEqual([next.done, next.taskChoice], [true, null]);
  });
  test("this version's own placement still reads the label as the person's move", () => {
    const ours = { ...olderPlacement(false, "notification"), task: false };
    const now = { ...olderPlacement(false, "notification"), task: true };
    assert.equal(placementMoved(ours, now), true);
    const plain = { ...base, taskAi: null };
    const next = followProvider(plain, plain, ours, now, Date.now(), "gmail");
    assert.deepEqual([next.done, next.taskChoice], [false, { task: true, by: null }], "added there: a task, and the thread filed back");
  });
});

describe("Gmail's notifications label around 0.2.0", () => {
  test("a merge back holds the inbox's sync: mail arriving meanwhile lands under the old name, still a notification", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const inbox = await connect([old.id]);
    assert.equal(labelId("Usual Mail/Updates"), old.id);
    const remade = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    let during: string[] = [];
    beforeBatchModify = async () => {
      await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Arrived meanwhile", messageId: id("meanwhile"), headers: { "Auto-Submitted": "auto-generated" } }));
      // A sync asked for while the merge runs waits for it: nothing labels the new mail Updates now.
      void w.call("POST", `/v1/inboxes/${inbox.id}/sync`);
      await new Promise((resolve) => setTimeout(resolve, 20));
      during = labels("Arrived meanwhile");
    };
    const back = await w.ok("PUT", "/v1/labels/notifications", { body: { use: "notifications" } });
    assert.deepEqual(back.inboxes[0], { inboxId: inbox.id, outcome: "merged", moved: 1 });
    assert.ok(!during.includes("Usual Mail/Updates"), "not labelled while the merge ran");
    await w.idle();
    assert.equal(labelId("Usual Mail/Updates"), undefined);
    assert.ok(labels("Arrived meanwhile").includes("Usual Mail/Notifications"));
    assert.equal(labelId("Usual Mail/Notifications"), remade.id);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Arrived meanwhile")).category, "notification");
    assert.deepEqual(await corrections(), [], "no false correction by the mailbox");
  });

  test("after a rename back, an inbox 0.2.0 added (nothing kept for it) doesn't rename forward; rename-forward does", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const inbox = await connect([old.id]);
    await w.ok("PUT", "/v1/labels/notifications", { body: { use: "notifications" } });
    const patches = () => fake.requests.filter((r) => r.method === "PATCH").length;
    const before = patches();
    const { server, person } = await olderTurn(inbox.id, async () => {
      // As an inbox 0.2.0 added: it keeps no label choice.
      await w.host.db.update(inboxes).set({ notificationLabel: null }).where(eq(inboxes.id, inbox.id));
    });
    await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "After the return", messageId: id("after"), headers: { "Auto-Submitted": "auto-generated" } }));
    await server.syncInbox(person, inbox.id);
    await server.whenIdle();
    assert.equal(patches(), before, "no rename forward by itself");
    assert.equal(labelId("Usual Mail/Notifications"), old.id);
    assert.ok(labels("After the return").includes("Usual Mail/Notifications"));
    const forward = await server.renameNotificationLabel(person, { use: "updates" });
    assert.equal(forward.inboxes[0]!.outcome, "renamed");
    assert.equal(labelId("Usual Mail/Updates"), old.id);
    const state = await w.host.db.all<{ back: number }>(sql`SELECT notifications_renamed_back AS back FROM server_state`);
    assert.equal(Number(state[0]!.back), 0);
  });
});
