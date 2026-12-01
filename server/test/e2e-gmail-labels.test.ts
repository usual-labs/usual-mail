// Gmail, label only (the owner's decision of 2026-12-01: "dont move them anywhere. just label them. it wont change how
// we show them in our app. just dont move them. changes like seen and archive or actions like this will still affect
// the gmail."): the real server and the real Gmail provider against mail's fake of Gmail's REST API. The server's own
// sorting (categories, Screening, stacks, a snooze) only adds and takes away its labels; done, trash and seen still
// reach Gmail; archiving there is done here and back in the inbox there is not; and mail the server moved out of the
// inbox before stays where it is ("Leave them where they are").

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import { rawMail } from "./e2e/imap-server.ts";
import { HOUR, startWorld, type Json, type World } from "./e2e/world.ts";

const ADDRESS = "me@gmail.example";
let fake: FakeGmail;
let w: World;
beforeEach(async () => {
  fake = new FakeGmail({ address: ADDRESS });
  w = await startWorld({ gmail: (credentials, options) => createGmailProvider(credentials, { ...options, fetch: fake.fetch, quotaPerSecond: 1_000_000 }) });
});
afterEach(async () => {
  await w.close();
  assert.deepEqual(w.errors, [], "nothing went wrong in the background");
});

const DANA = "Dana Whitfield <dana@lumen.example>";
let next = 0;
const id = (name: string) => `${name}-${++next}@labels.example`;

/** The labels on each message with this subject, by name, without Gmail's categories, sorted. */
function labels(subject: string): string[][] {
  return messagesOf(subject).map((m) => [...m.labelIds].map((labelId) => fake.mailbox.labels.get(labelId)?.name ?? labelId).filter((name) => !name.startsWith("CATEGORY_")).sort());
}

