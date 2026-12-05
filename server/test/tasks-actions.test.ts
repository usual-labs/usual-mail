// A person's, an agent's and a rule's choice about a task (docs/contract.md, "Tasks"): "Add to Tasks" (`task`, with any
// details, which also brings a done thread back) and "Not a task" (`not_task`), through the action engine like every
// action: recorded, undoable, under the trust table for agents, winning over the AI's reading until changed.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { ServiceError, type Inbox, type Thread } from "@usualmail/core";
import { historyFromKnown, KNOWN, listen, makeServer, type TestServer } from "./helpers.ts";

let t: TestServer;
beforeEach(async () => {
  t = await makeServer();
});
afterEach(() => t.close());

const AI_TASK = { summary: "Asks you to sign the contract.", task: "request", action: "Sign the contract", dueDate: null, dueTime: null, dueEndTime: null };

async function withThread(answer: unknown = null): Promise<{ inbox: Inbox; thread: Thread }> {
  const { inbox } = await t.connect({ address: "me@choices.example", history: [historyFromKnown] });
  await t.aiOn();
  t.models.choose = () => "conversation";
  const before = t.models.extract;
  t.models.extract = (request) => (request.name === "conversation" && answer ? answer : before(request));
  const thread = await t.receive(inbox, { from: KNOWN, subject: "Contract", text: "Could you sign the contract?", messageId: "c1@lumen.example" });
  return { inbox, thread };
}

describe("Add to Tasks", () => {
  test("a thread the AI read no task in: a to-do with no words or date, the person's, recorded and undoable", async () => {
    const { thread } = await withThread();
    assert.equal(thread.task, undefined);
    const events = listen(t);
    const result = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task" } });
    assert.deepEqual(result.threads[0]!.task, { kind: "todo", action: null, due: null, source: "person" });
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0]!.action.kind, "task");
    assert.ok(events.events.some((event) => event.type === "thread.changed" && event.thread.task?.source === "person"));
    events.stop();
    assert.deepEqual((await t.server.tasks(t.person, {})).items.map((item) => item.id), [thread.id]);
    const undone = await t.server.undo(t.person, result.records[0]!.id);
    assert.equal(undone.threads[0]!.task, undefined);
    assert.equal((await t.server.tasks(t.person, {})).items.length, 0);
  });

  test("with details: they win over the AI's; what is left out comes from the AI's reading", async () => {
    const { thread } = await withThread(AI_TASK);
    assert.deepEqual(thread.task, { kind: "request", action: "Sign the contract", due: null, source: "ai" });
    const dated = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task", task: { due: { date: "2026-12-09", time: "14:30", endTime: null } } } });
    assert.deepEqual(dated.threads[0]!.task, { kind: "request", action: "Sign the contract", due: { date: "2026-12-09", time: "14:30", endTime: null }, source: "person" });
    const worded = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task", task: { kind: "todo", action: "  Print and\\nsign it ", due: null } } });
    assert.deepEqual(worded.threads[0]!.task, { kind: "todo", action: "Print and\\nsign it", due: null, source: "person" });
  });

  test("it brings a done thread back; the same choice again changes nothing and makes no record", async () => {
    const { thread } = await withThread();
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "done" } });
    const back = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task" } });
    assert.deepEqual([back.threads[0]!.done, back.threads[0]!.task?.source], [false, "person"]);
    const again = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task" } });
    assert.equal(again.records.length, 0);
    const undone = await t.server.undo(t.person, back.records[0]!.id);
    assert.deepEqual([undone.threads[0]!.done, undone.threads[0]!.task], [true, undefined], "undo puts back done too");
  });

  test("details are checked: a real date, HH:MM, an end after its start, a known kind, one short line", async () => {
    const { thread } = await withThread();
    const refused = async (task: unknown) => {
      await assert.rejects(t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task", task } as never }), (error: unknown) => error instanceof ServiceError && error.code === "invalid");
    };
    await refused({ due: { date: "2026-02-30" } });
    await refused({ due: { date: "2026-12-09", time: "25:00" } });
    await refused({ due: { date: "2026-12-09", time: "14:00", endTime: "13:00" } });
    await refused({ due: { date: "2026-12-09", endTime: "13:00" } });
    await refused({ kind: "chore" });
    await refused({ action: "   " });
    await refused({ action: "x".repeat(61) });
    await refused({ source: "ai" });
  });
});

describe("Not a task", () => {
  test("ends the AI's task, and wins over the AI's later answers until changed", async () => {
    const { inbox, thread } = await withThread(AI_TASK);
    const result = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "not_task" } });
    assert.equal(result.threads[0]!.task, undefined);
    const later = await t.receive(inbox, { from: KNOWN, subject: "Contract", text: "Reminder: please sign it.", inReplyTo: "c1@lumen.example" });
    assert.equal(later.task, undefined, "the person's choice stays when mail joins");
    const added = await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "task" } });
    assert.deepEqual(added.threads[0]!.task, { kind: "request", action: "Sign the contract", due: null, source: "person" }, "the AI's details come back with the person's choice");
  });
});

describe("agents and rules", () => {
  test("an agent's choice is under the trust table: proposed in a suggest inbox, applied once approved", async () => {
    const { inbox, thread } = await withThread();
    await t.server.updateInbox(t.person, inbox.id, { agentAccess: true, trust: "suggest" });
    const agent = await t.agent([inbox.id], "Helper");
    const proposed = await t.server.act(agent.caller, { threadIds: [thread.id], action: { kind: "task", task: { action: "Sign it" } }, reason: "It asks for a signature" });
    assert.deepEqual([proposed.records[0]!.state, proposed.threads[0]!.task], ["proposed", undefined]);
    const approved = await t.server.approve(t.person, [proposed.records[0]!.id]);
    assert.deepEqual(approved.threads[0]!.task, { kind: "todo", action: "Sign it", due: null, source: "agent" });
    assert.deepEqual((await t.server.tasks(agent.caller, {})).items.map((item) => item.id), [thread.id], "an agent reads the Tasks list of its inboxes");
  });

  test("a rule may add new mail to Tasks", async () => {
    const { inbox } = await t.connect({ address: "me@rules.example", history: [historyFromKnown] });
    await t.server.createRule(t.person, { inboxId: inbox.id, text: "Mail from Dana is a task", match: { from: KNOWN.email }, then: [{ kind: "task" }] });
    const thread = await t.receive(inbox, { from: KNOWN, subject: "Anything", text: "Hello" });
    assert.equal(thread.task?.source, "rule");
  });
});
