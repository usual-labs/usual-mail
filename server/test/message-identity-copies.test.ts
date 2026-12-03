// Copies of one message on IMAP, and which of them the stored message follows (0.2.0; the items the pictures' fourth
// review left before IMAP is used with real mail, known-issues.md). A copy another app moved or copied has the message's
// own bytes (`sourceHash`); a copy delivered again, even of exactly the same content, has its own. Every copy of the same
// kind is held until the stored copy's ref is reported removed; then the best one takes its place: its bytes first,
// outside the trash and spam first, the newest first. At most `HELD_OTHERS` copies without its bytes are held. The
// memory mailbox stands in for IMAP: delivering `{ ...message }` copies it with its bytes, and leaving `sourceHash` out
// delivers it again. Made-up addresses.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import type { Inbox, ProviderMessage } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { heldCopies, messages } from "../src/db/index.ts";
import { HELD_OTHERS } from "../src/sync/identity.ts";
import type { MemoryMailbox } from "../src/testing/index.ts";
import { at, historyFromKnown, HOUR, KNOWN, makeServer, type TestServer } from "./helpers.ts";

const ME = { name: "Me", email: "me@acme.example" };
const PEER = { name: "Pat", email: "pat@peer.example" };

let t: TestServer;
let inbox: Inbox;
let mailbox: MemoryMailbox;

beforeEach(async () => {
  t = await makeServer();
  ({ inbox, mailbox } = await t.connect({ address: ME.email, history: [historyFromKnown] }));
});
afterEach(() => t.close());

/** A known sender's message, stored; with the thread and the message as the mailbox holds it. */
async function stored(messageId: string, extra: Partial<ProviderMessage> = {}) {
  const thread = await t.receive(inbox, { from: KNOWN, cc: [PEER], subject: "Plans", text: "the real plan", messageId, date: at(-3 * HOUR), ...extra });
  const first = mailbox.messages().find((m) => m.messageId === messageId)!;
  const id = (await t.server.thread(t.person, thread.id)).messages[0]!.id;
  return { thread, first, id };
}

const heldRefs = async () => (await t.host.db.select({ ref: heldCopies.ref }).from(heldCopies)).map((row) => row.ref).sort();

describe("a copy delivered again never wins over the message moved (the review's case a)", () => {
  test("a forged exact copy filed as spam, then another app copies the message to the archive and expunges it later: archived, not trashed", async () => {
    const { thread, first } = await stored("a1@lumen.example");
    // Someone copied on it sends it again: the same content, its own bytes. Held first, so the oldest.
    mailbox.deliver({ ...first, sourceHash: undefined, ref: "forged", placement: { inInbox: false, spam: true } });
    await t.sync(inbox);
    t.clock.advance(HOUR);
    mailbox.deliver({ ...first, ref: "archived", placement: { inInbox: false } });
    await t.sync(inbox);
    mailbox.remove(first.ref);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.equal(detail.thread.trashed, false, "the forged copy in spam never takes the message's place");
    assert.equal(detail.thread.done, true, "archived in the other app: done here");
    assert.equal(detail.messages.length, 1);
    assert.deepEqual(await heldRefs(), ["forged"], "the forged copy stays held, changing nothing");
  });

  test("the same in one batch: a forged copy in the inbox and the move to the archive, the stored copy gone with them", async () => {
    const { thread, first } = await stored("a2@lumen.example");
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "done" } });
    await t.server.whenIdle();
    const now = mailbox.messages().find((m) => m.messageId === "a2@lumen.example")!;
    mailbox.deliver({ ...now, sourceHash: undefined, ref: "forged", placement: { inInbox: true } });
    mailbox.deliver({ ...now, ref: "moved", placement: { inInbox: false, category: "receipt" } });
    mailbox.remove(now.ref);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.equal(detail.thread.category, "receipt", "the move's own copy is where it lives now");
    assert.equal(detail.messages.length, 1);
    assert.ok(first.sourceHash);
  });

  test("deleted in another app (moved to the trash) while a forged copy sits in the inbox: trashed, not brought back", async () => {
    const { thread, first } = await stored("a3@lumen.example");
    mailbox.deliver({ ...first, sourceHash: undefined, ref: "forged", placement: { inInbox: true } });
    await t.sync(inbox);
    t.clock.advance(HOUR);
    // The move seen in two syncs (another app copying, then expunging), so both copies are held when the ref goes.
    mailbox.deliver({ ...first, ref: "binned", placement: { inInbox: false, trashed: true } });
    await t.sync(inbox);
    mailbox.remove(first.ref);
    await t.sync(inbox);
    assert.equal((await t.server.thread(t.person, thread.id)).thread.trashed, true);
  });

  test("of two copies with its bytes, one in the trash and one outside, the one outside wins, though older", async () => {
    const { thread, first } = await stored("a4@lumen.example");
    mailbox.deliver({ ...first, ref: "in-trash", placement: { inInbox: false, trashed: true } });
    await t.sync(inbox);
    t.clock.advance(HOUR);
    mailbox.deliver({ ...first, ref: "in-archive", placement: { inInbox: false } });
    await t.sync(inbox);
    mailbox.remove(first.ref);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.equal(detail.thread.trashed, false, "a copy in the trash never wins over another");
    assert.equal(detail.thread.done, true);
  });

  test("of two copies alike, the one held last wins: the other half of the move just made", async () => {
    const { thread, first } = await stored("a5@lumen.example");
    mailbox.deliver({ ...first, ref: "older-copy", placement: { inInbox: false, category: "receipt" } });
    await t.sync(inbox);
    t.clock.advance(HOUR);
    mailbox.deliver({ ...first, ref: "newer-copy", placement: { inInbox: false, category: "invoice" } });
    await t.sync(inbox);
    mailbox.remove(first.ref);
    await t.sync(inbox);
    assert.equal((await t.server.thread(t.person, thread.id)).thread.category, "invoice");
    assert.deepEqual(await heldRefs(), ["older-copy"]);
  });

  test("with no copy of its bytes left, a copy delivered again is what the mailbox still holds: it takes the place", async () => {
    // The person deleted the message for good in another app; an exact copy delivered again is still in the inbox.
    const { thread, first, id } = await stored("a6@lumen.example");
    mailbox.deliver({ ...first, sourceHash: undefined, ref: "again", placement: { inInbox: false } });
    await t.sync(inbox);
    mailbox.remove(first.ref);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.deepEqual(detail.messages.map((m) => m.id), [id], "the same message, where the copy is");
    assert.equal(detail.thread.done, true);
  });
});

