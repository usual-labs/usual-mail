// End to end with IMAP, the Sent folder (0.2.0; docs/contract-sync.md, "The Sent folder"): the real server and the real
// IMAP provider against an IMAP server in this process whose sent mail sits in a folder no rule finds ("Outbox Copies",
// neither marked `\Sent` nor named as a Sent folder), driven through REST. The inbox says the server found no Sent
// folder; named by hand, the folder is read, the person's own mail from other apps is theirs and the people they wrote
// to are let in. A name the mailbox doesn't list is refused. Made-up addresses.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import type { MailEvent } from "@usualmail/core";
import { parts } from "../src/node/parts.ts";
import { rawMail, startMailHost, USER, type MailHost } from "./e2e/imap-server.ts";
import { startWorld, type Json, type World } from "./e2e/world.ts";

let host: MailHost;
let w: World;
beforeEach(async () => {
  host = await startMailHost({ hiddenSent: "Outbox Copies" });
  w = await startWorld({ imap: parts.providers.imap! });
});
afterEach(async () => {
  await w.close();
  await host.close();
  assert.deepEqual(w.errors.filter((line) => !line.includes("Watching")), [], "nothing went wrong in the background");
});

const CAROL = "Carol <carol@people.example>";
const inboxOf = async (id: string): Promise<Json> => (await w.ok("GET", "/v1/inboxes")).find((inbox: Json) => inbox.id === id);

describe("IMAP end to end: the Sent folder", () => {
  test("none found: the inbox says so; named by hand, mail sent from other apps is the person's and its people are let in", async () => {
    const inbox = await w.ok("POST", "/v1/inboxes", { body: { name: "Mail Example", color: "#2F6FED", provider: "imap", credentials: host.credentials(), trust: "act_with_undo" } });
    await w.idle();
    const connected = await inboxOf(inbox.id);
    assert.equal(connected.connection.sentFound, null, "the inbox says no Sent folder was found");
    assert.equal(connected.connection.sentFolder, undefined);

    // The person writes to Carol from their phone, which keeps its copy in "Outbox Copies"; Carol answers.
    const hour = 60 * 60 * 1000;
    host.append("Outbox Copies", rawMail({ from: `Me <${USER}>`, to: CAROL, subject: "Lunch on Friday?", messageId: "lunch-1@mail.example", date: new Date(Date.now() - hour) }), ["\\Seen"]);
    host.deliver(rawMail({ from: CAROL, subject: "Re: Lunch on Friday?", messageId: "lunch-2@people.example", inReplyTo: "lunch-1@mail.example" }));
    await w.sync(inbox.id);
    const reply = await w.thread("Re: Lunch on Friday?");
    assert.equal(reply.screened, true, "without the Sent folder, Carol is a stranger");

    const { events, stop } = await w.listen(w.personToken);
    const named = await w.ok("PATCH", `/v1/inboxes/${inbox.id}`, { body: { credentials: { ...host.credentials(), sentFolder: "Outbox Copies" } } });
    assert.equal(named.connection.sentFolder, "Outbox Copies");
    await w.idle();
    await w.sync(inbox.id);
    stop();
    const after = await inboxOf(inbox.id);
    assert.equal(after.connection.sentFound, "Outbox Copies");
    const changed = events.filter((e): e is Extract<MailEvent, { type: "inbox.changed" }> => e.type === "inbox.changed" && e.inbox.id === inbox.id);
    assert.ok(changed.some((e) => e.inbox.connection.kind === "imap" && e.inbox.connection.sentFound === "Outbox Copies"), "told with inbox.changed");
    // The thread now starts with the phone's copy, its subject the first message's.
    const detail = await w.ok("GET", `/v1/threads/${reply.id}`);
    assert.equal(detail.thread.subject, "Lunch on Friday?");
    assert.deepEqual(detail.messages.map((m: Json) => m.outgoing), [true, false], "the phone's copy is the person's own, Carol's reply joins it");
    assert.equal(detail.thread.screened, false, "Carol, written to from the phone, is let in");
  });

  test("a name the mailbox doesn't list is refused, with the folders it has", async () => {
    const refused = await w.call("POST", "/v1/inboxes", {
      body: { name: "Mail Example", color: "#2F6FED", provider: "imap", credentials: { ...host.credentials(), sentFolder: "Sent Mail" }, trust: "act_with_undo" },
    });
    assert.equal(refused.status, 502);
    assert.match(refused.body.error.message, /has no folder named "Sent Mail".*"Outbox Copies"/);
  });
});
