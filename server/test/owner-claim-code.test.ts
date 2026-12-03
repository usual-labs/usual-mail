// Claiming a new server from another computer (the owner's decision of 2026-12-03, reversing the first visitor's claim
// for any address but the server's own machine): a scanner that reaches a new public address first must not own it.
// On the server's own machine (`Host.requestLocal`) the first visitor still claims it; from anywhere else the claim
// takes the set-up code: the owner's code waiting where the host keeps it, or the host's USUAL_MAIL_SETUP_CODE.

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { createApp } from "../src/rest/app.ts";
import { PAIRING_LIMIT } from "../src/service/attempts.ts";
import { closeAll, code, make, PASSWORD } from "./owner-helpers.ts";

afterEach(closeAll);

describe("claiming from another computer", () => {
  test("the server says it takes the set-up code there, and the first visitor's way on its own machine", async () => {
    const f = await make();
    f.local.here = false;
    assert.deepEqual((await f.server.info()).owner, { password: false, claimable: true, claim: "code" });
    f.local.here = true;
    assert.deepEqual((await f.server.info()).owner, { password: false, claimable: true, claim: "password" });
  });

  test("without the code, or with a wrong one, nothing is claimed; the owner's code claims it once, and is then spent", async () => {
    const f = await make();
    f.local.here = false;
    f.client.address = "203.0.113.7";
    await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Scanner" }), (e) => code(e) === "forbidden");
    await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Scanner", code: "WRONG-CODE" }), (e) => code(e) === "unauthorized");
    assert.equal((await f.server.info()).owner.claimable, true, "still nobody's");
    const owners = f.heard.at(-1)!.code!.code;
    const claimed = await f.server.claimOwner({ password: PASSWORD, name: "My laptop", code: owners.toLowerCase() });
    assert.equal(claimed.device.kind, "person");
    assert.deepEqual((await f.server.info()).owner, { password: true, claimable: false });
    await assert.rejects(f.server.pair({ code: owners, name: "Again" }), (e) => code(e) === "unauthorized", "the owner's code is spent");
  });

  test("wrong codes count per address with wrong pairing codes: past the limit even the right one waits", async () => {
    const f = await make();
    f.local.here = false;
    f.client.address = "198.51.100.20";
    for (let i = 0; i < PAIRING_LIMIT; i++) {
      await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Scanner", code: `WRONG-${i}` }), (e) => code(e) === "unauthorized");
    }
    const owners = f.heard.at(-1)!.code!.code;
    await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Scanner", code: owners }), (e) => code(e) === "rate_limited");
    f.client.address = "192.0.2.44";
    assert.equal((await f.server.claimOwner({ password: PASSWORD, name: "Owner", code: owners })).device.kind, "person");
  });

  test("the host's own set-up code claims it too, compared in full, and only while nobody owns the server", async () => {
    const setupCode = "setup-made-up-for-tests-0123456789";
    const f = await make({ setupCode });
    f.local.here = false;
    await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Guess", code: setupCode.slice(0, -1) }), (e) => code(e) === "unauthorized");
    assert.equal((await f.server.claimOwner({ password: PASSWORD, name: "Owner", code: setupCode })).device.kind, "person");
    await assert.rejects(f.server.claimOwner({ password: PASSWORD, name: "Later", code: setupCode }), (e) => code(e) === "conflict");
  });

  test("with the owner's email named, Google's proof claims it from anywhere, as before", async () => {
    const f = await make({ ownerEmail: "owner@example.org" });
    f.local.here = false;
    assert.equal((await f.server.info()).owner.claim, "google");
    f.local.here = true;
    assert.equal((await f.server.info()).owner.claim, "google");
  });
});

describe("the routes that need no token take no request from another site (the 0.2.0 review)", () => {
  test("a page on another site can't claim a new server through a browser on its own machine", async () => {
    const f = await make();
    const app = createApp(f.server, { scheduler: f.clock, log: { info: () => undefined, error: () => undefined } });
    const body = JSON.stringify({ password: PASSWORD, name: "A page", code: "" });
    const post = (headers: Record<string, string>) => app.request("/v1/owner/claim", { method: "POST", headers, body });
    // What a page can send without a preflight: text, from another site.
    assert.equal((await post({ "content-type": "text/plain", "sec-fetch-site": "cross-site", origin: "https://attacker.example" })).status, 403);
    assert.equal((await post({ "content-type": "text/plain" })).status, 400, "a body that isn't JSON");
    assert.equal((await post({ "content-type": "application/json", origin: "https://attacker.example" })).status, 403, "an Origin of another site");
    assert.equal((await post({ "content-type": "application/json", origin: "null" })).status, 403, "a sandboxed frame's");
    assert.equal((await post({ "content-type": "application/json", "sec-fetch-site": "same-site" })).status, 403);
    assert.deepEqual((await f.server.info()).owner, { password: false, claimable: true, claim: "password" }, "still nobody's");
    // The apps and the command send JSON and neither header.
    const ok = await post({ "content-type": "application/json" });
    assert.equal(ok.status, 200);
  });
});
