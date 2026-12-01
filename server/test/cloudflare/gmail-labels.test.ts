// Gmail, label only, on Cloudflare (the owner's decision of 2026-12-01: "dont move them anywhere. just label them."):
// the same sync code in workerd, the store migrated by the Durable Object's own migrator (0024, the kept-out mark). A
// screened stranger keeps the inbox with the Screening label, a thread sorted into a category keeps it with that
// label, done takes it out, archiving it in Gmail is done, and mail filed out of the inbox before stays out.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("0024's selection on the Durable Object's SQLite is Node's (the review of 63d93b7)", async () => {
  const update = readFileSync(new URL("../../migrations/0024_kept_out.sql", import.meta.url), "utf8").split("--> statement-breakpoint").at(-1)!;
  const now = Date.now();
  await server.sql("INSERT INTO inboxes (id, name, address, color, provider, trust, status, created_at, credentials) VALUES ('inb_r', 'G', 'g@old.example', '#000000', 'gmail', 'act_with_undo', 'ok', ?, 'sealed')", now);
  const thread = (id: string, flags: { done?: number; trashed?: number; removed?: number } = {}) => server.sql(
    "INSERT INTO threads (id, inbox_id, thread_key, subject, snippet, participants, last_message_at, message_count, unread, has_attachments, done, trashed, removed, category, created_at) VALUES (?, 'inb_r', ?, ?, '', '[]', ?, 1, 0, 0, ?, ?, ?, 'conversation', ?)",
    id, id, id, now, flags.done ?? 0, flags.trashed ?? 0, flags.removed ?? 0, now);
  let n = 0;
  const message = (threadId: string, placement: object, outgoing = 0) => server.sql(
    "INSERT INTO messages (id, thread_id, inbox_id, ref, \"references\", from_address, to_addresses, cc_addresses, bcc_addresses, date, subject, unread, outgoing, automated, placement, seen, created_at) VALUES (?, ?, 'inb_r', ?, '[]', '{\"email\":\"a@old.example\"}', '[]', '[]', '[]', ?, 'S', 0, ?, 0, ?, 1, ?)",
    `msg_r${++n}`, threadId, `ref-r${n}`, now, outgoing, JSON.stringify(placement), now);
  const out = { inInbox: false, category: null, screened: false, stack: null, trashed: false, spam: false };
  const inbox = { ...out, inInbox: true };
  await thread("r_filed"); await message("r_filed", { ...out, category: "newsletter" });
  await thread("r_mixed"); await message("r_mixed", out); await message("r_mixed", inbox);
  await thread("r_home"); await message("r_home", inbox);
  await thread("r_done", { done: 1 }); await message("r_done", out);
  await thread("r_trashed", { trashed: 1 }); await message("r_trashed", { ...out, trashed: true });
  await thread("r_gone", { removed: 1 }); await message("r_gone", out);
  await thread("r_sent"); await message("r_sent", { inInbox: false }, 1);
  await thread("r_sent_in"); await message("r_sent_in", out); await message("r_sent_in", { inInbox: true }, 1);
  await thread("r_noflag"); await message("r_noflag", { category: null });
  await thread("r_junk"); await message("r_junk", out); await message("r_junk", { ...inbox, trashed: true }); await message("r_junk", { ...inbox, spam: true });
  await server.sql(update);
  const rows = await server.sql<{ id: string; kept_out: number }>("SELECT id, kept_out FROM threads WHERE inbox_id = 'inb_r' ORDER BY id");
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.kept_out])), {
    r_done: 0, r_filed: 1, r_gone: 0, r_home: 0, r_junk: 1, r_mixed: 0, r_noflag: 1, r_sent: 0, r_sent_in: 1, r_trashed: 0,
  });
});
