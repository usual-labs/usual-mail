// The code the pill shows, found by fixed rules (src/codes/find.ts; docs/contract-ai.md, "The newest one-time code"):
// always word for word from the mail, near a word for a code; a code following its word first, then one of six
// characters or more, then the subject's, then the nearest; and never a guess: no word for a code, or only years,
// amounts, cards' last digits, dates, times, phone numbers and links, is no code. Who it is from: the domain always,
// the display name only when it says more.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import sample from "@usualmail/core/fixtures/sample.json" with { type: "json" };
import { SHIPPED_SUFFIXES } from "../src/avatars/shipped.ts";
import { codeSender, findCode } from "../src/codes/find.ts";

const code = (subject: string, text: string | null, html: string | null = null) => findCode(subject, text, html);

describe("a code the pill shows", () => {
  test("six to eight digits, and the grouped forms, as the mail writes them", () => {
    assert.equal(code("Your code", "Your verification code is 482913."), "482913");
    assert.equal(code("Your code", "Your verification code is 48291375."), "48291375");
    assert.equal(code("Sign in", "Your sign-in code is 482 913. It expires in 10 minutes."), "482 913");
    assert.equal(code("Sign in", "Enter 4829-1375 to verify it's you."), "4829-1375");
  });

  test("four and five digits, which the gate doesn't take", () => {
    assert.equal(code("Your PIN", "Your PIN is 4829."), "4829");
    assert.equal(code("Login", "Use code 48291 to log in."), "48291");
  });

  test("capital letters and digits near a word for a code", () => {
    assert.equal(code("Your code", "Your one-time code: X7K-P2M"), "X7K-P2M");
    assert.equal(code("G-482913 is your Google verification code", null), "G-482913");
    assert.equal(code("Verify your email", "Enter AB12CD to verify."), "AB12CD");
  });

  test("a code in the subject comes first among equals, then the one nearest a word for one", () => {
    assert.equal(code("Your Luma code: 111222", "Your code is 333444."), "111222");
    assert.equal(code("Your code", "Order 555666 shipped. Your verification code is 333444."), "333444");
  });

  test("bank and payment mail: the code, not the card, the amount or a reference (the review of 2026-11-28)", () => {
    assert.equal(code("Your code", "Your code for card ending in 4242 is 482913"), "482913");
    assert.equal(code("Confirm your purchase", "Your verification code for your purchase of EUR 1500 at Amazon is 482913."), "482913");
    assert.equal(code("Verify your account (Ticket 48213)", "Your verification code is 482913"), "482913");
    assert.equal(code("Verify your order 1234567", "Your code is 482913"), "482913");
    assert.equal(code("Your new card PIN", "Your card ending 4242 PIN is 4829"), "4829");
    // And the other ways a card or an amount is written.
    assert.equal(code("Your code", "Card •••• 4242: your code is 7310."), "7310");
    assert.equal(code("Your code", "Pay 1500 EUR with code 7310."), "7310");
    assert.equal(code("Your code", "Code for $ 1500 or € 2500 at the last 4 digits 4242."), null);
  });

  test("words for a code in other languages, and passwords and TANs", () => {
    assert.equal(code("Ihr Code", "Ihr Bestätigungscode lautet 482913."), "482913");
    assert.equal(code("Anmeldung", "Ihr Sicherheitscode: 482913"), "482913");
    assert.equal(code("Inicio de sesión", "Tu código de verificación es 482913."), "482913");
    assert.equal(code("Online-Banking", "Ihre TAN: 482913"), "482913");
    assert.equal(code("Sign in", "Your one-time password is 482913."), "482913");
    assert.equal(code("Sign in", "Your Kennwort: 482913"), "482913");
  });

  test("codes that are no one-time code name none: postcodes, QR codes, promo and error codes, a tan", () => {
    assert.equal(code("Your order", "Postcode 10115, Berlin."), null);
    assert.equal(code("Your order", "Zip code 10115."), null);
    assert.equal(code("Scan it", "Scan the QR-Code 4829 at the door."), null);
    assert.equal(code("Sale", "Use promo code 4829 for 10% off."), null);
    assert.equal(code("Problem", "Error code 5001 occurred."), null);
    assert.equal(code("Summer", "Get a tan in 2 weeks, offer 4829."), null);
    // Beside a real code they don't take its place.
    assert.equal(code("Your code", "Your code is 4829. Our office: Hauptstr. 1, Postcode 10115."), "4829");
  });

  test("digits in ASCII only", () => {
    assert.equal(code("Your code", "Your code is ４８２９１３."), null);
    assert.equal(code("Your code", "Your code is 48٢913."), null);
    assert.equal(code("Your code", "Your code is ٤٨٢٩١٣."), null);
  });

  test("the HTML's text when there is no text part, and never a code inside a link", () => {
    assert.equal(code("Your code", null, "<p>Your verification code is <b>482913</b></p>"), "482913");
    assert.equal(code("Sign in", null, '<p>Verify here: <a href="https://x.example/verify?code=777888">sign in</a></p>'), null);
  });

  test("no word for a code, or one too far from it, is no code", () => {
    assert.equal(code("Your order", "Order 482913 has shipped."), null);
    assert.equal(code("Your code", `Hello. ${"Thanks for reading. ".repeat(5)}482913`), null);
    assert.equal(code("Welcome", "Thanks for joining Quillpad."), null);
  });

  test("years, amounts, dates, times, phone numbers and words are never codes", () => {
    assert.equal(code("Your code", "Code sent on 28 November 2026."), null);
    assert.equal(code("Your code", "Code sent on Nov 28, 2026: 4829"), "4829");
    assert.equal(code("Your code", "Your code costs €1234 or $5678 or 1234.56, 12/11/2025, at 10:30."), null);
    assert.equal(code("Your code", "Questions about your code? Call +1 555 123 4567."), null);
    assert.equal(code("Your code", "Questions? Call 0301 2345 6789. Your code is 482913."), "482913");
    assert.equal(code("Your code", "Your code is ready: abc123, CODE, VERIFY, MP3, 20%."), null);
    assert.equal(code("Your code", "Your code is #482913 or ID=482913 or 482913px."), null);
  });

  test("the sample's code and sender are what the server finds in its mail", () => {
    const message = sample.messages.find((m) => m.threadId === sample.recentCode.threadId)!;
    assert.equal(code(message.subject, message.text), sample.recentCode.code);
    assert.deepEqual(codeSender(message.from, SHIPPED_SUFFIXES), { name: sample.recentCode.name, domain: sample.recentCode.domain });
  });
});

