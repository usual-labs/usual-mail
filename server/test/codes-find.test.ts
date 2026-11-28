// The code the pill shows, found by fixed rules (src/codes/find.ts; docs/contract-ai.md, "The newest one-time code"):
// always word for word from the mail, near a word for a code, a code in the subject first, then the nearest; and never
// a guess: no word for a code, or only years, amounts, dates, times, phone numbers and links, is no code.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import sample from "@usualmail/core/fixtures/sample.json" with { type: "json" };
import { codeName, findCode } from "../src/codes/find.ts";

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

  test("a code in the subject comes first, then the one nearest a word for one", () => {
    assert.equal(code("Your Luma code: 111222", "Your code is 333444."), "111222");
    assert.equal(code("Your code", "Order 555666 shipped. Your verification code is 333444."), "333444");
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

  test("the sample's code is what the server finds in its mail", () => {
    const message = sample.messages.find((m) => m.threadId === sample.recentCode.threadId)!;
    assert.equal(code(message.subject, message.text), sample.recentCode.code);
    assert.equal(codeName(message.from), sample.recentCode.name);
  });
});

describe("what a code is for", () => {
  test("its sender's name, else its address's domain", () => {
    assert.equal(codeName({ name: "Quillpad", email: "no-reply@quillpad.example" }), "Quillpad");
    assert.equal(codeName({ email: "no-reply@Quillpad.example" }), "quillpad.example");
    assert.equal(codeName({ name: "  ", email: "no-reply@quillpad.example" }), "quillpad.example");
  });

  test("one line, without control characters, cut to 32 characters", () => {
    assert.equal(codeName({ name: "Quill\npad‮ Security", email: "a@b.example" }), "Quill pad Security");
    const long = codeName({ name: "Northwind Traders Security and Sign-in Team", email: "a@b.example" });
    assert.equal(long, "Northwind Traders Security and…");
    assert.ok([...long].length <= 32);
  });
});
