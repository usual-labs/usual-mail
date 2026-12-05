// Tasks through the server (docs/contract.md, "Tasks"; docs/contract-ai.md, "Tasks"): the AI's task read with a
// notification's event or a conversation's summary in the one summarize request, checked, served on the thread, listed
// in the Tasks list and counted; never on a screened thread; replaced by a newer answer, kept by an unusable one, gone
// when the thread leaves the category; logged by code, never content; and the one-off asking at a start.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import type { Inbox } from "@usualmail/core";
import type { ObjectRequest } from "../src/ai/models.ts";
import { TASK_AGAIN } from "../src/ai/ask-again.ts";
import { serverState, threads } from "../src/db/index.ts";
import { MailServer } from "../src/service/server.ts";
import { eq } from "drizzle-orm";
import { HOUR, historyFromKnown, KNOWN, makeServer, START, type TestServer } from "./helpers.ts";

let t: TestServer;
beforeEach(async () => {
  t = await makeServer();
});
afterEach(() => t.close());

const ago = (ms: number) => new Date(Date.parse(START) - ms).toISOString();
const SHOP = { name: "Parcelway", email: "notices@parcelway.example" };
const none = { task: null, action: null, dueDate: null, dueTime: null, dueEndTime: null };

async function connected(): Promise<Inbox> {
  // The shop's mail in the history lets it in, so its notifications aren't screened.
  const fromShop = { from: SHOP, subject: "Welcome", text: "Welcome.", date: ago(24 * HOUR), placement: { inInbox: false, category: "notification" as const } };
  return (await t.connect({ address: "me@tasks.example", history: [historyFromKnown, fromShop] })).inbox;
}

/** Notifications for machine-sent mail, conversations otherwise; each request answered by `answers[name]`. */
function answering(answers: { event?: (request: ObjectRequest) => unknown; conversation?: (request: ObjectRequest) => unknown }): void {
  t.models.choose = (request) => (request.data.includes("parcelway") ? "notification" : "conversation");
  const before = t.models.extract;
  t.models.extract = (request) => (request.name === "event" && answers.event ? answers.event(request)
    : request.name === "conversation" && answers.conversation ? answers.conversation(request) : before(request));
}

describe("the AI's task", () => {
  test("a notification's to-do comes with its event in one request, is served, listed and counted", async () => {
    const inbox = await connected();
    await t.aiOn();
    answering({ event: () => ({ summary: "Your parcel waits until 8 December", status: "Ready for pickup", about: "Parcel", date: null, time: null, endTime: null, reference: null, task: "todo", action: "Pick up parcel", dueDate: "2026-12-08", dueTime: null, dueEndTime: null }) });
    t.models.requests.length = 0;
    const thread = await t.receive(inbox, { from: SHOP, subject: "Ready for pickup", text: "Please pick it up by 08.12.2026.", automated: true });
    assert.deepEqual(t.models.requests.map((r) => r.kind), ["choose", "extract"], "no request of its own");
    assert.deepEqual(thread.task, { kind: "todo", action: "Pick up parcel", due: { date: "2026-12-08", time: null, endTime: null }, source: "ai" });
    assert.deepEqual((await t.server.tasks(t.person, {})).items.map((item) => item.id), [thread.id]);
    assert.equal((await t.server.counts(t.person)).all.tasks, 1);
    assert.ok((await t.server.category(t.person, "notification", {})).items.some((item) => item.id === thread.id), "the category list is unchanged: Updates leaves it out in the apps");
  });

  test("a conversation's request comes with its summary; Home keeps it", async () => {
    const inbox = await connected();
    await t.aiOn();
    answering({ conversation: () => ({ summary: "Asks you to sign the contract by Friday.", task: "request", action: "Sign the contract", dueDate: null, dueTime: null, dueEndTime: null }) });
    const thread = await t.receive(inbox, { from: KNOWN, subject: "Contract", text: "Could you sign the contract?" });
    assert.equal(thread.summary, "Asks you to sign the contract by Friday.");
    assert.deepEqual(thread.task, { kind: "request", action: "Sign the contract", due: null, source: "ai" });
    assert.deepEqual((await t.server.home(t.person, {})).items.map((item) => item.id).includes(thread.id), true);
    assert.equal((await t.server.tasks(t.person, {})).items.length, 1);
  });

  test("what the checks drop leaves no task, logged by code and never with content", async () => {
    const inbox = await connected();
    await t.aiOn();
    answering({ event: () => ({ summary: "A sale", status: "Sale ending", about: "Winter sale", date: null, time: null, endTime: null, reference: null, task: "todo", action: "Shop the WINTERSECRET sale", dueDate: null, dueTime: null, dueEndTime: null }) });
    const thread = await t.receive(inbox, { from: SHOP, subject: "Sale", text: "Act now!", automated: true });
    assert.equal(thread.task, undefined);
    const lines = t.infos.filter((line) => line.startsWith("AI task"));
    assert.deepEqual(lines, [`AI task for ${thread.id} dropped task: marketing`]);
    assert.ok(!t.infos.some((line) => line.includes("WINTERSECRET")), "never the answer's words");
  });

  test("never on a screened thread; served once its sender is let in", async () => {
    const inbox = await connected();
    await t.aiOn();
    answering({ conversation: () => ({ summary: "Asks you to call back.", task: "request", action: "Call the office", dueDate: null, dueTime: null, dueEndTime: null }) });
    const stranger = { name: "Sam", email: "sam@stranger.example" };
    const thread = await t.receive(inbox, { from: stranger, subject: "Call me", text: "Please call the office." });
    assert.equal(thread.screened, true);
    assert.equal(thread.task, undefined, "a stranger's request gets no task mark in Screening");
    assert.equal((await t.server.tasks(t.person, {})).items.length, 0);
    const [letIn] = (await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "allow_sender" } })).threads;
    assert.equal(letIn!.task?.action, "Call the office");
  });

  test("a newer answer replaces the task whole; an unusable one keeps it; leaving the category takes it away", async () => {
    const inbox = await connected();
    await t.aiOn();
    let next: unknown = { summary: "Waits", status: "Ready for pickup", about: "Parcel", date: null, time: null, endTime: null, reference: null, task: "todo", action: "Pick up parcel", dueDate: null, dueTime: null, dueEndTime: null };
    answering({ event: () => next });
    const first = await t.receive(inbox, { from: SHOP, subject: "Parcel", text: "Pick it up.", messageId: "p1@parcelway.example", automated: true });
    assert.equal(first.task?.action, "Pick up parcel");
    next = null;
    const kept = await t.receive(inbox, { from: SHOP, subject: "Parcel", text: "Reminder.", inReplyTo: "p1@parcelway.example", messageId: "p2@parcelway.example", automated: true });
    assert.equal(kept.task?.action, "Pick up parcel", "an unusable answer keeps the task");
    next = { summary: "Collected", status: "Collected", about: "Parcel", date: null, time: null, endTime: null, reference: null, ...none };
    const done = await t.receive(inbox, { from: SHOP, subject: "Parcel", text: "You collected it.", inReplyTo: "p2@parcelway.example", messageId: "p3@parcelway.example", automated: true });
    assert.equal(done.task, undefined, "a newer answer with no task ends the AI's");
    next = { summary: "Waits", status: "Ready for pickup", about: "Parcel", date: null, time: null, endTime: null, reference: null, task: "todo", action: "Pick up parcel", dueDate: null, dueTime: null, dueEndTime: null };
    const again = await t.receive(inbox, { from: SHOP, subject: "Parcel", text: "Another one waits.", inReplyTo: "p3@parcelway.example", messageId: "p4@parcelway.example", automated: true });
    assert.equal(again.task?.kind, "todo");
    const [moved] = (await t.server.act(t.person, { threadIds: [again.id], action: { kind: "categorize", category: "newsletter" } })).threads;
    assert.equal(moved!.task, undefined, "a newsletter has no AI task");
    const row = await t.host.db.select().from(threads).where(eq(threads.id, again.id)).get();
    assert.equal(row!.taskAi, null);
  });
});

