// A thread whose mail is all gone keeps nothing its mail said (the narrow review of 58da52d; docs/contract-sync.md,
// "Applying changes"): the real server and the real Gmail provider against mail's fake of Gmail. A receipt with its
// payment details, a person's task and its action records is deleted in Gmail: after a sync its row keeps its ids,
// category and where it was, and loses the subject, excerpt, people, sender, details, task and reason, its search rows,
// its corrections' words and the words its records kept. Mail joining it again fills it anew. Migration 0028's
// triggers mark the store only for what an older version leaves, never for this version's own writes.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import type { ProviderFactory } from "@usualmail/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { actions, inboxes, serverState, threads } from "../src/db/index.ts";
import { senderPicture } from "../src/sync/forget.ts";
import { MailServer, ProviderRegistry } from "../src/index.ts";
import { subjectOf } from "./e2e/ai.ts";
import { rawMail } from "./e2e/imap-server.ts";
import { startWorld, type Json, type World } from "./e2e/world.ts";

const ADDRESS = "me@gmail.example";
const SHOP = "Lumen Outdoor <orders@lumenoutdoor.example>";
const STRANGER = "Sam Stranger <sam@stranger.example>";
let fake: FakeGmail;
let w: World;
let again: MailServer | null = null;
const gmail: ProviderFactory = (credentials, options) => createGmailProvider(credentials, { ...options, fetch: fake.fetch, quotaPerSecond: 1_000_000 });
beforeEach(async () => {
  fake = new FakeGmail({ address: ADDRESS });
  again = null;
  w = await startWorld({ gmail });
});
afterEach(async () => {
  await again?.stop();
  await w.close();
  assert.deepEqual(w.errors, [], "nothing went wrong in the background");
});

let next = 0;
const id = (name: string) => `${name}-${++next}@removed.example`;
const message = (subject: string) => [...fake.mailbox.messages.values()].find((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))!;
const row = async (threadId: string) => (await w.host.db.select().from(threads).where(eq(threads.id, threadId)).get())!;
const count = async (query: ReturnType<typeof sql>) => Number((await w.host.db.get<{ n: number }>(query))!.n);
const unsettled = async () => (await w.host.db.select({ v: serverState.tasksUnsettled }).from(serverState).get())?.v;
const RECEIPT = "Your order 4711";
const WORDS = ["socks", "4711", "Return them", "24.90", "2490", "Trail"];

/** The AI: a pickup is a notification with a to-do; the shop's other mail and the stranger's are receipts, read with their details. */
function program(): void {
  w.models.choose = (request) => (subjectOf(request.data).startsWith("Pick up") ? "notification"
    : request.data.includes("lumenoutdoor") || request.data.includes("stranger") ? "receipt" : "conversation");
  w.models.extract = (request) => {
    const subject = subjectOf(request.data);
    if (subject.includes("4711")) return { party: "Lumen Outdoor", amount: "24.90", currency: "EUR", refund: false, state: "paid", dueDate: null, what: "Trail socks" };
    const task = subject.startsWith("Pick up") ? { task: "todo", action: "Pick up parcel", dueDate: null } : { task: null, action: null, dueDate: null };
    return { summary: subject, status: null, about: null, date: null, time: null, endTime: null, reference: null, dueTime: null, dueEndTime: null, ...task };
  };
}

async function connect(): Promise<Json> {
  // The shop's mail in the inbox before connecting lets it in.
  await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Welcome", messageId: id("welcome") }), ["INBOX"]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
  await w.idle();
  program();
  await w.ok("PATCH", "/v1/ai", { body: { credentials: { kind: "gateway", gateway: "vercel", apiKey: "vck_made-up-e2e-key-4a1b" } } });
  await w.idle();
  return inbox;
}

/** A receipt with its details, a person's task with words, and records of both: their words are everywhere. */
async function receipt(inbox: Json, from = SHOP): Promise<Json> {
  await fake.deliver(rawMail({ from, to: ADDRESS, subject: RECEIPT, messageId: id("order"), body: "Thanks for your order of Trail socks. Paid: 24.90 EUR by card." }));
  await w.sync(inbox.id);
  await w.idle();
  const thread = await w.thread(RECEIPT);
  assert.equal(thread.payment?.amount?.minor, 2490, "the details read");
  return thread;
}

