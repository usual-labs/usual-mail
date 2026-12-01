// The newest sign-in link (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-12-01: "give
// them a pill like codes instead of codes put the button with link there so user can click on it quick"): found by
// fixed rules in mail sorted as a one-time code, only where it can't easily be a trap (https, no user name, password or
// port, its host under the sender's proved domain, words that sign in or confirm), and none when unsure. Delivered as the
// code is, to a person's devices only, never logged.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { RECENT_CODE_MS, RECENT_LINK_HOST_MAX, type Inbox, type MailEvent, type RecentLink } from "@usualmail/core";
import { findLink } from "../src/codes/link.ts";
import type { DeliverInput } from "../src/testing/index.ts";
import { historyFromKnown, listen, makeServer, type TestServer } from "./helpers.ts";

const PROVED = "lumen.example";
const button = (href: string, words = "Sign in to Lumen") =>
  `<p>Hi, someone asked to sign in to your Lumen account.</p><p><a href="${href}" style="padding:12px">${words}</a></p><p>The link works for 15 minutes.</p>`;
const LOGIN = "https://lumen.example/login/verify?token=Zk3q-9vXa&next=%2Fhome";

describe("which link is found", () => {
  test("a button that signs in, to the sender's proved domain: the link as a URL parser writes it, and its host", () => {
    assert.deepEqual(findLink(null, button(LOGIN.replace("&", "&amp;")), PROVED), { url: LOGIN, host: "lumen.example" });
    const sub = "https://accounts.lumen.example/magic?t=1";
    assert.deepEqual(findLink(null, button(sub, "Log in"), PROVED), { url: sub, host: "accounts.lumen.example" });
    // Confirm wording counts as sign-in wording.
    assert.equal(findLink(null, button(sub, "Confirm my email address"), PROVED)?.url, sub);
  });

  test("only https, without a user name, password or port", () => {
    for (const href of [
      "http://lumen.example/login?t=1",
      "https://user:pass@lumen.example/login",
      "https://user@lumen.example/login",
      "https://lumen.example:8443/login",
      "javascript:alert(1)",
      "data:text/html,<b>x</b>",
      "//lumen.example/login",
      "/login",
      "mailto:help@lumen.example",
    ]) {
      assert.equal(findLink(null, button(href), PROVED), null, href);
    }
  });

  test("only to the sender's proved domain or under it: never a look-alike, a tracker's or another site", () => {
    for (const href of [
      "https://lumen.example.evil.example/login",
      "https://evil.example/lumen.example/login",
      "https://lumen-example.evil.example/login",
      "https://xlumen.example/login",
      "https://click.tracker.example/ls/click?upn=abc",
      "https://lumen.example@evil.example/login",
    ]) {
      assert.equal(findLink(null, button(href), PROVED), null, href);
    }
  });

  test("without a proved domain, no link at all", () => {
    assert.equal(findLink(null, button(LOGIN), null), null);
  });

  test("only next to words that sign in or confirm: the link's own words, or the words just before it", () => {
    assert.equal(findLink(null, `<p>Your order shipped.</p><a href="${LOGIN}">View your order</a>`, PROVED), null);
    // The words before it say what it does; the button says only "Continue".
    const before = `<h1>Sign in to Lumen</h1><p>Use the button below to sign in.</p><a href="${LOGIN}">Continue</a>`;
    assert.equal(findLink(null, before, PROVED)?.url, LOGIN);
    // Words far before it don't.
    const far = `<p>Sign in to Lumen.</p><p>${"Lorem ipsum dolor sit amet. ".repeat(12)}</p><a href="${LOGIN}">Continue</a>`;
    assert.equal(findLink(null, far, PROVED), null);
  });

  test("never a link whose own words unsubscribe, reset, report or point elsewhere, whatever is near it", () => {
    for (const words of ["Unsubscribe", "Privacy policy", "Reset your password", "This wasn't me", "Secure your account", "Abmelden", "Help center", "View in browser"]) {
      const html = `<p>Someone asked to sign in to your account.</p><a href="${LOGIN}">${words}</a>`;
      assert.equal(findLink(null, html, PROVED), null, words);
    }
  });

  test("two different links that both sign in: unsure, so none", () => {
    const html = button(LOGIN) + button("https://lumen.example/login/verify?token=other");
    assert.equal(findLink(null, html, PROVED), null);
    // Nor then the one link only near such words: unsure is unsure.
    const andNear = `${html}<p>Or use the button below to sign in.</p><a href="https://lumen.example/start">Continue</a>`;
    assert.equal(findLink(null, andNear, PROVED), null);
    // The same link twice (a button and its words written out) is one.
    const twice = button(LOGIN) + `<p>Or paste this link: <a href="${LOGIN}">${LOGIN}</a></p>`;
    assert.equal(findLink(null, twice, PROVED)?.url, LOGIN);
  });

  test("a link whose own words sign in wins over one only near such words", () => {
    const html = `<p>Sign in below.</p><a href="https://lumen.example/help">Continue</a>${button(LOGIN)}`;
    assert.equal(findLink(null, html, PROVED)?.url, LOGIN);
  });

  test("in plain text: a link on the line after its words, without the full stop after it", () => {
    const text = `Hi,\n\nClick the link below to sign in to Lumen:\n${LOGIN}.\n\nIt works once.`;
    assert.deepEqual(findLink(text, null, PROVED), { url: LOGIN, host: "lumen.example" });
    assert.equal(findLink("Our news: https://lumen.example/blog", null, PROVED), null);
    assert.equal(findLink(`Sign in to Lumen. Unsubscribe: ${LOGIN}`, null, PROVED), null);
  });

  test("a host too long for the pill is cut in the middle, keeping its start and its domain", () => {
    const host = `${"a".repeat(30)}.${"b".repeat(30)}.lumen.example`;
    const found = findLink(null, button(`https://${host}/login`), PROVED);
    assert.equal(found?.url, `https://${host}/login`);
    assert.equal([...found!.host].length, RECENT_LINK_HOST_MAX);
    assert.ok(found!.host.startsWith("aaaa") && found!.host.endsWith(".lumen.example") && found!.host.includes("…"), found!.host);
  });

  test("a name in another script comes as the URL parser writes it, so a look-alike shows as one", () => {
    // "lumеn" with a Cyrillic "е" is another domain, not lumen.example.
    assert.equal(findLink(null, button("https://lumеn.example/login"), PROVED), null);
    const proved = "xn--lumn-dpa.example";
    const found = findLink(null, button("https://lumén.example/login"), proved);
    assert.equal(found?.host, proved);
  });

  test("a link too long to be one is none", () => {
    assert.equal(findLink(null, button(`https://lumen.example/login?t=${"a".repeat(4096)}`), PROVED), null);
  });

  test("reads in one pass: crafted mail with many open links takes no time", () => {
    const html = `<p>sign in</p>${"<a href='https://lumen.example/x'>sign in ".repeat(40_000)}`;
    const started = performance.now();
    findLink("sign in https://lumen.example/x ".repeat(20_000), html, PROVED);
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

  /** The AI on, calling every thread a one-time code. */
  async function aiSaysCode(): Promise<void> {
    await t.aiOn();
    t.models.choose = () => "otp";
  }

  /**
   * A sign-in mail, let in: the gate lets a stranger's mail skip Screening for a code, never for a link alone (the
   * owner's to decide), so a link-only mail from a new sender waits in Screening until the person lets it in.
   */
  async function receiveLink(box: Inbox, mail: DeliverInput = LINK_MAIL) {
    const thread = await t.receive(box, mail);
    if (!thread.screened) return thread;
    await t.server.act(t.person, { threadIds: [thread.id], action: { kind: "allow_sender" } });
    return (await t.server.thread(t.person, thread.id)).thread;
  }

  const answer = () => t.server.recentCode(t.person);

  test("a sign-in mail in `otp` from a proved sender: the link, its host, who it is from, its thread and when", async () => {
    const box = await inbox();
    await aiSaysCode();
    // A stranger's link alone doesn't skip Screening, and shows nothing there.
    const screened = await t.receive(box, LINK_MAIL);
    assert.deepEqual([screened.category, screened.screened], ["otp", true]);
    assert.equal((await answer()).link, null);
    const thread = await receiveLink(box, { ...LINK_MAIL, threadKey: "let-in" });
    assert.deepEqual([thread.category, thread.screened], ["otp", false]);
    assert.deepEqual(await answer(), {
      code: null,
      link: {
        url: LOGIN, host: "lumen.example", name: "Lumen Bank", domain: "lumen.example", threadId: thread.id, inboxId: box.id,
        receivedAt: "2026-11-16T09:30:00Z",
      } satisfies RecentLink,
      now: "2026-11-16T09:30:00Z",
    });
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
