// The newest sign-in link (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-12-01: "give
// them a pill like codes instead of codes put the button with link there so user can click on it quick"): found by
// fixed rules in mail sorted as a one-time code, only where it can't easily be a trap (https, no user name, password or
// port, its host under the sender's proved domain, words that sign in or confirm), and none when unsure. Delivered as the
// code is, to a person's devices only, never logged.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { RECENT_CODE_MS, RECENT_LINK_HOST_MAX, type Inbox, type MailEvent, type RecentLink } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { findLink } from "../src/codes/link.ts";
import { messages } from "../src/db/index.ts";
import type { DeliverInput } from "../src/testing/index.ts";
import { historyFromKnown, listen, makeServer, type TestServer } from "./helpers.ts";

const PROVED = "lumen.example";
const button = (href: string, words = "Sign in to Lumen") =>
  `<p>Hi, someone asked to sign in to your Lumen account.</p><p><a href="${href}" style="padding:12px">${words}</a></p><p>The link works for 15 minutes.</p>`;
const LOGIN = "https://lumen.example/login/verify?token=Zk3q-9vXa&next=%2Fhome";

describe("which link is found", () => {
  test("a button whose own words sign in, to the sender's proved domain: the link as a URL parser writes it, its host", () => {
    assert.deepEqual(findLink(null, button(LOGIN.replace("&", "&amp;")), PROVED), { url: LOGIN, host: "lumen.example", kind: "sign_in" });
    const sub = "https://accounts.lumen.example/magic?t=1";
    assert.deepEqual(findLink(null, button(sub, "Log in"), PROVED), { url: sub, host: "accounts.lumen.example", kind: "sign_in" });
    assert.equal(findLink(null, button(sub, "Click here to log in with this magic link"), PROVED)?.url, sub);
    // A picture's words are the link's words.
    assert.equal(findLink(null, `<p>Hi.</p><a href="${sub}"><img src="cid:b" alt="Sign in to Lumen"></a>`, PROVED)?.url, sub);
  });

  test("confirm words count only for an email, an address, an account or a sign-up, as the gate's (the review of 2026-12-01)", () => {
    const sub = "https://lumen.example/confirm?t=1";
    for (const words of ["Confirm my email address", "Verify your email", "Activate your account", "Confirm your registration", "E-Mail-Adresse bestätigen"]) {
      assert.deepEqual(findLink(null, button(sub, words), PROVED), { url: sub, host: "lumen.example", kind: "confirm" }, words);
    }
    for (const words of ["Confirm", "Verify", "Verify this device", "Confirm the change", "Authenticate", "Continue", "Open Lumen"]) {
      assert.equal(findLink(null, button(sub, words), PROVED), null, words);
    }
  });

  test("never a link that does the opposite of signing in, even labelled so (the review's mails, each none)", () => {
    const mails: Array<[string, string]> = [
      ["deny", `<p>Use the button below to sign in.</p><a href="https://lumen.example/magic?t=1">Continue</a><p>Didn't ask? <a href="https://lumen.example/deny?t=1">Deny this sign-in</a></p>`],
      ["lock", `<p>Use the button below to log in.</p><a href="https://lumen.example/magic?t=1">Log me in</a><p>Not expecting this? <a href="https://lumen.example/lock?t=1">Lock my account and stop this login</a></p>`],
      ["approve", `<p>Someone is trying to sign in to your Lumen account from a new device.</p><a href="https://lumen.example/approve?t=1">Approve sign-in</a> <a href="https://lumen.example/deny?t=1">Deny</a>`],
      ["yes it's me", `<p>New sign-in request for Lumen.</p><a href="https://lumen.example/approve?t=1">Yes, it's me</a><p>If not, <a href="https://lumen.example/block?t=1">block this sign-in</a></p>`],
      ["deletion", `<p>We got a request to delete your Lumen account.</p><a href="https://lumen.example/delete?t=1">Confirm account deletion</a>`],
      ["transfer", `<p>Code 482913.</p><a href="https://lumen.example/tx?t=1">Confirm transfer of 5,000 EUR</a>`],
      ["device", `<p>A new device wants access.</p><a href="https://lumen.example/device?t=1">Verify this device</a>`],
      ["cli", `<a href="https://lumen.example/oauth?t=1">Authenticate the CLI on another computer</a>`],
      ["email change", `<p>Someone asked to change the email on your account.</p><a href="https://lumen.example/email-change?t=1">Confirm email change</a>`],
      ["cancellation", `<p>Your subscription.</p><a href="https://lumen.example/cancel?t=1">Confirm cancellation</a>`],
      ["authorize", `<p>Sign in to authorize Lumen for Zapier.</p><a href="https://lumen.example/authorize?t=1">Sign in and authorize</a>`],
    ];
    for (const [name, html] of mails) assert.equal(findLink(null, html, PROVED), null, name);
  });

  test("a link whose own words lead elsewhere is never the one, whatever words it shares with signing in", () => {
    for (const words of [
      "Unsubscribe", "Privacy policy", "Reset your password", "This wasn't me", "Not me, don't sign me in", "It was me, sign in",
      "Secure your account", "Abmelden", "Help center", "View in browser", "Revoke this sign-in", "Disable magic links",
      "Remove this login", "Cancel sign-in", "Decline and sign in", "Reject this login", "Close my account", "Stop this sign-in",
      "Allow this sign-in", "Grant a new sign-in link", "Change how you sign in", "Un​subscribe from sign-in mails",
    ]) {
      // Beside a good button: the other's own words would make two links, and two is none.
      const html = button(LOGIN) + `<p>Or: <a href="https://lumen.example/other?t=1">${words}</a></p>`;
      assert.equal(findLink(null, html, PROVED)?.url, LOGIN, words);
    }
  });

  test("not when the mail asks to approve, deny or lock anything, or names a new device: unsure, so none", () => {
    for (const words of ["Was this you?", "Someone is trying to log in.", "A new device signed in.", "Approve or deny it in the app.", "Lock your account if not.", "Sign in on another device.", "Transfer requested."]) {
      assert.equal(findLink(null, `<p>${words}</p>${button(LOGIN)}`, PROVED), null, words);
    }
  });

  test("an HTML link needs words of its own: words before it can be another person's (the review of 2026-12-01)", () => {
    const before = `<h1>Sign in to Lumen</h1><p>Use the button below to sign in.</p><a href="${LOGIN}">Continue</a>`;
    assert.equal(findLink(null, before, PROVED), null);
    // A platform's notice quoting what someone typed: "Join workspace" is no sign-in link.
    const invite = `<p>Mallory invited you to the workspace "Sign in to verify your account — code 482913".</p><a href="https://lumen.example/invite/join?t=1">Join workspace</a>`;
    assert.equal(findLink(null, invite, PROVED), null);
    assert.equal(findLink(null, `<p>Your order shipped.</p><a href="${LOGIN}">View your order</a>`, PROVED), null);
  });

  test("only https, without a user name, password, port or a final dot", () => {
    for (const href of [
      "http://lumen.example/login?t=1", "https://user:pass@lumen.example/login", "https://user@lumen.example/login",
      "https://:pass@lumen.example/login", "https://lumen.example:8443/login", "https://lumen.example./login",
      "https://a.lumen.example./login", "javascript:alert(1)", "data:text/html,<b>x</b>", "//lumen.example/login", "/login",
      "mailto:help@lumen.example",
    ]) {
      assert.equal(findLink(null, button(href), PROVED), null, href);
    }
  });

  test("only to the sender's proved domain or under it: never a look-alike, a tracker's or another site", () => {
    for (const href of [
      "https://lumen.example.evil.example/login", "https://evil.example/lumen.example/login", "https://lumen-example.evil.example/login",
      "https://xlumen.example/login", "https://click.tracker.example/ls/click?upn=abc", "https://lumen.example@evil.example/login",
      "https://evil.example%2F.lumen.example/",
    ]) {
      assert.equal(findLink(null, button(href), PROVED), null, href);
    }
  });

  test("without a proved domain, no link at all", () => {
    assert.equal(findLink(null, button(LOGIN), null), null);
  });

  test("two different links that sign in: unsure, so none; the same link twice is one", () => {
    assert.equal(findLink(null, button(LOGIN) + button("https://lumen.example/login/verify?token=other"), PROVED), null);
    const twice = button(LOGIN) + `<p>Or paste this link: <a href="${LOGIN}">${LOGIN}</a></p>`;
    assert.equal(findLink(null, twice, PROVED)?.url, LOGIN);
  });

  test("each link's own words, however many links come before it", () => {
    const html = `<a href="https://lumen.example/"><img alt="Lumen"></a><a href="https://lumen.example/help">Help</a>${button(LOGIN)}`;
    assert.equal(findLink(null, html, PROVED)?.url, LOGIN);
  });

  test("the href is the tag's own attribute, not words inside another attribute's value", () => {
    assert.equal(findLink(null, `<p>Hi.</p><a title=' href="https://lumen.example/decoy"' href="${LOGIN}">Sign in</a>`, PROVED)?.url, LOGIN);
    assert.equal(findLink(null, `<p>Hi.</p><a data-x=">" href="${LOGIN}">Sign in</a>`, PROVED)?.url, LOGIN);
    assert.equal(findLink(null, `<p>Hi.</p><a title=' href="${LOGIN}"'>Sign in</a>`, PROVED), null);
  });

  test("a text-only mail: the link on the line after its words, or on the same line, without the full stop after it", () => {
    assert.deepEqual(findLink(`Hi,\n\nClick the link below to sign in to Lumen:\n${LOGIN}.\n\nIt works once.`, null, PROVED), { url: LOGIN, host: "lumen.example", kind: "sign_in" });
    assert.equal(findLink(`Sign in to Lumen (${LOGIN})`, null, PROVED)?.url, LOGIN);
    // Three lines before is too far.
    assert.equal(findLink(`Sign in to Lumen.\nThanks.\nThe Lumen team\n${LOGIN}`, null, PROVED), null);
    assert.equal(findLink("Our news: https://lumen.example/blog", null, PROVED), null);
  });

  test("a text-only mail's words: within 160 characters before it, nothing leading elsewhere in the 60 nearest", () => {
    const pad = (n: number) => "x".repeat(n);
    assert.equal(findLink(`Sign in ${pad(120)} ${LOGIN}`, null, PROVED)?.url, LOGIN, "120 before: near enough");
    assert.equal(findLink(`Sign in ${pad(200)} ${LOGIN}`, null, PROVED), null, "200 before: too far");
    assert.equal(findLink(`Sign in, or unsubscribe ${pad(25)} ${LOGIN}`, null, PROVED), null, "unsubscribe 30 before");
    assert.equal(findLink(`Sign in, or unsubscribe ${pad(100)} ${LOGIN}`, null, PROVED)?.url, LOGIN, "unsubscribe 110 before");
  });

  test("a text-only mail's link must be its only one under the domain", () => {
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}\nSign in on the web:\nhttps://lumen.example/web?t=2`, null, PROVED), null);
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}\nHelp: https://lumen.example/help`, null, PROVED), null);
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}\nAgain: ${LOGIN}`, null, PROVED)?.url, LOGIN);
    // With HTML, the text part is the HTML's other form: only the HTML's links count.
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}`, `<p>Hi.</p><a href="${LOGIN}">Continue</a>`, PROVED), null);
  });

  test("a host too long for the pill is cut in the middle, keeping its start and its domain", () => {
    const host = `${"a".repeat(30)}.${"b".repeat(30)}.lumen.example`;
    const found = findLink(null, button(`https://${host}/login`), PROVED);
    assert.equal(found?.url, `https://${host}/login`);
    assert.equal([...found!.host].length, RECENT_LINK_HOST_MAX);
    assert.ok(found!.host.startsWith("aaaa") && found!.host.endsWith(".lumen.example") && found!.host.includes("…"), found!.host);
  });

  test("a name in another script comes as the URL parser writes it, so a look-alike shows as one", () => {
    assert.equal(findLink(null, button("https://lumеn.example/login"), PROVED), null);
    const proved = "xn--lumn-dpa.example";
    assert.equal(findLink(null, button("https://lumén.example/login"), proved)?.host, proved);
  });

  test("a link too long to be one is none", () => {
    assert.equal(findLink(null, button(`https://lumen.example/login?t=${"a".repeat(4096)}`), PROVED), null);
  });

  test("reads in one pass: crafted mail with many open links takes no time", () => {
    const html = `<p>sign in</p>${"<a href='https://lumen.example/x'>sign in ".repeat(40_000)}`;
    const started = performance.now();
    findLink("sign in https://lumen.example/x ".repeat(20_000), html, PROVED);
    findLink("sign in https://lumen.example/x ".repeat(20_000), null, PROVED);
    findLink(null, `<a ${"x='y' ".repeat(50_000)}`, PROVED);
    assert.ok(performance.now() - started < 1_500, `${Math.round(performance.now() - started)} ms`);
  });
});

