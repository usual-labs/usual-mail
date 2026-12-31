// The demo's drafted answers (docs/contract-drafting.md): written by hand for the sample's mail, so what the apps show is
// what a good model would write. Each goes through the same checks as a model's answer and comes out as it was written.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sampleJson from "@usualmail/core/fixtures/sample.json" with { type: "json" };
import type { Caller, SampleData } from "@usualmail/core";
import { DEMO_DRAFTS, type DemoDraft } from "../src/demo/drafts.ts";
import { aesGcmSecrets, demoModels, demoProviders, MailServer, MemoryEventBus, seedSample, webRandom, type Host } from "../src/index.ts";
import { openDatabase } from "../src/node/db.ts";
import { ManualClock } from "../src/testing/index.ts";

const sample = sampleJson as SampleData;
let server: MailServer;
let person: Caller;
let clock: ManualClock;
let close: () => void;

before(async () => {
  const store = await openDatabase(":memory:");
  close = store.close;
  clock = new ManualClock(Date.parse(sample.now));
  const host: Host = {
    db: store.db, clock, scheduler: clock, random: webRandom, events: new MemoryEventBus(),
    secrets: await aesGcmSecrets(webRandom.bytes(32), webRandom), log: { info: () => {}, error: () => {} },
  };
  const demo = demoProviders(() => clock.now());
  server = await MailServer.create(host, { providers: demo.providers, models: demoModels(sample, 0), aiHistory: false });
  await seedSample(host, demo, sample, 0);
  await server.reload();
  // As the demo starts: search's index, which knows whom the inboxes wrote to, is built then.
  await server.start();
  person = (await server.authenticate((await server.pair({ code: (await server.ownerPairingCode())!.code, name: "Demo Mac" })).token))!;
});
after(async () => {
  await server.stop();
  close();
});

async function ask(subject: string, points?: string, spoken?: boolean): Promise<{ draft: DemoDraft & { gaps: string[] }; sentRead: number }> {
  clock.advance(4_000); // Under the limit of drafts in a minute.
  const { id } = sample.threads.find((thread) => thread.subject === subject)!;
  const { text, check, instead, gaps, sentRead, ai } = await server.askDraft(person, { threadId: id, ...(points && { points }), ...(spoken && { spoken }) });
  assert.equal(ai, "working");
  return { draft: { answer: text, check, instead, gaps }, sentRead };
}

for (const [subject, { others = {}, ...written }] of Object.entries(DEMO_DRAFTS)) {
  test(`${subject}: as written, and so is each other answer it offers`, async () => {
    const gapsOf = (text: string) => text.match(/\[[^\]]+\]/g) ?? [];
    assert.deepEqual((await ask(subject)).draft, { ...written, gaps: gapsOf(written.answer) });
    for (const words of [written, ...Object.values(others)].flatMap((draft) => draft.instead)) assert.ok(others[words], `"${words}" has an answer`);
    for (const [words, other] of Object.entries(others)) {
      assert.deepEqual((await ask(subject, words)).draft, { ...other, gaps: gapsOf(other.answer) }, words);
      assert.deepEqual((await ask(subject, `please be brief\n${words}`)).draft.answer, other.answer, "after words they typed");
    }
  });
}

test("what the person types themselves gets the stand-in's answer, which ends as their own mails do", async () => {
  const typed = await ask("Contract renewal for 2027", "tell her we need a week");
  assert.equal(typed.draft.answer, "Hi Dana,\n\nTell her we need a week.", "the other mails this inbox sent have no sign-off");
  assert.ok(typed.sentRead >= 1, "the sample's own sent mail is read for how they write");
  const said = await ask("Contract renewal for 2027", "tell her we need a week", true);
  assert.equal(said.draft.answer, typed.draft.answer, "said aloud, it isn't the answer written for that mail either");
});
