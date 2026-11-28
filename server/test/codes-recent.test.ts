// The newest one-time code (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-11-28),
// through the whole server on fake models and a Gmail mailbox: `GET /v1/codes/recent` answers the newest code whose
// mail arrived in the last five minutes across every inbox, only to a person; `code.changed` tells a person's devices
// when it changes. Only threads in `otp` that aren't screened or trashed, from senders who aren't blocked, in inboxes
// that aren't paused, count; a first sync's old mail never does; and the code is never logged.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { RECENT_CODE_MS, type Inbox, type MailEvent, type RecentCode } from "@usualmail/core";
import { createApp } from "../src/rest/app.ts";
import type { DeliverInput } from "../src/testing/index.ts";
import { at, DAY, historyFromKnown, listen, makeServer, type TestServer } from "./helpers.ts";

let t: TestServer;
beforeEach(async () => {
  t = await makeServer();
});
afterEach(() => t.close());

const proved = (domain: string) => ({ result: "verified", domain }) as const;

/** A stranger's one-time code: proved, machine-sent, addressed to the inbox, a code near a word for one. */
const CODE = {
  from: { name: "Quillpad", email: "no-reply@quillpad.example" },
  subject: "Your Quillpad sign-in code",
  text: "Your sign-in code is 482 913. It expires in 10 minutes.",
  automated: true,
  fromCheck: proved("quillpad.example"),
  signedRecipients: ["to"],
} satisfies DeliverInput;

async function inbox(address = "me@codes.example"): Promise<Inbox> {
  const { inbox } = await t.connect({ address, history: [historyFromKnown], mailbox: { kind: "gmail" } });
  return inbox;
}

/** The AI on, calling every thread a one-time code. */
async function aiSaysCode(): Promise<void> {
  await t.aiOn();
  t.models.choose = () => "otp";
}

const recent = async () => (await t.server.recentCode(t.person)).code;
const codeEvents = (events: MailEvent[]) =>
  events.filter((event): event is Extract<MailEvent, { type: "code.changed" }> => event.type === "code.changed").map((event) => event.code?.code ?? null);

