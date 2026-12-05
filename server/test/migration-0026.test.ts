// Migration 0026 (2026-12-05, Tasks and the corrections log): columns and a table only, no rebuild (on Cloudflare a
// rebuild would cascade). Every thread has no task after the upgrade and nothing else changes; the corrections log is
// empty; the one-off asking of tasks waits for the first start.

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { schema } from "../src/db/index.ts";
import { toThread } from "../src/service/rows.ts";

test("adds the task columns, empty, the corrections log, empty, and changes nothing else", async () => {
  const dir = await mkdtemp(join(tmpdir(), "usual-mail-0026-"));
  try {
    const source = fileURLToPath(new URL("../migrations", import.meta.url));
    const sql = await readFile(join(source, "0026_tasks.sql"), "utf8");
    assert.doesNotMatch(sql, /DROP TABLE|__new_|RENAME TO/i, "no table rebuild");
    const older = join(dir, "migrations");
    await cp(source, older, { recursive: true });
    const journal = JSON.parse(await readFile(join(older, "meta/_journal.json"), "utf8")) as { entries: Array<{ tag: string }> };
    journal.entries = journal.entries.filter((entry) => entry.tag <= "0025_source_hash");
    await writeFile(join(older, "meta/_journal.json"), JSON.stringify(journal));
    const client = createClient({ url: `file:${join(dir, "store.db")}` });
    await migrate(drizzle(client), { migrationsFolder: older });
    await client.batch([
      { sql: "INSERT INTO inboxes (id, name, address, color, provider, trust, status, created_at, credentials, version, history_done, sync_cursor, icon, position) VALUES ('inb_a', 'A', 'me@acme.example', '#000000', 'gmail', 'suggest', 'ok', 0, 'x', 1, 1, 'gmail1.e30', 'person', 0)", args: [] },
      { sql: "INSERT INTO threads (id, inbox_id, thread_key, subject, snippet, participants, last_message_at, message_count, unread, has_attachments, category, categorized_by, screened, done, trashed, removed, sender, created_at, event) VALUES ('thr_n', 'inb_a', 'k1', 'Ready for pickup', '', '[]', 1, 1, 1, 0, 'notification', 'ai', 0, 0, 0, 0, 'notices@parcelway.example', 1, '{\"status\":\"Ready for pickup\",\"about\":null,\"when\":null}')", args: [] },
      { sql: "INSERT INTO threads (id, inbox_id, thread_key, subject, snippet, participants, last_message_at, message_count, unread, has_attachments, category, categorized_by, screened, done, trashed, removed, sender, created_at, summary) VALUES ('thr_c', 'inb_a', 'k2', 'Contract', '', '[]', 2, 1, 1, 0, 'conversation', 'ai', 0, 0, 0, 0, 'dana@lumen.example', 2, 'Asks you to sign')", args: [] },
    ], "write");
    const before = await client.execute("SELECT * FROM threads ORDER BY id");
    await migrate(drizzle(client), { migrationsFolder: source });
    const after = await client.execute("SELECT * FROM threads ORDER BY id");
    for (const [i, row] of after.rows.entries()) {
      assert.deepEqual([row.task_ai, row.task_choice, row.task, row.task_again], [null, null, null, 0]);
      const was = before.rows[i]!;
      assert.deepEqual(Object.fromEntries(Object.entries(row).filter(([key]) => key in was)), { ...was }, "nothing else changed");
    }
    assert.equal((await client.execute("SELECT count(*) AS n FROM ai_corrections")).rows[0]!.n, 0);
    assert.equal((await client.execute("SELECT tasks_asked_again FROM server_state")).rows.every((row) => row.tasks_asked_again === null), true);
    const plan = await client.execute("EXPLAIN QUERY PLAN SELECT id FROM threads WHERE inbox_id = 'inb_a' AND task IS NOT NULL ORDER BY last_message_at DESC");
    assert.ok(plan.rows.some((row) => String(row.detail).includes("threads_tasks")), "the Tasks list reads its partial index");
    const rows = await drizzle(client, { schema }).select().from(schema.threads).all();
    assert.deepEqual(rows.map((row) => toThread(row).task), [undefined, undefined]);
    client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
