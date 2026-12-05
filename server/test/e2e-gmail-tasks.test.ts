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
import { sql } from "drizzle-orm";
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
  test("a rename the server couldn't keep isn't made: the old name is used, logged once, and renamed when the inbox next opens (the narrow review of 7b8d1a6)", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    await w.host.db.run(sql`CREATE TRIGGER refuse_label BEFORE UPDATE OF notification_label ON inboxes BEGIN SELECT RAISE(ABORT, 'refused for the test'); END`);
    await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Welcome", messageId: id("welcome") }), ["INBOX", old.id]);
    const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
    await w.idle();
    await w.sync(inbox.id);
    const kept = async () => (await w.host.db.get<{ label: string | null }>(sql`SELECT notification_label AS label FROM inboxes`))!.label;
    assert.deepEqual([labelId("Usual Mail/Notifications"), labelId("Usual Mail/Updates"), await kept()], [old.id, undefined, null]);
    assert.equal(fake.requests.filter((r) => r.method === "PATCH").length, 0, "never renamed, so never renamed back");
    assert.equal((await w.thread("Welcome")).category, "notification", "the sync went on, the old label read as notifications");
    assert.equal(w.infos.filter((line) => line.startsWith("Couldn't keep which label")).length, 1, "logged once");
    assert.deepEqual(w.errors, []);
    await w.host.db.run(sql`DROP TRIGGER refuse_label`);
    // Paused and resumed: its provider closes and opens again.
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: true } });
    await w.idle();
    await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { paused: false } });
    await w.idle();
    await w.sync(inbox.id);
    assert.deepEqual([labelId("Usual Mail/Updates"), await kept()], [old.id, "updates"], "renamed in place once the inbox opened again");
    assert.equal((await w.thread("Welcome")).category, "notification");
  });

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

