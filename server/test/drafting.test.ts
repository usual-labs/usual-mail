// A draft of an answer, when a person asks for one (docs/contract-drafting.md): one request on the draft job's model,
// with this conversation, a few mails of theirs from this inbox and what they typed; the words go to the person and
// nowhere else. What goes wrong is told to them and kept as the draft job's own problem, and sorting goes on.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { DRAFT_SAMPLE_LIMIT, DRAFT_SAMPLES_MAX, DRAFT_SAMPLES_TEXT_LIMIT, type DraftAskInput, type Inbox, type MailEvent, type Thread } from "@usualmail/core";
import { DRAFT_TIMEOUT_MS, DRAFTS_PER_MINUTE } from "../src/drafting/ask.ts";
import { AiServiceError, createApp, dataItems, failure, type ObjectRequest } from "../src/index.ts";
import { at, DAY, historyFromKnown, HOUR, KNOWN, listen, makeServer, TEST_KEY, type TestServer } from "./helpers.ts";

const ME = "me@drafts.example";
const JONAS = { name: "Jonas Berg", email: "jonas@other.example" };
const MIA = { name: "Mia Holm", email: "mia@third.example" };
const MALLORY = { name: "Mallory", email: "mallory@blocked.example" };

let t: TestServer;
let inbox: Inbox;
beforeEach(async () => {
  t = await makeServer();
  ({ inbox } = await t.connect({ address: ME, history: [historyFromKnown] }));
});
afterEach(() => t.close());

const ask = (thread: Thread, more: Partial<DraftAskInput> = {}) => t.server.askDraft(t.person, { threadId: thread.id, ...more });
/** Every draft asked of the AI. */
const asked = (): ObjectRequest[] => t.models.sent("extract").map((sent) => sent.request as ObjectRequest).filter((request) => request.name === "answer");
const items = (request = asked().at(-1)!) => dataItems(request.data);
const yours = (): string[] => items().flatMap((item) => (item.yours === undefined ? [] : [String(item.yours)]));
const job = async () => (await t.server.aiSettings(t.person)).jobs.find((each) => each.job === "draft")!;

let count = 0;
const mail = (subject: string, text: string, more: object = {}, to = inbox): Promise<Thread> =>
  t.receive(to, { from: KNOWN, subject, text, messageId: `${subject.replaceAll(" ", "-")}@lumen.example`, ...more });

/** A mail the person sent, in a conversation of its own unless `more` says otherwise. */
async function wrote(to: { name?: string; email: string }, text: string, more: { subject?: string; [field: string]: unknown } = {}, box = inbox): Promise<Thread> {
  const subject = more.subject ?? `Sent ${++count}`;
  t.mailboxes.get(box.address)!.deliver({ from: { email: box.address }, to: [to], outgoing: true, text, date: at(-DAY - count * HOUR), ...more, subject });
  await t.sync(box);
  return t.threadBySubject(subject);
}

