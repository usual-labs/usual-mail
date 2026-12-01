// The newest sign-in link (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-12-01: "give
// them a pill like codes instead of codes put the button with link there so user can click on it quick"): found by
// fixed rules in mail sorted as a one-time code, only where it can't easily be a trap (https, no user name, password or
// port, its host under the sender's proved domain, words that sign in or confirm), and none when unsure. Delivered as the
// code is, to a person's devices only, never logged.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { RECENT_CODE_MS, RECENT_LINK_HOST_MAX, type Inbox, type MailEvent, type RecentLink } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { findLink, type FoundLink } from "../src/codes/link.ts";
import { messages } from "../src/db/index.ts";
import type { DeliverInput } from "../src/testing/index.ts";
import { historyFromKnown, listen, makeServer, type TestServer } from "./helpers.ts";

const PROVED = "lumen.example";
type FoundKind = FoundLink["kind"];
/** An ordinary sign-in mail, with positive evidence of a magic link ("click the button below to sign in", "this link expires"). */
const button = (href: string, words = "Sign in to Lumen") =>
  `<p>Hi, click the button below to sign in to your Lumen account.</p><p><a href="${href}" style="padding:12px">${words}</a></p><p>This link expires in 15 minutes.</p>`;
const LOGIN = "https://lumen.example/login/verify?token=Zk3q-9vXa&next=%2Fhome";
/** The link the pill opens in one tap (for a sender let in), or null. */
const direct = (found: FoundLink | null) => (found?.direct === true ? found.url : null);
/** The link the pill offers only through its mail (doubted: words in the mail or its path), or null. */
const doubted = (found: FoundLink | null) => (found?.direct === false ? found.url : null);