describe("the newest code", () => {
  test("a code's mail that skipped Screening: the code word for word, what it is for, its thread and when it came", async () => {
    const box = await inbox();
    await aiSaysCode();
    const thread = await t.receive(box, CODE);
    assert.deepEqual([thread.category, thread.screened], ["otp", false]);
    assert.deepEqual(await recent(), {
      code: "482 913", name: "Quillpad", threadId: thread.id, inboxId: box.id, receivedAt: "2026-11-16T09:30:00Z",
    } satisfies RecentCode);
  });

  test("shown for five minutes after its mail arrived, then no longer", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, CODE);
    await t.tick(RECENT_CODE_MS - 1_000);
    assert.equal((await recent())?.code, "482 913");
    await t.tick(1_000);
    assert.equal(await recent(), null);
  });

  test("the newest across every inbox, and a newer mail without a code shows the one before", async () => {
    const work = await inbox("me@work.example");
    const home = await inbox("me@home.example");
    await aiSaysCode();
    await t.receive(work, CODE);
    await t.tick(30_000);
    const newer = await t.receive(home, { ...CODE, from: { name: "Lumen Bank", email: "verify@lumen-bank.example" }, fromCheck: proved("lumen-bank.example"), subject: "Your Lumen code", text: "Your verification code is 731 204." });
    assert.deepEqual([(await recent())?.code, (await recent())?.name, (await recent())?.inboxId, (await recent())?.threadId], ["731 204", "Lumen Bank", home.id, newer.id]);
    // The person calls a mail without a code a code: it shows nothing, and the newest code stays.
    await t.tick(30_000);
    const words = await t.receive(work, { ...CODE, subject: "Welcome to Quillpad", text: "Thanks for joining." });
    await t.server.act(t.person, { threadIds: [words.id], action: { kind: "categorize", category: "otp" } });
    assert.equal((await recent())?.code, "731 204");
  });

  test("a stranger's mail the model called a code but the gate held stays screened and never shows", async () => {
    const box = await inbox();
    await aiSaysCode();
    // Not machine-sent: the gate's check doesn't hold, so it waits in Screening.
    const thread = await t.receive(box, { ...CODE, automated: false });
    assert.deepEqual([thread.category, thread.screened], ["otp", true]);
    assert.equal(await recent(), null);
    // The person's own `categorize` to `otp` lets it out of Screening, and then it counts.
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "categorize", category: "otp" } });
    assert.equal((await recent())?.code, "482 913");
  });

  test("not once its thread leaves `otp` or is trashed, its sender blocked or its inbox paused", async () => {
    const box = await inbox();
    await aiSaysCode();
    const thread = await t.receive(box, CODE);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } });
    assert.equal(await recent(), null);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "categorize", category: "otp" } });
    assert.equal((await recent())?.code, "482 913");
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "trash" } });
    assert.equal(await recent(), null);

    const other = await t.receive(box, { ...CODE, subject: "Your second code", text: "Your verification code is 100 200." });
    assert.equal((await recent())?.code, "100 200");
    await t.server.act(t.person, { threadIds: [other.id], action: { kind: "block_sender" } });
    assert.equal(await recent(), null);

    const third = await t.receive(box, { ...CODE, from: { name: "Fernway", email: "codes@fernway.example" }, fromCheck: proved("fernway.example"), subject: "Your Fernway code", text: "Your verification code is 300 400." });
    assert.equal((await recent())?.threadId, third.id);
    await t.server.updateInbox(t.person, box.id, { paused: true });
    assert.equal(await recent(), null);
  });

  test("a first sync's old code isn't new: its mail's own time counts, not when the server stored it", async () => {
    await aiSaysCode();
    const { inbox: box } = await t.connect({ address: "me@old.example", history: [historyFromKnown, { ...CODE, date: at(-DAY) }], mailbox: { kind: "gmail" } });
    await t.server.whenIdle();
    const old = await t.threadBySubject(CODE.subject);
    assert.equal(old.inboxId, box.id);
    assert.equal(await recent(), null);
  });

  test("only a person may ask, over REST too", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, CODE);
    const agent = await t.agent([box.id]);
    await assert.rejects(t.server.recentCode(agent.caller), { code: "needs_person" });
    const app = createApp(t.server, { scheduler: t.clock, log: t.host.log });
    const ask = (token: string) => app.request("/v1/codes/recent", { headers: { authorization: `Bearer ${token}` } });
    const answer = await ask(t.personToken);
    assert.equal(answer.status, 200);
    assert.equal(((await answer.json()) as { code: RecentCode }).code.code, "482 913");
    assert.equal((await ask(agent.token)).status, 403);
  });
});

describe("code.changed", () => {
  test("a person's devices hear each change, an agent's never", async () => {
    const box = await inbox();
    const agent = await t.agent([box.id]);
    await t.server.updateInbox(t.person, box.id, { agentAccess: true });
    const person = listen(t);
    const agents = listen(t, agent.caller);
    await aiSaysCode();
    const thread = await t.receive(box, CODE);
    await t.tick(1_000);
    assert.deepEqual(codeEvents(person.events), ["482 913"]);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "block_sender" } });
    await t.tick(1_000);
    assert.deepEqual(codeEvents(person.events), ["482 913", null]);
    assert.deepEqual(codeEvents(agents.events), []);
    assert.ok(agents.events.some((event) => event.type === "thread.changed"), "the agent hears the thread itself");
    person.stop();
    agents.stop();
  });

  test("the code is never logged, nor put in a record or the AI's usage", async () => {
    const box = await inbox();
    await aiSaysCode();
    const thread = await t.receive(box, CODE);
    await t.tick(1_000);
    await t.server.recentCode(t.person);
    const handled = await t.server.handled(t.person, { includeSilent: true });
    const usage = await t.server.aiUsage(t.person, { tz: "UTC" });
    // The thread itself holds its mail's words, as every thread does; its records, the logs and the usage don't.
    const written = JSON.stringify([t.infos, t.errors, handled.items.map((item) => item.record), usage]);
    assert.ok(!written.includes("482 913") && !written.includes("482913"), "no code in logs, records or usage");
    assert.equal(thread.summary, undefined, "never summarized");
  });
});