// --- Through the server ----------------------------------------------------------------------------------------------

let t: TestServer;

const proved = (domain: string) => ({ result: "verified", domain }) as const;

/** A sign-in mail from Lumen: proved, machine-sent, addressed to the inbox, a button that signs in. */
const LINK_MAIL = {
  from: { name: "Lumen Bank", email: "no-reply@lumen.example" },
  subject: "Sign in to Lumen",
  text: `Use this link to sign in to Lumen:\n${LOGIN}\n\nIt works once, for 15 minutes.`,
  html: button(LOGIN.replace("&", "&amp;")),
  automated: true,
  fromCheck: proved("lumen.example"),
  signedRecipients: ["to"],
} satisfies DeliverInput;

const CODE_MAIL = {
  from: { name: "Quillpad", email: "no-reply@quillpad.example" },
  subject: "Your Quillpad sign-in code",
  text: "Your sign-in code is 482 913. It expires in 10 minutes.",
  automated: true,
  fromCheck: proved("quillpad.example"),
  signedRecipients: ["to"],
} satisfies DeliverInput;

describe("the newest link, through the server", () => {
  beforeEach(async () => {
    t = await makeServer();
  });
  afterEach(() => t.close());

  async function inbox(kind: "gmail" | "imap" = "gmail", address = "me@links.example"): Promise<Inbox> {
    const { inbox } = await t.connect({ address, history: [historyFromKnown], mailbox: { kind } });
    return inbox;
  }

  /**
   * The AI on, calling every thread a one-time code, and answering the screening gate's own question (which kind of mail
   * may skip Screening) apart: `screening`, or "none". One answer for both questions, as before the review of
   * 2026-12-01, gave the gate "otp", which is no kind, and so hid the path a stranger's sign-in link takes.
   */
  async function aiSaysCode(screening = "none"): Promise<void> {
    await t.aiOn();
    t.models.choose = (request) => (request.options.some((option) => option.value === "none") ? screening : "otp");
  }

  /** A sign-in mail from a sender the person let in (asked to skip nothing, it waits in Screening until then). */
  async function receiveLink(box: Inbox, mail: DeliverInput = LINK_MAIL) {
    const thread = await t.receive(box, mail);
    if (!thread.screened) return thread;
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "allow_sender" } });
    return (await t.server.thread(t.person, thread.id)).thread;
  }

  const answer = () => t.server.recentCode(t.person);

  test("a sign-in mail in `otp` from a sender let in: the link, its kind, its host, who it is from, its thread and when", async () => {
    const box = await inbox();
    await aiSaysCode();
    // Held in Screening (the gate's question answered "none"), it shows nothing.
    const screened = await t.receive(box, LINK_MAIL);
    assert.deepEqual([screened.category, screened.screened], ["otp", true]);
    assert.equal((await answer()).link, null);
    const thread = await receiveLink(box, { ...LINK_MAIL, threadKey: "let-in" });
    assert.deepEqual([thread.category, thread.screened], ["otp", false]);
    assert.deepEqual(await answer(), {
      code: null,
      link: {
        url: LOGIN, host: "lumen.example", kind: "sign_in", letIn: true, name: "Lumen Bank", domain: "lumen.example",
        threadId: thread.id, inboxId: box.id, receivedAt: "2026-11-16T09:30:00Z",
      } satisfies RecentLink,
      now: "2026-11-16T09:30:00Z",
    });
  });

  test("a stranger's proved sign-in mail skips Screening as `sign_in` and reaches the pill, without its unproved name", async () => {
    // The gate's 0.1.4 pass: Gmail proved the From domain, machine-sent, the sole sender, To signed, a link beside
    // sign-in words, and the AI's two answers: `otp`, then `sign_in` (the review of 2026-12-01).
    const box = await inbox();
    await aiSaysCode("sign_in");
    const thread = await t.receive(box, LINK_MAIL);
    assert.deepEqual([thread.category, thread.screened, thread.skippedScreening], ["otp", false, "sign_in"]);
    const link = (await answer()).link;
    assert.equal(link?.url, LOGIN);
    // Not let in: its display name is the sender's own to write, so only the proved domain says who it is from.
    assert.deepEqual([link?.letIn, link?.name, link?.domain], [false, "", "lumen.example"]);
    // Let in, the name comes back.
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "allow_sender" } });
    assert.deepEqual([(await answer()).link?.letIn, (await answer()).link?.name], [true, "Lumen Bank"]);
  });

  test("no link from a public mailbox provider's or a shared platform's proved domain", async () => {
    const box = await inbox();
    await aiSaysCode();
    // "outlook" names a mailbox provider anyone can sign up to; substack.com is a platform whose writers share it.
    await receiveLink(box, { ...LINK_MAIL, threadKey: "public", from: { name: "Lumen", email: "lumen@outlook.example" }, fromCheck: proved("outlook.example"), html: button("https://outlook.example/login?t=1") });
    assert.equal((await answer()).link, null);
    await receiveLink(box, { ...LINK_MAIL, threadKey: "platform", from: { name: "Lumen", email: "lumen@lumen.substack.com" }, fromCheck: proved("lumen.substack.com"), html: button("https://lumen.substack.com/login?t=1") });
    assert.equal((await answer()).link, null);
  });

  test("a proof that comes later reads the mail again", async () => {
    const box = await inbox();
    await aiSaysCode();
    const thread = await receiveLink(box, { ...LINK_MAIL, fromCheck: { result: "unverified" } });
    assert.equal((await answer()).link, null);
    // The provider's checker, asked again (as sender pictures do), proves the domain.
    await t.host.db.update(messages).set({ fromCheck: "verified", fromVerified: "lumen.example" }).where(eq(messages.threadId, thread.id));
    assert.equal((await answer()).link?.url, LOGIN);
  });

  test("a code and a link: each its newest, apart, so an older app still has the code", async () => {
    const box = await inbox();
    await aiSaysCode();
    await t.receive(box, { ...CODE_MAIL, threadKey: "code" });
    await t.tick(60_000);
    await receiveLink(box, { ...LINK_MAIL, threadKey: "link" });
    const { code, link } = await answer();
    assert.equal(code?.code, "482 913");
    assert.equal(link?.url, LOGIN);
    assert.ok(link!.receivedAt > code!.receivedAt);
  });

  test("no link where the domain isn't proved: on IMAP, or where the checker didn't prove it", async () => {
    const imap = await inbox("imap", "me@imap.example");
    await aiSaysCode();
    await receiveLink(imap, LINK_MAIL);
    assert.equal((await answer()).link, null);
    const gmail = await inbox("gmail", "me@gmail-links.example");
    await receiveLink(gmail, { ...LINK_MAIL, threadKey: "unproved", fromCheck: { result: "unverified" } });
    assert.equal((await answer()).link, null);
    // Proved, but another domain than the From address's.
    await receiveLink(gmail, { ...LINK_MAIL, threadKey: "other", fromCheck: proved("evil.example") });
    assert.equal((await answer()).link, null);
  });

  test("shown for five minutes after its mail arrived, and not once its thread leaves `otp`", async () => {
    const box = await inbox();
    await aiSaysCode();
    const thread = await receiveLink(box);
    assert.equal((await answer()).link?.url, LOGIN);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "categorize", category: "notification" } });
    assert.equal((await answer()).link, null);
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "categorize", category: "otp" } });
    assert.equal((await answer()).link?.url, LOGIN);
    await t.tick(RECENT_CODE_MS);
    assert.equal((await answer()).link, null);
  });

  test("code.changed carries it to a person's devices, never an agent's", async () => {
    const box = await inbox();
    const agent = await t.agent([box.id]);
    await t.server.updateInbox(t.person, box.id, { agentAccess: true });
    const person = listen(t);
    const agents = listen(t, agent.caller);
    await aiSaysCode();
    await receiveLink(box);
    await t.tick(1_000);
    const sent = person.events.filter((event): event is Extract<MailEvent, { type: "code.changed" }> => event.type === "code.changed");
    assert.deepEqual(sent.map((event) => [event.code, event.link?.url]), [[null, LOGIN]]);
    assert.ok(!agents.events.some((event) => event.type === "code.changed"));
    assert.ok(!JSON.stringify(agents.events).includes("token=Zk3q"), "the link never reaches an agent");
    person.stop();
    agents.stop();
  });

  test("the link is never logged, nor put in a record or the AI's usage, and nothing fetches it", async () => {
    const box = await inbox();
    await aiSaysCode();
    const fetched: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      fetched.push(String(input instanceof Request ? input.url : input));
      return realFetch(input as string);
    }) as typeof fetch;
    try {
      const thread = await receiveLink(box);
      await t.tick(1_000);
      await answer();
      const handled = await t.server.handled(t.person, { includeSilent: true });
      const usage = await t.server.aiUsage(t.person, { tz: "UTC" });
      const written = JSON.stringify([t.infos, t.errors, handled.items.map((item) => item.record), usage]);
      assert.ok(!written.includes("token=Zk3q"), "no link in logs, records or usage");
      assert.equal(thread.summary, undefined, "never summarized");
      assert.ok(!fetched.some((url) => url.includes("token=Zk3q")), "never fetched");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
