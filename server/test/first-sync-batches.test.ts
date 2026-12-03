// A first sync's batches from its start (sync/batch-size.ts; 0.2.0, the onboarding release): a batch is stored only
// once all of it is fetched, and Gmail fetches about one message a second after a first burst of about ten, so a first
// sync asks for its 10 newest messages first, then twice as many each batch up to the host's batch. Later syncs, and a
// first sync going on from its cursor, ask for the host's batch at once. Memory mailboxes; made-up addresses.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { MailProvider } from "@usualmail/core";
import { FIRST_BATCH, batchLimits } from "../src/sync/batch-size.ts";
import { makeServer, type TestServer } from "./helpers.ts";

const history = (count: number) => Array.from({ length: count }, (_, i) => ({
  from: { email: `p${i}@people.example` }, subject: `Old ${i}`, text: `Note ${i}`, date: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString(),
}));

/** Records the `limit` each sync asks the memory provider for, and how many messages each batch brought. */
function record(t: TestServer): Array<{ limit: number; got: number }> {
  const asked: Array<{ limit: number; got: number }> = [];
  for (const kind of ["imap", "gmail"] as const) {
    const factory = t.providers.get(kind)!;
    t.providers.register(kind, (credentials, options) => {
      const provider = factory(credentials, options) as MailProvider;
      const sync = provider.sync.bind(provider);
      provider.sync = async (cursor, syncOptions) => {
        const batch = await sync(cursor, syncOptions);
        asked.push({ limit: syncOptions?.limit ?? -1, got: batch.upserted.length });
        return batch;
      };
      return provider;
    });
  }
  return asked;
}

test("the limits double from the first batch up to the host's, and start there for a sync going on", () => {
  const take = (limits: Generator<number>, n: number) => Array.from({ length: n }, () => limits.next().value);
  assert.deepEqual(take(batchLimits(true, 200), 7), [10, 20, 40, 80, 160, 200, 200]);
  assert.deepEqual(take(batchLimits(true, 25), 4), [10, 20, 25, 25]);
  assert.deepEqual(take(batchLimits(true, 7), 2), [7, 7]);
  assert.deepEqual(take(batchLimits(false, 200), 2), [200, 200]);
  assert.equal(FIRST_BATCH, 10);
});

test("a first sync stores its 10 newest messages first, then batches twice as large, and later syncs ask for 200", async () => {
  const t = await makeServer();
  try {
    const asked = record(t);
    const { inbox, mailbox } = await t.connect({ address: "me@acme.example", history: history(300) });
    // The first sync's batches, then the sync connecting asks for once it is in (nothing left: 200 asked, none got).
    assert.deepEqual(asked.slice(0, 5).map((a) => a.limit), [10, 20, 40, 80, 160]);
    assert.deepEqual(asked.slice(0, 5).map((a) => a.got), [10, 20, 40, 80, 150]);
    assert.ok(asked.slice(5).every((a) => a.limit === 200 && a.got === 0));
    for (let i = 0; i < 300; i++) await t.threadBySubject(`Old ${i}`);
    mailbox.deliver({ from: { email: "new@people.example" }, subject: "New", text: "Hi" });
    await t.sync(inbox);
    assert.deepEqual(asked.at(-1), { limit: 200, got: 1 });
  } finally {
    await t.close();
  }
});

test("a first sync that goes on from its cursor asks for the host's batch at once", async () => {
  // Two batches a sync: the first sync runs out of rounds after 10 and 20, and goes on from its cursor.
  const t = await makeServer({ syncRounds: 2 });
  try {
    const asked = record(t);
    await t.connect({ address: "me@acme.example", history: history(300) });
    await t.server.whenIdle();
    assert.deepEqual(asked.slice(0, 4).map((a) => a.limit), [10, 20, 200, 200]);
    assert.equal(asked.reduce((sum, a) => sum + a.got, 0), 300);
  } finally {
    await t.close();
  }
});

test("on a host with batches of 25 (Cloudflare): 10, 20, then 25", async () => {
  const t = await makeServer({ limits: { syncBatch: 25 } });
  try {
    const asked = record(t);
    await t.connect({ address: "me@acme.example", history: history(100) });
    assert.deepEqual(asked.slice(0, 5).map((a) => a.limit), [10, 20, 25, 25, 25]);
    assert.deepEqual(asked.slice(0, 5).map((a) => a.got), [10, 20, 25, 25, 20]);
  } finally {
    await t.close();
  }
});
