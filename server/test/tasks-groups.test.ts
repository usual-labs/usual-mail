// Only a notification group's newest thread carries the AI's task (the coordinator's rule of 2026-12-05; docs/contract.md,
// "Tasks"): the real server and Gmail provider against mail's fake of Gmail. A check-up confirmed at 12:00, then moved
// to 09:40: the confirmation's task is superseded (not served, out of the Tasks list and its count, its Tasks label
// taken off), and archiving, trashing or snoozing the move alone doesn't bring it back; the confirmation snoozed and
// back leaves the group's row in Tasks by core's rules, as counts.tasks says. A person's own task on the older
// thread stays. A "parcel collected" ends the pickup's task. The order the AI reads them in doesn't matter, a removed
// newest brings nothing back, and nothing about a superseded task is a correction.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { createGmailProvider } from "@usualmail/mail";
import { FakeGmail } from "@usualmail/mail/testing";
import { tabRows, type ActionInput, type TabThread } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { threads } from "../src/db/index.ts";
import { subjectOf } from "./e2e/ai.ts";
import { rawMail } from "./e2e/imap-server.ts";
import { DAY, startWorld, type Json, type World } from "./e2e/world.ts";

const ADDRESS = "me@gmail.example";
const DENTIST = "Moor Dental <appointments@moordental.example>";
const PARCELS = "Parcelway <notices@parcelway.example>";
const HOUR = 60 * 60 * 1000;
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

let next = 0;
const id = (name: string) => `${name}-${++next}@groups.example`;
const message = (subject: string) => [...fake.mailbox.messages.values()].find((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))!;
function labels(subject: string): string[] {
  return [...message(subject).labelIds].map((labelId) => fake.mailbox.labels.get(labelId)?.name ?? labelId).filter((name) => !name.startsWith("CATEGORY_")).sort();
}
const hasTasksLabel = (subject: string) => labels(subject).includes("Usual Mail/Tasks");
const row = async (threadId: string) => (await w.host.db.select().from(threads).where(eq(threads.id, threadId)).get())!;
const listed = async () => (await w.ok("GET", "/v1/tasks")).items.map((item: Json) => item.subject).sort();
const tasksCount = async () => (await w.ok("GET", "/v1/counts")).all.tasks;
const act = (threadId: string, action: ActionInput) => w.ok("POST", "/v1/actions", { body: { threadIds: [threadId], action } });

const CONFIRMED = "Your check-up is confirmed";
const MOVED = "Your check-up was moved";
const PICKUP = "Your parcel is ready for pickup";
const COLLECTED = "Your parcel was collected";
/** The check-up's day, ten days after the world's clock, as the mail writes it and as YYYY-MM-DD. */
let day: { iso: string; words: string };

/** The AI: everything a notification; events and tasks by subject. */
function program(): void {
  const date = new Date(w.clock.now() + 10 * DAY);
  day = { iso: date.toISOString().slice(0, 10), words: date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) };
  const none = { task: null, action: null, dueDate: null, dueTime: null, dueEndTime: null };
  const answers: Record<string, Record<string, unknown>> = {
    [CONFIRMED]: { status: "Appointment confirmed", about: "Check-up with Dr. Moor", date: day.iso, time: "12:00", task: "appointment", action: "Check-up with Dr. Moor", dueDate: day.iso, dueTime: "12:00", dueEndTime: null },
    [MOVED]: { status: "Appointment moved", about: "Check-up with Dr. Moor", date: day.iso, time: "09:40", task: "appointment", action: "Check-up with Dr. Moor", dueDate: day.iso, dueTime: "09:40", dueEndTime: null },
    [PICKUP]: { status: "Ready for pickup", about: "Parcel", reference: "PW 4471 2093", ...none, task: "todo", action: "Pick up parcel" },
    [COLLECTED]: { status: "Collected", about: "Parcel", reference: "PW 4471 2093", ...none },
  };
  w.models.choose = () => "notification";
  w.models.extract = (request) => {
    const subject = subjectOf(request.data);
    return { summary: subject, status: null, about: null, date: null, time: null, endTime: null, reference: null, ...none, ...answers[subject] };
  };
}

