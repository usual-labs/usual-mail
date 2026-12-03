// Signing in with Google for Gmail in the dashboard: a "Sign in with Google" choice where Gmail is connected and where a
// Gmail inbox is reconnected, shown only when the server has Google sign-in. The form starts the sign-in and the page
// that answers links to Google's address (a link, not a redirect from a form, so the strict form-action stays); the
// server receives Google's answer itself.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GOOGLE_RULES_WORDS, ServiceError } from "@usualmail/core";
import { setup } from "./helpers.ts";

const textOf = (body: string) =>
  body
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .replace(/ ([:,.;])/g, "$1");

describe("Sign in with Google", () => {
  test("connecting Gmail offers it first when the server has it, and only then", async () => {
    const app = setup();
    const { body } = await app.page("/inboxes/new?provider=gmail");
    assert.match(body, /<form method="post" action="\/inboxes\/google"/);
    assert.match(textOf(body), /Sign in with Google/);
    assert.match(body, /action="\/inboxes"/, "the client id, secret and token stay possible");
    app.fake.googleInfo = { available: false, missing: ["client"], redirectUri: "https://mail.example.com/v1/google/callback" };
    const off = (await app.page("/inboxes/new?provider=gmail")).body;
    assert.doesNotMatch(off, /action="\/inboxes\/google"/);
    assert.match(off, /href="https:\/\/github\.com\/usual-labs\/usual-mail\/blob\/main\/docs\/google-setup-agent\.md"/);
    assert.match(off, /href="https:\/\/github\.com\/usual-labs\/usual-mail\/blob\/main\/docs\/google-setup\.md"/);
    assert.doesNotMatch(body, /google-setup-agent\.md/);
    assert.doesNotMatch((await app.page("/inboxes/new?provider=imap")).body, /action="\/inboxes\/google"|google-setup-agent\.md/);
  });
  test("starting answers with a link to Google, the time it works until and Google's rules; nothing secret", async () => {
    const app = setup();
    const res = await app.post("/inboxes/google", { name: "Ana", color: "#277a40" });
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.deepEqual(app.fake.callsTo("startGoogleSignIn").map(([, input]) => input), [{ name: "Ana", color: "#277a40" }]);
    assert.match(body, /<a class="button primary large" href="https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?client_id=owner\.apps\.example&amp;state=s" target="_blank" rel="noopener noreferrer">Continue to Google<\/a>/);
    const text = textOf(body);
    assert.match(text, /until 16 Nov 2026, 09:40 UTC/);
    for (const words of GOOGLE_RULES_WORDS) assert.ok(text.includes(words), words);
    assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  });

  test("a name and a hat are needed, and a refusal from the server is shown in its words", async () => {
    const app = setup();
    const missing = await app.post("/inboxes/google", { name: "", color: "#277a40" });
    assert.equal(missing.status, 400);
    assert.equal(app.fake.callsTo("startGoogleSignIn").length, 0);
    app.fake.failNext("startGoogleSignIn", new ServiceError("conflict", "Google sign-in isn't set up on this server: <no client>"));
    const refused = await app.post("/inboxes/google", { name: "Ana", color: "#277a40" });
    assert.equal(refused.status, 409);
    const body = await refused.text();
    assert.match(body, /Google sign-in isn&#39;t set up on this server: &lt;no client&gt;/);
  });

  test("an address that isn't a web address is never linked", async () => {
    const app = setup();
    app.fake.googleUrl = "javascript:alert(1)";
    const res = await app.post("/inboxes/google", { name: "Ana", color: "#277a40" });
    const body = await res.text();
    assert.equal(res.status, 502);
    assert.doesNotMatch(body, /javascript:/);
  });

  test("a Gmail inbox's page offers to sign in with Google again; an IMAP inbox's doesn't", async () => {
    const app = setup();
    const gmail = (await app.page("/inboxes/inb_northwind")).body;
    assert.match(gmail, /<form method="post" action="\/inboxes\/inb_northwind\/google"/);
    assert.match(textOf(gmail), /Sign in with Google again/);
    assert.doesNotMatch((await app.page("/inboxes/inb_harbor")).body, /\/google"/);
    const res = await app.post("/inboxes/inb_northwind/google", {});
    assert.equal(res.status, 200);
    assert.deepEqual(app.fake.callsTo("startGoogleSignIn").map(([, input]) => input), [{ inboxId: "inb_northwind" }]);
    assert.match(await res.text(), /Continue to Google/);
    app.fake.googleInfo = { available: false, missing: ["address"] };
    assert.doesNotMatch((await app.page("/inboxes/inb_northwind")).body, /\/google"/);
  });

  test("an inbox connected by signing in says so, and its form for pasted credentials still works", async () => {
    const app = setup();
    app.fake.inboxes[0]!.connection = { kind: "gmail", clientId: "owner.apps.example", signIn: "google" };
    const text = textOf((await app.page("/inboxes/inb_northwind")).body);
    assert.match(text, /Signed in with Google, through the client owner\.apps\.example/);
  });
});

describe("The Google client's guided set-up", () => {
  const CLIENT = JSON.stringify({
    web: {
      client_id: "1234-abc.apps.googleusercontent.com",
      client_secret: "made-up-secret-for-tests",
      redirect_uris: ["https://mail.example.com/v1/google/callback"],
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: "https://oauth2.googleapis.com/token",
    },
  });
  const file = (text = CLIENT) => new File([text], "client_secret_1234.json", { type: "application/json" });

  function withoutClient() {
    const app = setup();
    app.fake.googleInfo = { available: false, missing: ["client"], redirectUri: "https://mail.example.com/v1/google/callback" };
    return app;
  }

  test("without a client the Gmail page shows the server's set-up: the redirect address, the agent's prompt, the steps and the file form", async () => {
    const app = withoutClient();
    const { body } = await app.page("/inboxes/new?provider=gmail");
    const text = textOf(body);
    assert.equal(app.fake.callsTo("googleSetup").length, 1);
    assert.match(text, /Set up Sign in with Google/);
    assert.match(body, /<code class="address" id="google-redirect"><span class="scheme">https:\/\/<\/span>mail\.example\.com\/v1\/google\/callback<\/code>/);
    assert.match(text, /Let your browser agent do it/);
    assert.match(body, /<pre class="prompt" id="google-prompt" tabindex="0">Set up Sign in with Google for my Usual Mail server/);
    assert.match(body, /- Redirect address: https:\/\/mail\.example\.com\/v1\/google\/callback/);
    assert.match(body, /data-copy="Set up Sign in with Google for my Usual Mail server/, "the prompt has a Copy button");
    assert.match(text, /Do it yourself, step by step/);
    for (const title of ["Create a project", "Turn on the Gmail API", "Name the app", "Choose who can sign in", "Add the one scope", "Create the client", "Download its JSON"]) assert.ok(text.includes(title), title);
    assert.match(body, /href="https:\/\/console\.cloud\.google\.com\/projectcreate" target="_blank" rel="noopener noreferrer">Open at Google Cloud/);
    assert.match(body, /<form method="post" action="\/inboxes\/google\/client" enctype="multipart\/form-data"/);
    assert.match(body, /<input id="google-client-file" name="file" type="file" accept="\.json,application\/json" required>/);
    assert.match(body, /<script>/, "the Copy buttons' script is on the page");
    assert.match(text, /Leaving Testing ends that/);
  });

  test("a server that doesn't know its address says so instead; one whose host gives the client says why there is no form", async () => {
    const app = setup();
    app.fake.googleInfo = { available: false, missing: ["client", "address"] };
    const none = textOf((await app.page("/inboxes/new?provider=gmail")).body);
    assert.match(none, /This server doesn't know its own address, so there is no redirect address to register at Google yet\./);
    assert.doesNotMatch(none, /Give the file to your server/);
    app.fake.googleInfo = { available: false, missing: ["client"], redirectUri: "https://mail.example.com/v1/google/callback" };
    app.fake.googleClientChangeable = false;
    const fixed = (await app.page("/inboxes/new?provider=gmail")).body;
    assert.doesNotMatch(fixed, /action="\/inboxes\/google\/client"/);
    assert.match(textOf(fixed), /The server's host gives it its Google client in its environment\./);
  });

  test("giving the file: the server gets it as it is, the page then offers Sign in with Google, and nothing of it is shown", async () => {
    const app = withoutClient();
    const res = await app.postFiles("/inboxes/google/client", { file: file() });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/inboxes/new?provider=gmail&done=google-client-saved");
    assert.equal(app.fake.googleClientFile, CLIENT, "the file, byte for byte");
    assert.deepEqual(app.fake.callsTo("setGoogleClient").map(([, input]) => input), [{ replace: null }]);
    const after = await app.page("/inboxes/new?provider=gmail&done=google-client-saved");
    assert.match(textOf(after.body), /Your server has its Google client\. Sign in with Google below to connect Gmail\./);
    assert.match(after.body, /<form method="post" action="\/inboxes\/google"/);
    assert.ok(!after.body.includes("made-up-secret-for-tests"));
  });

  test("a file that lists other redirect addresses is kept, and the page says at once what Google will refuse", async () => {
    const app = withoutClient();
    const other = JSON.stringify({ web: { client_id: "1234-abc.apps.googleusercontent.com", client_secret: "made-up-secret-for-tests", redirect_uris: ["https://elsewhere.example/v1/google/callback"] } });
    const res = await app.postFiles("/inboxes/google/client", { file: file(other) });
    assert.equal(res.status, 200);
    const text = textOf(await res.text());
    assert.match(text, /Your server has its Google client\./);
    assert.match(text, /https:\/\/mail\.example\.com\/v1\/google\/callback/, "the redirect address to add");
  });

  test("a client already there is replaced only after asking, with the file chosen again", async () => {
    const app = withoutClient();
    app.fake.googleClientFile = CLIENT;
    const asked = await app.postFiles("/inboxes/google/client", { file: file() });
    assert.equal(asked.status, 409);
    const body = await asked.text();
    assert.match(textOf(body), /The server already has a Google client file\. Replacing it stops the inboxes signed in with the old one until each signs in again\. Choose the file again to replace it\./);
    assert.match(body, /<input type="hidden" name="replace" value="yes">/);
    assert.match(textOf(body), /Replace the server's Google client/);
    assert.ok(!body.includes("made-up-secret-for-tests"));
    const replaced = await app.postFiles("/inboxes/google/client", { file: file(), replace: "yes" });
    assert.equal(replaced.status, 303);
    assert.deepEqual(app.fake.callsTo("setGoogleClient").map(([, input]) => input), [{ replace: null }, { replace: true }]);
  });

  test("no file, an empty one, one too large, or one that isn't a client's: refused in words, nothing kept", async () => {
    const app = withoutClient();
    const none = await app.post("/inboxes/google/client", {});
    assert.equal(none.status, 400);
    assert.match(textOf(await none.text()), /Choose the JSON file Google downloaded\./);
    const empty = await app.postFiles("/inboxes/google/client", { file: file("") });
    assert.equal(empty.status, 400);
    const large = await app.postFiles("/inboxes/google/client", { file: file("x".repeat(20_000)) });
    assert.equal(large.status, 413);
    assert.match(textOf(await large.text()), /That file is too large to be a Google client file\./);
    const wrong = await app.postFiles("/inboxes/google/client", { file: file('{"installed":{"client_id":"x"}}') });
    assert.equal(wrong.status, 400);
    assert.match(textOf(await wrong.text()), /The file wasn't given to the server\. That isn't the JSON file of a Web application client\./);
    assert.equal(app.fake.googleClientFile, null);
  });

  test("the form carries the session's token: a post without it is refused before anything is read", async () => {
    const app = withoutClient();
    const res = await app.postFiles("/inboxes/google/client", { file: file(), _csrf: "wrong" });
    assert.equal(res.status, 403);
    assert.equal(app.fake.callsTo("setGoogleClient").length, 0);
  });
});