describe("a message stored by an earlier build is still known when another app moves it (the review's case b)", () => {
  test("its HTML written differently then: known by its bytes", async () => {
    const { thread, first, id } = await stored("b1@lumen.example", { html: "<p>the real plan</p>" });
    // As a build with another sanitizer stored it: the words as written then, its fingerprint with them.
    await t.host.db.update(messages).set({ html: "<p>the real plan</p><!-- kept by an older sanitizer -->", fingerprint: "an older build's" })
      .where(eq(messages.id, id));
    mailbox.deliver({ ...first, ref: "moved", placement: { inInbox: false } });
    mailbox.remove(first.ref);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.deepEqual(detail.messages.map((m) => m.id), [id], "one message, the stored one, moved");
    assert.equal(detail.thread.done, true);
  });

  test("stored before 0.2.0 (no bytes, no fingerprint kept): known by its content, worked out once", async () => {
    const { thread, first, id } = await stored("b2@lumen.example");
    await t.host.db.update(messages).set({ sourceHash: null, fingerprint: null }).where(eq(messages.id, id));
    mailbox.deliver({ ...first, ref: "moved", placement: { inInbox: false } });
    mailbox.remove(first.ref);
    await t.sync(inbox);
    assert.deepEqual((await t.server.thread(t.person, thread.id)).messages.map((m) => m.id), [id]);
    const row = (await t.host.db.select().from(messages).where(eq(messages.id, id)).get())!;
    assert.ok(row.fingerprint, "its fingerprint is kept from then on");
    assert.equal(row.sourceHash, first.sourceHash, "and the bytes of the copy it now is");
  });
});

describe("matching by content reads what is stored (the review's case c)", () => {
  test("a stored fingerprint is what a copy is compared with: never worked out again for each message of its Message-ID", async () => {
    const { thread, first, id } = await stored("c1@lumen.example");
    await t.host.db.update(messages).set({ fingerprint: "something else" }).where(eq(messages.id, id));
    mailbox.deliver({ ...first, sourceHash: undefined, ref: "again" });
    await t.sync(inbox);
    assert.equal((await t.server.thread(t.person, thread.id)).messages.length, 2, "compared with the stored fingerprint, it is another message");
  });

  test("700 messages with one Message-ID and other words each take no longer than 700 with Message-IDs of their own", async () => {
    // The review measured 73 seconds for 1,400 with every candidate's fingerprint worked out again for each new copy;
    // now each copy is one indexed lookup, so a shared Message-ID costs nothing more. Both in one conversation, as IMAP
    // threads mail without References by its own Message-ID.
    const timed = async (shared: boolean) => {
      const own = await t.connect({ address: `me-${shared}@acme.example`, history: [historyFromKnown] });
      for (let i = 0; i < 700; i++) {
        const messageId = shared ? "c2@lumen.example" : `c2-${i}@lumen.example`;
        own.mailbox.deliver({ from: KNOWN, subject: `Same id ${shared}`, text: `words ${i}`, messageId, threadKey: "mid:c2@lumen.example", date: at(-HOUR) });
      }
      const began = performance.now();
      await t.sync(own.inbox);
      return (performance.now() - began) / 1000;
    };
    const apart = await timed(false);
    const shared = await timed(true);
    assert.equal((await t.threadBySubject("Same id true")).messageCount, 700);
    assert.ok(shared < apart * 2 + 1, `one Message-ID: ${shared.toFixed(1)} s; each its own: ${apart.toFixed(1)} s`);
  });
});