describe("who a code is from", () => {
  const sender = (name: string | undefined, email: string) => codeSender({ ...(name !== undefined && { name }), email }, SHIPPED_SUFFIXES);

  test("the registrable domain always, and the display name beside it when it says more", () => {
    assert.deepEqual(sender("Luma", "hello@mail.lu.ma"), { name: "Luma", domain: "lu.ma" });
    assert.deepEqual(sender("Lumen Bank", "verify@notify.lumen-bank.co.uk"), { name: "Lumen Bank", domain: "lumen-bank.co.uk" });
    assert.deepEqual(sender(undefined, "no-reply@quillpad.example"), { name: "", domain: "quillpad.example" });
    assert.deepEqual(sender("  ", "no-reply@quillpad.example"), { name: "", domain: "quillpad.example" });
  });

  test("a name that only repeats the domain is left out", () => {
    assert.deepEqual(sender("Quillpad", "no-reply@quillpad.example"), { name: "", domain: "quillpad.example" });
    assert.deepEqual(sender("lu.ma", "hello@lu.ma"), { name: "", domain: "lu.ma" });
  });

  test("a stranger's chosen name never hides where the mail came from", () => {
    // The review's case: a device-linking phish signs as someone else; the pill shows its own domain beside it.
    assert.deepEqual(sender("WhatsApp", "x@attacker.example"), { name: "WhatsApp", domain: "attacker.example" });
    assert.deepEqual(sender("WhatsApp", "x@whatsapp.com.attacker.example"), { name: "WhatsApp", domain: "attacker.example" });
  });

  test("one line, without control or direction characters, cut by whole characters", () => {
    assert.equal(sender("Quill\npad‮ Security", "a@b.example").name, "Quill pad Security");
    const long = sender("Northwind Traders Security and Sign-in Team", "a@b.example").name;
    assert.equal(long, "Northwind Traders Security and…");
    // A family emoji (joined by U+200D) stays whole, and the cut doesn't split it.
    const family = "👨‍👩‍👧‍👦";
    assert.equal(sender(`Home ${family}`, "a@b.example").name, `Home ${family}`);
    const cut = sender(`${"a".repeat(30)} ${family}${family}`, "a@b.example").name;
    assert.equal(cut, `${"a".repeat(30)}…`);
  });

  test("a long domain keeps its end", () => {
    const domain = sender(undefined, `x@${"verification-".repeat(4)}team.example`).domain;
    assert.ok(domain.startsWith("…") && domain.endsWith("team.example") && [...domain].length === 40, domain);
  });
});