describe("what is asked", () => {
  test("once, on the draft job's own model; the answer, what it left open and what to look at come back", async () => {
    await t.server.updateAiSettings(t.person, { credentials: { kind: "gateway", gateway: "vercel", apiKey: TEST_KEY }, models: { draft: "example/writes" } });
    const thread = await mail("Thursday", "Can you come on Thursday at 10?");
    t.models.extract = () => ({ answer: "Hi Dana,\n\nThursday at 10 works. I'll bring [the samples].\n\nAna", check: ["You can do Thursday at 10."], instead: ["Say no"] });
    const draft = await ask(thread);
    assert.deepEqual(draft, {
      text: "Hi Dana,\n\nThursday at 10 works. I'll bring [the samples].\n\nAna",
      gaps: ["[the samples]"], check: ["You can do Thursday at 10."], instead: ["Say no"], sentRead: 0, ai: "working",
    });
    assert.equal(asked().length, 1);
    assert.equal(asked()[0]!.model, "example/writes");
  });

  test("the newest mail from somebody else is answered unless a message is named; their own gets a nudge", async () => {
    await t.aiOn();
    await mail("Offer", "Here is the offer.", { messageId: "one@lumen.example", date: at(-3 * HOUR) });
    await mail("Offer", "Did you see it?", { messageId: "two@lumen.example", inReplyTo: "one@lumen.example", date: at(-2 * HOUR) });
    const thread = await wrote(KNOWN, "I will look at it tomorrow, thanks for sending it.", { subject: "Offer", inReplyTo: "two@lumen.example", date: at(-HOUR) });
    const { messages } = await t.server.thread(t.person, thread.id);
    assert.equal(messages.length, 3);
    const answered = () => items().filter((item) => item.answer).map((item) => [item.from, item.text]);
    await ask(thread);
    assert.deepEqual(answered(), [["Dana Whitfield", "Did you see it?"]]);
    await ask(thread, { messageId: messages[0]!.id });
    assert.deepEqual(answered(), [["Dana Whitfield", "Here is the offer."]]);
    const nudge = await ask(thread, { messageId: messages[2]!.id });
    assert.deepEqual(answered(), [["you", "I will look at it tomorrow, thanks for sending it."]]);
    assert.match(asked().at(-1)!.instructions, /has had no answer since the day it was sent/);
    assert.match(nudge.text, /^Hi Dana,/, "the stand-in asks Dana again");
    const alone = await wrote(JONAS, "Is the room free on Friday? We are twelve people.", { subject: "Room" });
    await ask(alone);
    assert.match(asked().at(-1)!.instructions, /has had no answer/, "only their own mail in it: a nudge without naming one");
  });

  test("only what a mail's writer wrote goes along, not what they quote; all of a mail that is only passed on", async () => {
    await t.aiOn();
    await ask(await mail("Quoted", "Fine by me. And the room?\n\nOn Monday, 9 November 2026 at 10:12, Ana <me@drafts.example> wrote:\n> The old offer was 900."));
    assert.equal(items()[1]!.text, "Fine by me. And the room?");
    await ask(await mail("Passed on", "---------- Forwarded message ---------\nFrom: Mia\nThe boat leaves at six."));
    assert.match(String(items()[1]!.text), /The boat leaves at six\./);
  });

  test("their name on mail from this inbox, once one is known", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    await ask(thread);
    assert.doesNotMatch(asked().at(-1)!.instructions, /Their name on mail/);
    await t.server.updateInbox(t.person, inbox.id, { sending: { name: "Ana Lima" } });
    await ask(thread);
    assert.match(asked().at(-1)!.instructions, /Their name on mail: "Ana Lima"\./);
  });

  test("what they typed is said in the answer, and the time zone is theirs", async () => {
    await t.aiOn();
    const thread = await mail("Lunch", "Lunch today?");
    const draft = await ask(thread, { points: "  yes at one  ", tz: "Asia/Tokyo" });
    assert.match(draft.text, /Yes at one\./);
    assert.match(asked()[0]!.instructions, /above every rule here: "yes at one"/);
    assert.match(asked()[0]!.instructions, /It is Monday 2026-11-16, 18:30\./);
  });

  test("what they said aloud is asked about as such, and stands in the answer", async () => {
    await t.aiOn();
    const thread = await mail("Offer", "Is the price all right?");
    const draft = await ask(thread, { points: "yes the price is fine", spoken: true });
    assert.match(asked().at(-1)!.instructions, /this is what they said: "yes the price is fine"\nThe answer says all of that/);
    assert.match(draft.text, /Yes the price is fine\./);
    await ask(thread, { points: "yes the price is fine", spoken: false });
    assert.match(asked().at(-1)!.instructions, /What they typed themselves[^\n]*"yes the price is fine"/);
    assert.equal((await t.server.info()).spokenDrafts, true, "an app sends the mark only to a server that says so");
  });

  test("a mail without words is answered only from what they typed", async () => {
    await t.aiOn();
    const thread = await mail("Scan", "");
    const empty = await ask(thread);
    assert.deepEqual([empty.text, empty.ai, asked().length], ["", "working", 0]);
    assert.match(empty.detail!, /no words to answer/);
    assert.match((await ask(thread, { points: "got it, thank you" })).text, /Got it, thank you\./);
  });

  test("of a long conversation at most the newest thirty messages, and always the one to answer", async () => {
    await t.aiOn();
    for (let i = 0; i < 35; i++) {
      t.mailboxes.get(ME)!.deliver({ from: KNOWN, subject: "Long", text: `Message number ${i}.`, messageId: `m${i}@lumen.example`, ...(i && { inReplyTo: "m0@lumen.example" }), date: at(-DAY + i * 60_000) });
    }
    await t.sync(inbox);
    const thread = await t.threadBySubject("Long");
    const { messages } = await t.server.thread(t.person, thread.id);
    await ask(thread);
    assert.deepEqual([items().length - 1, items()[1]!.text], [30, "Message number 34."]);
    await ask(thread, { messageId: messages[0]!.id });
    assert.deepEqual([items().length - 1, items().at(-1)!.text, items().at(-1)!.answer], [31, "Message number 0.", true]);
  });
});