describe("a thread whose mail is all gone", () => {
  test("a receipt deleted in Gmail: its row, search rows, records and corrections keep none of its words", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "task", task: { action: "Return them by Friday" } } } });
    await w.idle();
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "done" } } });
    await w.idle();
    assert.equal((await w.call("GET", "/v1/search?q=socks")).body.items.length, 1, "found before");
    const records = async () => JSON.stringify(await w.host.db.all(sql`SELECT action, before, reason FROM actions`));
    assert.ok((await records()).includes("Return them"), "the records kept the task's words");
    const before = await row(thread.id);
    assert.equal(await unsettled(), false, "the first start settled; nothing since marked the store");

    fake.mailbox.delete(message(RECEIPT).id);
    await w.sync(inbox.id);
    await w.idle();

    const gone = await row(thread.id);
    const { subject, snippet, participants, messageCount, unread, hasAttachments, summary, payment, event, eventKey, taskAi, taskChoice, task, avatar, reason, sender, removed } = gone;
    assert.deepEqual(
      { subject, snippet, participants, messageCount, unread, hasAttachments, summary, payment, event, eventKey, taskAi, taskChoice, task, avatar, reason, sender, removed },
      { subject: "", snippet: "", participants: [], messageCount: 0, unread: false, hasAttachments: false, summary: null, payment: null, event: null, eventKey: null, taskAi: null, taskChoice: null, task: null, avatar: null, reason: null, sender: null, removed: true },
    );
    assert.deepEqual(
      [gone.id, gone.inboxId, gone.threadKey, gone.category, gone.done, gone.lastMessageAt, gone.createdAt],
      [before.id, before.inboxId, before.threadKey, "receipt", true, before.lastMessageAt, before.createdAt],
      "its ids, category, where it was and its times stay",
    );
    assert.equal(await count(sql`SELECT count(*) AS n FROM search_docs WHERE thread_id = ${thread.id}`), 0);
    assert.equal(await count(sql`SELECT count(*) AS n FROM search_people WHERE thread_id = ${thread.id}`), 0);
    assert.equal(await count(sql`SELECT count(*) AS n FROM search_index WHERE search_index MATCH 'socks'`), 0, "its full-text row gone");
    assert.equal((await w.call("GET", "/v1/search?q=socks")).body.items.length, 0);
    const kept = await records();
    for (const word of WORDS) assert.ok(!kept.includes(word), `no "${word}" in its records`);
    const handled = await w.host.db.all<{ kind: string; action: string }>(sql`SELECT kind, action FROM actions WHERE thread_id = ${thread.id} AND kind IN ('task', 'done') ORDER BY at`);
    assert.deepEqual(handled.map((r) => [r.kind, JSON.parse(r.action)]), [["task", { kind: "task", task: {} }], ["done", { kind: "done" }]], "what each did stays");
    const served = JSON.stringify((await w.ok("GET", `/v1/threads/${thread.id}`)));
    for (const word of WORDS) assert.ok(!served.includes(word), `no "${word}" served`);
    const log = await w.ok("GET", "/v1/corrections");
    assert.ok(log.items.every((item: Json) => item.cleared), "its corrections lose their words");
    assert.ok(!JSON.stringify(log).includes("Return them"));
    assert.equal(await unsettled(), false, "this version's own removal marks nothing");
  });

  for (const [how, action] of [["archived", { kind: "done" }], ["trashed", { kind: "trash" }]] as const) {
    test(`mail joining it again (${how} before its mail went) starts it anew: in the inbox, read and sorted as new mail`, async () => {
      const inbox = await connect();
      const thread = await receipt(inbox);
      await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action } });
      await w.idle();
      const gmailThread = message(RECEIPT).threadId;
      fake.mailbox.delete(message(RECEIPT).id);
      await w.sync(inbox.id);
      await w.idle();
      assert.deepEqual([(await row(thread.id)).removed, (await row(thread.id)).subject], [true, ""]);
      await fake.mailbox.insert(Buffer.from(rawMail({ from: SHOP, to: ADDRESS, subject: "Re: Your order 4711", messageId: id("again"), body: "Your Trail socks shipped. Paid: 24.90 EUR." })), ["INBOX", "UNREAD"], { threadId: gmailThread });
      await w.sync(inbox.id);
      await w.idle();
      await w.sync(inbox.id);
      await w.idle();
      const back = await row(thread.id);
      assert.deepEqual([back.id, back.removed, back.subject, back.sender, back.messageCount], [thread.id, false, "Re: Your order 4711", "orders@lumenoutdoor.example", 1]);
      assert.deepEqual([back.done, back.trashed, back.keptOut, back.category, back.categorizedBy, back.payment?.amount?.minor], [false, false, false, "receipt", "ai", 2490],
        "not done or trashed as the old mail was; the AI read it again");
      const labels = [...message("Re: Your order 4711").labelIds];
      assert.ok(labels.includes("INBOX") && !labels.includes("TRASH"), `left in the inbox, not archived or trashed after the old mail: ${labels.join(", ")}`);
      assert.equal((await w.call("GET", "/v1/search?q=shipped")).body.items.length, 1, "indexed again");
      await assert.rejects(w.ok("POST", `/v1/actions/${(await w.host.db.get<{ id: string }>(sql`SELECT id FROM actions WHERE thread_id = ${thread.id} AND kind = ${action.kind}`))!.id}/undo`),
        "what was done to the old mail can't be undone onto the new");
    });
  }

  test("forgetting is one batch with deleting the last message: a failure part way changes nothing, and the next sync tries again", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "task", task: { action: "Return them by Friday" } } } });
    await w.idle();
    const records = async () => JSON.stringify(await w.host.db.all(sql`SELECT action, before, reason FROM actions`));
    const stored = () => count(sql`SELECT count(*) AS n FROM messages WHERE thread_id = ${thread.id}`);
    // The batch's last statement fails, as a full disk or a reset part way would leave it.
    await w.host.db.run(sql.raw("CREATE TRIGGER inject_failure BEFORE UPDATE OF removed ON threads WHEN NEW.removed = 1 BEGIN SELECT RAISE(ABORT, 'injected failure'); END"));
    fake.mailbox.delete(message(RECEIPT).id);
    await w.call("POST", `/v1/inboxes/${inbox.id}/sync`);
    await w.idle();
    const kept = await row(thread.id);
    assert.deepEqual([kept.removed, kept.subject, kept.payment?.amount?.minor, await stored()], [false, RECEIPT, 2490, 1], "nothing changed, the message included");
    assert.ok((await records()).includes("Return them"), "its records keep their words for the retry");
    assert.equal(await count(sql`SELECT count(*) AS n FROM search_docs WHERE thread_id = ${thread.id}`), 1);
    assert.equal((await w.ok("GET", "/v1/corrections")).items.filter((item: Json) => item.cleared).length, 0);
    await w.host.db.run(sql.raw("DROP TRIGGER inject_failure"));
    w.errors.length = 0;

    await w.sync(inbox.id);
    await w.idle();
    const gone = await row(thread.id);
    assert.deepEqual([gone.removed, gone.subject, gone.payment, await stored()], [true, "", null, 0], "the next sync read the removal again and forgot it");
    assert.ok(!(await records()).includes("Return them"));
    assert.equal(await count(sql`SELECT count(*) AS n FROM search_docs WHERE thread_id = ${thread.id}`), 0);
  });

  test("briefs lose its highlight (its subject and the agent's line); a removed inbox loses its sections", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    const other = await w.thread("Welcome");
    const day = 24 * 60 * 60 * 1000;
    const brief = await w.ok("POST", "/v1/briefs", { body: {
      from: new Date(w.clock.now() - day).toISOString(), to: new Date(w.clock.now()).toISOString(),
      sections: [{ inboxId: inbox.id, summary: "A quiet day", highlights: [{ threadId: thread.id, line: "Trail socks paid, 24.90" }, { threadId: other.id, line: "A welcome" }] }],
    } });
    const stored = async () => (await w.host.db.get<{ sections: string }>(sql`SELECT sections FROM briefs WHERE id = ${brief.id}`))!.sections;
    assert.ok((await stored()).includes("Trail socks"));
    fake.mailbox.delete(message(RECEIPT).id);
    await w.sync(inbox.id);
    await w.idle();
    const kept = JSON.parse(await stored());
    assert.deepEqual(kept[0].highlights.map((h: Json) => h.threadId), [other.id], "only the gone thread's highlight goes");
    for (const word of [...WORDS, RECEIPT]) assert.ok(!(await stored()).includes(word), `no "${word}" in the brief`);
    await w.ok("DELETE", `/v1/inboxes/${inbox.id}`);
    await w.idle();
    assert.deepEqual([JSON.parse(await stored()), await unsettled()], [[], false], "its section goes with the inbox, in the same batch: nothing marked");
  });

  test("its words leave the search index's pages too (FTS5 secure-delete, migration 0029)", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Order note", messageId: id("note"), body: "Your xyzzyquartz lamp is on its way." }));
    await w.sync(inbox.id);
    await w.idle();
    // Its letters after the first: a term's leading letters may be shared with the term before it on the page.
    const pages = () => count(sql`SELECT count(*) AS n FROM search_index_data WHERE instr(block, CAST('yzzyquartz' AS BLOB)) > 0`);
    assert.ok(await pages() > 0, "indexed");
    fake.mailbox.delete(message("Order note").id);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal(await pages(), 0, "gone from the index's pages, not only marked deleted until a merge");
  });

  test("its sender's records are read by index, not by reading every record of the inbox (actions_sender, migration 0029)", async () => {
    const query = w.host.db.select({ id: actions.id }).from(actions)
      .where(and(eq(actions.inboxId, "inb_x"), senderPicture("sam@stranger.example"), inArray(actions.kind, ["allow_sender", "block_sender"]))).toSQL();
    const plan = await w.host.db.all<{ detail: string }>(sql.raw(`EXPLAIN QUERY PLAN ${query.sql.replace(/\?/g, () => JSON.stringify(String(query.params.shift())).replace(/^"|"$/g, "'"))}`));
    assert.match(plan.map((step) => step.detail).join("; "), /USING INDEX actions_sender \(inbox_id=\? AND <expr>=\?\)/);
  });

  test("a stranger's receipt let in, then deleted: the allow record keeps its sender, not the thread's words", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: STRANGER, to: ADDRESS, subject: RECEIPT, messageId: id("stranger"), body: "Thanks for your order of Trail socks. Paid: 24.90 EUR by card." }));
    await w.sync(inbox.id);
    const screened = await w.thread(RECEIPT);
    assert.equal(screened.screened, true);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [screened.id], action: { kind: "allow_sender" } } });
    await w.idle();
    assert.equal((await w.thread(RECEIPT)).payment?.amount?.minor, 2490);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [screened.id], action: { kind: "task", task: { action: "Return them by Friday" } } } });
    await w.idle();
    fake.mailbox.delete(message(RECEIPT).id);
    await w.sync(inbox.id);
    await w.idle();
    const allow = (await w.host.db.all<{ before: string }>(sql`SELECT before FROM actions WHERE kind = 'allow_sender'`))[0]!;
    const picture = JSON.parse(allow.before);
    assert.equal(picture.sender.email, "sam@stranger.example", "who was let in stays: that is what the record did");
    for (const word of WORDS) assert.ok(!allow.before.includes(word), `no "${word}" in the allow record`);
  });
});

