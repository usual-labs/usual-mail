/**
 * Gmail's write-back since its sorting became label only (the owner's decision of 2026-12-01): a write that only
 * changes labels leaves INBOX as it is (`keepInbox`), so it can't undo an archive the person just made in Gmail; and a
 * Snoozed label Gmail refuses to create (a reserved name, say) doesn't stop the write: the rest goes through, the
 * result says the label wasn't kept, and the label isn't asked for again.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGmailProvider } from "../../src/index.ts";
import { FakeGmail, plainMessage, syncAll } from "../../src/testing/index.ts";

const ADDRESS = "me@mail.example";

async function setup() {
  const fake = new FakeGmail({ address: ADDRESS });
  const provider = createGmailProvider(fake.credentials, { fetch: fake.fetch, quotaPerSecond: 1_000_000 });
  const message = await fake.deliver(plainMessage({ from: "Cy <cy@people.example>", to: ADDRESS, subject: "Plans" }).raw);
  const state = await syncAll(provider, null);
  const ref = [...state.view.values()][0]!.ref;
  const names = () => [...message.labelIds].map((id) => fake.mailbox.labels.get(id)?.name ?? id).sort();
  return { fake, provider, message, ref, names };
}

describe("Gmail, label only", () => {
  it("leaves INBOX as it is when asked to keep it, in or out", async () => {
    const { fake, provider, message, ref, names } = await setup();
    // The person archived it in Gmail; the server, not knowing yet, writes a label.
    fake.mailbox.modify(message, [], ["INBOX"]);
    const [kept] = await provider.apply([{ op: "place", ref, inInbox: true, category: "newsletter", screened: false, keepInbox: true }]);
    assert.ok(kept?.ok, kept?.error);
    assert.deepEqual(names(), ["UNREAD", "Usual Mail/Newsletters"], "still archived, now labelled");
    fake.mailbox.modify(message, ["INBOX"], []);
    await provider.apply([{ op: "place", ref, inInbox: false, category: null, screened: false, keepInbox: true }]);
    assert.deepEqual(names(), ["INBOX", "UNREAD"], "still in the inbox, the label gone");
    await provider.apply([{ op: "place", ref, inInbox: false, category: null, screened: false }]);
    assert.deepEqual(names(), ["UNREAD"], "without keepInbox, the inbox as asked");
  });

  it("goes on without a Snoozed label Gmail refuses, says so, and doesn't ask for it again", async () => {
    const { fake, provider, ref, names } = await setup();
    fake.refusedLabelNames.add("usual mail/snoozed");
    const [first] = await provider.apply([{ op: "place", ref, inInbox: true, category: "receipt", screened: false, snoozed: true }]);
    assert.equal(first?.ok, true, first?.error);
    assert.equal(first?.withoutSnoozed, true);
    assert.ok(first?.note, "a note for the record");
    assert.deepEqual(names(), ["INBOX", "UNREAD", "Usual Mail/Receipts"]);
    const asked = fake.requests.filter((r) => r.method === "POST" && r.path === "/labels").length;
    const [second] = await provider.apply([{ op: "place", ref, inInbox: true, category: "receipt", screened: false, snoozed: true }]);
    assert.equal(second?.withoutSnoozed, true);
    assert.equal(fake.requests.filter((r) => r.method === "POST" && r.path === "/labels").length, asked, "not asked again");
    const [plain] = await provider.apply([{ op: "place", ref, inInbox: true, category: "receipt", screened: false }]);
    assert.equal(plain?.withoutSnoozed, undefined, "nothing to say without a snooze");
  });
});
