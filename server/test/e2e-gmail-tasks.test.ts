// Gmail's labels for Updates and Tasks (the owner's "rename label and give task a new label", 2026-12-05): the real
// server and the real Gmail provider against mail's fake of Gmail's API. Notifications' old label is renamed in place
// at the first sync, its mail read as notifications all along; a thread with an open task carries "Usual Mail/Tasks"
// beside its category's label; checking it (done) archives it and takes the label off, "Not a task" takes it off; the
// person adding or taking off the label in Gmail adds or ends the task, by the mailbox, logged as a correction; an
// appointment whose day has passed loses it after a sync; and nothing is ever trashed or moved for it.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import { subjectOf } from "./e2e/ai.ts";
import { rawMail } from "./e2e/imap-server.ts";
import { DAY, startWorld, type Json, type World } from "./e2e/world.ts";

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

const SHOP = "Parcelway <notices@parcelway.example>";
let next = 0;
const id = (name: string) => `${name}-${++next}@tasks.example`;

function labels(subject: string): string[] {
  const message = [...fake.mailbox.messages.values()].find((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))!;
  return [...message.labelIds].map((labelId) => fake.mailbox.labels.get(labelId)?.name ?? labelId).filter((name) => !name.startsWith("CATEGORY_")).sort();
}
const message = (subject: string) => [...fake.mailbox.messages.values()].find((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))!;
const labelId = (name: string) => [...fake.mailbox.labels.values()].find((label) => label.name === name)?.id;
const sorted = (list: string[]) => [...list].sort();

/** The AI: notifications for the shop's mail, a to-do or an appointment as the subject says. */
function program(): void {
  w.models.choose = (request) => (request.data.includes("parcelway") ? "notification" : "conversation");
  w.models.extract = (request) => {
    const subject = subjectOf(request.data);
    const task = subject.startsWith("Pick up") ? { task: "todo", action: "Pick up parcel", dueDate: null }
      : subject.startsWith("Visit") ? { task: "appointment", action: "Visit at the depot", dueDate: null }
      : { task: null, action: null, dueDate: null };
    return { summary: subject, status: null, about: null, date: subject.startsWith("Visit") ? null : null, time: null, endTime: null, reference: null, dueTime: null, dueEndTime: null, ...task };
  };
}

async function connect(old: string[] = []): Promise<Json> {
  // The shop's mail in the inbox before connecting lets it in.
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

describe("notifications' label renamed to Updates", () => {
  test("in place at the first sync: the same label, the old mail still a notification", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const inbox = await connect([old.id]);
    assert.equal(labelId("Usual Mail/Updates"), old.id, "renamed, not made anew");
    assert.equal(labelId("Usual Mail/Notifications"), undefined);
    assert.deepEqual(labels("Welcome"), sorted(["INBOX", "Usual Mail/Updates"]));
    assert.equal((await w.thread("Welcome")).category, "notification", "read back as a notification");
    const parcel = await deliver(inbox, "Out for delivery");
    assert.equal(parcel.category, "notification");
    assert.deepEqual(labels("Out for delivery"), sorted(["INBOX", "UNREAD", "Usual Mail/Updates"]));
    assert.equal(fake.requests.filter((r) => r.method === "PATCH").length, 1);
  });
});

describe("the Tasks label", () => {
  test("on while a task is open, beside the category's; checking it archives it and takes it off; never trashed", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up your parcel");
    assert.equal(thread.task?.kind, "todo");
    assert.deepEqual(labels("Pick up your parcel"), sorted(["INBOX", "UNREAD", "Usual Mail/Tasks", "Usual Mail/Updates"]));
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "done" } } });
    await w.idle();
    assert.deepEqual(labels("Pick up your parcel"), sorted(["UNREAD", "Usual Mail/Updates"]), "archived, the Tasks label off, the category's kept");
    assert.ok(fake.requests.every((r) => !r.path.endsWith("/trash")));
  });

  test("Not a task takes it off and leaves the thread where it is", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up another parcel");
    await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action: { kind: "not_task" } } });
    await w.idle();
    assert.deepEqual(labels("Pick up another parcel"), sorted(["INBOX", "UNREAD", "Usual Mail/Updates"]));
  });

  test("added in Gmail: a task, the person's, logged as a miss by the mailbox; taken off in Gmail: no task, a false one", async () => {
    const inbox = await connect();
    const plain = await deliver(inbox, "Your order shipped");
    assert.equal(plain.task, undefined);
    const tasks = labelId("Usual Mail/Tasks") ?? fake.mailbox.createLabel("Usual Mail/Tasks", {})!.id;
    fake.mailbox.modify(message("Your order shipped"), [tasks], []);
    await w.sync(inbox.id);
    const added = await w.thread("Your order shipped");
    assert.deepEqual(added.task, { kind: "todo", action: null, due: null, source: "person" });
    let log = (await w.ok("GET", "/v1/corrections")).items;
    assert.deepEqual(log.map((row: Json) => [row.kind, row.by]), [["task_missed", "mailbox"]]);
    const aiTask = await deliver(inbox, "Pick up at the locker");
    assert.equal(aiTask.task?.source, "ai");
    fake.mailbox.modify(message("Pick up at the locker"), [], [labelId("Usual Mail/Tasks")!]);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Pick up at the locker")).task, undefined);
    log = (await w.ok("GET", "/v1/corrections")).items;
    assert.deepEqual(log.map((row: Json) => [row.kind, row.by]), [["task_false", "mailbox"], ["task_missed", "mailbox"]]);
    assert.deepEqual(labels("Pick up at the locker"), sorted(["INBOX", "UNREAD", "Usual Mail/Updates"]), "the server doesn't put it back");
  });

  test("an appointment whose day has passed loses the label after a sync", async () => {
    const inbox = await connect();
    const visit = await deliver(inbox, "Visit at the depot");
    const day = new Date(w.clock.now()).toISOString().slice(0, 10);
    // Dated today by a person's own details, so the day can pass.
    await w.ok("POST", "/v1/actions", { body: { threadIds: [visit.id], action: { kind: "task", task: { kind: "appointment", due: { date: day, time: null, endTime: null } } } } });
    await w.idle();
    assert.ok(labels("Visit at the depot").includes("Usual Mail/Tasks"));
    w.clock.advance(2 * DAY);
    await w.sync(inbox.id);
    await w.idle();
    assert.ok(!labels("Visit at the depot").includes("Usual Mail/Tasks"), "past: the label goes");
    assert.equal((await w.thread("Visit at the depot")).task?.kind, "appointment", "the task stays on the thread; apps leave it out by date");
  });
});
