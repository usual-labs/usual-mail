// The three public pages Google's Branding page asks for before a Google client leaves Testing (pages/legal.ts): open
// to anyone without signing in, at the server's own address, saying what this server does with mail.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setup, withoutCopyScript } from "./helpers.ts";

const textOf = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("the home page, privacy policy and terms", () => {
  test("anyone can read them, without a session, and none asks to sign in first", async () => {
    const app = setup();
    for (const path of ["/about", "/privacy", "/terms"]) {
      const { status, body } = await app.page(path, { token: "" });
      assert.equal(status, 200, path);
      assert.doesNotMatch(body, /<form/, `${path} holds no form`);
      assert.equal(withoutCopyScript(body).includes("<script"), false, `${path} runs no script`);
    }
  });

  test("the home page says what the app is and who runs it, and links the privacy policy", async () => {
    const text = textOf((await setup().page("/about", { token: "" })).body);
    assert.match(text, /This is a Usual Mail server\. Its owner runs it for their own mail/);
    assert.match(text, /It isn't a service for the public\./);
    assert.match((await setup().page("/about", { token: "" })).body, /href="\/privacy"/);
  });

  test("the privacy policy names the one Gmail permission, where mail is kept, who else gets parts of it, and Google's Limited Use", async () => {
    const text = textOf((await setup().page("/privacy", { token: "" })).body);
    assert.match(text, /https:\/\/www\.googleapis\.com\/auth\/gmail\.modify/);
    assert.match(text, /On this server only, in its own database\./);
    assert.match(text, /to the AI service its owner chose and pays for\. Never attachments, never passwords\./);
    assert.match(text, /adheres to the Google API Services User Data Policy , including the Limited Use requirements\./);
    assert.match(text, /Removing a mailbox from the server deletes its copy there, clears the task lines and dates from its corrections, and, for Gmail, ends the server's access at Google\./);
    // Since Tasks (2026-12-05): labels sort without moving mail, done archives, and the corrections log stays here.
    assert.match(text, /without moving mail out of the inbox\), to archive mail its owner marks done, to move mail to the trash only when its owner asks/);
    assert.match(text, /the AI's short task line and date while the mail is kept\), never mail text, for at most 365 days, and never sent anywhere\./);
    assert.match(text, /To sort and summarize mail, to find what it asks its owner to do, and to see who is waiting for an answer, the server sends parts/);
    // The reviews of 24be613 and 58da52d: IMAP sorting moves mail and may make top-level folders, and what a thread whose
    // mail is gone keeps.
    assert.match(text, /Other mailboxes connect with IMAP, which keeps each message in one folder, so there sorting moves mail/);
    assert.match(text, /When the mailbox has no archive, sent or trash folder, the server creates one at the top level \(Archive, Sent or Trash\)/);
    assert.match(text, /deletes its copy of the messages and everything it worked out from them: the subject, excerpt, participants and sender/);
    assert.match(text, /it keeps only the thread's ids, its category and who chose it \(the AI and its model, a rule, an agent and its name, one of its owner's devices, or a label changed in the mailbox\), where it was \(done, snoozed or set aside\), what the AI said it needs \(a reply, a decision, a payment or a read\), whether it skipped Screening, and when its mail came/);
    assert.match(text, /the highlights its briefs kept of it/);
    assert.match(text, /it keeps the sender's address and unsubscribe address or page until the mailbox is removed/);
    assert.doesNotMatch(text, /keeps the thread's subject/);
    assert.match(text, /When its owner searches in a sentence, only that sentence goes there\./);
    assert.match(text, /When its owner asks for a draft of an answer, the server sends the same service what that conversation says, a few mails its owner sent from the same mailbox \(so the draft reads like them\), and what its owner typed or said\. The app turns speech into words on its owner's own device: no recording reaches this server or that service\./);
    assert.match(text, /through Browser Use, which is sent only the sender's page and the inbox's address/);
  });

  test("the privacy policy says what 0.4.0 added: Outlook and its permissions, a draft's files, and agents with their log", async () => {
    const text = textOf((await setup().page("/privacy", { token: "" })).body);
    assert.match(text, /to send mail when its owner chooses to\. It never deletes mail for good\./);
    assert.match(text, /connect through Microsoft Graph, with the permissions their owner accepts when signing in \( Mail\.ReadWrite , Mail\.Send , User\.Read , offline_access \)/);
    assert.match(text, /done mail moves to the archive folder and trashed mail to Deleted Items\./);
    assert.match(text, /Files its owner adds to a draft are kept until it is sent or deleted\./);
    assert.match(text, /the server keeps what that agent read and did, for 90 days\./);
    assert.match(text, /it sees only the mailboxes its owner allows, never mail this server recognises as a one-time code, a sign-in link or a password reset, and what it reads goes to whoever runs it\./);
  });

  test("both pages say what alerts on an iPhone hand to Usual Labs' relay and to Apple", async () => {
    const about = textOf((await setup().page("/about", { token: "" })).body);
    assert.match(about, /They receive nothing from it but what alerts on an iPhone need/);
    const text = textOf((await setup().page("/privacy", { token: "" })).body);
    assert.match(text, /They receive nothing from it but what alerts on an iPhone need \(below\)\./);
    assert.match(text, /a relay run by whoever made that app \(Usual Labs, for their own\), which hands it to Apple/);
    assert.match(text, /The server seals it first, so that only that phone can read it\. The relay learns the server's address, the phone's address and its device token at Apple/);
  });

  test("every page's footer links them and the source code", async () => {
    const { body } = await setup().page("/inboxes");
    for (const path of ["/about", "/privacy", "/terms"]) assert.match(body, new RegExp(`<a href="${path}">`), path);
    assert.match(body, /<a href="https:\/\/github\.com\/usual-labs\/usual-mail">Source code<\/a> \(AGPL-3\.0\)/);
  });
});
