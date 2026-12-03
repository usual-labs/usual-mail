/**
 * Copies of a message in an IMAP mailbox, as the server needs to tell them apart (0.2.0; docs/contract-sync.md, "Which
 * stored message new mail is"): a move or copy by another app keeps the message's bytes, so its `sourceHash`; the same
 * content delivered again has its own. Refs this provider's own moves gave in a folder whose UIDVALIDITY changes before
 * a sync saw them are reported removed. Sources are fetched within a byte budget. Against hoodiecrow.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { createImapProvider } from "../../src/index.ts";
import { applyTracked, syncAll } from "../../src/testing/index.ts";
import { plainMessage } from "../../src/testing/messages.ts";
import { bySize } from "../../src/imap/convert.ts";
import { decodeRef } from "../../src/imap/cursor.ts";
import { OwnMoves } from "../../src/imap/own-moves.ts";
import { find, withOtherApp } from "./scenarios.ts";
import { MODERN, USER, hoodiecrowHarness } from "./servers.ts";

function message(subject: string) {
  return plainMessage({ from: "Bo <bo@people.example>", to: USER, subject });
}

describe("IMAP source hashes", () => {
  it("are the SHA-256 of the bytes; a copy by another app keeps them, the same content delivered again doesn't", async () => {
    const h = await hoodiecrowHarness(MODERN);
    try {
      const { raw, messageId } = message("Copied");
      await h.deliver(raw);
      const state = await syncAll(h.provider, null);
      const first = find(state, messageId);
      assert.equal(first.sourceHash, createHash("sha256").update(raw).digest("hex"));
      await withOtherApp(h.login, async (client) => {
        await client.mailboxOpen("INBOX");
        await client.messageCopy(String(decodeRef(first.ref)!.uid), "Archive", { uid: true });
      });
      // Delivered again: the receiving server writes its own Received line above the same message.
      await h.deliver(`Received: from relay.people.example by mx.mail.example; Wed, 2 Dec 2026 10:00:00 +0000\r\n${raw}`);
      const next = await syncAll(h.provider, state);
      const copies = [...next.messages.values()].filter((m) => m.messageId === messageId);
      assert.equal(copies.length, 2);
      const copied = copies.find((m) => decodeRef(m.ref)!.path === "Archive")!;
      const again = copies.find((m) => decodeRef(m.ref)!.path === "INBOX")!;
      assert.equal(copied.sourceHash, first.sourceHash, "copied by another app: the same bytes");
      assert.notEqual(again.sourceHash, first.sourceHash, "delivered again: bytes of its own");
    } finally {
      await h.close();
    }
  });

  it("are the same however the sources are fetched in groups, and every message comes", async () => {
    const one = await hoodiecrowHarness(MODERN);
    const sent: string[] = [];
    try {
      for (let i = 0; i < 5; i++) {
        const m = plainMessage({ from: "Bo <bo@people.example>", to: USER, subject: `Grouped ${i}`, body: "x".repeat(200 * (i + 1)) });
        sent.push(m.messageId);
        await one.deliver(m.raw);
      }
      const whole = await syncAll(one.provider, null);
      // One byte a group: every message fetched on its own.
      const apart = createImapProvider({ imap: { ...one.login, secure: false }, smtp: { ...one.login, port: one.smtp.port, secure: false } }, { fetchBytes: 1 });
      try {
        const grouped = await syncAll(apart, null);
        const hashes = (result: typeof whole) => sent.map((id) => find(result, id).sourceHash);
        assert.deepEqual(hashes(grouped), hashes(whole));
        assert.deepEqual(sent.map((id) => find(grouped, id).text?.length), sent.map((id) => find(whole, id).text?.length));
      } finally {
        await apart.close();
      }
    } finally {
      await one.close();
    }
  });
});

describe("IMAP sources fetched within a budget", () => {
  it("groups UIDs so their sizes stay within it, a larger message alone", () => {
    const sizes = new Map([[1, 10], [2, 10], [3, 50], [4, 5], [5, 5], [6, 1]]);
    assert.deepEqual(bySize([1, 2, 3, 4, 5, 6], sizes, 20), [[1, 2], [3], [4, 5, 6]]);
    assert.deepEqual(bySize([1, 2], sizes, 1), [[1], [2]]);
    assert.deepEqual(bySize([], sizes, 20), []);
    assert.deepEqual(bySize([7, 8], new Map(), 20), [[7, 8]], "a size not known counts as none");
  });
});

describe("IMAP moves it made itself, and UIDVALIDITY", () => {
  it("knows its refs by folder and UIDVALIDITY", () => {
    const own = new OwnMoves();
    own.moved("1:5:INBOX", "7:3:Archive");
    own.moved("1:6:INBOX", "8:4:Archive");
    own.moved("1:7:INBOX", "7:9:Usual Mail/Receipts");
    assert.deepEqual(own.in("Archive", "7"), ["7:3:Archive"]);
    assert.deepEqual(own.in("Archive", "8"), ["8:4:Archive"]);
    assert.deepEqual(own.in("Archive", "9"), []);
  });

  it("reports a ref its own move gave as removed when the folder's UIDVALIDITY changed before a sync saw it", async () => {
    const h = await hoodiecrowHarness(MODERN);
    try {
      const { raw, messageId } = message("Archived, then the folder made again");
      await h.deliver(raw);
      const state = await syncAll(h.provider, null);
      const [placed] = await applyTracked(h.provider, state, [{ op: "place", ref: find(state, messageId).ref, inInbox: false, category: null, screened: false }]);
      assert.equal(decodeRef(placed!.ref!)!.path, "Archive");
      // Another app makes the archive again (a new UIDVALIDITY) with the message in it, before this provider syncs.
      await withOtherApp(h.login, async (client) => {
        await client.mailboxDelete("Archive");
        await client.mailboxCreate("Archive");
        await client.append("Archive", raw);
      });
      const next = await syncAll(h.provider, state);
      assert.ok(next.removed.includes(placed!.ref!), "the ref the move gave is reported gone");
      const again = find(next, messageId);
      assert.notEqual(decodeRef(again.ref)!.uidValidity, decodeRef(placed!.ref!)!.uidValidity);
      const later = await syncAll(h.provider, next);
      assert.deepEqual([later.removed, later.upserted], [[], []], "reported once");
    } finally {
      await h.close();
    }
  });
});