describe("which label holds notifications, and the rename back (the review of 1972de6)", () => {
  test("a person's own Usual Mail/Updates beside the old label is never adopted: the old name kept, logged once", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const theirs = fake.mailbox.createLabel("Usual Mail/Updates", {})!;
    await fake.deliver(rawMail({ from: "Dana Whitfield <dana@lumen.example>", to: ADDRESS, subject: "Filed by me", messageId: id("filed") }), ["INBOX", theirs.id]);
    const inbox = await connect([old.id]);
    assert.equal(fake.requests.filter((r) => r.method === "PATCH").length, 0, "no rename onto their label");
    assert.equal((await w.thread("Filed by me")).category === "notification", false, "their filing isn't read as notifications");
    assert.deepEqual((await w.ok("GET", "/v1/corrections")).items, [], "no correction blamed on the AI");
    assert.equal(w.infos.filter((line) => line.includes("keeps Usual Mail/Notifications")).length, 1);
    const parcel = await deliver(inbox, "Out for delivery");
    assert.equal(parcel.category, "notification");
    assert.deepEqual(labels("Out for delivery"), sorted(["INBOX", "UNREAD", "Usual Mail/Notifications"]));
  });

  test("rename back before an older version: renamed in place, then kept so; merged when the old name was made again", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const inbox = await connect([old.id]);
    assert.equal(labelId("Usual Mail/Updates"), old.id);
    const back = await w.ok("PUT", "/v1/labels/notifications", { body: { use: "notifications" } });
    assert.deepEqual(back, { use: "notifications", inboxes: [{ inboxId: inbox.id, outcome: "renamed", moved: 0 }] });
    assert.equal(labelId("Usual Mail/Notifications"), old.id, "the same label, renamed back");
    const patches = fake.requests.filter((r) => r.method === "PATCH").length;
    const parcel = await deliver(inbox, "Out for delivery");
    assert.deepEqual(labels("Out for delivery"), sorted(["INBOX", "UNREAD", "Usual Mail/Notifications"]), "written under the old name");
    assert.equal(parcel.category, "notification");
    assert.equal(fake.requests.filter((r) => r.method === "PATCH").length, patches, "never renamed forward again by itself");
    // Forward again when asked, then an older server's own old label in the way of going back: merged, nothing lost.
    const forward = await w.ok("PUT", "/v1/labels/notifications", { body: { use: "updates" } });
    assert.equal(forward.inboxes[0].outcome, "renamed");
    const remade = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    const again = await w.ok("PUT", "/v1/labels/notifications", { body: { use: "notifications" } });
    assert.deepEqual(again.inboxes[0], { inboxId: inbox.id, outcome: "merged", moved: 2 });
    assert.equal(labelId("Usual Mail/Updates"), undefined);
    assert.deepEqual(labels("Welcome"), sorted(["INBOX", "Usual Mail/Notifications"]));
    assert.equal(labelId("Usual Mail/Notifications"), remade.id);
    await w.sync(inbox.id);
    assert.equal((await w.thread("Welcome")).category, "notification", "still notifications after the move");
    const agent = await w.agent([inbox.id]);
    assert.equal((await w.call("PUT", "/v1/labels/notifications", { token: agent, body: { use: "notifications" } })).status, 403, "a person's only");
  });

  test("a refused rename is logged once and tried again at the next opening; the old name used meanwhile", async () => {
    const old = fake.mailbox.createLabel("Usual Mail/Notifications", {})!;
    fake.refuseLabelRename = 403;
    const inbox = await connect([old.id]);
    await deliver(inbox, "Out for delivery");
    await w.sync(inbox.id);
    assert.equal(w.infos.filter((line) => line.startsWith("Gmail refused to rename")).length, 1);
    assert.deepEqual(labels("Out for delivery"), sorted(["INBOX", "UNREAD", "Usual Mail/Notifications"]));
    assert.equal((await w.host.db.get<{ label: string | null }>(sql`SELECT notification_label AS label FROM inboxes`))!.label, null,
      "reported before the rename, then taken back: undecided, so the next opening tries again");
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

  test("the AI's newer answer with no task takes it off: a task ending without an action is written back too", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up the boots");
    assert.ok(labels("Pick up the boots").includes("Usual Mail/Tasks"));
    const read = w.models.extract!;
    w.models.extract = (request) => ({ ...(read(request) as object), task: null, action: null, dueDate: null });
    await fake.deliver(rawMail({ from: SHOP, to: ADDRESS, subject: "Collected: the boots", messageId: id("collected"), inReplyTo: message("Pick up the boots").raw.toString("latin1").match(/Message-ID: <([^>]+)>/)![1], headers: { "Auto-Submitted": "auto-generated" } }));
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.thread("Pick up the boots")).task, undefined);
    assert.equal((await w.ok("GET", `/v1/threads/${thread.id}`)).task, undefined);
    assert.ok(!labels("Pick up the boots").includes("Usual Mail/Tasks"), "the label goes with the task");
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

  test("archived in Gmail with the label taken off at once: done only, no \"Not a task\", no correction", async () => {
    const inbox = await connect();
    const thread = await deliver(inbox, "Pick up the parcel today");
    assert.equal(thread.task?.source, "ai");
    fake.mailbox.modify(message("Pick up the parcel today"), [], ["INBOX", labelId("Usual Mail/Tasks")!]);
    await w.sync(inbox.id);
    const after = await w.ok("GET", `/v1/threads/${thread.id}`);
    assert.equal(after.thread.done, true);
    assert.equal(after.thread.task?.source, "ai", "no choice made: the AI's task stays, out of sight while done");
    assert.deepEqual((await w.ok("GET", "/v1/corrections")).items, []);
  });

  test("added in Gmail to a screened stranger's thread: no correction, the label kept, shown once let in", async () => {
    const inbox = await connect();
    await fake.deliver(rawMail({ from: "Sam <sam@stranger.example>", to: ADDRESS, subject: "Call me", messageId: id("stranger") }));
    await w.sync(inbox.id);
    const stranger = await w.thread("Call me");
    assert.equal(stranger.screened, true);
    const tasks = labelId("Usual Mail/Tasks") ?? fake.mailbox.createLabel("Usual Mail/Tasks", {})!.id;
    fake.mailbox.modify(message("Call me"), [tasks], []);
    await w.sync(inbox.id);
    await w.idle();
    assert.equal((await w.thread("Call me")).task, undefined, "never shown on a screened thread");
    assert.deepEqual((await w.ok("GET", "/v1/corrections")).items, [], "the AI missed nothing there");
    assert.ok(labels("Call me").includes("Usual Mail/Tasks"), "the person's label kept");
    await w.ok("POST", "/v1/actions", { body: { threadIds: [stranger.id], action: { kind: "allow_sender" } } });
    await w.idle();
    assert.equal((await w.thread("Call me")).task?.source, "person", "their choice shows once the sender is let in");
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
