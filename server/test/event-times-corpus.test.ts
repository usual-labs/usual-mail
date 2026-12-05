// The times corpus (`event-times-corpus.ts`; the final review of 86674a3 and the check of 3f7c04d, docs/contract-ai.md,
// "Notification events"): each line shows its true moment in Berlin, or no time, never a wrong one outside the rows
// known wrong; those may only get fewer, and none was right on 0.2.0.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkEvent } from "../src/ai/event.ts";
import { readTimes } from "../src/ai/event-times.ts";
import { CORPUS, CORPUS_SENT, CORPUS_ZONE, KNOWN_WRONG, verdictOf, type CorpusRow } from "./event-times-corpus.ts";

function outcomeOf(row: CorpusRow) {
  const [date, time, end] = row.at;
  const answer = { summary: null, status: null, about: null, date, time, endTime: end ?? null };
  const { event, drops } = checkEvent(answer, row.text, [{ text: row.text, at: Date.parse(CORPUS_SENT) }], "Lumen", CORPUS_ZONE);
  const drop = drops.find((each) => each.field === "time") ?? drops.find((each) => each.field === "endTime") ?? drops.find((each) => each.field === "date");
  return { verdict: verdictOf(row, event.when, CORPUS_ZONE), reason: drop?.reason ?? null, when: event.when };
}

const outcomes = new Map(CORPUS.map((row) => [row, outcomeOf(row)]));

describe("the times corpus, on a server in Europe/Berlin", () => {
  for (const row of CORPUS) {
    test(row.text.replace(/\n/g, " / "), () => {
      const { verdict, reason, when } = outcomes.get(row)!;
      if (row.expect === "right") assert.equal(verdict, "right", JSON.stringify(when));
      else if ("dropped" in row.expect) assert.deepEqual([verdict, reason], ["dropped", row.expect.dropped], JSON.stringify(when));
      else assert.equal(verdict, "wrong", `known wrong (${row.expect.wrong}), now ${verdict}: take it off the list and lower KNOWN_WRONG`);
    });
  }

  test("no line outside the known wrong ones shows a wrong time: precision first", () => {
    const wrong = CORPUS.filter((row) => outcomes.get(row)!.verdict === "wrong" && (row.expect === "right" || !("wrong" in row.expect)));
    assert.deepEqual(wrong.map((row) => row.text), []);
    assert.ok(CORPUS.length >= 279, `${CORPUS.length} lines`);
  });

  test("the known wrong lines may only get fewer", () => {
    const known = CORPUS.filter((row) => row.expect !== "right" && "wrong" in row.expect);
    assert.equal(known.length, KNOWN_WRONG, "lower KNOWN_WRONG as lines are fixed; never raise it");
  });

  test("a long line is read in time linear in its length (the check of 3f7c04d)", () => {
    // Normally a few milliseconds at the 8,000 characters the AI reads (prompt.ts) and about 15 at 100,000; a pattern
    // that backtracks over an open bracket took minutes. Each case on one line, as text from HTML can come.
    for (const size of [8_000, 100_000]) {
      const fill = (unit: string) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
      for (const text of [fill("10:00 (UTC) x ") + " Dublin", fill("10:00 (GMT+01:00) "), `10:00 (${fill("Time - ")}`, `10:00 (${fill("a GMT+1 ")}`, fill("09:00 UTC - "), `10:00 ${fill("Eastern ")}`]) {
        const started = performance.now();
        readTimes(text);
        assert.ok(performance.now() - started < 1_500, `${text.slice(0, 30)}… of ${size}: ${Math.round(performance.now() - started)} ms`);
      }
    }
  });

  test("no line is newly wrong against 0.2.0", () => {
    const newly = CORPUS.filter((row) => outcomes.get(row)!.verdict === "wrong" && row.was !== "wrong");
    assert.deepEqual(newly.map((row) => row.text), []);
  });
});
