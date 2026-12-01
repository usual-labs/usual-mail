// A store from before Gmail went label only (the owner's decision of 2026-12-01) upgrades with every thread the old
// sorting left out of the provider's inbox while not done marked as kept out (migration 0024), so the server never
// puts it back ("Leave them where they are"); threads in the inbox, done, trashed or gone are not marked.

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { asc } from "drizzle-orm";
import { threads } from "../src/db/index.ts";
import { openDatabase } from "../src/node/db.ts";
import { HOUR, START } from "./helpers.ts";

test("threads the old sorting left out of the inbox, not done, are kept out; no other thread is", async () => {
  const dir = await mkdtemp(join(tmpdir(), "usual-mail-labels-"));
  try {
    const source = fileURLToPath(new URL("../migrations", import.meta.url));
    const older = join(dir, "migrations");
    await cp(source, older, { recursive: true });
    const journal = JSON.parse(await readFile(join(older, "meta/_journal.json"), "utf8")) as { entries: Array<{ tag: string }> };
    journal.entries = journal.entries.filter((entry) => entry.tag <= "0023_unsubscribe");
    assert.equal(journal.entries.at(-1)!.tag, "0023_unsubscribe");
    await writeFile(join(older, "meta/_journal.json"), JSON.stringify(journal));
    const file = join(dir, "before.db");
    const client = createClient({ url: `file:${file}` });
    await migrate(drizzle(client), { migrationsFolder: older });

    const now = Date.parse(START);
    const thread = (id: string, inbox: string, flags: { done?: boolean; trashed?: boolean; removed?: boolean; category?: string }) => ({
      sql: "INSERT INTO threads (id, inbox_id, thread_key, subject, snippet, participants, last_message_at, message_count, unread, has_attachments, done, trashed, removed, category, created_at) VALUES (?, ?, ?, ?, '', '[]', ?, 1, 0, 0, ?, ?, ?, ?, ?)",
      args: [id, inbox, id, `Subject ${id}`, now - HOUR, flags.done ? 1 : 0, flags.trashed ? 1 : 0, flags.removed ? 1 : 0, flags.category ?? "conversation", now],
    });
    let n = 0;
    const message = (threadId: string, inbox: string, placement: object, outgoing = false) => ({
      sql: "INSERT INTO messages (id, thread_id, inbox_id, ref, \"references\", from_address, to_addresses, cc_addresses, bcc_addresses, date, subject, unread, outgoing, automated, placement, seen, created_at) VALUES (?, ?, ?, ?, '[]', '{\"email\":\"a@old.example\"}', '[]', '[]', '[]', ?, 'S', 0, ?, 0, ?, 1, ?)",
      args: [`msg_${++n}`, threadId, inbox, `ref-${n}`, now - HOUR, outgoing ? 1 : 0, JSON.stringify(placement), now],
    });
    const out = (extra: object = {}) => ({ inInbox: false, category: null, screened: false, stack: null, trashed: false, spam: false, ...extra });
    const inInbox = { ...out(), inInbox: true };
    await client.batch([
      { sql: "INSERT INTO inboxes (id, name, address, color, provider, trust, status, created_at, credentials) VALUES ('inb_g', 'G', 'g@old.example', '#000000', 'gmail', 'act_with_undo', 'ok', ?, 'sealed')", args: [now] },
      thread("thr_filed", "inb_g", { category: "newsletter" }), message("thr_filed", "inb_g", out({ category: "newsletter" })),
      thread("thr_screened", "inb_g", {}), message("thr_screened", "inb_g", out({ screened: true })),
      thread("thr_stacked", "inb_g", {}), message("thr_stacked", "inb_g", out({ stack: "reply_later" })),
      // One message out and the reply in: Gmail shows the thread in the inbox.
      thread("thr_mixed", "inb_g", {}), message("thr_mixed", "inb_g", out()), message("thr_mixed", "inb_g", inInbox),
      thread("thr_home", "inb_g", {}), message("thr_home", "inb_g", inInbox),
      thread("thr_done", "inb_g", { done: true }), message("thr_done", "inb_g", out()),
      thread("thr_trashed", "inb_g", { trashed: true }), message("thr_trashed", "inb_g", out({ trashed: true })),
      thread("thr_gone", "inb_g", { removed: true }), message("thr_gone", "inb_g", out()),
      // Only the person's own sent mail: nothing incoming to place.
      thread("thr_sent", "inb_g", {}), message("thr_sent", "inb_g", { inInbox: false }, true),
      // The person's reply says nothing of where the thread is: only incoming mail is placed.
      thread("thr_replied", "inb_g", { category: "receipt" }), message("thr_replied", "inb_g", out({ category: "receipt" })),
      message("thr_replied", "inb_g", inInbox, true),
      // Write-back skips trashed and spam messages, so they say nothing either (the review of 63d93b7).
      thread("thr_junk", "inb_g", { category: "invoice" }), message("thr_junk", "inb_g", out({ category: "invoice" })),
      message("thr_junk", "inb_g", { ...inInbox, trashed: true }), message("thr_junk", "inb_g", { ...inInbox, spam: true }),
      thread("thr_only_trashed", "inb_g", {}), message("thr_only_trashed", "inb_g", { ...out(), trashed: true }),
    ], "write");
    client.close();

    const store = await openDatabase(`file:${file}`);
    const rows = await store.db.select({ id: threads.id, keptOut: threads.keptOut }).from(threads).orderBy(asc(threads.id));
    assert.deepEqual(Object.fromEntries(rows.map((row) => [row.id, row.keptOut])), {
      thr_done: false, thr_filed: true, thr_gone: false, thr_home: false, thr_junk: true, thr_mixed: false, thr_only_trashed: false,
      thr_replied: true, thr_screened: true, thr_sent: false, thr_stacked: true, thr_trashed: false,
    });
    store.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