function messagesOf(subject: string) {
  return [...fake.mailbox.messages.values()].filter((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`));
}

/** Connects the inbox, after mail from Dana in the inbox, so the first sync lets her in. */
async function connect(): Promise<Json> {
  await fake.deliver(rawMail({ from: DANA, to: ADDRESS, subject: "Earlier", messageId: id("earlier") }), ["INBOX"]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
  await w.idle();
  return inbox;
}

async function deliver(inbox: Json, from: string, subject: string): Promise<Json> {
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: id(subject.replace(/\W+/g, "-")) }));
  await w.sync(inbox.id);
  return w.thread(subject);
}

async function act(threadId: string, action: Json, token?: string): Promise<Json> {
  const done = await w.ok("POST", "/v1/actions", { token, body: { threadIds: [threadId], action } });
  await w.idle();
  return done;
}

const thread = async (threadId: string) => (await w.ok("GET", `/v1/threads/${threadId}`)).thread;

describe("Gmail, label only", () => {
  test("each filed category, Screening, each stack and a snooze add their label and keep the inbox", async () => {
    const inbox = await connect();
    const mail = await deliver(inbox, DANA, "Plans");
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD"]]);
    for (const [category, label] of [["newsletter", "Newsletters"], ["invoice", "Invoices"], ["receipt", "Receipts"], ["notification", "Notifications"], ["otp", "One-Time Codes"]]) {
      await act(mail.id, { kind: "categorize", category });
      assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD", `Usual Mail/${label}`]], category);
    }
    await act(mail.id, { kind: "categorize", category: "conversation" });
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD"]]);

    const stranger = await deliver(inbox, "Tomas <tomas@brightfield.example>", "Pricing?");
    assert.deepEqual([stranger.screened, stranger.done], [true, false]);
    assert.deepEqual(labels("Pricing?"), [["INBOX", "UNREAD", "Usual Mail/Screening"]], "Screening is a label, the mail in the inbox");

    for (const [stack, label] of [["reply_later", "Reply Later"], ["set_aside", "Set Aside"]]) {
      await act(mail.id, { kind: "stack", stack });
      assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD", `Usual Mail/${label}`]], stack);
    }
    await act(mail.id, { kind: "unstack" });
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD"]]);

    await act(mail.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    assert.equal((await thread(mail.id)).done, false);
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD", "Usual Mail/Snoozed"]], "snoozed: a label, the mail in the inbox");
    w.clock.advance(2 * HOUR);
    await w.idle();
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD"]], "the time passed: the label goes");
    await act(mail.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    await act(mail.id, { kind: "cancel_come_back" });
    assert.deepEqual(labels("Plans"), [["INBOX", "UNREAD"]], "unsnoozed: the label goes");
  });

  test("done, its undo, not done, trash and seen still reach Gmail", async () => {
    const inbox = await connect();
    const mail = await deliver(inbox, DANA, "Weekly digest");
    await act(mail.id, { kind: "categorize", category: "newsletter" });
    await act(mail.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    assert.deepEqual(labels("Weekly digest")[0], ["INBOX", "UNREAD", "Usual Mail/Newsletters", "Usual Mail/Snoozed"]);
    const done = await act(mail.id, { kind: "done" });
    assert.deepEqual(labels("Weekly digest")[0], ["UNREAD", "Usual Mail/Newsletters"], "done: out of the inbox, under its label, unsnoozed");
    await w.ok("POST", `/v1/actions/${done.records[0].id}/undo`);
    await w.idle();
    assert.deepEqual(labels("Weekly digest")[0], ["INBOX", "UNREAD", "Usual Mail/Newsletters", "Usual Mail/Snoozed"], "undone: as it was");
    await act(mail.id, { kind: "done" });
    await act(mail.id, { kind: "not_done" });
    assert.deepEqual(labels("Weekly digest")[0], ["INBOX", "UNREAD", "Usual Mail/Newsletters"]);
    await act(mail.id, { kind: "read" });
    assert.deepEqual(labels("Weekly digest")[0], ["INBOX", "Usual Mail/Newsletters"]);
    const trashed = await act(mail.id, { kind: "trash" });
    const inTrash = labels("Weekly digest")[0]!;
    assert.ok(inTrash.includes("TRASH") && !inTrash.includes("INBOX"), JSON.stringify(inTrash));
    await w.ok("POST", `/v1/actions/${trashed.records[0].id}/undo`);
    await w.idle();
    assert.deepEqual(labels("Weekly digest")[0], ["INBOX", "Usual Mail/Newsletters"]);
  });

  test("archived in Gmail is done, back in the inbox there is not done, for a filed thread; its label keeps its category", async () => {
    const inbox = await connect();
    const mail = await deliver(inbox, DANA, "Order shipped");
    await act(mail.id, { kind: "categorize", category: "receipt" });
    const [message] = messagesOf("Order shipped");
    fake.mailbox.modify(message!, [], ["INBOX"]);
    await w.sync(inbox.id);
    const archived = await thread(mail.id);
    assert.deepEqual([archived.done, archived.category], [true, "receipt"]);
    assert.deepEqual(labels("Order shipped"), [["UNREAD", "Usual Mail/Receipts"]], "the server leaves it as Gmail has it");
    fake.mailbox.modify(message!, ["INBOX"], []);
    await w.sync(inbox.id);
    const back = await thread(mail.id);
    assert.deepEqual([back.done, back.category], [false, "receipt"], "not a conversation: its label says a receipt");
    assert.deepEqual(labels("Order shipped"), [["INBOX", "UNREAD", "Usual Mail/Receipts"]]);
  });

  test("moved out of the inbox to a label in Gmail is filed there, not done, and the server leaves it out", async () => {
    const inbox = await connect();
    const mail = await deliver(inbox, DANA, "Field notes");
    const [message] = messagesOf("Field notes");
    const newsletters = fake.mailbox.createLabel("Usual Mail/Newsletters", {})!;
    // Gmail's "Move to": the label added and the inbox taken away at once.
    fake.mailbox.modify(message!, [newsletters.id], ["INBOX"]);
    await w.sync(inbox.id);
    await w.idle();
    const filed = await thread(mail.id);
    assert.deepEqual([filed.category, filed.categorizedBy, filed.done], ["newsletter", "mailbox", false]);
    assert.deepEqual(labels("Field notes"), [["UNREAD", "Usual Mail/Newsletters"]], "where the person put it");
    await act(mail.id, { kind: "stack", stack: "set_aside" });
    assert.deepEqual(labels("Field notes"), [["UNREAD", "Usual Mail/Newsletters", "Usual Mail/Set Aside"]]);
  });

  test("the Snoozed label taken away in Gmail ends the snooze; added there it is taken away again", async () => {
    const inbox = await connect();
    const mail = await deliver(inbox, DANA, "Call notes");
    await act(mail.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    const [message] = messagesOf("Call notes");
    const snoozed = [...fake.mailbox.labels.values()].find((label) => label.name === "Usual Mail/Snoozed")!;
    fake.mailbox.modify(message!, [], [snoozed.id]);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await thread(mail.id)).comeBackAt, undefined, "back now");
    assert.equal((await w.ok("GET", "/v1/home")).items.some((item: Json) => item.id === mail.id), true);
    assert.deepEqual(labels("Call notes"), [["INBOX", "UNREAD"]]);
    fake.mailbox.modify(message!, [snoozed.id], []);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await thread(mail.id)).comeBackAt, undefined, "a label has no time to snooze to");
    assert.deepEqual(labels("Call notes"), [["INBOX", "UNREAD"]], "taken away again, once");
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual(labels("Call notes"), [["INBOX", "UNREAD"]]);
  });
});

describe("Gmail, label only: mail already out of the inbox", () => {
  test("stays where it is through re-sorts, an agent's decisions, stacks, snoozes and repeated syncs", async () => {
    const newsletters = fake.mailbox.createLabel("Usual Mail/Newsletters", {})!;
    const screening = fake.mailbox.createLabel("Usual Mail/Screening", {})!;
    // As the server's sorting before label only left them: filed, out of the inbox, not done.
    await fake.deliver(rawMail({ from: "News <news@paper.example>", to: ADDRESS, subject: "Morning edition", messageId: id("morning") }), [newsletters.id]);
    await fake.deliver(rawMail({ from: "Quill <hi@quill.example>", to: ADDRESS, subject: "Who is this?", messageId: id("who") }), ["UNREAD", screening.id]);
    const inbox = await connect();
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { agentAccess: true } });
    const agent = await w.agent([inbox.id]);
    const morning = await w.thread("Morning edition");
    const who = await w.thread("Who is this?");
    assert.deepEqual([morning.category, morning.done, who.screened, who.done], ["newsletter", false, true, false]);
    const out = (subject: string) => labels(subject).every((names) => !names.includes("INBOX"));

    await act(morning.id, { kind: "categorize", category: "receipt" });
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Receipts"]], "re-sorted: its label changes, it stays out");
    await w.ok("POST", "/v1/triage/decisions", { token: agent, body: { decisions: [{ threadId: morning.id, category: "newsletter", reason: "A paper" }] } });
    await w.idle();
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Newsletters"]], "an agent's decision too");
    await act(morning.id, { kind: "stack", stack: "set_aside" });
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Newsletters", "Usual Mail/Set Aside"]]);
    await act(morning.id, { kind: "unstack" });
    await act(morning.id, { kind: "come_back", at: new Date(w.clock.now() + HOUR).toISOString() });
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Newsletters", "Usual Mail/Snoozed"]]);
    w.clock.advance(2 * HOUR);
    await w.idle();
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Newsletters"]], "its snooze over, still out");
    await act(who.id, { kind: "categorize", category: "invoice" });
    assert.ok(out("Who is this?"));
    for (let round = 0; round < 3; round++) await w.sync(inbox.id);
    await w.idle();
    assert.ok(out("Morning edition") && out("Who is this?"), "repeated syncs move nothing");
    assert.equal((await thread(morning.id)).done, false, "the app shows it as before");

    // Done, then undone: back where it was, out of the inbox. Done, then not done: an explicit move into the inbox.
    const done = await act(morning.id, { kind: "done" });
    assert.ok(out("Morning edition"));
    await w.ok("POST", `/v1/actions/${done.records[0].id}/undo`);
    await w.idle();
    assert.deepEqual(labels("Morning edition"), [["Usual Mail/Newsletters"]], "undo puts it back where it was");
    await act(morning.id, { kind: "done" });
    await act(morning.id, { kind: "not_done" });
    assert.deepEqual(labels("Morning edition"), [["INBOX", "Usual Mail/Newsletters"]]);
  });

  test("new mail that joins it in the inbox keeps it there; a move into the inbox in Gmail ends its keeping out", async () => {
    const receipts = fake.mailbox.createLabel("Usual Mail/Receipts", {})!;
    const first = id("order");
    await fake.deliver(rawMail({ from: "Shop <orders@shop.example>", to: ADDRESS, subject: "Order 1", messageId: first }), [receipts.id]);
    await fake.deliver(rawMail({ from: "Shop <orders@shop.example>", to: ADDRESS, subject: "Order 2", messageId: id("order-2") }), [receipts.id]);
    const inbox = await connect();
    await fake.deliver(rawMail({ from: "Shop <orders@shop.example>", to: ADDRESS, subject: "Order 1", messageId: id("order-1b"), inReplyTo: first }));
    await w.sync(inbox.id);
    await w.idle();
    assert.ok(labels("Order 1").every((names) => names.includes("INBOX")), `the thread is in the inbox: ${JSON.stringify(labels("Order 1"))}`);

    const [order2] = messagesOf("Order 2");
    fake.mailbox.modify(order2!, ["INBOX"], []);
    await w.sync(inbox.id);
    await w.idle();
    const thread2 = await w.thread("Order 2");
    assert.deepEqual([thread2.done, thread2.category], [false, "receipt"]);
    await act(thread2.id, { kind: "stack", stack: "reply_later" });
    assert.deepEqual(labels("Order 2"), [["INBOX", "Usual Mail/Receipts", "Usual Mail/Reply Later"]], "in the inbox from then on");
  });
});
