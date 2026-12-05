// The corrections log (docs/contract-ai.md, "Corrections"; the owner's request of 2026-12-05): exactly one row for each
// way a person, their agent or the mailbox overrides the AI (a false task, a missed one, a task changed, a category
// moved by an action, by undoing the AI's record or by a label at the provider), none when the change agrees with the AI,
// when the AI changes its own mind, or for a rule; what the AI had said kept with its model and words' version; ids and
// the AI's own values only; person only; kept to its limits; a summary of the period.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { CORRECTIONS_KEPT_DAYS, CORRECTIONS_KEPT_MAX, ServiceError, type Inbox, type Thread } from "@usualmail/core";
import { CATEGORY_PROMPT_VERSION } from "../src/ai/prompt.ts";
import { TASK_PROMPT_VERSION } from "../src/ai/task-prompt.ts";
import { aiCorrections } from "../src/db/index.ts";
import { DAY, historyFromKnown, KNOWN, makeServer, type TestServer } from "./helpers.ts";

let t: TestServer;
beforeEach(async () => {
  t = await makeServer();
});
afterEach(() => t.close());

const AI_TASK = { summary: "Asks you to sign the contract.", task: "request", action: "Sign the contract", dueDate: null, dueTime: null, dueEndTime: null };
const NO_TASK = { summary: "Says hello.", task: null, action: null, dueDate: null, dueTime: null, dueEndTime: null };

async function thread(answer: unknown, category = "conversation"): Promise<{ inbox: Inbox; thread: Thread }> {
  const { inbox } = await t.connect({ address: "me@fixes.example", history: [historyFromKnown] });
  await t.aiOn();
  t.models.choose = () => category;
  t.models.extract = () => answer;
  const received = await t.receive(inbox, { from: KNOWN, subject: `About ${category}`, text: "Could you sign the contract?", messageId: `${category}@lumen.example` });
  return { inbox, thread: received };
}
const log = async () => (await t.server.corrections(t.person, {})).items;

describe("task corrections", () => {
  test("Not a task on the AI's task: one row, the AI's task kept with its model and words' version", async () => {
    const { thread: th } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "not_task" } });
    const [row, ...rest] = await log();
    assert.equal(rest.length, 0);
    assert.deepEqual({ ...row, id: undefined, at: undefined }, {
      id: undefined, at: undefined, inboxId: th.inboxId, threadId: th.id, kind: "task_false", by: "person", actor: t.person.actor,
      category: "conversation", ai: { task: { kind: "request", action: "Sign the contract", due: null } }, to: { task: null },
      model: "fake/summarize", prompt: TASK_PROMPT_VERSION,
    });
  });

  test("Add to Tasks where the AI read none: a miss; changing the AI's task: a change; agreeing with it: nothing", async () => {
    const { thread: missed } = await thread(NO_TASK);
    await t.server.act(t.person, { threadIds: [missed.id], action: { kind: "task" } });
    assert.deepEqual((await log()).map((row) => [row.kind, row.ai, row.to]), [["task_missed", { task: null }, { task: { kind: "todo", action: null, due: null } }]]);
    await t.close();
    t = await makeServer();
    const { thread: read } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [read.id], action: { kind: "task" } });
    assert.deepEqual(await log(), [], "adding what the AI already read agrees with it");
    await t.server.act(t.person, { threadIds: [read.id], action: { kind: "task", task: { due: { date: "2026-12-09", time: null, endTime: null } } } });
    assert.deepEqual((await log()).map((row) => [row.kind, row.to]), [["task_changed", { task: { kind: "request", action: "Sign the contract", due: { date: "2026-12-09", time: null, endTime: null } } }]]);
  });

  test("an agent's correction is the agent's; one only proposed counts once approved", async () => {
    const { inbox, thread: th } = await thread(AI_TASK);
    await t.server.updateInbox(t.person, inbox.id, { agentAccess: true, trust: "suggest" });
    const agent = await t.agent([inbox.id], "Helper");
    const proposed = await t.server.act(agent.caller, { threadIds: [th.id], action: { kind: "not_task" }, reason: "Not really" });
    assert.deepEqual(await log(), []);
    await t.server.approve(t.person, [proposed.records[0]!.id]);
    assert.deepEqual((await log()).map((row) => [row.kind, row.by, row.actor]), [["task_false", "agent", agent.caller.actor]]);
  });

  test("no row for the AI changing its own mind, a rule, or undoing a person's choice", async () => {
    const { inbox, thread: th } = await thread(AI_TASK);
    t.models.extract = () => NO_TASK;
    await t.receive(inbox, { from: KNOWN, subject: "About conversation", text: "Never mind.", inReplyTo: "conversation@lumen.example" });
    const choice = await t.server.act(t.person, { threadIds: [th.id], action: { kind: "task" } });
    assert.equal((await log()).length, 1, "a miss: the AI's newest answer had none");
    await t.server.undo(t.person, choice.records[0]!.id);
    assert.equal((await log()).length, 0, "undone, the correction never stood: its row goes with its record");
    await t.server.createRule(t.person, { inboxId: inbox.id, text: "Tasks from Dana", match: { from: KNOWN.email }, then: [{ kind: "task" }] });
    await t.receive(inbox, { from: KNOWN, subject: "Something new", text: "Hello" });
    assert.equal((await log()).length, 0, "a rule's doing isn't one");
  });
});