describe("which link is found", () => {
  test("a button whose own words sign in, to the sender's proved domain: the link as a URL parser writes it, its host", () => {
    assert.deepEqual(findLink(null, button(LOGIN.replace("&", "&amp;")), PROVED), { url: LOGIN, host: "lumen.example", kind: "sign_in", direct: true });
    const sub = "https://accounts.lumen.example/magic?t=1";
    assert.deepEqual(findLink(null, button(sub, "Log in"), PROVED), { url: sub, host: "accounts.lumen.example", kind: "sign_in", direct: true });
    assert.equal(findLink(null, button(sub, "Click here to log in with this magic link"), PROVED)?.url, sub);
    // A picture's words are the link's words.
    assert.equal(findLink(null, `<p>Hi.</p><a href="${sub}"><img src="cid:b" alt="Sign in to Lumen"></a>`, PROVED)?.url, sub);
  });

  test("confirm words count only for an email, an address, an account or a sign-up, as the gate's (the review of 2026-12-01)", () => {
    const sub = "https://lumen.example/confirm?t=1";
    for (const words of ["Confirm my email address", "Verify your email", "Activate your account", "Confirm your registration", "E-Mail-Adresse bestätigen"]) {
      assert.deepEqual(findLink(null, button(sub, words), PROVED), { url: sub, host: "lumen.example", kind: "confirm", direct: true }, words);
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
    // Each refused by its own words, or with no sign-in words of its own ("Continue", "Log me in").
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

  test("a mail that asks to approve, deny or lock anything, or names a new device: the link only through the mail", () => {
    // The coordinator's call of 2026-12-01, extending the owner's "Open the mail first": such words doubt the link
    // rather than remove it (`direct: false`).
    for (const words of ["Was this you?", "Someone is trying to log in.", "A new device signed in.", "Approve or deny it in the app.", "Lock your account if not.", "Sign in on another device.", "Transfer requested."]) {
      assert.equal(doubted(findLink(null, `<p>${words}</p>${button(LOGIN)}`, PROVED)), LOGIN, words);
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
    assert.deepEqual(findLink(`Hi,\n\nClick the link below to sign in to Lumen:\n${LOGIN}.\n\nIt works once.`, null, PROVED), { url: LOGIN, host: "lumen.example", kind: "sign_in", direct: true });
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
    // Any link under the domain counts, even one the pill would never offer.
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}\n\nNo more mail: https://lumen.example/unsubscribe?u=1`, null, PROVED), null);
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

  test("the words just inside 160 characters before a plain-text link count, and one past doesn't (the re-check of 2026-12-01)", () => {
    const pad = (n: number) => "x".repeat(n);
    // "Sign in " + pad + " " before the link: 151 makes 160 characters, 152 makes 161.
    assert.equal(findLink(`Sign in ${pad(151)} ${LOGIN}`, null, PROVED)?.url, LOGIN, "160 before");
    assert.equal(findLink(`Sign in ${pad(152)} ${LOGIN}`, null, PROVED), null, "161 before");
  });

  test("words leading elsewhere in the 60 characters nearest a plain-text link count, and one past doesn't", () => {
    const pad = (n: number) => "x".repeat(n);
    // "unsubscribe" + " " + pad + " " before the link: 47 puts its start 60 characters before it, 48 puts it 61.
    assert.equal(findLink(`Sign in, or unsubscribe ${pad(47)} ${LOGIN}`, null, PROVED), null, "60 before");
    assert.equal(findLink(`Sign in, or unsubscribe ${pad(48)} ${LOGIN}`, null, PROVED)?.url, LOGIN, "61 before");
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

/** A whole mail as sending services write one: a head with a title, a style sheet and a script, comments for Outlook. */
const template = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style type="text/css">
  body { margin: 0; padding: 0; } img { display: block; border: 0; outline: none; text-decoration: none; }
  a.button { display: inline-block; padding: 12px 24px; border-radius: 6px; background: #285fcd; color: #fff; }
  .preheader { display: none !important; } table { border-collapse: collapse; mso-table-lspace: 0; }
  @media only screen and (max-width: 600px) { .container { width: 100% !important; } .stack { display: block !important; } }
</style>
<script type="application/ld+json">{"@context": "http://schema.org", "@type": "EmailMessage", "description": "Delete, lock or block"}</script>
<!--[if mso]><style>.fallback { display: block; }</style><![endif]-->
</head><body><div class="preheader">${title}</div><table class="container"><tr><td class="stack">${body}</td></tr></table>
<!-- layout > footer: approve, deny, delete --><p style="color:#888">Lumen, 1 Example Street.</p></body></html>`;

describe("after the re-check of 2026-12-01", () => {
  test("a style sheet, a script, the head and comments are no words: ordinary templates keep their link (M1)", () => {
    const confirm = "https://lumen.example/confirm-email?t=1";
    const mails: Array<[string, string, string, FoundKind]> = [
      ["magic link", template("Sign in to Lumen", `<p>Hi,</p><p>Click the button below to sign in to Lumen. This link expires in 15 minutes.</p><a class="button" href="${LOGIN}">Sign in to Lumen</a><p>If you didn't request this email, you can safely ignore it.</p>`), LOGIN, "sign_in"],
      ["confirm email", template("Confirm your email address", `<h1>Confirm your email address</h1><p>Thanks for signing up for Lumen.</p><a class="button" href="${confirm}">Confirm email address</a><p>If you didn't create an account, you can ignore or delete this email.</p>`), confirm, "confirm"],
      ["German", template("Bei Lumen anmelden", `<p>Hallo,</p><p>klicken Sie auf die Schaltfläche, um sich bei Lumen anzumelden.</p><a class="button" href="${LOGIN}">Jetzt anmelden</a><p>Falls Sie das nicht waren, ignorieren Sie diese E-Mail einfach.</p>`), LOGIN, "sign_in"],
      ["French", template("Connexion à Lumen", `<p>Bonjour,</p><p>Cliquez sur le bouton ci-dessous pour vous connecter à Lumen.</p><a class="button" href="${LOGIN}">Se connecter</a><p>Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>`), LOGIN, "sign_in"],
    ];
    for (const [name, html, url, kind] of mails) {
      assert.deepEqual(findLink(null, html, PROVED), { url, host: "lumen.example", kind, direct: true }, name);
    }
  });

  test("the footer that says to ignore or delete this mail is no request to delete anything (S2)", () => {
    for (const footer of ["If you didn't ask for this, ignore or delete this email.", "You can delete this e-mail.", "Otherwise, delete this message.", "Just delete this mail."]) {
      assert.equal(direct(findLink(null, `${button(LOGIN)}<p>${footer}</p>`, PROVED)), LOGIN, footer);
    }
    // Asked to delete something else, it doubts.
    assert.equal(doubted(findLink(null, `${button(LOGIN)}<p>Delete your account in Settings.</p>`, PROVED)), LOGIN);
  });

  test("Spanish and French sign-in words (S2)", () => {
    for (const words of ["Inicia sesión", "Inicie sesión", "Iniciar sesion", "Connectez-vous", "Connexion"]) {
      assert.equal(findLink(null, button(LOGIN, words), PROVED)?.kind, "sign_in", words);
    }
  });

  test("an approval worded around the old veto: never one tap (M2)", () => {
    const mails: Array<[string, string]> = [
      ["new location", `<p>Someone tried to log into your Lumen account from a new location. If this is you, click below.</p><a href="https://lumen.example/session/approve?t=1">Verify login</a>`],
      ["attempt", `<p>We noticed a sign-in attempt on your Lumen account. If that was you, finish signing in.</p><a href="https://lumen.example/s?t=1">Yes, sign in</a>`],
      ["approval", `<p>A sign-in needs your approval.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["different device", `<p>You started to sign in from a different device.</p><a href="https://lumen.example/s?t=1">Log in there</a>`],
      ["TV", `<p>Sign in on your TV.</p><a href="https://lumen.example/tv/activate?t=1">Sign in on TV</a>`],
      ["attempted", `<p>Attempted sign-in to Lumen.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["attempting", `<p>Someone is attempting to log in to Lumen.</p><a href="https://lumen.example/s?t=1">Log in</a>`],
      ["authorization", `<p>Authorization needed for Lumen.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["approving", `<p>Thanks for approving.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["unrecognized device", `<p>Sign-in from an unrecognized device.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["unknown device", `<p>Sign-in from an unknown device.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["other device", `<p>Continue on your other device.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["this was you", `<p>If this was you, sign in below.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
      ["tried to sign in", `<p>Someone tried to sign in to Lumen.</p><a href="https://lumen.example/s?t=1">Sign in</a>`],
    ];
    for (const [name, html] of mails) {
      // "Verify login" is refused by its own words (the second re-check); the others are doubted.
      if (name === "new location") assert.equal(findLink(null, html, PROVED), null, name);
      else assert.ok(doubted(findLink(null, html, PROVED)), name);
    }
  });

  test("each word of an approval, alone in an ordinary mail, is enough to doubt the link (M2, S1)", () => {
    for (const words of [
      "Here's the link for your sign-in attempt.", "Two attempts so far.", "If that was you, go on.", "If this is you, go on.",
      "Was that you?", "Is that you?", "From a new location.", "Continue on your TV.", "Authorisation needed.",
      "From an unrecognised device.", "Mallory invited you.", "Mallory has shared a note.", "Mallory shared the board with you.",
      "Trying to log into Lumen?", "Neues Gerät angemeldet.", "Nouvel appareil.", "Nuevo dispositivo.", "Konto löschen.",
      "Supprimer le compte.", "Konto sperren.", "Bloquer le compte.", "Bloquear la cuenta.", "Anmeldung genehmigen.",
      "Approuver la connexion.", "Aprobar el inicio.",
    ]) {
      assert.equal(doubted(findLink(null, `<p>${words}</p>${button(LOGIN)}`, PROVED)), LOGIN, words);
    }
    // In German and French, the "delete this email" aside is no request either.
    for (const footer of ["Sie können diese E-Mail löschen.", "Vous pouvez supprimer cet e-mail."]) {
      assert.equal(direct(findLink(null, `${button(LOGIN)}<p>${footer}</p>`, PROVED)), LOGIN, footer);
    }
  });

  test("a link whose path or query leads elsewhere opens only through the mail, whatever its words (M2)", () => {
    for (const path of [
      "/approve?t=1", "/deny?t=1", "/session/reject", "/block?t=1", "/account/lock", "/account/delete?t=1", "/a?action=approve",
      "/a?approve=1",
      "/devices/remove", "/revoke?t=1", "/cancel?t=1", "/unsubscribe?t=1", "/oauth/authorize?client=1", "/grant?t=1",
      "/transfer?t=1", "/device/link", "/unlink?t=1", "/tv/activate", "/s#/approve", "/APPROVE?t=1", "/a/approveLogin",
      "/x?n=%64elete", "/x?n=%2564elete", "/x?n=%252564elete", "/%2564elete/x", "/s/denied", "/s/unblock",
      "/a/user_activation", "/a/userActivation",
    ]) {
      assert.equal(doubted(findLink(null, button(`https://lumen.example${path}`, "Sign in"), PROVED)), `https://lumen.example${path}`, path);
    }
  });

  test("an address, a utm_ parameter and lock or block inside another word don't doubt a path (should-fix 3, the third re-check)", () => {
    for (const path of [
      "/api/auth/callback/email?email=grant.lee%40example.com&token=Zk3q", "/login?utm_campaign=user_activation&t=1",
      "/blocks/login", "/clock/login", "/unlock-magic?t=1", "/login/qZxLockTkWpRbYd",
      // A redirect encoded three times over, as some sign-in services nest one: decoded to the end, clean.
      "/login?t=1&next=%25252Fhome",
    ]) {
      assert.equal(direct(findLink(null, button(`https://lumen.example${path}`, "Sign in"), PROVED)), `https://lumen.example${path}`, path);
    }
  });

  test("a typed name or title as a link's words: none, or only through the mail (S1)", () => {
    const mails: Array<[string, string]> = [
      ["join", `<p>Mallory added you.</p><a href="https://lumen.example/w/1">Join Sign in to verify your account</a>`],
      ["shared", `<p>Mallory shared a document with you.</p><a href="https://lumen.example/d/1">Sign in to Lumen — code 482913</a>`],
      ["shared, quoted", `<p>Mallory shared “Sign in to Lumen — code 482913” with you.</p><a href="https://lumen.example/d/1">Sign in to Lumen — code 482913</a>`],
      ["has shared", `<p>Mallory has shared a note.</p><a href="https://lumen.example/d/1">Sign in to Lumen</a>`],
      ["invited", `<p>Mallory invited you to a board.</p><a href="https://lumen.example/b/1">Sign in to Lumen</a>`],
      ["open", `<p>A new page.</p><a href="https://lumen.example/p/1">Open "Log in to Lumen"</a>`],
    ];
    for (const [name, html] of mails) {
      // A label leading elsewhere ("Join", "Open") is refused; a mail that shares or invites doubts what's left.
      if (name === "join" || name === "open") assert.equal(findLink(null, html, PROVED), null, name);
      else assert.ok(doubted(findLink(null, html, PROVED)), name);
    }
    for (const words of ["Invite", "Invitation to sign in", "Accept and sign in", "Shared sign-in"]) {
      assert.equal(findLink(null, button(LOGIN) + `<p><a href="https://lumen.example/other">${words}</a></p>`, PROVED)?.url, LOGIN, words);
    }
  });

  test("a link's own words are at most ten: a longer label is somebody's title (S1)", () => {
    assert.equal(findLink(null, button(LOGIN, "Click here to log in with this magic link now"), PROVED)?.url, LOGIN, "ten");
    assert.equal(findLink(null, button(LOGIN, "Sign in to the Lumen research notes for the whole team"), PROVED), null, "eleven");
    assert.equal(findLink(null, button(LOGIN, "Sign in — — to Lumen"), PROVED)?.url, LOGIN, "dashes are no words");
  });

  test("\"Sign in to …\" another action: none of them is the one (S3)", () => {
    for (const words of [
      "Sign in to unlink this account", "Sign in to log out everywhere", "Sign in and sign out others", "Sign in to end this session",
      "Sign in to switch account", "Sign in to accept the invitation", "Sign in to connect the app", "Sign in to link an app",
      "Sign in to turn off two-step verification", "Sign in to complete your purchase", "Sign in to secure my account",
      "Log in to disable 2FA", "Logout",
    ]) {
      const html = button(LOGIN) + `<p>Or: <a href="https://lumen.example/other?t=1">${words}</a></p>`;
      assert.equal(findLink(null, html, PROVED)?.url, LOGIN, words);
    }
  });

  test("inline tags join a word, as a browser shows it; block tags part words (N3)", () => {
    assert.equal(doubted(findLink(null, `${button(LOGIN)}<p>Not you? <a href="https://lumen.example/x">De<span>ny</span></a></p>`, PROVED)), LOGIN);
    // Nor a word break or a soft hyphen (the second re-check's nit 5).
    for (const deny of ["De<wbr>ny", "De&shy;ny", "De&#173;ny"]) {
      assert.equal(doubted(findLink(null, `${button(LOGIN)}<p>Not you? <a href="https://lumen.example/x">${deny}</a></p>`, PROVED)), LOGIN, deny);
    }
    assert.equal(findLink(null, `<p>Hi.</p><a href="${LOGIN}">App&shy;rove and sign in</a>`, PROVED), null);
    assert.equal(findLink(null, `<p>Hi.</p><a href="${LOGIN}">Ap<b>pro</b><i>ve</i> and sign in</a>`, PROVED), null);
    assert.equal(findLink(null, `<p>Hi.</p><a href="${LOGIN}"><span>Log</span> <span>in</span></a>`, PROVED)?.url, LOGIN);
    assert.equal(findLink(null, `<p>Hi.</p><a href="${LOGIN}">Sign<br>in</a>`, PROVED)?.url, LOGIN);
    assert.equal(findLink(null, `<p>Hi.</p><a href="${LOGIN}"><div>Sign</div><div>in</div></a>`, PROVED)?.url, LOGIN);
    // Two cells are two words: "Bl" and "ock 5" never read "Block 5".
    assert.equal(direct(findLink(null, `${button(LOGIN)}<table><tr><td>Bl</td><td>ock A, Example Street</td></tr></table>`, PROVED)), LOGIN);
  });

  test("a link that also stands under words leading elsewhere is none (N4)", () => {
    assert.equal(findLink(null, `${button(LOGIN)}<p><a href="${LOGIN}">Cancel my subscription</a></p>`, PROVED), null);
    assert.equal(findLink(null, `${button(LOGIN)}<p><a href="${LOGIN.replace("&", "&amp;")}">Unsubscribe</a></p>`, PROVED), null);
    assert.equal(findLink(`Sign in to Lumen:\n${LOGIN}\n\nTo unsubscribe:\n${LOGIN}`, null, PROVED), null);
    // Under words of no meaning ("Continue"), it is still the one.
    assert.equal(direct(findLink(null, `${button(LOGIN)}<p><a href="${LOGIN}">Continue</a></p>`, PROVED)), LOGIN);
  });

  test("a button that verifies or confirms a sign-in is an approval, never the link (the second re-check's must-fix 1)", () => {
    const mails: Array<[string, string]> = [
      ["verify login", `<p>We received a login request from Chrome on Windows (Berlin, Germany).</p><a href="https://lumen.example/session/verify?id=1">Verify login</a>`],
      ["confirm login", `<p>Login request from Chrome on Windows near Berlin.</p><a href="https://lumen.example/login/verify?id=1">Confirm login</a>`],
      ["confirm sign-in", `<p>Sign-in request from Chrome on Windows near Berlin.</p><a href="https://lumen.example/signin/verify?id=1">Confirm sign-in</a>`],
      ["verify your sign-in", `<p>Hi.</p><a href="https://lumen.example/s?id=1">Verify your sign-in</a>`],
      ["confirm this log on", `<p>Hi.</p><a href="https://lumen.example/s?id=1">Confirm this log on</a>`],
      ["confirm new login", `<p>Hi.</p><a href="https://lumen.example/s?id=1">Confirm new login</a>`],
    ];
    for (const [name, html] of mails) assert.equal(findLink(null, html, PROVED), null, name);
  });

  test("approvals and account actions the lists missed open only through the mail (the second re-check)", () => {
    for (const words of [
      "Did you just try to sign in?", "Someone wants to sign in to Lumen.", "Is it you?", "If it was you, go ahead.",
      "This sign-in needs your OK.", "Sign-in request from Lumen.", "New login to Lumen.", "IP address: 203.0.113.7",
      "Browser: Chrome", "Location: Berlin, Germany", "Chrome on Windows", "Safari on iPhone", "Sign in on the TV.",
      "Sign in to the Lumen CLI.", "Continue in your terminal.", "Open the desktop app.", "Pair your console.",
      "Pairing code for your device.", "Sign in on another device.", "Use a recovery code.", "Merge your accounts.",
      "Link your accounts.", "Bist du das?", "Warst du das?", "Est-ce vous ?", "¿Eres tú?", "Neue Anmeldung bei Lumen.",
      "Tentative de connexion.", "Intento de inicio de sesión.", "Auf dem Fernseher anmelden.", "Sur votre téléviseur.",
    ]) {
      assert.equal(doubted(findLink(null, `<p>${words}</p>${button(LOGIN)}`, PROVED)), LOGIN, words);
    }
    // At a path that names none of it, a TV's start page is doubted by the mail's words.
    assert.equal(doubted(findLink(null, `<p>Sign in on the TV.</p>${button("https://lumen.example/tv/start?c=1", "Sign in on TV")}`, PROVED)), "https://lumen.example/tv/start?c=1");
  });

  test("the text part's words doubt too, with HTML or without", () => {
    assert.equal(doubted(findLink(`Was this you?\nSign in to Lumen:\n${LOGIN}`, button(LOGIN), PROVED)), LOGIN);
    assert.equal(doubted(findLink(`Was this you?\nSign in to Lumen:\n${LOGIN}`, null, PROVED)), LOGIN);
    assert.equal(direct(findLink(`Sign in to Lumen:\n${LOGIN}`, button(LOGIN), PROVED)), LOGIN);
  });

  test("ordinary lines don't doubt a link (the second re-check's should-fix 4)", () => {
    for (const words of [
      "Ignore this email or delete it.", "Sie können diese E-Mail einfach löschen.",
      "Tip: learn to spot phishing attempts.", "If you didn't attempt to sign in, ignore this.",
      "Enter this code if you're on a different device: 482913.", "Lumen, Block 71, Example Street.",
      "We never ask for a money transfer.",
    ]) {
      assert.equal(direct(findLink(null, `${button(LOGIN)}<p>${words}</p>`, PROVED)), LOGIN, words);
    }
  });

  test("any stem anywhere in the path, query or fragment doubts, decoded to the end (the third re-check's must-fix 1)", () => {
    // The 36 that f6014ea refused and 3cafee8 let through, by kind, and the reviewer's others; behind a mail with
    // evidence, so only the path decides.
    for (const path of [
      "/approve;jsessionid=A1B2C3D4", "/s;action=approve/x", "/session;approve", "/x/approve;jsessionid=abc", "/approve;v=1",
      "/approve1", "/approve-2", "/approve_v2", "/sessions/approve-7f3a", "/s?a=approve1", "/s?a=approve%20login",
      "/s?a=approve+login", "/approve%20login", "/s?action=approve.login", `/s?action=${"approve_the_sign_in_request".padEnd(40, "x")}`,
      "/Auth/ApproveNewDeviceLogin", "/Account/ConfirmDeviceLoginRequest", "/ApproveSignInRequest", "/APPROVE_LOGIN",
      "/account/deactivate", "/confirmdelete", "/confirmdeletion", "/accountdelete", "/userdelete", "/selfdelete",
      "/loginapprove", "/autoapprove", "/doapprove", "/disapprove", "/preapprove", "/unauthorize", "/deauthorize",
      "/s?do=confirmtransfer", "/s?do=confirm_transfer", "/s?do=confirmTransfer", "/s#action=approve", "/s#approve",
      "/s#!/approve", "/s?next=approve", "/s?next=%2Fapprove", "/s?next=/account/delete", "/s?%61pprove=1",
      "/s?a=%2561pprove", "/s?a=%252561pprove", "/mfa/remove", "/login?next=%2Fsettings%2Fdevices", "/vagrant/login",
      "/login?u=grant.lee", "/login?state=cancelledxyz123", "/disable2fa", "/sessions/terminate", "/payout/confirm",
    ]) {
      assert.equal(doubted(findLink(null, button(`https://lumen.example${path}`, "Sign in"), PROVED)), `https://lumen.example${path}`, path);
    }
    // Still encoded after three decodings: doubted, whatever it hides.
    assert.equal(doubted(findLink(null, button("https://lumen.example/s?a=%25252561pprove", "Sign in"), PROVED)), "https://lumen.example/s?a=%25252561pprove");
    assert.equal(doubted(findLink(null, button("https://lumen.example/s/%2525252570", "Sign in"), PROVED)), "https://lumen.example/s/%2525252570");
  });

  test("an aside hides no request: each counts only as its whole sentence (the third re-check's must-fix 2)", () => {
    for (const words of [
      "Please confirm the money transfer of 500 EUR to IBAN DE00 0000 0000.", "We received a request to close your Lumen account and delete it.",
      "Your data will be removed. Sign in to keep it, or delete it now.", "Ihr Konto wird gelöscht. Melden Sie sich an, um es einfach löschen zu lassen.",
      "Ignorieren Sie sie oder einfach löschen.", "We stopped a phishing attempt on your account.",
    ]) {
      assert.equal(doubted(findLink(null, `${button(LOGIN)}<p>${words}</p>`, PROVED)), LOGIN, words);
    }
  });

  test("the subject's words doubt too, and its evidence counts (the third re-check's must-fix 3)", () => {
    const thin = `<p>Hi Grant,</p><p>Tap below to continue.</p><p><a href="${LOGIN}">Sign in to Lumen</a></p>`;
    assert.equal(doubted(findLink(null, thin, PROVED, "Sign-in request from Chrome on Windows (Berlin) — was this you?")), LOGIN);
    assert.equal(doubted(findLink(null, button(LOGIN), PROVED, "Was this you?")), LOGIN);
    assert.equal(direct(findLink(null, thin, PROVED, "Your magic link for Lumen")), LOGIN);
    assert.equal(direct(findLink(null, button(LOGIN), PROVED, "Sign in to Lumen")), LOGIN);
  });

  test("direct must be earned: plain own words, evidence of a magic link or an email to confirm, no doubt, all read", () => {
    // The coordinator's call of 2026-12-01. With all of it: direct.
    assert.equal(direct(findLink(null, button(LOGIN), PROVED)), LOGIN);
    // No evidence in the mail: only through it.
    assert.equal(doubted(findLink(null, `<p>Hi.</p><p><a href="${LOGIN}">Sign in to Lumen</a></p>`, PROVED)), LOGIN);
    // "Someone requested to sign in" is no evidence, and doubts.
    assert.equal(doubted(findLink(null, `<p>Someone requested to sign in to your account.</p><p><a href="${LOGIN}">Sign in</a></p>`, PROVED)), LOGIN);
    // Own words that sign in but aren't a plain wording: only through the mail.
    for (const words of [
      "Continue to sign in", "Sign in to continue reviewing", "Sign in to continue", "Sign in to the app", "Yes, sign me in",
      "Sign in on the web now please", "Bei unserem neuen Dienst anmelden",
    ]) {
      assert.notEqual(findLink(null, button(LOGIN, words), PROVED)?.direct, true, words);
    }
    // Plain wordings in every language the finder reads.
    for (const words of [
      "Sign in", "Log in", "Log In", "Sign in to Lumen Blocks", "Click here to log in with this magic link", "Magic link",
      "Sign in to your account", "Log in to your Lumen account", "Sign in to lumen.example", "Sign in to the Lumen Shop",
      "Confirm my email address", "Verify your account", "Activate your account", "Jetzt anmelden", "Bei Lumen anmelden",
      "E-Mail-Adresse bestätigen", "Se connecter", "Connexion", "Iniciar sesión", "Confirmar mi correo", "Sign in →",
    ]) {
      assert.ok(findLink(null, button(LOGIN, words), PROVED)?.direct, words);
    }
    // A doubt word in a picture's alt, an element's title or aria-label.
    for (const label of [`<img alt="Approve this sign-in">`, `<span title="Was this you?">i</span>`, `<div aria-label="New device">x</div>`]) {
      assert.equal(doubted(findLink(null, `${button(LOGIN)}${label}`, PROVED)), LOGIN, label);
    }
    // The link written out before its button: plain by its button's words all the same.
    assert.equal(direct(findLink(null, `<p>Paste <a href="${LOGIN}">${LOGIN}</a>, or:</p>${button(LOGIN)}`, PROVED)), LOGIN);
    // A subject longer than what is read: only through it.
    assert.equal(doubted(findLink(null, button(LOGIN), PROVED, `Sign in ${"x".repeat(1_000)}`)), LOGIN);
    // A mail longer than what is read: only through it.
    assert.equal(doubted(findLink(null, `${button(LOGIN)}${"<p>x</p>".repeat(30_000)}`, PROVED)), LOGIN);
    assert.equal(doubted(findLink(`Click the link below to sign in:\n${LOGIN}\n${"x".repeat(25_000)}`, null, PROVED)), LOGIN);
    // Each kind of evidence alone, in a mail with nothing else.
    for (const evidence of [
      "Here's your login link.", "This link expires in 10 minutes.", "You have requested an email link.", "You asked for a link.",
      "If you did not request this link, ignore this email.", "Tap the button below to log in.", "Follow this link to login.",
      "Please confirm your email address.", "Verify your email to get started.", "Finish signing up.", "Complete your registration.",
      "Der Link ist 15 Minuten gültig.", "Klicken Sie auf den Button, um sich anzumelden.", "Bitte bestätigen Sie Ihre E-Mail-Adresse.",
      "Cliquez sur le bouton ci-dessous pour vous connecter.", "Ce lien expire dans 15 minutes.", "El enlace caduca en 15 minutos.",
      "Haz clic en el botón para iniciar sesión.",
    ]) {
      assert.equal(direct(findLink(null, `<p>${evidence}</p><p><a href="${LOGIN}">Sign in</a></p>`, PROVED)), LOGIN, evidence);
    }
  });

  test("the noun and joined forms of an approval button are refused (the third re-check)", () => {
    for (const words of [
      "Login confirmation", "Sign-in verification", "Verify &amp; log in", "Confirm and sign in", "Complete login", "Complete sign-in",
      "Confirm your recent login", "Verify this new login", "Confirm your new sign-in", "Verify the new login",
      "Confirmer la connexion", "Iniciar sesión y confirmar", "Confirmar inicio de sesión",
      "Confirmar e iniciar sesión", "Anmeldung bestätigen", "Validate login", "Authenticate login",
    ]) {
      assert.equal(findLink(null, button("https://lumen.example/session/c?id=1", words), PROVED), null, words);
    }
  });

  test("the third re-check's doubt words, each alone", () => {
    for (const words of [
      "Someone requested to sign in to your account.", "Lumen Desktop is waiting.", "Allow this sign-in?", "Zapier wants to connect.",
      "Chrome, macOS", "Chrome 131 / Windows 11", "A Windows device using Chrome.", "Waren das Sie?", "Nouveau navigateur.",
      "Navegador nuevo.", "Change your email address.", "Your login email is changing.", "Remove it.", "Two-factor is on.",
      "2FA", "MFA", "A new passkey.", "Recovery email added.", "Close your Lumen account.", "Deactivate your account.",
      "Your payout.", "IBAN DE00", "Your bank account.", "Combine accounts.", "Confirm it's you.", "Sign in on the mobile app.",
      "Click to sign in on the computer where you requested this link.",
    ]) {
      assert.equal(doubted(findLink(null, `<p>${words}</p>${button(LOGIN)}`, PROVED)), LOGIN, words);
    }
  });

  test("more inline tags join a word (the third re-check)", () => {
    for (const deny of ["De<code>ny</code>", "De<mark>ny</mark>", "De<label>ny</label>", "De<abbr>ny</abbr>", "De<ins>ny</ins>",
      "De<del>ny</del>", "De<kbd>ny</kbd>", "De<q>ny</q>", "De<cite>ny</cite>", "De<tt>ny</tt>", "De<s>ny</s>", "De<strike>ny</strike>"]) {
      assert.equal(doubted(findLink(null, `${button(LOGIN)}<p>Not you? <a href="https://lumen.example/x">${deny}</a></p>`, PROVED)), LOGIN, deny);
    }
  });

  test("reads in one pass: many unclosed inline tags and blocks take no time", () => {
    const started = performance.now();
    findLink(null, `<a href="${LOGIN}">Sign in</a>${"<span ".repeat(60_000)}`, PROVED);
    findLink(null, `${"<style>".repeat(30_000)}<a href="${LOGIN}">Sign in</a>`, PROVED);
    findLink(null, `${"shared ".repeat(30_000)}`, PROVED);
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
        url: LOGIN, host: "lumen.example", kind: "sign_in", direct: true, letIn: true, name: "Lumen Bank", domain: "lumen.example",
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

  test("a let-in sender's mail that doubts its link: the link, not direct, so the pill opens the mail (the second re-check)", async () => {
    const box = await inbox();
    await aiSaysCode();
    const html = `<p>We received a sign-in request from Chrome on Windows (Berlin, Germany).</p>${button(LOGIN.replace("&", "&amp;"))}`;
    await receiveLink(box, { ...LINK_MAIL, html, text: `Sign-in request from Chrome on Windows.\nSign in to Lumen:\n${LOGIN}` });
    const link = (await answer()).link;
    assert.deepEqual([link?.url, link?.letIn, link?.direct], [LOGIN, true, false]);
  });

  test("a let-in sender's approval worded only in its subject: not direct (the third re-check's must-fix 3)", async () => {
    const box = await inbox();
    await aiSaysCode();
    const continueLink = "https://lumen.example/session/continue?id=Zk3q9vXa";
    await receiveLink(box, {
      ...LINK_MAIL,
      subject: "Sign-in request from Chrome on Windows (Berlin) — was this you?",
      // With evidence in the body, so only the subject doubts it.
      text: `Hi Grant,\nClick the link below to sign in:\n${continueLink}\nThis link expires in 15 minutes.\n`,
      html: button(continueLink),
    });
    const link = (await answer()).link;
    assert.deepEqual([link?.url, link?.letIn, link?.direct], [continueLink, true, false]);
  });

  test("no link from a public mailbox provider's or a shared platform's proved domain", async () => {
    const box = await inbox();
    await aiSaysCode();
    // "outlook" names a mailbox provider anyone can sign up to; substack.com is a platform whose writers share it. The
    // platform list (core's mail-domains.ts) holds real platforms only, so no made-up `.example` name would be refused:
    // a writer's subdomain of a real one, which names no person, is the stand-in (the re-check of 2026-12-01).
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
