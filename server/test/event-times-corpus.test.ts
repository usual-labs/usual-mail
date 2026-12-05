// The times corpus (`event-times-corpus.ts`; the coordinator's rule after the final review of 86674a3, docs/contract-ai.md,
// "Notification events"): each line's time converted to the right moment in Berlin, kept as written, or dropped with
// its reason, and never a wrong time shown.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkEvent } from "../src/ai/event.ts";
import { CORPUS, CORPUS_SENT, CORPUS_ZONE, type CorpusRow } from "./event-times-corpus.ts";

function checked(row: CorpusRow) {
  const answer = { summary: null, status: null, about: null, date: row.answer.date, time: row.answer.time, endTime: row.answer.endTime ?? null };
  return checkEvent(answer, row.text, [{ text: row.text, at: Date.parse(CORPUS_SENT) }], "Lumen", CORPUS_ZONE);
}

describe("the times corpus, on a server in Europe/Berlin", () => {
  for (const row of CORPUS) {
    test(row.text.replace(/\n/g, " / "), () => {
      const { event, drops } = checked(row);
      const timeDrops = drops.filter((drop) => drop.field === "time" || drop.field === "endTime" || drop.field === "date");
      if (row.expect === "truth") {
        const truth = row.truth!;
        assert.deepEqual([event.when, timeDrops], [{ date: truth.date ?? row.answer.date, time: truth.time, endTime: truth.endTime ?? null }, []]);
      } else {
        assert.deepEqual([event.when?.date, event.when?.time, event.when?.endTime], [row.answer.date, null, null], "the date kept, no time");
        assert.deepEqual(timeDrops.find((drop) => drop.field === "time"), { field: "time", reason: row.expect.drop });
      }
    });
  }

  test("no line shows a wrong time: precision first", () => {
    const wrong = CORPUS.filter((row) => {
      const when = checked(row).event.when;
      if (!when || (when.time === null && when.endTime === null)) return false;
      if (row.truth === null) return true;
      return when.date !== (row.truth.date ?? row.answer.date) || (when.time !== null && when.time !== row.truth.time)
        || (when.endTime !== null && when.endTime !== (row.truth.endTime ?? null));
    }).map((row) => row.text);
    assert.deepEqual(wrong, []);
    assert.ok(CORPUS.length >= 90, `${CORPUS.length} lines`);
  });
});