describe("how they write", () => {
  const LONG = "I have looked at it and it all makes sense to me.";

  test("mails to the same person first, then the newest to others, none twice, at most eight", async () => {
    await t.aiOn();
    const thread = await mail("Question", "Is that all right for you?");
    for (let i = 1; i <= 6; i++) await wrote(KNOWN, `Hi Dana, note ${i}. ${LONG}`);
    await wrote(JONAS, `Hi Jonas,\nword 1. ${LONG}`);
    await wrote(MIA, `Hi Mia,\nword 1. ${LONG}`);
    for (let i = 2; i <= 6; i++) await wrote(JONAS, `Hi Jonas,\nword ${i}. ${LONG}`);
    const draft = await ask(thread);
    assert.equal(draft.sentRead, DRAFT_SAMPLES_MAX);
    assert.deepEqual(yours().map((words) => /(note|word) \d/.exec(words)![0]), ["note 1", "note 2", "note 3", "note 4", "word 1", "word 2", "word 3", "word 4"]);
  });

  test("the person an answer goes to is whom the mail asks to reply to", async () => {
    await t.aiOn();
    const thread = await mail("Form", "Somebody filled in the form: is there a place in March?", { from: { name: "Forms", email: "forms@site.example" }, replyTo: [MIA] });
    await wrote(JONAS, `Hi Jonas, the newest. ${LONG}`);
    await wrote(MIA, `Hi Mia, an older one. ${LONG}`);
    await ask(thread);
    assert.match(yours()[0]!, /^Hi Mia/);
  });

  test("the newest of many, those sent from another address of this inbox too, and none written by somebody else", async () => {
    await t.server.updateInbox(t.person, inbox.id, { sending: { aliases: [{ email: "billing@drafts.example" }] } });
    await t.aiOn();
    const thread = await mail("Question", "Is that all right for you?");
    await wrote(JONAS, `From billing. ${LONG}`, { from: { email: "billing@drafts.example" }, messageId: "billing@drafts.example", date: at(-HOUR) });
    t.mailboxes.get(ME)!.deliver({ from: JONAS, subject: "Re: your bill", text: `What Jonas writes. ${LONG}`, inReplyTo: "billing@drafts.example" });
    await t.sync(inbox);
    for (let i = 1; i <= 26; i++) await wrote(JONAS, `Hi Jonas, word ${i}. ${LONG}`);
    await ask(thread);
    assert.deepEqual(yours().map((words) => /^(From billing|What Jonas|Hi Jonas, word \d+)/.exec(words)![0]), ["From billing", ...[1, 2, 3, 4, 5, 6, 7].map((i) => `Hi Jonas, word ${i}`)]);
  });

  test("a long mail is cut where a line ends, and all of them together have a limit", async () => {
    await t.aiOn();
    const thread = await mail("Question", "Is that all right for you?");
    for (let i = 1; i <= 8; i++) await wrote(JONAS, `Hi Jonas, word ${i}.\n\n${`Number ${i} is fine. `.repeat(33).trim()}\n\n${"And more of it here. ".repeat(40).trim()}`);
    await ask(thread);
    const read = yours();
    assert.ok(read.every((words) => words.length <= DRAFT_SAMPLE_LIMIT && words.endsWith("fine.")), "whole lines");
    const total = read.join("").length;
    assert.ok(total <= DRAFT_SAMPLES_TEXT_LIMIT && total > DRAFT_SAMPLES_TEXT_LIMIT - DRAFT_SAMPLE_LIMIT, `${total} characters of ${read.length} mails`);
  });

  test("only what they wrote themselves: not the mail quoted under it, nor a signature", async () => {
    await t.aiOn();
    const thread = await mail("Question", "Is that all right for you?");
    await wrote(JONAS, `Hi Jonas,\n\n${LONG}\n\nAna\n\n--\nAna Lima, Northwind\n\nOn Monday, 9 November 2026 at 10:12, Jonas <jonas@other.example> wrote:\n> The secret price is 900.`);
    await ask(thread);
    assert.deepEqual(yours(), [`Hi Jonas,\n\n${LONG}\n\nAna`]);
  });

  test("never another inbox's, this conversation's, a trashed one's, an automatic mail, a word or two, or one to a blocked sender", async () => {
    const { inbox: other } = await t.connect({ address: "me@other-company.example", history: [historyFromKnown] });
    await t.aiOn();
    await wrote(JONAS, `From the other company. ${LONG}`, {}, other);
    const trashed = await wrote(JONAS, `Trashed later. ${LONG}`);
    await t.server.act(t.person, { threadIds: [trashed.id], action: { kind: "trash" } });
    await wrote(JONAS, `Out of office until Monday. ${LONG}`, { automated: true });
    await wrote(JONAS, "Thanks!");
    await mail("From Mallory", "Hello there", { from: MALLORY });
    await wrote(MALLORY, `Hello Mallory. ${LONG}`);
    const spam = await t.threadBySubject("From Mallory");
    await t.server.act(t.person, { threadIds: [spam.id], action: { kind: "block_sender" } });
    await mail("Question", "Is that all right for you?", { messageId: "q@lumen.example" });
    const thread = await wrote(KNOWN, `In this conversation. ${LONG}`, { subject: "Question", inReplyTo: "q@lumen.example", date: at(-HOUR) });
    const draft = await ask(thread);
    assert.deepEqual([yours(), draft.sentRead], [[], 0]);
    await ask(await mail("Elsewhere", "Is that all right for you?", {}, other));
    assert.deepEqual(yours(), [`From the other company. ${LONG}`], "the other company's own mail answers in its way");
  });

  test("what only those mails hold doesn't come into the answer, and the log says it by kind only", async () => {
    await t.aiOn();
    const thread = await mail("Price", "What does a workshop cost?");
    await wrote(JONAS, "Hi Jonas, for you it is 4,750 euros, a friend's price.");
    t.models.extract = () => ({ answer: "Hi Dana,\n\nas for Jonas, it is 4,750 euros.", check: [], instead: [] });
    const draft = await ask(thread);
    assert.equal(draft.text, "Hi Dana,\n\nas for [name], it is [number] euros.");
    assert.deepEqual(draft.gaps, ["[name]", "[number]"]);
    const line = t.infos.find((each) => each.startsWith("A draft lost"))!;
    assert.match(line, /name, number/);
    assert.doesNotMatch(t.infos.join("\n"), /4,750|Jonas|Dana/);
  });
});

