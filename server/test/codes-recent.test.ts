// The newest one-time code (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-11-28),
// through the whole server on fake models and a Gmail mailbox: `GET /v1/codes/recent` answers the newest code whose
// mail arrived in the last five minutes across every inbox, only to a person; `code.changed` tells a person's devices
// when it changes. Only threads in `otp` that aren't screened or trashed, from senders who aren't blocked, in inboxes
// that aren't paused, count; a first sync's old mail never does; and the code is never logged.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { RECENT_CODE_MS, type Inbox, type MailEvent, type RecentCode } from "@usualmail/core";
import { sql } from "drizzle-orm";
import { recentMail } from "../src/codes/recent.ts";
import { createApp } from "../src/rest/app.ts";
import type { DeliverInput } from "../src/testing/index.ts";
import { at, DAY, HOUR, historyFromKnown, listen, makeServer, type TestServer } from "./helpers.ts";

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
    // "Quillpad" only repeats quillpad.example, so the domain alone says who it is from.
    assert.deepEqual(await t.server.recentCode(t.person), {
      code: {
        code: "482 913", letIn: false, name: "", domain: "quillpad.example", threadId: thread.id, inboxId: box.id,
        receivedAt: "2026-11-16T09:30:00Z",
      } satisfies RecentCode,
      // No link: a code with no link to sign in (codes-link.test.ts).
      link: null,
      now: "2026-11-16T09:30:00Z",
    });
  });

  test("a stranger's chosen name never shows, only the domain the mail came from; let in, it does (the re-check of 2026-12-01)", async () => {
    // As the link's (codes-link.test.ts): a stranger signing as "WhatsApp" is only attacker.example.
    const box = await inbox();
    await aiSaysCode();
    const thread = await t.receive(box, { ...CODE, from: { name: "WhatsApp", email: "link@attacker.example" }, fromCheck: proved("attacker.example"), text: "Your WhatsApp code: 482-913" });
    const stranger = await recent();
    assert.deepEqual([stranger?.code, stranger?.letIn, stranger?.name, stranger?.domain], ["482-913", false, "", "attacker.example"]);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "allow_sender" } });
    const letIn = await recent();
    assert.deepEqual([letIn?.code, letIn?.letIn, letIn?.name], ["482-913", true, "WhatsApp"]);
  });

  test("a mail dated ahead counts from when it was stored, and ends five minutes after that", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, { ...CODE, date: at(HOUR) });
    assert.equal((await recent())?.receivedAt, "2026-11-16T09:30:00Z");
    await t.tick(RECENT_CODE_MS);
    assert.equal(await recent(), null);
  });

  test("a thread's many recent mails don't hide another thread's code", async () => {
    const box = await inbox();
    await aiSaysCode();
    const other = await t.receive(box, { ...CODE, threadKey: "other", subject: "Your Lumen code", text: "Your verification code is 731 204." });
    // Thirty newer mails in one code thread, the newest without a code: that thread shows nothing.
    const mailbox = t.mailboxes.get(box.address)!;
    for (let i = 0; i < 30; i++) {
      await t.tick(1_000);
      mailbox.deliver({ ...CODE, threadKey: "busy", subject: "Your Quillpad sign-in code", text: i === 29 ? "Thanks for signing in." : `Your sign-in code is ${100000 + i}.` });
    }
    await t.sync(box);
    assert.equal((await recent())?.threadId, other.id);
    assert.equal((await recent())?.code, "731 204");
  });

  test("the query reaches the messages through their index, never by a scan (the review of 2026-11-28)", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, CODE);
    const query = recentMail({ db: t.host.db }, t.clock.now() - RECENT_CODE_MS);
    const plan = (await t.host.db.all<{ detail: string }>(sql`explain query plan ${query.getSQL()}`)).map((row) => row.detail);
    assert.ok(plan.some((step) => /SEARCH messages USING INDEX messages_thread/.test(step)), plan.join("\n"));
    assert.ok(plan.some((step) => /SEARCH threads USING INDEX threads_lists/.test(step)), plan.join("\n"));
    // Neither table is walked: every thread would be a row read at every change (the re-check of 2026-11-28).
    assert.ok(!plan.some((step) => /SCAN (?:messages|threads)\b/.test(step)), plan.join("\n"));
  });

  test("of two mails of a thread that arrived in the same millisecond, the later by its own time", async () => {
    const box = await inbox();
    await aiSaysCode();
    const mailbox = t.mailboxes.get(box.address)!;
    // Both dated ahead, so both arrived when stored; the later-dated is delivered first, so it is stored first too.
    mailbox.deliver({ ...CODE, threadKey: "tie", date: at(2 * 60_000), text: "Your verification code is 333 444." });
    mailbox.deliver({ ...CODE, threadKey: "tie", date: at(60_000), text: "Your verification code is 111 222." });
    await t.sync(box);
    assert.equal((await recent())?.code, "333 444");
  });

  test("a newer reading of a mail that changes its words is read again (the re-check of 2026-11-28)", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, { ...CODE, ref: "code-1", messageId: "code-1@quillpad.example", threadKey: "words" });
    assert.equal((await recent())?.code, "482 913");
    // The provider reports the same message again, its words changed (a fuller reading of it).
    // Where the server filed it stays as it is: only its words change.
    const mailbox = t.mailboxes.get(box.address)!;
    const { placement, seen } = mailbox.get("code-1")!;
    mailbox.deliver({ ...CODE, ref: "code-1", messageId: "code-1@quillpad.example", threadKey: "words", placement, seen, text: "Your verification code is 731 204." });
    await t.sync(box);
    assert.equal((await recent())?.code, "731 204");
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
    assert.deepEqual([(await recent())?.code, (await recent())?.name, (await recent())?.inboxId, (await recent())?.threadId], ["731 204", "", home.id, newer.id]);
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
    assert.ok(person.events.every((event) => event.type !== "code.changed" || event.now === "2026-11-16T09:30:01Z" || event.now === "2026-11-16T09:30:02Z"), "with the server's time");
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

  test("sent once for a code: other changes don't send it again", async () => {
    const box = await inbox();
    const person = listen(t);
    await aiSaysCode();
    const thread = await t.receive(box, CODE);
    await t.tick(1_000);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "read" } });
    await t.tick(1_000);
    await t.receive(box, { ...CODE, threadKey: "x", subject: "Welcome", text: "Thanks for joining." });
    await t.tick(1_000);
    assert.deepEqual(codeEvents(person.events), ["482 913"]);
    person.stop();
  });

  test("at most once a second: a code that follows at once waits for the second to end", async () => {
    const box = await inbox();
    const person = listen(t);
    await aiSaysCode();
    await t.receive(box, CODE);
    await t.tick(0);
    assert.deepEqual(codeEvents(person.events), ["482 913"]);
    await t.tick(500);
    await t.receive(box, { ...CODE, threadKey: "second", subject: "Your second code", text: "Your verification code is 100 200." });
    await t.tick(499);
    assert.deepEqual(codeEvents(person.events), ["482 913"], "not within the same second");
    await t.tick(1);
    assert.deepEqual(codeEvents(person.events), ["482 913", "100 200"]);
    person.stop();
  });
});
