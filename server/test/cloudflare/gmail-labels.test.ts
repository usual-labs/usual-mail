// Gmail, label only, on Cloudflare (the owner's decision of 2026-12-01: "dont move them anywhere. just label them."):
// the same sync code in workerd, the store migrated by the Durable Object's own migrator (0024, the kept-out mark). A
// screened stranger keeps the inbox with the Screening label, a thread sorted into a category keeps it with that
// label, done takes it out, archiving it in Gmail is done, and mail filed out of the inbox before stays out.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { plainMessage } from "../../../mail/src/testing/index.ts";
import { ADDRESS, connectGmail, startServer, until, type TestServer } from "./harness.ts";

let server: TestServer;
let token = "";

before(async () => {
  server = await startServer();
  token = (await server.pair()).token;
});

after(async () => {
  await server?.stop();
});

/** Each message's labels by name, without Gmail's categories, for a subject. */
function labels(subject: string): string[][] {
  return [...server.fake.mailbox.messages.values()]
    .filter((m) => m.raw.toString("latin1").includes(`Subject: ${subject}\r\n`))
    .map((m) => [...m.labelIds].map((id) => server.fake.mailbox.labels.get(id)?.name ?? id).filter((name) => !name.startsWith("CATEGORY_")).sort());
}

test("sorting only labels, done and archiving move, and mail already out of the inbox stays out", async () => {
  const receipts = server.fake.mailbox.createLabel("Usual Mail/Receipts", {})!;
  await server.fake.deliver(plainMessage({ from: "Shop <orders@shop.example>", to: ADDRESS, subject: "Old receipt", body: "Filed before." }).raw, [receipts.id]);
  await server.fake.deliver(plainMessage({ from: "Bo <bo@people.example>", to: ADDRESS, subject: "Hello again", body: "From someone let in." }).raw, ["INBOX"]);
  const inbox = await connectGmail(server, token);
  const kept = await until("the first sync", async () => (await server.sql<{ kept_out: number }>("SELECT kept_out FROM threads WHERE subject = ?", "Old receipt"))[0]);
  assert.equal(kept.kept_out, 1, "the history's filed mail is kept out of the inbox");

  await server.fake.deliver(plainMessage({ from: "Tomas <tomas@brightfield.example>", to: ADDRESS, subject: "Pricing?", body: "A stranger asks." }).raw);
  await server.fake.deliver(plainMessage({ from: "Bo <bo@people.example>", to: ADDRESS, subject: "Weekly digest", body: "News." }).raw);
  assert.equal((await server.call("POST", `/v1/inboxes/${inbox.id}/sync`, undefined, token)).status, 204);
  await until("a screened stranger, labelled in the inbox", () => JSON.stringify(labels("Pricing?")) === JSON.stringify([["INBOX", "UNREAD", "Usual Mail/Screening"]]));
  const digest = await until("the digest", async () => (await server.call("GET", "/v1/search?q=digest", undefined, token)).body.items?.[0]);
  const categorized = await server.call("POST", "/v1/actions", { threadIds: [digest.id], action: { kind: "categorize", category: "newsletter" } }, token);
  assert.equal(categorized.status, 200);
  await until("a newsletter, labelled in the inbox", () => JSON.stringify(labels("Weekly digest")) === JSON.stringify([["INBOX", "UNREAD", "Usual Mail/Newsletters"]]));
  const done = await server.call("POST", "/v1/actions", { threadIds: [digest.id], action: { kind: "done" } }, token);
  assert.equal(done.status, 200);
  await until("done: out of the inbox, under its label", () => JSON.stringify(labels("Weekly digest")) === JSON.stringify([["UNREAD", "Usual Mail/Newsletters"]]));

  const [hello] = [...server.fake.mailbox.messages.values()].filter((m) => m.raw.toString("latin1").includes("Subject: Hello again\r\n"));
  server.fake.mailbox.modify(hello!, [], ["INBOX"]);
  assert.equal((await server.call("POST", `/v1/inboxes/${inbox.id}/sync`, undefined, token)).status, 204);
  await until("archived in Gmail: done", async () => (await server.sql<{ done: number }>("SELECT done FROM threads WHERE subject = ?", "Hello again"))[0]?.done === 1);
  assert.deepEqual(labels("Old receipt"), [["Usual Mail/Receipts"]], "never moved into the inbox");
  assert.deepEqual(server.logged(/SQLITE_ERROR/i), []);
});
