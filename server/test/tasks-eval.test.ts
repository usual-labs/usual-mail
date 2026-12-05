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
    for (const kind of ["terms", "statement", "security", "marketing", "delivery", "bill", "past", "reply", "service_alert", "optional_consent"]) assert.ok(hard.has(kind), kind);
    assert.deepEqual(Object.keys(handWritten.answers).sort(), set.mails.map((mail) => mail.id).sort(), "one answer per mail");
  });
});

describe("scored against the hand-written answers", () => {
  const report = scoreRecording(set, handWritten);

  test("the server's checks lift precision without costing recall", () => {
    assert.deepEqual([report.mails, report.positives], [62, 26]);
    assert.deepEqual(report.raw, { truePositives: 25, falsePositives: 26, falseNegatives: 1, trueNegatives: 10, precision: 25 / 51, recall: 25 / 26 });
    assert.deepEqual(report.checked, { truePositives: 25, falsePositives: 2, falseNegatives: 1, trueNegatives: 34, precision: 25 / 27, recall: 25 / 26 });
    assert.deepEqual([report.kindAccuracy, report.actionAccuracy], [1, 1]);
    assert.equal(report.dueAccuracy, 22 / 23, "the wrong date dropped, the task kept undated");
  });

  test("what still gets through is named: the checks' limits, shown honestly", () => {
    assert.deepEqual(report.hardNegativesKept, ["terms-update", "invitation"]);
    const lines = reportLines(report);
    assert.ok(lines.includes("  missed: confirm-appointment-de (no task in the answer)"));
    assert.ok(lines.includes("  stopped by the checks: out-for-delivery (task:delivery)"));
    assert.ok(lines.includes("  stopped by the checks: appointment-followup (task:past)"));
    assert.ok(lines.includes("  stopped by the checks: invoice-due (task:payment)"), "a plain bill stays no task");
    assert.ok(lines.includes("  stopped by the checks: booking-no-date (task:no_date)"), "an appointment with no date is none");
    const kept = (id: string) => report.outcomes.find((outcome) => outcome.id === id)!.kept;
    assert.deepEqual(kept("payment-failed"), { kind: "todo", action: "Update payment card", due: null }, "a failed payment's card: a to-do");
    assert.deepEqual(kept("card-expiring"), { kind: "todo", action: "Update card details", due: { date: "2026-12-31", time: null } });
    assert.ok(!lines.join("\n").includes("Kastanienallee"), "the report never quotes mail");
  });

  test("the live run's patterns (2026-12-05), as made-up look-alikes with stand-in answers", () => {
    const outcome = (id: string) => report.outcomes.find((each) => each.id === id)!;
    for (const id of ["alert-patches", "alert-backup", "alert-permissions", "alert-pull-request", "alert-build", "alert-domains"]) {
      assert.equal(outcome(id).kept, null, id);
      assert.ok(outcome(id).drops.some((drop) => drop.reason === "service_alert"), id);
    }
    assert.ok(outcome("alert-signin").drops.some((drop) => drop.reason === "security"), "a sign-in is a security notice first");
    assert.deepEqual(outcome("alert-deadline").kept, { kind: "todo", action: "Approve the domain transfer", due: { date: "2026-11-29", time: null } }, "a date to act by makes it a task");
    assert.ok(outcome("consent-optional").drops.some((drop) => drop.reason === "optional_consent"));
    assert.deepEqual(outcome("consent-required").kept?.due, { date: "2026-12-15", time: null });
    assert.deepEqual(outcome("fitting-ahead").kept, { kind: "appointment", action: "Suit fitting", due: { date: "2026-12-10", time: "16:30" } }, "a person's confirmed fitting");
    assert.equal(outcome("fitting-past").kept, null);
    assert.deepEqual(outcome("meetup-offset").kept?.due, { date: "2026-12-03", time: "18:30" }, "GMT+1 is Berlin's own time in winter");
    assert.deepEqual(outcome("locker-1030").kept?.due, { date: "2026-12-09", time: null }, "within 7 days of a mail sent at 10:30 UTC");
    assert.deepEqual(outcome("passport-renewal").kept?.due, { date: "2027-01-15", time: null }, "no dueDate in the answer: taken from its event");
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
