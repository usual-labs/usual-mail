// `usual-mail corrections`: the corrections log for a month's review (docs/contract-ai.md, "Corrections"): the period
// asked for, every page as JSON, or the counts in lines; a person's own reading.

import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { run, savedConfig, scratch, type Options } from "./helpers.ts";
import { StandIn } from "./stand-in.ts";

const home = scratch();
let server: StandIn;
let opts: Options;
after(async () => {
  await server?.close();
  home.remove();
});
beforeEach(async () => {
  await server?.close();
  server = new StandIn();
  await server.listen();
  const me = server.addDevice("person", "usual-mail on test-machine");
  savedConfig(home.dir, { server: server.url, token: me.token, deviceId: me.device.id });
  opts = { home: home.dir };
  const row = (id: string, kind: string) => ({ id, at: "2026-12-01T10:00:00Z", inboxId: "inb_1", threadId: `thr_${id}`, kind, by: "person", category: "notification", ai: { task: null }, to: { task: null }, model: "fake/summarize", prompt: "2026-12-05" });
  server.corrections = {
    items: Array.from({ length: 1_500 }, (_, i) => row(`cor_${i}`, i % 2 ? "task_false" : "category")),
    summary: { total: 1_500, byKind: { task_false: 750, task_missed: 0, task_changed: 0, category: 750 }, byCategoryPair: [{ from: "conversation", to: "newsletter", count: 750 }], bySenderDomain: [{ domain: "parcelway.example", count: 1_500 }], byModel: [] },
  };
});

describe("usual-mail corrections", () => {
  test("--json: every page, with the period asked for as days", async () => {
    const ran = await run(["corrections", "--since", "2026-11-01", "--until", "2026-12-01", "--json"], opts);
    assert.equal(ran.code, 0, ran.stderr);
    const out = JSON.parse(ran.stdout);
    assert.equal(out.items.length, 1_500, "both pages");
    assert.equal(out.summary.total, 1_500);
    assert.deepEqual([server.correctionQueries[0]!.get("since"), server.correctionQueries[0]!.get("until")], ["2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z"]);
  });

  test("the counts in lines; --summary asks for one page only", async () => {
    const ran = await run(["corrections", "--summary"], opts);
    assert.equal(ran.code, 0, ran.stderr);
    assert.match(ran.stdout, /Corrections from .* to .*: 1500/);
    assert.match(ran.stdout, /task_false\s+750/);
    assert.match(ran.stdout, /conversation → newsletter\s+750/);
    assert.match(ran.stdout, /parcelway\.example\s+1500/);
    assert.equal(server.correctionQueries.length, 1);
  });

  test("a day that isn't one is refused before anything is asked", async () => {
    const ran = await run(["corrections", "--since", "last month"], opts);
    assert.notEqual(ran.code, 0);
    assert.equal(server.correctionQueries.length, 0);
  });
});