describe("asking existing mail once for its task", () => {
  test("not-done notifications and conversations of the last 90 days, once; only the task is taken", async () => {
    const inbox = await connected();
    await t.aiOn();
    answering({
      event: () => ({ summary: "First summary", status: "Ready for pickup", about: "Parcel", date: null, time: null, endTime: null, reference: null, ...none }),
      conversation: () => ({ summary: "First conversation summary", ...none }),
    });
    const notice = await t.receive(inbox, { from: SHOP, subject: "Parcel", text: "Pick it up by 08.12.2026.", date: ago(HOUR), automated: true });
    const chat = await t.receive(inbox, { from: KNOWN, subject: "Contract", text: "Could you sign it?", date: ago(HOUR) });
    const old = await t.receive(inbox, { from: KNOWN, subject: "Old one", text: "Could you sign it?", date: ago(100 * 24 * HOUR) });
    assert.deepEqual([notice.task, chat.task], [undefined, undefined]);
    // A store from before this build: the marker not yet set. A restart asks.
    await t.server.stop();
    await t.host.db.update(serverState).set({ tasksAskedAgain: null });
    answering({
      event: () => ({ summary: "A new summary", status: "Something else", about: "Other", date: null, time: null, endTime: null, reference: null, task: "todo", action: "Pick up parcel", dueDate: "2026-12-08", dueTime: null, dueEndTime: null }),
      conversation: () => ({ summary: "A new summary", task: "request", action: "Sign the contract", dueDate: null, dueTime: null, dueEndTime: null }),
    });
    t.models.requests.length = 0;
    const server = await MailServer.create(t.host, { providers: t.providers, models: t.models });
    await server.start();
    await server.whenIdle();
    assert.equal(t.models.sent("extract").length, 3, "the shop's welcome, the parcel and the contract, one request each; the old one is outside the window");
    const [n, c, o] = await Promise.all([notice, chat, old].map(async (thread) => (await server.thread(t.person, thread.id)).thread));
    assert.deepEqual([n!.task?.action, n!.summary, n!.event?.status], ["Pick up parcel", "First summary", "Ready for pickup"], "only the task is taken");
    assert.deepEqual([c!.task?.action, c!.summary], ["Sign the contract", "First conversation summary"]);
    assert.equal(o!.task, undefined);
    assert.ok(t.infos.includes("The AI is asked about the tasks of 3 threads"));
    assert.equal((await t.host.db.select().from(serverState).get())!.tasksAskedAgain, TASK_AGAIN);
    await server.stop();
    t.models.requests.length = 0;
    const third = await MailServer.create(t.host, { providers: t.providers, models: t.models });
    await third.start();
    await third.whenIdle();
    assert.equal(t.models.requests.length, 0, "once per store");
    await third.stop();
  });
});