describe("category corrections", () => {
  test("a person moving the AI's category: one row with the AI's category, its model and words' version", async () => {
    const { thread: th } = await thread(NO_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "categorize", category: "newsletter" } });
    const [row] = await log();
    assert.deepEqual([row!.kind, row!.ai, row!.to, row!.model, row!.prompt, row!.category], ["category", { category: "conversation" }, { category: "newsletter" }, "fake/categorize", CATEGORY_PROMPT_VERSION, "conversation"]);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "categorize", category: "receipt" } });
    assert.equal((await log()).length, 1, "the person's own category changed again is no correction of the AI");
  });

  test("the same category agrees: none; undoing the AI's record corrects it: one", async () => {
    const { thread: th } = await thread(NO_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "categorize", category: "conversation" } });
    assert.deepEqual(await log(), []);
    await t.close();
    t = await makeServer();
    const { thread: other } = await thread(NO_TASK);
    const record = (await t.server.handled(t.person, { includeSilent: true })).items.find((item) => item.thread.id === other.id && item.record.actor.kind === "ai")!.record;
    await t.server.undo(t.person, record.id);
    assert.deepEqual((await log()).map((row) => [row.kind, row.ai, row.to]), [["category", { category: "conversation" }, { category: "unknown" }]]);
  });

  test("a label changed in the mailbox: by the mailbox, with no actor", async () => {
    const { inbox, thread: th } = await thread(NO_TASK, "notification");
    const mailbox = t.mailboxes.get(inbox.address)!;
    const message = mailbox.messages().find((m) => m.subject === "About notification")!;
    mailbox.update(message.ref, { placement: { category: "receipt" } });
    await t.sync(inbox);
    const [row] = await log();
    assert.deepEqual([row!.kind, row!.by, row!.actor, row!.ai, row!.to], ["category", "mailbox", undefined, { category: "notification" }, { category: "receipt" }]);
    assert.equal(row!.threadId, th.id);
  });
});

