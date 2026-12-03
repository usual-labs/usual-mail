// How a refused IMAP login reads to the server (0.1.2): a wrong password is core's SIGN_IN_REFUSED, needing the person
// at once; a login the server says it can't do just now (RFC 5530's UNAVAILABLE, INUSE, LIMIT, SERVERBUG, or
// Exchange's "authenticated but not connected") is a failure that may pass, which imapflow marks the same way.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIGN_IN_REFUSED } from "@usualmail/core";
import { readableError } from "../../src/imap/connection.ts";

describe("a refused IMAP login", () => {
  it("is a refused sign-in for a wrong password", () => {
    const error = readableError(
      { authenticationFailed: true, serverResponseCode: "AUTHENTICATIONFAILED", responseText: "Authentication failed." },
      "imap.acme.example",
    );
    assert.equal(error.name, SIGN_IN_REFUSED);
    assert.equal(error.message, "The IMAP server at imap.acme.example refused the user name or password.");
  });

  it("says a server that takes no password on this connection doesn't, rather than that the password is wrong", () => {
    // imapflow throws this itself when the server advertises LOGINDISABLED (a password in the clear, say).
    const here = readableError({ authenticationFailed: true, message: "Login is disabled" }, "127.0.0.1");
    assert.equal(here.name, SIGN_IN_REFUSED, "new details are what it needs");
    assert.match(here.message, /^The IMAP server at 127\.0\.0\.1 won't take a password sent without encryption \("Login is disabled"\)\. .*TLS from the start.*993/);
    const there = readableError({ authenticationFailed: true, message: "Login is disabled" }, "imap.acme.example");
    assert.equal(there.name, SIGN_IN_REFUSED);
    assert.match(there.message, /^The IMAP server at imap\.acme\.example takes no password sign-in \("Login is disabled"\)\./);
  });

  it("may pass when the server says it can't sign anyone in just now", () => {
    for (const code of ["UNAVAILABLE", "INUSE", "LIMIT", "SERVERBUG", "unavailable"]) {
      const error = readableError({ authenticationFailed: true, serverResponseCode: code }, "imap.acme.example");
      assert.notEqual(error.name, SIGN_IN_REFUSED, code);
      assert.match(error.message, /^The IMAP server at imap\.acme\.example can't sign in just now: /);
    }
    const exchange = readableError(
      { authenticationFailed: true, responseText: "User is authenticated but not connected." },
      "outlook.acme.example",
    );
    assert.notEqual(exchange.name, SIGN_IN_REFUSED);
    assert.equal(
      exchange.message,
      "The IMAP server at outlook.acme.example can't sign in just now: User is authenticated but not connected.",
    );
  });
});
