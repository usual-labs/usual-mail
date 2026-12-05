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
    summary: { total: 1_500, byKind: { task_false: 750, task_missed: 0, task_changed: 0, category: 750 }, byCategoryPair: [{ from: "conversation", to: "newsletter", count: 750 }], bySenderDomain: [{ domain: "parcelway.example", count: 1_500 }], byModel: [], bySource: [{ kind: "task_false", by: "mailbox", count: 750 }, { kind: "category", by: "person", count: 750 }] },
  };
});

describe("usual-mail corrections", () => {
  test("--json: every page, with the period asked for as whole days in this machine's time zone", async () => {
    const ran = await run(["corrections", "--since", "2026-11-01", "--until", "2026-12-01", "--json"], opts);
    assert.equal(ran.code, 0, ran.stderr);
    const out = JSON.parse(ran.stdout);
    assert.equal(out.items.length, 1_500, "both pages");
    assert.equal(out.summary.total, 1_500);
    const local = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString().replace(/\.\d{3}Z$/, "Z");
    const lastMoment = new Date(new Date(2026, 11, 2).getTime() - 1).toISOString();
    assert.match(lastMoment, /\.999Z$/);
    assert.deepEqual([server.correctionQueries[0]!.get("since"), server.correctionQueries[0]!.get("until")], [local(2026, 11, 1), lastMoment], "--until takes in all of its day, to its last millisecond");
    assert.equal((await run(["corrections", "--until", "2026-02-30", "--json"], opts)).code, 2, "a day that doesn't exist");
  });

  test("the counts in lines; --summary asks for one page only", async () => {
    const ran = await run(["corrections", "--summary"], opts);
    assert.equal(ran.code, 0, ran.stderr);
    assert.match(ran.stdout, /Corrections from .* to .*: 1500/);
    assert.match(ran.stdout, /task_false\s+750/);
    assert.match(ran.stdout, /conversation → newsletter\s+750/);
    assert.match(ran.stdout, /parcelway\.example\s+1500/);
    assert.match(ran.stdout, /task_false\s+mailbox\s+750/, "split by who corrected it");
    assert.equal(server.correctionQueries.length, 1);
  });

  test("a day that isn't one is refused before anything is asked", async () => {
    const ran = await run(["corrections", "--since", "last month"], opts);
    assert.notEqual(ran.code, 0);
    assert.equal(server.correctionQueries.length, 0);
  });
});

describe("usual-mail labels rename-back and rename-forward", () => {
  test("rename-back asks for the old name and says what each inbox did; a failure exits 1", async () => {
    server.labelOutcomes = [{ inboxId: "inb_1", outcome: "renamed", moved: 0 }, { inboxId: "inb_2", outcome: "merged", moved: 12 }, { inboxId: "inb_3", outcome: "not_gmail", moved: 0 }];
    const ran = await run(["labels", "rename-back"], opts);
    assert.equal(ran.code, 0, ran.stderr);
    assert.deepEqual(server.labelRenames, [{ use: "notifications" }]);
    assert.match(ran.stdout, /Usual Mail\/Notifications/);
    assert.match(ran.stdout, /inb_2\s+moved onto the label already there \(12 messages\)/);
    server.labelOutcomes = [{ inboxId: "inb_1", outcome: "failed", moved: 0, error: "Gmail can't be reached" }];
    const failed = await run(["labels", "rename-back", "--json"], opts);
    assert.equal(failed.code, 0, "--json prints what happened");
    const refused = await run(["labels", "rename-back"], opts);
    assert.equal(refused.code, 1);
    assert.match(refused.stderr, /Reconnect any that needs it, then run it again: it is safe to run again, and redoes only what is left\./);
  });

  test("rename-forward asks for Updates", async () => {
    server.labelOutcomes = [{ inboxId: "inb_1", outcome: "renamed", moved: 0 }];
    assert.equal((await run(["labels", "rename-forward", "--json"], opts)).code, 0);
    assert.deepEqual(server.labelRenames.at(-1), { use: "updates" });
  });
});