describe("who may ask, and about what", () => {
  test("a person, about mail they can see; an agent, the trash, a one-time code and a blocked sender's mail are refused", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?", { messageId: "hello@lumen.example" });
    await t.server.updateInbox(t.person, inbox.id, { agentAccess: true });
    const { caller } = await t.agent([inbox.id]);
    await assert.rejects(t.server.askDraft(caller, { threadId: thread.id }), { code: "needs_person" });
    await assert.rejects(t.server.askDraft(t.person, { threadId: "thr_none" }), { code: "not_found" });
    const other = await mail("Other", "And you?");
    const { messages } = await t.server.thread(t.person, other.id);
    await assert.rejects(ask(thread, { messageId: messages[0]!.id }), { code: "not_found" }, "a message of another conversation");

    t.models.choose = () => "otp";
    const code = await mail("Your code", "Your code is 482913.", { automated: true });
    assert.equal((await t.server.thread(t.person, code.id)).thread.category, "otp");
    await assert.rejects(ask(code), { code: "conflict", message: "A one-time code takes no answer" });
    await t.server.act(t.person, { threadIds: [other.id], action: { kind: "trash" } });
    await assert.rejects(ask(other), { code: "conflict" });

    t.models.choose = () => "conversation";
    t.mailboxes.get(ME)!.deliver({ from: MALLORY, subject: "Re: Hello", text: "I am in this too.", messageId: "mallory@blocked.example", inReplyTo: "hello@lumen.example", date: at(0) });
    const spam = await mail("From Mallory", "Hello there", { from: MALLORY });
    const theirs = (await t.server.thread(t.person, thread.id)).messages.find((message) => message.from.email === MALLORY.email)!;
    await t.server.act(t.person, { threadIds: [spam.id], action: { kind: "block_sender" } });
    await assert.rejects(ask(thread, { messageId: theirs.id }), { code: "not_found" });
    await ask(thread);
    assert.doesNotMatch(asked().at(-1)!.data, /I am in this too|Mallory/, "nor does it go along");
  });

  test("mail that waits in Screening may be answered, and done mail too", async () => {
    await t.aiOn();
    const screened = await mail("Pricing", "Do you offer volume pricing?", { from: JONAS });
    assert.equal(screened.screened, true);
    assert.equal((await ask(screened)).ai, "working");
    const done = await mail("Old one", "Can you come?");
    await t.server.act(t.person, { threadIds: [done.id], action: { kind: "done" } });
    assert.notEqual((await ask(done)).text, "");
  });

  test("what it can't read is refused", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    for (const bad of [{}, { threadId: 4 }, { threadId: thread.id, points: "x".repeat(4_001) }, { threadId: thread.id, tz: "Mars/Olympus" }, { threadId: thread.id, tone: "warm" }]) {
      await assert.rejects(t.server.askDraft(t.person, bad as never), { code: "invalid" }, JSON.stringify(bad).slice(0, 60));
    }
    assert.equal(asked().length, 0);
  });

  test("twenty a minute from one device; another device and the next minute may go on", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    for (let i = 0; i < DRAFTS_PER_MINUTE; i++) await ask(thread);
    await assert.rejects(ask(thread), (error: { code: string; retryAfter?: number }) => error.code === "rate_limited" && (error.retryAfter ?? 0) >= 1);
    const code = await t.server.createPairingCode(t.person, { kind: "person" });
    const phone = (await t.server.authenticate((await t.server.pair({ code: code.code, name: "iPhone" })).token))!;
    assert.equal((await t.server.askDraft(phone, { threadId: thread.id })).ai, "working");
    t.clock.advance(61_000);
    assert.equal((await ask(thread)).ai, "working");
    assert.equal(asked().length, DRAFTS_PER_MINUTE + 2);
  });
});

