// Drafting on Cloudflare (docs/contract-drafting.md): the whole way in workerd, from the key's own test to a draft asked for
// over REST, through the AI SDK to a stand-in for Anthropic's API: one request for it, on the draft job's model, with
// the conversation and the person's own mail, no address and no key in what is logged.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Response as MiniflareResponse, type Request as MiniflareRequest } from "miniflare";
import { plainMessage } from "../../../mail/src/testing/index.ts";
import { ADDRESS, connectGmail, startServer, until, type TestServer } from "./harness.ts";

const KEY = "sk-ant-test-key-1f5e9a7c3b2d4e6f8a0b";

interface Sent {
  model: string;
  max_tokens: number;
  system: unknown;
  messages: unknown;
  output_config?: { format?: { schema?: { properties?: Record<string, unknown> } } };
}

let server: TestServer;
let token = "";
const sent: Array<{ key: string | null; body: Sent }> = [];
/** What the stand-in answers to a draft: words, or a status to refuse with. */
let says: string | number = "";

/** Anthropic's API as far as the server uses it: an answer in the form each request asks for. */
async function anthropic(request: MiniflareRequest): Promise<MiniflareResponse | undefined> {
  if (new URL(request.url).hostname !== "api.anthropic.com") return undefined;
  const body = await request.json() as Sent;
  sent.push({ key: request.headers.get("x-api-key"), body });
  const fields = Object.keys(body.output_config?.format?.schema?.properties ?? {});
  if (fields.includes("answer") && typeof says === "number") {
    return MiniflareResponse.json({ type: "error", error: { type: "not_found_error", message: `model: ${body.model}` } }, { status: says });
  }
  const text = fields.includes("result") ? '{"result":"conversation"}'
    : fields.includes("answer") ? JSON.stringify({ answer: says, check: ["You can do Thursday at 10."], instead: ["Say no"] })
    : fields.includes("works") ? '{"works":true}'
    : fields.includes("summary") ? '{"summary":"Dana asks about Thursday.","task":null,"action":null,"dueDate":null,"dueTime":null,"dueEndTime":null}' : "A short line.";
  return MiniflareResponse.json({
    id: "msg_1", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null,
    usage: { input_tokens: 400, output_tokens: 60 },
  });
}

before(async () => {
  server = await startServer({ web: anthropic });
  token = (await server.pair()).token;
  await server.fake.deliver(plainMessage({ from: "Dana <dana@lumen.example>", to: ADDRESS, subject: "Thursday", body: "Can you come on Thursday at 10? Write to dana@lumen.example." }).raw);
  await connectGmail(server, token);
  await until("the first sync", async () => (await server.call("GET", "/v1/inboxes", undefined, token)).body[0]?.status === "ok");
});
after(() => server?.stop());

const drafts = () => sent.filter(({ body }) => "answer" in (body.output_config?.format?.schema?.properties ?? {}));

test("a key is tested for drafting too, then a draft is one request on its own model", async () => {
  const thread = await until("the mail", async () => (await server.call("GET", "/v1/search?q=Thursday", undefined, token)).body.items?.[0]);
  const without = await server.call("POST", "/v1/drafts/ask", { threadId: thread.id }, token);
  assert.deepEqual([without.status, without.body.text, without.body.ai], [200, "", "not_set_up"]);
  assert.equal(sent.length, 0);

  const saved = await server.call("PATCH", "/v1/ai", { credentials: { kind: "direct", provider: "anthropic", apiKey: KEY } }, token);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const { choices, ...setting } = saved.body.jobs[2];
  assert.deepEqual(setting, { job: "draft", model: null, defaultModel: "claude-sonnet-5-6" });
  assert.deepEqual(choices[0], { model: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" });
  assert.equal((await server.call("GET", "/v1/ai/status", undefined, token)).body.state, "working");

  says = "Hi Dana,\n\nThursday at 10 works.\n\nAna";
  const draft = await server.call("POST", "/v1/drafts/ask", { threadId: thread.id, points: "yes" }, token);
  assert.equal(draft.status, 200, JSON.stringify(draft.body));
  assert.deepEqual(draft.body, { text: says, gaps: [], check: ["You can do Thursday at 10."], instead: ["Say no"], sentRead: 0, ai: "working" });
  assert.equal(drafts().length, 1);
  const { key, body } = drafts()[0]!;
  assert.deepEqual([key, body.model, body.max_tokens], [KEY, "claude-sonnet-5-6", 8_000]);
  assert.match(JSON.stringify(body.messages), /Can you come on Thursday at 10\? Write to \[address\]\./);
  assert.doesNotMatch(JSON.stringify(body), /dana@lumen|me@mail/);
});

test("a model the service doesn't have is said at its own setting; the AI goes on working", async () => {
  const [thread] = (await server.call("GET", "/v1/search?q=Thursday", undefined, token)).body.items;
  says = 404;
  const draft = await server.call("POST", "/v1/drafts/ask", { threadId: thread.id }, token);
  assert.deepEqual([draft.status, draft.body.text, draft.body.ai], [200, "", "model_not_found"]);
  assert.equal((await server.call("GET", "/v1/ai", undefined, token)).body.jobs[2].problem, draft.body.detail);
  assert.equal((await server.call("GET", "/v1/ai/status", undefined, token)).body.state, "working");
  says = "Hi Dana,\n\nyes.";
  assert.equal((await server.call("POST", "/v1/drafts/ask", { threadId: thread.id }, token)).body.text, says);
  assert.equal((await server.call("GET", "/v1/ai", undefined, token)).body.jobs[2].problem, undefined);
  assert.deepEqual(server.logged(new RegExp(KEY)), []);
  assert.deepEqual(server.logged(/dana@|Can you come/), [], "nothing of the mail in the log");
});
