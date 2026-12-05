// Mail joining a thread whose mail is all gone starts it anew (the narrow review of 7b8d1a6; docs/contract-sync.md,
// "Applying changes"), with IMAP, where a reply's References root always finds the old thread: the real server and IMAP
// provider against an IMAP server in this process, with fake models. A conversation archived or trashed, then deleted
// at the server, is removed; Dana's reply to it comes back to the inbox (never moved after the old mail to the archive
// or the trash), not done, its category and summary the AI's anew.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { threads } from "../src/db/index.ts";
import { parts } from "../src/node/parts.ts";
import { program, turnAiOn } from "./e2e/ai.ts";
import { rawMail, startMailHost, type MailHost } from "./e2e/imap-server.ts";
import { startWorld, type Json, type World } from "./e2e/world.ts";

let host: MailHost;
let w: World;
beforeEach(async () => {
  host = await startMailHost();
  w = await startWorld({ imap: parts.providers.imap! });
});
afterEach(async () => {
  await w.close();
  await host.close();
  assert.deepEqual(w.errors.filter((line) => !line.includes("Watching")), [], "nothing went wrong in the background");
});

const DANA = "Dana Whitfield <dana@lumen.example>";
let next = 0;
const id = (name: string) => `${name}-${++next}@removed-imap.example`;
const folderOf = async (subject: string) => (await host.folders()).filter((m) => m.subject === subject).map((m) => m.folder);
const row = async (threadId: string) => (await w.host.db.select().from(threads).where(eq(threads.id, threadId)).get())!;

async function connect(): Promise<Json> {
  host.append("INBOX", rawMail({ from: DANA, subject: "Earlier conversation", messageId: id("earlier") }), ["\\Seen"]);
  const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Mail Example", color: "#2F6FED", provider: "imap", credentials: host.credentials(), trust: "act_with_undo" } });
  await w.idle();
  program(w.models);
  await turnAiOn(w, inbox.id);
  return inbox;
}

describe("IMAP: mail joining a removed thread", () => {
  for (const [how, action, folder] of [["archived", { kind: "done" }, "Archive"], ["trashed", { kind: "trash" }, "Trash"]] as const) {
    test(`a conversation ${how}, then deleted at the server: Dana's reply starts it anew in the inbox`, async () => {
      const inbox = await connect();
      const first = id("lunch");
      host.deliver(rawMail({ from: DANA, subject: "Lunch on Friday?", messageId: first, body: "Shall we have lunch on Friday?" }));
      await w.sync(inbox.id);
      await w.idle();
      const thread = await w.thread("Lunch on Friday?");
      assert.equal(thread.summary, "About lunch on friday?");
      await w.ok("POST", "/v1/actions", { body: { threadIds: [thread.id], action } });
      await w.idle();
      await w.sync(inbox.id);
      assert.deepEqual(await folderOf("Lunch on Friday?"), [folder]);
      const { uid } = (await host.folders()).find((m) => m.subject === "Lunch on Friday?")!;
      await host.otherApp(async (client) => {
        await client.mailboxOpen(folder);
        await client.messageDelete(String(uid), { uid: true });
      });
      await w.sync(inbox.id);
      await w.idle();
      assert.deepEqual([(await row(thread.id)).removed, (await row(thread.id)).summary], [true, null], "removed, its words forgotten");

      host.deliver(rawMail({ from: DANA, subject: "Re: Lunch on Friday?", messageId: id("reply"), inReplyTo: first, body: "Still on for Friday?" }));
      await w.sync(inbox.id);
      await w.idle();
      await w.sync(inbox.id);
      await w.idle();
      const back = await row(thread.id);
      assert.deepEqual(
        [back.id, back.removed, back.done, back.trashed, back.keptOut, back.category, back.categorizedBy, back.summary, back.subject],
        [thread.id, false, false, false, false, "conversation", "ai", "About re: lunch on friday?", "Re: Lunch on Friday?"],
        "the same row, started anew: read and sorted by the AI as new mail",
      );
      assert.deepEqual(await folderOf("Re: Lunch on Friday?"), ["INBOX"], `not moved to ${folder} after the old mail`);
    });
  }
});
