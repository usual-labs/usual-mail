// Migration 0025 (0.2.0, which stored message new mail is on IMAP): each message's `source_hash` and `fingerprint`, and
// each held copy's `source_hash`, null for what was stored before, with two partial indexes; then, at the server's
// next start, every IMAP message's fingerprint worked out from what its row stores (`fillStoredFingerprints`, which SQL
// can't do), Gmail's left without. A made-up store at migration 0024, then every migration, then the start's step.

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createClient } from "@libsql/client";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { attachments, messages, schema } from "../src/db/index.ts";
import { fillStoredFingerprints } from "../src/db/upgrade.ts";
import type { Ctx } from "../src/service/context.ts";
import { contentFingerprint } from "../src/sync/identity.ts";

test("adds the columns empty, and the next start fills IMAP mail's fingerprints from what it stores, not Gmail's", async () => {
  const dir = await mkdtemp(join(tmpdir(), "usual-mail-0025-"));
  try {
    const source = fileURLToPath(new URL("../migrations", import.meta.url));
    const older = join(dir, "migrations");
    await cp(source, older, { recursive: true });
    const journal = JSON.parse(await readFile(join(older, "meta/_journal.json"), "utf8")) as { entries: Array<{ tag: string }> };
    journal.entries = journal.entries.filter((entry) => entry.tag <= "0024_kept_out");
    await writeFile(join(older, "meta/_journal.json"), JSON.stringify(journal));
    const client = createClient({ url: `file:${join(dir, "store.db")}` });
    await migrate(drizzle(client), { migrationsFolder: older });

    const inbox = (id: string, provider: string, position: number) => ({
      sql: "INSERT INTO inboxes (id, name, address, color, provider, trust, status, created_at, credentials, version, history_done, sync_cursor, icon, position) VALUES (?, ?, ?, '#000000', ?, 'suggest', 'ok', 0, 'x', 1, 1, '0', 'person', ?)",
      args: [id, id, `${id}@acme.example`, provider, position],
    });
    const thread = (id: string, inboxId: string) => ({
      sql: "INSERT INTO threads (id, inbox_id, thread_key, subject, snippet, participants, last_message_at, message_count, unread, has_attachments, category, screened, done, trashed, removed, sender, created_at) VALUES (?, ?, ?, 'Plans', '', '[]', 1, 1, 0, 0, 'unknown', 0, 0, 0, 0, 'dana@lumen.example', 1)",
      args: [id, inboxId, `key-${id}`],
    });
    const message = (id: string, threadId: string, inboxId: string, text: string, html: string | null) => ({
      sql: `INSERT INTO messages (id, thread_id, inbox_id, ref, message_id, "references", from_address, to_addresses, cc_addresses, bcc_addresses, date, subject,
        text, html, unread, outgoing, automated, placement, seen, created_at) VALUES (?, ?, ?, ?, ?, '[]', '{"name":"Dana","email":"Dana@Lumen.example"}', '[{"email":"me@acme.example"}]', '[{"email":"pat@peer.example"}]', '[]', 1795000000000, 'Plans',
        ?, ?, 0, 0, 0, '{"inInbox":true,"category":null,"screened":false,"trashed":false,"spam":false}', 1, 0)`,
      args: [id, threadId, inboxId, `ref-${id}`, `${id}@lumen.example`, text, html],
    });
    await client.batch([
      inbox("inb_imap", "imap", 0),
      inbox("inb_gmail", "gmail", 1),
      thread("thr_imap", "inb_imap"),
      thread("thr_gmail", "inb_gmail"),
      message("msg_plain", "thr_imap", "inb_imap", "the real plan", null),
      message("msg_files", "thr_imap", "inb_imap", "with a file", "<p>with a file</p>"),
      message("msg_gmail", "thr_gmail", "inb_gmail", "on Gmail", null),
      { sql: "INSERT INTO attachments (id, message_id, provider_id, filename, mime_type, size, inline, position) VALUES ('att_1', 'msg_files', '1', 'plan.pdf', 'application/pdf', 3, 0, 0)", args: [] },
      { sql: "INSERT INTO held_copies (inbox_id, ref, message_id, seen, placement, held_at) VALUES ('inb_imap', 'ref-copy', 'msg_plain', 1, '{\"inInbox\":false,\"screened\":false,\"trashed\":false,\"spam\":false}', 5)", args: [] },
    ], "write");
    const before = await client.execute("SELECT * FROM messages ORDER BY id");
    await migrate(drizzle(client), { migrationsFolder: source });

    const after = await client.execute("SELECT * FROM messages ORDER BY id");
    for (const [i, row] of after.rows.entries()) {
      assert.deepEqual([row.source_hash, row.fingerprint], [null, null], "nothing hashed by the migration");
      const was = before.rows[i]!;
      assert.deepEqual(Object.fromEntries(Object.entries(row).filter(([key]) => key in was)), { ...was }, "nothing else changed");
    }
    assert.equal((await client.execute("SELECT source_hash FROM held_copies")).rows[0]!.source_hash, null);
    const indexes = await client.execute("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND name IN ('messages_source_hash', 'messages_fingerprint') ORDER BY name");
    assert.deepEqual(indexes.rows.map((row) => row.name), ["messages_fingerprint", "messages_source_hash"]);
    assert.ok(indexes.rows.every((row) => /WHERE \w+ IS NOT NULL/.test(String(row.sql))), "partial: Gmail's rows cost nothing");

    const db = drizzle(client, { schema });
    const ctx = { db } as unknown as Ctx;
    await fillStoredFingerprints(ctx);
    const rows = await db.select().from(messages).orderBy(asc(messages.id));
    for (const row of rows) {
      if (row.inboxId === "inb_gmail") {
        assert.equal(row.fingerprint, null, "Gmail matches by ref alone");
        continue;
      }
      const files = await db.select().from(attachments).where(eq(attachments.messageId, row.id)).orderBy(asc(attachments.position));
      assert.equal(row.fingerprint, await contentFingerprint({ ...row, attachments: files }), `${row.id}: worked out from its row`);
    }
    assert.notEqual(rows.find((row) => row.id === "msg_plain")!.fingerprint, rows.find((row) => row.id === "msg_files")!.fingerprint);
    const filled = await client.execute("SELECT id, fingerprint FROM messages ORDER BY id");
    await fillStoredFingerprints(ctx);
    assert.deepEqual((await client.execute("SELECT id, fingerprint FROM messages ORDER BY id")).rows, filled.rows, "once: a second start changes nothing");
    client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
