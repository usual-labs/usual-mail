// The 0.2.0 review's case: a message stored before 0.2.0 (no bytes kept) and four exact copies a stranger delivered
// again; then another app moves the real message to the archive (copy and expunge, one batch). The message follows the
// archived copy, the move's other half, whatever the cap on held copies (identity.ts, `holdCopy`'s `moved`).
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import { heldCopies, messages } from "../src/db/index.ts";
import { at, historyFromKnown, HOUR, KNOWN, makeServer } from "./helpers.ts";


let t: any, inbox: any, mailbox: any;
beforeEach(async () => {
  t = await makeServer();
  ({ inbox, mailbox } = await t.connect({ address: "me@acme.example", history: [historyFromKnown] }));
});
afterEach(() => t.close());

for (const before020 of [false, true]) {
  test(`stored ${before020 ? "before 0.2.0 (no bytes kept)" : "by 0.2.0"}: four forged copies, then the real move to the archive`, async () => {
    const thread = await t.receive(inbox, { from: KNOWN, cc: [{ name: "Pat", email: "pat@peer.example" }], subject: "Plans", text: "the real plan", messageId: "x1@lumen.example", date: at(-3 * HOUR) });
    const first = mailbox.messages().find((m: any) => m.messageId === "x1@lumen.example")!;
    const id = (await t.server.thread(t.person, thread.id)).messages[0]!.id;
    if (before020) await t.host.db.update(messages).set({ sourceHash: null, fingerprint: null }).where(eq(messages.id, id));
    for (let i = 0; i < 4; i++) {
      mailbox.deliver({ ...first, sourceHash: undefined, ref: `forged-${i}`, placement: { inInbox: true } });
      await t.sync(inbox);
      t.clock.advance(HOUR);
    }
    mailbox.deliver({ ...first, ref: "archived", placement: { inInbox: false } });
    mailbox.remove(first.ref);
    await t.sync(inbox);
    const row = (await t.host.db.select().from(messages).where(eq(messages.id, id)).get())!;
    const held = (await t.host.db.select({ ref: heldCopies.ref }).from(heldCopies)).map((r: any) => r.ref).sort();
    const detail = await t.server.thread(t.person, thread.id);
    assert.equal(detail.thread.done, true, "archived: done");
    assert.ok(!held.includes("archived"), "the archived copy left the held copies");
    assert.equal(row.ref, "archived", "the stored message should follow the real move");
  });
}