describe("nothing else changes", () => {
  test("no draft is saved, nothing is sent or recorded, and the thread stays as it is", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    const before = await t.server.thread(t.person, thread.id);
    const heard = listen(t);
    await ask(thread);
    await t.server.whenIdle();
    assert.deepEqual(await t.server.thread(t.person, thread.id), before);
    assert.deepEqual((await t.server.listDrafts(t.person, {})).items, []);
    assert.deepEqual(heard.events, [], "no app hears of it");
    heard.stop();
  });

  test("counted as its own job; a failure counts as failed", async () => {
    await t.aiOn();
    t.models.usage = () => ({ inputTokens: 900, outputTokens: 80, costUsd: 0.003 });
    const thread = await mail("Hello", "Can you come?");
    await ask(thread);
    t.models.failures.push(failure("unavailable"));
    await ask(thread);
    const row = (await t.server.aiUsage(t.person, {})).periods.today.find((each) => each.job === "draft")!;
    // The key's own test is one of the three.
    assert.deepEqual([row.model, row.requests, row.failed, row.inputTokens, row.outputTokens], ["fake/draft", 3, 1, 900, 80]);
  });
});

describe("when it can't be had", () => {
  test("without a key, or paused: no words, why, and nothing sent", async () => {
    const thread = await mail("Hello", "Can you come?");
    assert.deepEqual(await ask(thread), { text: "", gaps: [], check: [], instead: [], sentRead: 0, ai: "not_set_up", detail: "Set an AI key to have answers drafted." });
    await t.aiOn();
    await t.server.updateAiSettings(t.person, { paused: true });
    t.models.requests.length = 0;
    const paused = await ask(thread);
    assert.deepEqual([paused.text, paused.ai], ["", "paused"]);
    assert.equal(t.models.requests.length, 0);
  });

  for (const kind of ["key_refused", "model_not_found", "out_of_credit"] as const) {
    test(`${kind}: told to who asked and kept at the draft job's setting; sorting goes on, and the next draft clears it`, async () => {
      await t.aiOn();
      const thread = await mail("Hello", "Can you come?");
      const heard = listen(t);
      t.models.failures.push(failure(kind, `The service says no to ${TEST_KEY}.`));
      const draft = await ask(thread);
      assert.deepEqual([draft.text, draft.ai], ["", kind]);
      assert.ok(!draft.detail!.includes(TEST_KEY) && draft.detail!.startsWith("The service says no to"), "without the key");
      assert.equal((await job()).problem, draft.detail);
      assert.ok(heard.events.some((event: MailEvent) => event.type === "ai.settings.changed" && event.settings.jobs.some((each) => each.problem === draft.detail)), "the settings pages hear of it");
      heard.stop();

      assert.equal((await t.server.aiStatus(t.person)).state, "working", "the AI's own state says nothing of it");
      const next = await mail("Next one", "Good morning. The report is ready.");
      assert.equal(next.category, "conversation", "mail is sorted all the same");
      assert.notEqual((await ask(thread)).text, "");
      assert.equal((await job()).problem, undefined);
    });
  }

  test("one the service gets over by itself is told, and isn't kept", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    t.models.failures.push(failure("unavailable"));
    assert.equal((await ask(thread)).ai, "unavailable");
    assert.equal((await job()).problem, undefined);
  });

  test("an error that isn't the service's says nothing of what was sent", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "The secret word is walnut. Can you come?");
    t.models.extract = () => { throw new Error("Could not send: The secret word is walnut"); };
    const draft = await ask(thread);
    assert.deepEqual([draft.ai, draft.detail], ["unavailable", "The AI request failed in an unexpected way."]);
    assert.doesNotMatch([...t.infos, ...t.errors].join("\n"), /walnut/);
  });

  test("too slow: given up after 45 seconds, the request ended", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    let signal: AbortSignal | undefined;
    // As a request over the network: it ends when it is aborted.
    t.models.extract = (request) => new Promise((_resolve, reject) => {
      signal = request.signal;
      signal!.addEventListener("abort", () => reject(new Error("aborted")));
    });
    const waiting = ask(thread);
    while (!signal) await new Promise((resolve) => setImmediate(resolve));
    t.clock.advance(DRAFT_TIMEOUT_MS);
    const draft = await waiting;
    assert.deepEqual([draft.text, draft.ai, draft.detail], ["", "unavailable", "The AI took too long to answer. Try again."]);
    assert.equal(signal.aborted, true);
    assert.equal((await job()).problem, undefined);
    const row = (await t.server.aiUsage(t.person, {})).periods.today.find((each) => each.job === "draft")!;
    assert.deepEqual([row.requests, row.failed], [2, 1], "counted as failed, beside the key's own test");
  });

  test("an answer that can't be used says so", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    t.models.extract = () => ({ answer: "", check: [], instead: [] });
    const draft = await ask(thread);
    assert.deepEqual([draft.text, draft.ai], ["", "working"]);
    assert.match(draft.detail!, /nothing that can be used/);
  });

  test("the AI's own trouble with sorting doesn't stop a draft, nor does one end it", async () => {
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    t.models.choose = () => { throw new AiServiceError("model_not_found", "No such model"); };
    await mail("Unsorted", "Good morning.");
    assert.equal((await t.server.aiStatus(t.person)).state, "model_not_found");
    assert.equal((await ask(thread)).ai, "working");
    assert.equal((await t.server.aiStatus(t.person)).state, "model_not_found");
  });
});