describe("each part of the content counts (the review's case e)", () => {
  const changes: Record<string, (m: ProviderMessage) => Partial<ProviderMessage>> = {
    from: () => ({ from: { name: "Dana Whitfield", email: "dana@other.example" } }),
    to: () => ({ to: [{ email: "someone@acme.example" }] }),
    cc: () => ({ cc: [PEER, { email: "another@peer.example" }] }),
    subject: () => ({ subject: "Plans, again" }),
    date: (m) => ({ date: new Date(Date.parse(m.date) + 60_000).toISOString() }),
    text: () => ({ text: "the real plan, changed" }),
    html: () => ({ html: "<p>the real plan</p>" }),
    attachments: () => ({ attachments: [{ id: "a1", filename: "plan.pdf", mimeType: "application/pdf", size: 3, inline: false }] }),
  };
  for (const [part, change] of Object.entries(changes)) {
    test(`a copy delivered again with another ${part}, as the stored copy goes, is another message`, async () => {
      const { thread, first, id } = await stored(`e-${part}@lumen.example`);
      mailbox.deliver({ ...first, sourceHash: undefined, ref: "other", ...change(first) });
      mailbox.remove(first.ref);
      await t.sync(inbox);
      const ids = (await t.server.thread(t.person, thread.id)).messages.map((m) => m.id);
      assert.equal(ids.length, 1);
      assert.notEqual(ids[0], id, `another ${part}: not the stored message moved`);
    });
  }

  test("the same content delivered again, as the stored copy goes, is the stored message", async () => {
    const { thread, first, id } = await stored("e-same@lumen.example");
    mailbox.deliver({ ...first, sourceHash: undefined, ref: "other", bcc: [{ email: "hidden@peer.example" }] });
    mailbox.remove(first.ref);
    await t.sync(inbox);
    assert.deepEqual((await t.server.thread(t.person, thread.id)).messages.map((m) => m.id), [id], "Bcc isn't part of it");
  });
});

describe("how many copies are held (the review's case f)", () => {
  test(`copies delivered again: at most ${HELD_OTHERS} held per message; copies with its bytes: every one`, async () => {
    const { thread, first } = await stored("f1@lumen.example");
    for (let i = 0; i < 10; i++) mailbox.deliver({ ...first, sourceHash: undefined, ref: `again-${i}`, placement: { inInbox: false, spam: true } });
    await t.sync(inbox);
    assert.equal((await heldRefs()).length, HELD_OTHERS);
    for (let i = 0; i < 6; i++) mailbox.deliver({ ...first, ref: `copy-${i}`, placement: { inInbox: false } });
    await t.sync(inbox);
    const held = await heldRefs();
    assert.equal(held.length, HELD_OTHERS + 6);
    assert.equal(held.filter((ref) => ref.startsWith("copy-")).length, 6);
    assert.equal((await t.server.thread(t.person, thread.id)).messages.length, 1, "none of them is shown");
  });

  test("a copy not held changes nothing, and nothing when it goes", async () => {
    const { thread, first } = await stored("f2@lumen.example");
    for (let i = 0; i <= HELD_OTHERS; i++) mailbox.deliver({ ...first, sourceHash: undefined, ref: `again-${i}`, placement: { inInbox: true } });
    await t.sync(inbox);
    mailbox.update(`again-${HELD_OTHERS}`, { seen: true, placement: { inInbox: false, trashed: true } });
    await t.sync(inbox);
    mailbox.remove(`again-${HELD_OTHERS}`);
    await t.sync(inbox);
    const detail = await t.server.thread(t.person, thread.id);
    assert.equal(detail.thread.trashed, false);
    assert.equal(detail.messages.length, 1);
  });
});
