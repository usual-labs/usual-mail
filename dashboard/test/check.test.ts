// The server check (pages/check.ts, routes/check.ts): the doctor's checks the server can make itself, read from the
// same service calls as the other pages, the worst first, each with what to do and where; read-only.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { setup } from "./helpers.ts";

const textOf = (body: string) => body.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("the server check", () => {
  test("Home links it; it says the version, the address, Google sign-in, the inboxes, the AI and the apps", async () => {
    const app = setup({ origin: "https://mail.example.org", where: { publicUrl: "https://mail.example.org" } });
    assert.match((await app.page("/")).body, /href="\/check"/);
    const { status, body, res } = await app.page("/check");
    assert.equal(status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const text = textOf(body);
    assert.match(text, /Version Fine Usual Mail 0\.0\.0\./);
    assert.match(text, /Address Fine Apps reach it at https:\/\/mail\.example\.org\./);
    assert.match(text, /Google sign-in Fine Gmail connects by signing in with Google/);
    assert.match(text, /Inboxes/);
    assert.match(text, /AI /);
    assert.doesNotMatch(body, /action="\/(?!sign-out")/, "read-only: no form but the header's Sign out");
  });

  test("what stands in the way comes first, with what to do and where", async () => {
    const app = setup();
    app.fake.inboxes[0]!.status = "needs_attention";
    app.fake.googleInfo = { available: false, missing: ["client"], redirectUri: "http://127.0.0.1:8484/v1/google/callback" };
    const text = textOf((await app.page("/check")).body);
    assert.ok(text.indexOf("In the way") < text.indexOf("Worth a look"), "the worst first");
    assert.match(text, /Something stands in the way\. It is first below\./);
    assert.match(text, /needs? you; the others sync/);
    assert.match(text, /Off: the server has no Google client yet/);
    assert.match((await app.page("/check")).body, /href="\/inboxes\/new\?provider=gmail">Open it/);
  });

  test("a server opened only on this computer says no phone reaches it; one with no inbox or key says so", async () => {
    const app = setup({ origin: "http://127.0.0.1:8484", where: { local: { reach: "this-machine" } } });
    app.fake.inboxes = [];
    app.fake.aiState = { ...app.fake.aiState, state: "not_set_up" };
    const text = textOf((await app.page("/check")).body);
    assert.match(text, /Only this computer reaches the server, so no phone can\./);
    assert.match(text, /Inboxes Worth a look None connected yet\./);
    assert.match(text, /No AI key: mail isn't sorted or summarized\./);
  });

  test("needs a session", async () => {
    const res = await setup().get("/check", { token: null });
    assert.equal(res.status, 303);
  });
});
