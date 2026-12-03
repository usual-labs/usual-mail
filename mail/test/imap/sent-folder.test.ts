/**
 * The Sent folder named by hand (0.2.0; docs/contract-sync.md, "The Sent folder"): the only folder read as Sent when
 * given, checked when the credentials are, where sent mail is saved, and what each batch says it read, or that it found
 * none. Against hoodiecrow, with a Sent folder neither marked `\Sent` nor named as one.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createImapProvider } from "../../src/index.ts";
import { syncAll } from "../../src/testing/index.ts";
import { plainMessage } from "../../src/testing/messages.ts";
import { decodeRef } from "../../src/imap/cursor.ts";
import { find } from "./scenarios.ts";
import { BARE, MODERN, USER, hoodiecrowHarness, type ServerProfile } from "./servers.ts";

/** A mailbox whose sent mail sits in a folder no rule finds: neither marked `\Sent` nor named as a Sent folder. */
const HIDDEN_SENT: ServerProfile = {
  ...MODERN,
  name: "a Sent folder no rule finds",
  storage: {
    INBOX: {},
    "": {
      separator: "/",
      folders: {
        Archive: { "special-use": "\\Archive" },
        "Outbox Copies": {},
        Trash: { "special-use": "\\Trash" },
        Junk: { "special-use": "\\Junk" },
      },
    },
  },
};

function mine(subject: string) {
  return plainMessage({ from: `Me <${USER}>`, to: "Bo <bo@people.example>", subject });
}

describe("IMAP's Sent folder", () => {
  it("says it found none when no folder is marked or named as Sent, and reads the one named by hand", async () => {
    const found = await hoodiecrowHarness(HIDDEN_SENT);
    try {
      const { raw, messageId } = mine("Sent from my phone");
      found.server.appendMessage("Outbox Copies", ["\\Seen"], new Date(), Buffer.from(raw).toString("binary"));
      const state = await syncAll(found.provider, null);
      assert.ok(state.log.every((batch) => batch.sentFolder === null), "every batch says none was found");
      assert.equal([...state.messages.values()].some((m) => m.messageId === messageId), false, "its folder isn't read");
      const named = createImapProvider({ imap: { ...found.login, secure: false }, smtp: { ...found.login, port: found.smtp.port, secure: false }, sentFolder: "Outbox Copies" });
      try {
        const connection = named.connection();
        assert.equal(connection.kind === "imap" ? connection.sentFolder : undefined, "Outbox Copies");
        await named.verify();
        const read = await syncAll(named, null);
        assert.ok(read.log.every((batch) => batch.sentFolder === "Outbox Copies"));
        const sent = [...read.messages.values()].find((m) => m.messageId === messageId)!;
        assert.equal(sent.outgoing, true, "mail in the named folder is the mailbox's own");
      } finally {
        await named.close();
      }
    } finally {
      await found.close();
    }
  });

  it("takes the named folder alone: the one marked \\Sent is then another folder, not read", async () => {
    const h = await hoodiecrowHarness({ ...MODERN, storage: { INBOX: {}, "": { separator: "/", folders: { ...(MODERN.storage as { "": { folders: object } })[""].folders, "Outbox Copies": {} } } } }, {}, { sentFolder: "Outbox Copies" });
    try {
      const marked = mine("In the folder marked Sent");
      h.server.appendMessage("Sent", ["\\Seen"], new Date(), Buffer.from(marked.raw).toString("binary"));
      const state = await syncAll(h.provider, null);
      assert.ok(state.log.every((batch) => batch.sentFolder === "Outbox Copies"));
      assert.equal([...state.messages.values()].some((m) => m.messageId === marked.messageId), false);
    } finally {
      await h.close();
    }
  });

  it("finds a name written without the server's namespace, and saves sent mail there", async () => {
    // BARE keeps folders under "INBOX." with "." between: "Sent Items" is "INBOX.Sent Items".
    const h = await hoodiecrowHarness(BARE, {}, { sentFolder: "Sent Items" });
    try {
      await h.provider.verify();
      const first = await syncAll(h.provider, null);
      assert.ok(first.log.every((batch) => batch.sentFolder === "INBOX.Sent Items"));
      const result = await h.provider.send({ from: { email: USER }, to: [{ email: "bo@people.example" }], cc: [], bcc: [], subject: "Saved where named", text: "Hi." });
      assert.equal(result.note, undefined);
      const next = await syncAll(h.provider, first);
      const copy = [...next.messages.values()].find((m) => m.messageId === result.messageId)!;
      assert.equal(decodeRef(copy.ref)!.path, "INBOX.Sent Items");
      assert.equal(copy.outgoing, true);
    } finally {
      await h.close();
    }
  });

  it("refuses at verify a name the mailbox doesn't list, naming the folders it has", async () => {
    const h = await hoodiecrowHarness(HIDDEN_SENT, {}, { sentFolder: "Sent Mail" });
    try {
      await assert.rejects(h.provider.verify(), (error: Error) => {
        assert.match(error.message, /has no folder named "Sent Mail"/);
        assert.match(error.message, /"Outbox Copies"/);
        return true;
      });
      const state = await syncAll(h.provider, null);
      assert.ok(state.log.every((batch) => batch.sentFolder === null), "a named folder that isn't there: none read");
    } finally {
      await h.close();
    }
  });

  it("never takes one of Usual Mail's own folders for Sent", async () => {
    const h = await hoodiecrowHarness(HIDDEN_SENT);
    try {
      const { raw, messageId } = mine("Screened");
      await h.deliver(raw);
      const state = await syncAll(h.provider, null);
      const [placed] = await h.provider.apply([{ op: "place", ref: find(state, messageId).ref, inInbox: false, category: null, screened: true }]);
      assert.ok(placed?.ok, placed?.error);
      const named = createImapProvider({ imap: { ...h.login, secure: false }, smtp: { ...h.login, port: h.smtp.port, secure: false }, sentFolder: "Usual Mail/Screening" });
      try {
        await assert.rejects(named.verify(), /"Usual Mail\/Screening" is one of Usual Mail's own folders/);
        const read = await syncAll(named, null);
        assert.ok(read.log.every((batch) => batch.sentFolder === null));
        assert.equal(find(read, messageId).placement.screened, true, "still the Screening folder");
      } finally {
        await named.close();
      }
    } finally {
      await h.close();
    }
  });

  it("never takes the junk, trash or archive folder for Sent: their mail would be the inbox's own (the 0.2.0 review)", async () => {
    const h = await hoodiecrowHarness(HIDDEN_SENT);
    try {
      for (const [name, role] of [["Junk", "junk"], ["Trash", "trash"], ["Archive", "archive"]] as const) {
        const named = createImapProvider({ imap: { ...h.login, secure: false }, smtp: { ...h.login, port: h.smtp.port, secure: false }, sentFolder: name });
        try {
          await assert.rejects(named.verify(), new RegExp(`"${name}" is your mailbox's ${role} folder, so it can't be the Sent folder`));
          const read = await syncAll(named, null);
          assert.ok(read.log.every((batch) => batch.sentFolder === null), `${name}: none read as Sent`);
        } finally {
          await named.close();
        }
      }
    } finally {
      await h.close();
    }
  });

  it("refuses a Sent folder that is empty, has control characters, or is the inbox", () => {
    const login = { host: "127.0.0.1", port: 1, secure: false, user: USER, password: "x" };
    for (const sentFolder of ["", "  ", "Sent\r\nA1 DELETE INBOX", "inbox", 3]) {
      assert.throws(() => createImapProvider({ imap: login, smtp: login, sentFolder }), /Sent folder/, String(sentFolder));
    }
  });
});