async function connect(): Promise<Json> {
  // Each sender's mail in the inbox before connecting lets them in.
  for (const from of [DENTIST, PARCELS]) await fake.deliver(rawMail({ from, to: ADDRESS, subject: `Welcome from ${from.split(" ")[0]}`, messageId: id("welcome") }), ["INBOX"]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Gmail", color: "#1F8A5B", provider: "gmail", credentials: fake.credentials, trust: "act_with_undo" } });
  await w.idle();
  program();
  await w.ok("PATCH", "/v1/ai", { body: { credentials: { kind: "gateway", gateway: "vercel", apiKey: "vck_made-up-e2e-key-4a1b" } } });
  await w.idle();
  return inbox;
}

const TEXTS: Record<string, () => string> = {
  [CONFIRMED]: () => `Your check-up with Dr. Moor is confirmed for ${day.words} at 12:00.`,
  [MOVED]: () => `Your check-up with Dr. Moor on ${day.words} moved from 12:00 to 9:40.`,
  [PICKUP]: () => "Your parcel PW-4471-2093 is ready for pickup at the locker.",
  [COLLECTED]: () => "Your parcel PW-4471-2093 was collected. Thank you.",
};

/** Delivers mail `hoursAgo` hours before the world's clock, then syncs unless told not to. */
async function deliver(inbox: Json, subject: string, hoursAgo: number, options: { sync?: boolean } = {}): Promise<void> {
  const from = subject.includes("parcel") ? PARCELS : DENTIST;
  await fake.deliver(rawMail({ from, to: ADDRESS, subject, messageId: id(subject.replace(/\W+/g, "-")), body: TEXTS[subject]!(), date: new Date(w.clock.now() - hoursAgo * HOUR), headers: { "Auto-Submitted": "auto-generated" } }));
  if (options.sync !== false) {
    await w.sync(inbox.id);
    await w.idle();
  }
}

describe("only a notification group's newest thread carries the AI's task", () => {
  for (const [how, action] of [
    ["archived", { kind: "done" }],
    ["trashed", { kind: "trash" }],
    ["snoozed", { kind: "come_back", at: "" }],
  ] as const) {
    test(`the check-up moved: the confirmation's task goes, and stays gone when the move is ${how} alone`, async () => {
      const inbox = await connect();
      await deliver(inbox, CONFIRMED, 3);
      const confirmed = await w.thread(CONFIRMED);
      assert.deepEqual([confirmed.task?.source, confirmed.task?.due?.time], ["ai", "12:00"]);
      assert.ok(hasTasksLabel(CONFIRMED));
      await deliver(inbox, MOVED, 1);
      const moved = await w.thread(MOVED);
      assert.equal(moved.event?.group, (await w.thread(CONFIRMED)).event?.group, "one group");
      assert.deepEqual([moved.task?.due?.time, (await w.thread(CONFIRMED)).task], ["09:40", undefined], "the older task superseded");
      assert.deepEqual([hasTasksLabel(MOVED), hasTasksLabel(CONFIRMED)], [true, false], "its label taken off");
      assert.deepEqual([await listed(), await tasksCount()], [[MOVED], 1]);
      assert.ok(w.infos.includes(`AI task for ${confirmed.id} superseded by ${moved.id}, newer in its group`));

      await act(moved.id, action.kind === "come_back" ? { kind: "come_back", at: new Date(w.clock.now() + 3 * DAY).toISOString() } : action);
      await w.idle();
      await w.sync(inbox.id);
      await w.idle();
      const older = await w.thread(CONFIRMED);
      assert.deepEqual([older.task, older.done, await listed(), await tasksCount()], [undefined, false, [], 0], "no stale 12:00 back in Tasks");
      assert.equal(hasTasksLabel(CONFIRMED), false);
      const updates = (await w.ok("GET", "/v1/categories/notification")).items.map((item: Json) => item.subject);
      assert.ok(updates.includes(CONFIRMED), "an ordinary notification in Updates");
      assert.deepEqual((await w.ok("GET", "/v1/corrections")).items, [], "superseding is no correction");
    });
  }

  test("the older thread snoozed and back: core's rows over the server's lists show the move's task, as counts.tasks says", async () => {
    const inbox = await connect();
    await deliver(inbox, CONFIRMED, 3);
    await deliver(inbox, MOVED, 1);
    const [confirmed, moved] = [await w.thread(CONFIRMED), await w.thread(MOVED)];
    await act(confirmed.id, { kind: "come_back", at: new Date(w.clock.now() + 2 * HOUR).toISOString() });
    await w.idle();
    w.clock.advance(3 * HOUR);
    await w.idle();
    const updates: TabThread[] = (await w.ok("GET", "/v1/categories/notification")).items.filter((item: Json) => item.inboxId === inbox.id);
    const tasks: TabThread[] = (await w.ok("GET", "/v1/tasks")).items;
    assert.ok(updates.some((item) => item.id === confirmed.id && item.comeBackAt), "back in Updates' list, its come-back time passed");
    const rows = tabRows(updates, tasks, new Date(w.clock.now()).toISOString().slice(0, 10));
    const group = rows.tasks.find((row) => row.threads.some((thread) => thread.id === moved.id));
    assert.deepEqual([group?.threads.map((thread) => thread.id), group?.carrier?.id, group?.carrier?.task?.due?.time], [[confirmed.id, moved.id], moved.id, "09:40"],
      "the group in Tasks, its mails by arrival, its task the move's");
    assert.ok(!rows.updates.some((row) => row.threads.some((thread) => thread.id === confirmed.id || thread.id === moved.id)), "and out of Updates");
    assert.equal(rows.tasks.length, await tasksCount(), "counts.tasks equals the rows the tab shows");
  });

  test("read in either order: whichever the AI reads last, only the newest keeps its task", async () => {
    const inbox = await connect();
    await deliver(inbox, MOVED, 1, { sync: false });
    await deliver(inbox, CONFIRMED, 3, { sync: false });
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual([(await w.thread(MOVED)).task?.due?.time, (await w.thread(CONFIRMED)).task], ["09:40", undefined]);
    assert.deepEqual([hasTasksLabel(MOVED), hasTasksLabel(CONFIRMED)], [true, false]);
  });

  test("a person's own task on the older thread stays as it was, with its label", async () => {
    const inbox = await connect();
    await deliver(inbox, CONFIRMED, 3);
    const confirmed = await w.thread(CONFIRMED);
    await act(confirmed.id, { kind: "task" });
    await w.idle();
    await deliver(inbox, MOVED, 1);
    const older = await w.thread(CONFIRMED);
    assert.deepEqual([older.task?.source, older.task?.action, older.task?.due?.time], ["person", "Check-up with Dr. Moor", "12:00"], "the AI's words it took stay");
    assert.ok(hasTasksLabel(CONFIRMED));
    assert.equal((await row(confirmed.id)).taskAi?.superseded, true, "the AI's own task is superseded beneath it");
    assert.deepEqual(await listed(), [MOVED, CONFIRMED].sort());
  });

  test("\"Not a task\" on a superseded older thread logs no correction", async () => {
    const inbox = await connect();
    await deliver(inbox, CONFIRMED, 3);
    await deliver(inbox, MOVED, 1);
    await act((await w.thread(CONFIRMED)).id, { kind: "not_task" });
    await w.idle();
    assert.deepEqual((await w.ok("GET", "/v1/corrections")).items, []);
  });

  test("a parcel collected ends the group's task, also once the collection is archived", async () => {
    const inbox = await connect();
    await deliver(inbox, PICKUP, 3);
    const pickup = await w.thread(PICKUP);
    assert.equal(pickup.task?.kind, "todo");
    assert.ok(hasTasksLabel(PICKUP));
    await deliver(inbox, COLLECTED, 1);
    const collected = await w.thread(COLLECTED);
    assert.equal(collected.event?.group, (await w.thread(PICKUP)).event?.group);
    assert.deepEqual([(await w.thread(PICKUP)).task, collected.task, await listed()], [undefined, undefined, []]);
    assert.equal(hasTasksLabel(PICKUP), false);
    await act(collected.id, { kind: "done" });
    await w.idle();
    assert.deepEqual([(await w.thread(PICKUP)).task, await listed(), await tasksCount()], [undefined, [], 0]);
  });

  test("the newest's mail gone: the older task doesn't come back (precision first)", async () => {
    const inbox = await connect();
    await deliver(inbox, CONFIRMED, 3);
    await deliver(inbox, MOVED, 1);
    fake.mailbox.delete(message(MOVED).id);
    await w.sync(inbox.id);
    await w.idle();
    assert.deepEqual([(await w.thread(CONFIRMED)).task, await listed(), hasTasksLabel(CONFIRMED)], [undefined, [], false]);
  });
});