describe("the review of 1972de6", () => {
  test("Not a task, then Undo: no row", async () => {
    const { thread: th } = await thread(AI_TASK);
    const choice = await t.server.act(t.person, { threadIds: [th.id], action: { kind: "not_task" } });
    assert.equal((await log()).length, 1);
    await t.server.undo(t.person, choice.records[0]!.id);
    assert.deepEqual(await log(), []);
  });

  test("a changed task says which parts; the summary splits by kind and who", async () => {
    const { thread: th } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "task", task: { kind: "todo", due: { date: "2026-12-09", time: null, endTime: null } } } });
    const answer = await t.server.corrections(t.person, {});
    assert.deepEqual(answer.items[0]!.changed, ["kind", "due"]);
    assert.deepEqual(answer.summary.bySource, [{ kind: "task_changed", by: "person", count: 1 }]);
  });

  test("words and dates kept while the thread is held, cleared once it is gone; kind, who, what changed, model and words' version kept", async () => {
    const { inbox, thread: th } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "task", task: { action: "Sign it today", due: { date: "2026-12-09", time: null, endTime: null } } } });
    let [row] = await log();
    assert.deepEqual([row!.ai, row!.cleared], [{ task: { kind: "request", action: "Sign the contract", due: null } }, undefined]);
    const mailbox = t.mailboxes.get(inbox.address)!;
    for (const message of mailbox.messages().filter((m) => m.subject === "About conversation")) mailbox.remove(message.ref);
    await t.sync(inbox);
    [row] = await log();
    assert.deepEqual({ ai: row!.ai, to: row!.to, cleared: row!.cleared, changed: row!.changed, kind: row!.kind, by: row!.by, model: row!.model, prompt: row!.prompt }, {
      ai: { task: { kind: "request", action: null, due: null } },
      to: { task: { kind: "request", action: null, due: null } },
      cleared: true, changed: ["action", "due"], kind: "task_changed", by: "person", model: "fake/summarize", prompt: TASK_PROMPT_VERSION,
    });
    assert.doesNotMatch(JSON.stringify(await t.server.corrections(t.person, {})), /Sign/);
  });

  test("an inbox removed: its rows stay, cleared of words, and a person still reads them", async () => {
    const { inbox, thread: th } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "not_task" } });
    await t.server.removeInbox(t.person, inbox.id);
    const [row] = await log();
    assert.deepEqual([row!.kind, row!.inboxId, row!.cleared, row!.ai], ["task_false", inbox.id, true, { task: { kind: "request", action: null, due: null } }]);
  });
});

describe("reading the log", () => {
  test("person only; a period, pages, and a summary of the whole period; never mail", async () => {
    const { inbox, thread: th } = await thread(AI_TASK);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "not_task" } });
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "categorize", category: "newsletter" } });
    await t.server.updateInbox(t.person, inbox.id, { agentAccess: true });
    const agent = await t.agent([inbox.id], "Helper");
    await assert.rejects(t.server.corrections(agent.caller, {}), (error: unknown) => error instanceof ServiceError && error.code === "needs_person");
    const first = await t.server.corrections(t.person, { limit: 1 });
    assert.equal(first.items.length, 1);
    assert.ok(first.nextCursor);
    const second = await t.server.corrections(t.person, { limit: 1, cursor: first.nextCursor! });
    assert.deepEqual([first.items[0]!.kind, second.items[0]!.kind], ["category", "task_false"], "newest first");
    assert.equal(second.nextCursor, undefined);
    assert.deepEqual(first.summary.byKind, { task_false: 1, task_missed: 0, task_changed: 0, category: 1 });
    assert.deepEqual(first.summary.byCategoryPair, [{ from: "conversation", to: "newsletter", count: 1 }]);
    assert.deepEqual(first.summary.bySenderDomain, [{ domain: "lumen.example", count: 2 }]);
    assert.doesNotMatch(JSON.stringify(first), /Could you sign/, "no mail");
    const empty = await t.server.corrections(t.person, { until: "2026-01-01T00:00:00Z" });
    assert.deepEqual([empty.items, empty.summary.total], [[], 0]);
    await assert.rejects(t.server.corrections(t.person, { since: "yesterday" }), (error: unknown) => error instanceof ServiceError && error.code === "invalid");
  });

  test("kept for a year at most, and at most the newest 20,000", async () => {
    assert.deepEqual([CORRECTIONS_KEPT_DAYS, CORRECTIONS_KEPT_MAX], [365, 20_000]);
    const { inbox, thread: th } = await thread(AI_TASK);
    const now = Date.parse("2026-11-16T09:30:00Z");
    await t.host.db.insert(aiCorrections).values([
      { id: "cor_old", at: now - 366 * DAY, inboxId: inbox.id, threadId: th.id, kind: "category", by: "person", actor: null, category: "conversation", aiValue: { category: "conversation" }, newValue: { category: "newsletter" }, model: null, prompt: null },
      { id: "cor_keep", at: now - 300 * DAY, inboxId: inbox.id, threadId: th.id, kind: "category", by: "person", actor: null, category: "conversation", aiValue: { category: "conversation" }, newValue: { category: "receipt" }, model: null, prompt: null },
    ]);
    await t.server.act(t.person, { threadIds: [th.id], action: { kind: "not_task" } });
    const ids = (await t.host.db.select({ id: aiCorrections.id }).from(aiCorrections)).map((row) => row.id);
    assert.ok(!ids.includes("cor_old") && ids.includes("cor_keep") && ids.length === 2);
  });
});
