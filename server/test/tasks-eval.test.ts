// The offline evaluation of tasks (src/ai/task-eval.ts, eval/tasks/): the synthetic sample mails scored against the
// hand-written answers through the server's own requests and checks, holding the floor, every hard negative the checks
// know stopped; and recording answers through the model seam, with the fake models (no network, no key).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { FakeModels } from "../src/ai/fake.ts";
import { recordAnswers, reportLines, scoreRecording, type EvalRecording, type EvalSet } from "../src/ai/task-eval.ts";

const here = new URL("../eval/tasks/", import.meta.url);
const set = JSON.parse(readFileSync(new URL("mails.json", here), "utf8")) as EvalSet;
const handWritten = JSON.parse(readFileSync(new URL("recorded/hand-written.json", here), "utf8")) as EvalRecording;

describe("the sample mails", () => {
  test("made up: every address and name invented, every mail labelled, both categories, hard negatives named", () => {
    const text = JSON.stringify(set);
    assert.doesNotMatch(text, /@(?!\w+\.example\b)/, "no address but .example ones");
    assert.ok(set.mails.length >= 40);
    assert.equal(new Set(set.mails.map((mail) => mail.id)).size, set.mails.length, "ids are unique");
    const hard = new Set(set.mails.flatMap((mail) => (mail.hard ? [mail.hard] : [])));
    for (const kind of ["terms", "statement", "security", "marketing", "delivery", "bill", "past", "reply"]) assert.ok(hard.has(kind), kind);
    assert.deepEqual(Object.keys(handWritten.answers).sort(), set.mails.map((mail) => mail.id).sort(), "one answer per mail");
  });
});

describe("scored against the hand-written answers", () => {
  const report = scoreRecording(set, handWritten);

  test("the server's checks lift precision without costing recall", () => {
    assert.deepEqual([report.mails, report.positives], [44, 19]);
    assert.deepEqual(report.raw, { truePositives: 18, falsePositives: 15, falseNegatives: 1, trueNegatives: 10, precision: 18 / 33, recall: 18 / 19 });
    assert.deepEqual(report.checked, { truePositives: 18, falsePositives: 2, falseNegatives: 1, trueNegatives: 23, precision: 0.9, recall: 18 / 19 });
    assert.deepEqual([report.kindAccuracy, report.actionAccuracy], [1, 1]);
    assert.equal(report.dueAccuracy, 16 / 17, "the wrong date dropped, the task kept undated");
  });

  test("what still gets through is named: the checks' limits, shown honestly", () => {
    assert.deepEqual(report.hardNegativesKept, ["terms-update", "invitation"]);
    const lines = reportLines(report);
    assert.ok(lines.includes("  missed: confirm-appointment-de (no task in the answer)"));
    assert.ok(lines.includes("  stopped by the checks: out-for-delivery (task:delivery)"));
    assert.ok(lines.includes("  stopped by the checks: appointment-followup (task:past)"));
    assert.ok(!lines.join("\n").includes("Kastanienallee"), "the report never quotes mail");
  });
});

describe("recording answers", () => {
  test("each mail's request as the server sends it, through the model seam: here the fake models", async () => {
    const fake = new FakeModels();
    const models = fake.open({ kind: "gateway", gateway: "vercel", apiKey: "not-a-real-key" });
    const recording = await recordAnswers(set, models, "fake/summarize");
    assert.equal(Object.keys(recording.answers).length, set.mails.length);
    assert.deepEqual(new Set(fake.requests.map((sent) => (sent.request as { name: string }).name)), new Set(["event", "conversation"]));
    assert.ok(fake.requests.every((sent) => sent.request.data.startsWith("<usual-mail-data id=")), "inside the marked data block");
    assert.equal(scoreRecording(set, recording).checked.falsePositives, 0, "the fake reads no tasks at all");
  });
});