/** The server stopped, `change` made to the store as an older version would, then this version started on it again. */
async function restart(change: () => Promise<void>): Promise<void> {
  await (again ?? w.server).stop();
  await change();
  const registry = new ProviderRegistry();
  registry.register("gmail", gmail);
  again = await MailServer.create(w.host, { providers: registry, models: w.models });
  await again.start();
  await again.whenIdle();
}

describe("migration 0028's marker", () => {
  test("this version's own writes leave it clear; only what an older version writes sets it, and a start settles it", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "task", task: { action: "Return them by Friday" } } } });
    await w.idle();
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } } });
    await w.idle();
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "receipt" } } });
    await w.idle();
    assert.equal(await unsettled(), false);
    // A removed row with words that no trigger saw (inserted, not updated) isn't read at a start with nothing marked: such a
    // start reads one row of server_state, nothing else.
    await restart(async () => {
      await w.host.db.insert(threads).values({ ...await row(thread.id), id: "thr_unseen", threadKey: "unseen", removed: true });
    });
    assert.equal((await row("thr_unseen")).subject, RECEIPT, "not read");
    // An older version marks the thread removed and keeps its words: the trigger marks the store, the start settles it.
    await restart(async () => {
      await w.host.db.update(threads).set({ removed: true }).where(eq(threads.id, thread.id));
      assert.equal(await unsettled(), true, "the trigger fired");
    });
    const settled = await row(thread.id);
    assert.deepEqual([settled.subject, settled.payment, settled.taskChoice, settled.removed, settled.category], ["", null, null, true, "receipt"]);
    assert.ok(!JSON.stringify(await w.host.db.all(sql`SELECT action, before FROM actions`)).includes("Return them"), "its records' words too");
    assert.equal(await unsettled(), false, "cleared after settling");
  });

  test("undoing a record from before Tasks drops an AI task the restored category doesn't allow (undo starts from the thread as it is), and marks nothing", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Pick up at the counter", messageId: id("pickup"), headers: { "Auto-Submitted": "auto-generated" } }));
    await w.sync(inbox.id);
    await w.idle();
    const thread = await w.thread("Pick up at the counter");
    assert.equal(thread.task?.source, "ai");
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "receipt" } } });
    await w.idle();
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } } });
    await w.idle();
    assert.equal((await row(thread.id)).taskAi?.kind, "todo", "read again as a notification");
    // The second record's picture as a version before Tasks kept it: no task named.
    const record = (await w.host.db.get<{ id: string }>(sql`SELECT id FROM actions WHERE thread_id = ${thread.id} AND kind = 'categorize' AND actor_kind = 'person' ORDER BY at DESC, id DESC LIMIT 1`))!;
    await w.host.db.run(sql`UPDATE actions SET before = json_remove(before, '$.threads[0].state.taskAi', '$.threads[0].state.taskChoice', '$.threads[0].after.taskAi', '$.threads[0].after.taskChoice') WHERE id = ${record.id}`);
    await w.ok("POST", `/v1/actions/${record.id}/undo`);
    await w.idle();
    const back = await row(thread.id);
    assert.deepEqual([back.category, back.taskAi, back.task, await unsettled()], ["receipt", null, null, false]);
  });

  test("a thread an older version removed keeping only its participants sets it (migration 0029), and the start forgets them", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await restart(async () => {
      await w.host.db.run(sql`UPDATE threads SET subject = '', snippet = '', summary = NULL, payment = NULL, event = NULL, sender = NULL, avatar = NULL, reason = NULL WHERE id = ${thread.id}`);
      await w.host.db.update(serverState).set({ tasksUnsettled: false });
      await w.host.db.update(threads).set({ removed: true }).where(eq(threads.id, thread.id));
      assert.equal(await unsettled(), true, "its participants alone fired the trigger");
    });
    assert.deepEqual([(await row(thread.id)).participants, await unsettled()], [[], false]);
  });

  test("an AI task its category doesn't allow, written by an older version, sets it", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await restart(async () => {
      await w.host.db.update(threads).set({ category: "notification" }).where(eq(threads.id, thread.id));
      assert.equal(await unsettled(), false, "a fitting task, or none, marks nothing");
      await w.host.db.update(threads).set({ category: "receipt", taskAi: { kind: "todo", action: "Pay", due: null } }).where(eq(threads.id, thread.id));
      assert.equal(await unsettled(), true);
    });
    assert.deepEqual([(await row(thread.id)).taskAi, await unsettled()], [null, false]);
  });

  test("an inbox an older version removed with worded corrections sets it; this version's removal doesn't", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } } });
    await w.idle();
    assert.equal((await w.ok("GET", "/v1/corrections")).items.length, 1, "the AI's receipt moved: a correction");
    await restart(async () => {
      await w.host.db.delete(threads).where(eq(threads.inboxId, inbox.id));
      await w.host.db.run(sql`DELETE FROM actions`);
      await w.host.db.delete(inboxes).where(eq(inboxes.id, inbox.id));
      assert.equal(await unsettled(), true, "the trigger fired");
    });
    const cleared = async () => (await w.host.db.all<{ cleared: number }>(sql`SELECT cleared FROM ai_corrections`)).map((r) => Number(r.cleared));
    assert.deepEqual([await cleared(), await unsettled()], [[1], false], "the start cleared its words");
  });

  test("this version's removal of an inbox clears its corrections in the same batch, and marks nothing", async () => {
    const inbox = await connect();
    const thread = await receipt(inbox);
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } } });
    await w.idle();
    await w.ok("DELETE", `/v1/inboxes/${inbox.id}`);
    await w.idle();
    const left = await w.host.db.all<{ cleared: number }>(sql`SELECT cleared FROM ai_corrections`);
    assert.deepEqual([left.map((r) => Number(r.cleared)), await unsettled()], [[1], false]);
  });
});