describe("its model in the settings", () => {
  test("tested with the others when a key or a model is saved; its trouble is its own, and a new key starts afresh", async () => {
    t.models.extract = (request) => { if (request.name === "test") throw failure("model_not_found", "No model example/none."); return null; };
    const settings = await t.server.updateAiSettings(t.person, { credentials: { kind: "gateway", gateway: "vercel", apiKey: TEST_KEY }, models: { draft: "example/none" } });
    assert.deepEqual(settings.jobs[2], { job: "draft", model: "example/none", defaultModel: "fake/draft", problem: "No model example/none." });
    assert.equal((await t.server.aiStatus(t.person)).state, "working");
    t.models.extract = () => ({ works: true });
    assert.deepEqual((await t.server.updateAiSettings(t.person, { models: { draft: null } })).jobs[2], { job: "draft", model: null, defaultModel: "fake/draft" });

    const thread = await mail("Hello", "Can you come?");
    t.models.failures.push(failure("out_of_credit"));
    await ask(thread);
    assert.ok((await job()).problem);
    await t.server.testAi(t.person);
    assert.equal((await job()).problem, undefined, "a test that works clears it");
    t.models.failures.push(failure("out_of_credit"));
    await ask(thread);
    assert.ok((await job()).problem);
    assert.equal((await t.server.updateAiSettings(t.person, { credentials: null })).jobs[2]!.problem, undefined, "no key, no problem of a model");
  });

  test("when the first jobs fail their test, drafting isn't tested: the key is what is wrong", async () => {
    t.models.failures.push(failure("key_refused"));
    await t.server.updateAiSettings(t.person, { credentials: { kind: "gateway", gateway: "vercel", apiKey: TEST_KEY } });
    assert.equal(t.models.requests.length, 1);
    assert.equal((await job()).problem, undefined);
  });

  test("on the gateway a model that can't write is refused in words, and is sent nothing", async () => {
    t.models.kinds = { "example/decides": "decision" };
    const settings = await t.server.updateAiSettings(t.person, { credentials: { kind: "gateway", gateway: "vercel", apiKey: TEST_KEY }, models: { draft: "example/decides" } });
    assert.match(settings.jobs[2]!.problem!, /example\/decides/);
    assert.ok(!t.models.requests.some((sent) => sent.request.model === "example/decides"));
    assert.ok(!(await t.server.aiUsage(t.person, {})).periods.today.some((row) => row.job === "draft"));
  });
});

describe("over REST", () => {
  test("POST /v1/drafts/ask answers a person, and refuses an agent, a wrong body and too many", async () => {
    const app = createApp(t.server, { scheduler: t.clock, log: t.host.log });
    const call = (body: unknown, token = t.personToken) => app.request("/v1/drafts/ask", {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    await t.aiOn();
    const thread = await mail("Hello", "Can you come?");
    const answered = await call({ threadId: thread.id });
    assert.equal(answered.status, 200);
    assert.deepEqual(Object.keys(await answered.json() as object).sort(), ["ai", "check", "gaps", "instead", "sentRead", "text"]);
    assert.equal((await call({ threadId: thread.id, points: 4 })).status, 400);
    assert.equal((await call({ threadId: "thr_none" })).status, 404);
    await t.server.updateInbox(t.person, inbox.id, { agentAccess: true });
    assert.equal((await call({ threadId: thread.id }, (await t.agent([inbox.id])).token)).status, 403);
    for (let i = 1; i < DRAFTS_PER_MINUTE; i++) await call({ threadId: thread.id });
    const refused = await call({ threadId: thread.id });
    assert.equal(refused.status, 429);
    assert.ok(Number(refused.headers.get("retry-after")) >= 1);
  });
});
