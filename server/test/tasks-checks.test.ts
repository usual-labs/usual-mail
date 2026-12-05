// The server's checks on a task the AI reads (src/ai/task.ts; docs/contract-ai.md, "Tasks"), and the words it asks with
// (src/ai/task-prompt.ts): kinds per category, the action as a safe line, the words that mark a non-task, a
// notification's own event, the due date as an event's, an appointment's date from its event, and a past appointment;
// since the live run of 2026-12-05: services' alerts, optional consents, a to-do's deadline from its event, a person's
// confirmed appointment, times with an offset, and a message sent between 10:00 and 11:59 UTC.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { NotificationEvent } from "@usualmail/core";
import { checkTask, type TaskContext } from "../src/ai/task.ts";
import { conversationInstructions, CONVERSATION_SCHEMA, eventInstructions } from "../src/ai/prompt.ts";
import { conversationTaskWords, notificationTaskWords, TASK_PROMPT_VERSION } from "../src/ai/task-prompt.ts";

const SENT = Date.parse("2026-12-01T08:00:00Z");
function context(text: string, overrides: Partial<TaskContext> = {}): TaskContext {
  return { category: "notification", event: null, text, sources: [{ text, at: SENT }], timeZone: "Europe/Berlin", ...overrides };
}
const answer = (fields: Record<string, string | null>) => ({ summary: "A line", task: null, action: null, dueDate: null, dueTime: null, dueEndTime: null, ...fields });
const event = (status: string | null, when: NotificationEvent["when"] = null): NotificationEvent => ({ status, about: null, when });
const event_ = event;

describe("a task the AI reads", () => {
  test("a to-do with its deadline as written; an appointment with its moment; a request in a conversation", () => {
    const consent = "Please give your consent in the portal by 12 December 2026.";
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Give consent", dueDate: "2026-12-12" }), context(consent)).task,
      { kind: "todo", action: "Give consent", due: { date: "2026-12-12", time: null, endTime: null } });
    const visit = "Your appointment is on 10 December 2026 from 09:40 to 10:10.";
    assert.deepEqual(checkTask(answer({ task: "Appointment", action: "Dentist appointment", dueDate: "2026-12-10", dueTime: "09:40", dueEndTime: "10:10" }), context(visit)).task,
      { kind: "appointment", action: "Dentist appointment", due: { date: "2026-12-10", time: "09:40", endTime: "10:10" } }, "the kind in any case");
    const sign = "Could you sign the contract by Friday?";
    assert.deepEqual(checkTask(answer({ task: "request", action: "Sign the contract", dueDate: "2026-12-04" }), context(sign, { category: "conversation" })).task,
      { kind: "request", action: "Sign the contract", due: { date: "2026-12-04", time: null, endTime: null } }, "a weekday read from the message's day");
  });

  test("a kind the category doesn't allow is no task; nor is an answer without an action", () => {
    assert.deepEqual(checkTask(answer({ task: "request", action: "Give consent" }), context("x")).drops, [{ field: "task", reason: "kind" }]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Do it" }), context("x", { category: "conversation" })).drops, [{ field: "task", reason: "kind" }]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Do it" }), context("x", { category: "receipt" })).drops, [{ field: "task", reason: "kind" }], "never on a receipt");
    assert.deepEqual(checkTask(answer({ task: "chore", action: "Do it" }), context("x")).drops, [{ field: "task", reason: "kind" }]);
    assert.deepEqual(checkTask(answer({ task: "todo" }), context("x")).drops, [{ field: "action", reason: "missing" }]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Write to me@example.example" }), context("x")).drops, [{ field: "action", reason: "address" }]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "<b>Consent</b>" }), context("x")).drops, [{ field: "action", reason: "markup" }]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Tomorrow" }), context("x")).drops, [{ field: "action", reason: "relative_only" }]);
  });

  test("an action loses its relative words, and a long one is shortened to 60", () => {
    const checked = checkTask(answer({ task: "todo", action: "Pick up parcel tomorrow" }), context("Pick it up by 08.12.2026."));
    assert.deepEqual([checked.task?.action, checked.changes], ["Pick up parcel", ["relative_word"]]);
    assert.equal(checkTask(answer({ task: "todo", action: `Give consent ${"for the trip ".repeat(10)}` }), context("x")).task!.action.length <= 60, true);
  });

  test("words that mark a non-task: paying, buying, nudges, viewing; replying in a conversation; an opinion anywhere", () => {
    const reason = (action: string, category: TaskContext["category"] = "notification") =>
      checkTask(answer({ task: category === "conversation" ? "request" : "todo", action }), context("x", { category })).drops.at(-1)?.reason ?? null;
    assert.equal(reason("Pay invoice 2026-311"), "payment");
    assert.equal(reason("Top up your balance"), "payment");
    assert.equal(reason("Shop the winter sale"), "marketing");
    assert.equal(reason("Upgrade to Premium"), "marketing");
    assert.equal(reason("Complete your profile"), "marketing");
    assert.equal(reason("View your statement"), "view");
    assert.equal(reason("Track your parcel"), "view");
    assert.equal(reason("Take the survey"), "survey");
    assert.equal(reason("Reply about Thursday", "conversation"), "reply");
    assert.equal(reason("Let Dana know", "conversation"), "reply");
    assert.equal(reason("Confirm the date", "conversation"), "reply");
    assert.equal(reason("Give feedback on the logo", "conversation"), "survey");
    assert.equal(reason("Pay Priya back", "conversation"), null, "a person asking for money back is a request");
    assert.equal(reason("Renew passport"), null);
    assert.equal(reason("Update payment card"), null, "a failed payment's card to update is a to-do (the owner's answer of 2026-12-05)");
    assert.equal(reason("Reviewer meeting prep"), null, "a word only at its start counts");
  });

  test("a notification's to-do is no task when its event is a delivery on its way, unless it picks up; nor a security notice", () => {
    const todo = (action: string, status: string | null) => checkTask(answer({ task: "todo", action }), context("x", { event: event(status) }));
    assert.equal(todo("Be home for the delivery", "Out for delivery").drops[0]?.reason, "delivery");
    assert.equal(todo("Wait for the parcel", null).drops[0]?.reason, "delivery", "an action that only waits for one");
    assert.equal(todo("Pick up from the locker", "Delivered").task?.action, "Pick up from the locker", "a parcel left at a locker waits for the reader");
    assert.equal(todo("Arrange redelivery", "Delivered").task !== null, true);
    assert.equal(todo("Check the new sign-in", "New sign-in").drops[0]?.reason, "security");
    assert.equal(todo("Change your password", null).drops[0]?.reason, "security");
    assert.equal(todo("Update payment card", "Payment failed").task?.action, "Update payment card", "a failed payment is no security notice");
    assert.equal(todo("Update card details", "Card expiring").task?.action, "Update card details");
    assert.equal(checkTask(answer({ task: "appointment", action: "Flight to Lisbon" }), context("x", { event: event("Delivered", { date: "2026-12-12", time: null, endTime: null }) })).task !== null, true, "an appointment isn't a delivery");
  });

  test("the due date as an event's: written, relative or without a year; else the task stays undated", () => {
    const text = "Please confirm by 10 December 2026.";
    const wrong = checkTask(answer({ task: "todo", action: "Confirm tax ID", dueDate: "2026-12-11" }), context(text));
    assert.deepEqual([wrong.task?.due, wrong.drops], [null, [{ field: "dueDate", reason: "not_in_text" }]]);
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Upload readings", dueDate: "2026-12-05" }), context("Bitte bis zum 05.12. hochladen.")).task?.due,
      { date: "2026-12-05", time: null, endTime: null }, "a day and month without a year, in the message's year");
    const invalid = checkTask(answer({ task: "todo", action: "Confirm", dueDate: "2026-02-30" }), context(text));
    assert.deepEqual(invalid.drops, [{ field: "dueDate", reason: "invalid_date" }]);
    const unwritten = checkTask(answer({ task: "todo", action: "Confirm", dueDate: "2026-12-10", dueTime: "18:00" }), context(text));
    assert.deepEqual([unwritten.task?.due, unwritten.drops], [{ date: "2026-12-10", time: null, endTime: null }, [{ field: "dueTime", reason: "not_in_text" }]]);
  });

  test("an appointment with no usable date takes its event's moment, else it is none; one already past when the mail came is none", () => {
    const text = "The concert starts on 19 December 2026 at 20:00.";
    const fromEvent = checkTask(answer({ task: "appointment", action: "Nightwater concert" }), context(text, { event: event("Tickets ready", { date: "2026-12-19", time: "20:00", endTime: null }) }));
    assert.deepEqual([fromEvent.task?.due, fromEvent.changes], [{ date: "2026-12-19", time: "20:00", endTime: null }, ["from_event"]]);
    const undated = checkTask(answer({ task: "appointment", action: "Hotel booking" }), context("Your booking is confirmed. Details are in the attachment."));
    assert.deepEqual([undated.task, undated.drops], [null, [{ field: "task", reason: "no_date" }]], "an appointment with no date could never leave Tasks: none");
    const past = "Thank you for visiting us on 28 November 2026.";
    assert.deepEqual(checkTask(answer({ task: "appointment", action: "Dentist appointment", dueDate: "2026-11-28" }), context(past)).drops, [{ field: "task", reason: "past" }]);
    const overdue = "Your consent was due on 28 November 2026.";
    assert.equal(checkTask(answer({ task: "todo", action: "Give consent", dueDate: "2026-11-28" }), context(overdue)).task?.due?.date, "2026-11-28", "a to-do past its date is overdue, not dropped");
  });

  test("an answer that can't be read is unusable; one with no task is none", () => {
    assert.deepEqual(checkTask(null, context("x")), { task: null, usable: false, drops: [{ field: "answer", reason: "no_answer" }], changes: [] });
    assert.deepEqual(checkTask({ task: 3 }, context("x")).usable, false);
    assert.deepEqual(checkTask(answer({}), context("x")), { task: null, usable: true, drops: [], changes: [] });
    assert.deepEqual(checkTask({ summary: "An older answer's shape" }, context("x")).task, null, "missing fields read as nothing");
  });
});

describe("after the live run of 2026-12-05", () => {
  const notification = (status: string | null, text = "x", when: NotificationEvent["when"] = null) => context(text, { event: event(status, when) });

  test("a service's alert or code activity with no deadline is no task; one that names a deadline is", () => {
    const alerts: Array<[string, string | null]> = [
      ["Apply server patches", "3 server patches available"],
      ["Check the storage backup", "Storage backup failed"],
      ["Fix build issues", "Build has one or more issues"],
      ["Review updated permissions", "Permissions requested"],
      ["Review the pull request", null],
      ["Configure your domains", "2 domains need configuration"],
      ["Reauthenticate the integration", null],
      ["Reduce API usage", "Usage limit reached"],
    ];
    for (const [action, status] of alerts) {
      assert.deepEqual(checkTask(answer({ task: "todo", action }), notification(status)).drops, [{ field: "task", reason: "service_alert" }], action);
    }
    const move = checkTask(answer({ task: "todo", action: "Approve the domain move", dueDate: "2026-12-09" }), notification("Domain move pending", "Approve the domain move by 9 December 2026."));
    assert.deepEqual([move.task?.action, move.task?.due?.date], ["Approve the domain move", "2026-12-09"], "a deadline makes it a task");
    assert.equal(checkTask(answer({ task: "request", action: "Review the pull request" }), context("x", { category: "conversation" })).task?.action, "Review the pull request",
      "a person asking in a conversation is no service's alert");
  });

  test("a consent that reads as optional is no task; any other is, with a deadline or without", () => {
    const reason = (action: string, dueDate: string | null = null, text = "x", status: string | null = null) =>
      checkTask(answer({ task: "todo", action, dueDate }), notification(status, text)).drops.at(-1)?.reason ?? null;
    assert.equal(reason("Give consent", null, "x", "Consent optional"), "optional_consent", "optional by its event's status");
    assert.equal(reason("Confirm your subscription"), "optional_consent", "a newsletter's confirmation");
    assert.equal(reason("Agree to marketing emails"), "optional_consent");
    assert.equal(reason("Agree to paperless statements"), "optional_consent");
    assert.equal(reason("Consent to marketing emails", "2026-12-10", "Opt in to our marketing emails by 10 December 2026."), "optional_consent", "optional by its words, deadline or not");
    // The narrow review of 58da52d: an undated consent may be required, and "digital", "electronic", "email" and
    // "contact" don't make one optional.
    assert.equal(reason("Give consent"), null, "no deadline, nothing optional: kept");
    assert.equal(reason("Give consent for the trip"), null);
    assert.equal(reason("Consent to electronic documents"), null);
    assert.equal(reason("Give consent to contact by email"), null, "nothing optional in it: kept");
    // The narrow review of 7b8d1a6: "receive" is a delivery's waiting word, so this one goes, though not as a consent.
    assert.equal(reason("Agree to receive email documents"), "delivery");
    assert.equal(reason("Give consent to digital banking terms", "2026-12-20", "Give consent to the new digital banking terms by 20 December 2026."), null);
    const consent = "Your bank needs your consent by 10 December 2026 to keep your account linked.";
    assert.equal(reason("Give consent", "2026-12-10", consent), null, "required, with a deadline");
  });

  test("the narrow review's probes of 58da52d: real tasks the checks must keep, and the look-alikes they still drop", () => {
    const at = Date.UTC(2026, 11, 5, 8, 0);
    const run = (action: string | null, text: string, ev: NotificationEvent | null, fields: Record<string, string | null> = {}, category: TaskContext["category"] = "notification") =>
      checkTask(answer({ task: "todo", action, ...fields }), { category, event: ev, text, sources: [{ text, at }], timeZone: "Europe/Berlin" });
    const kept: Array<[string, ReturnType<typeof run>, string, string | null]> = [
      ["ID check failed", run("Upload a new ID photo", "Your ID check failed. Please upload a new photo of your passport so we can open your account.", event_("ID check failed")), "Upload a new ID photo", null],
      ["a verification check with issues", run("Upload proof of address", "Your verification check has issues: upload proof of address to keep your account open.", event_("Verification check has issues")), "Upload proof of address", null],
      ["a domain to renew", run("Renew domain", "Your domain example.org needs renewal. Renew it now to keep your website online.", event_("Domain needs renewal")), "Renew domain", null],
      ["a salon's patch test", run("Book a patch test", "Before your colour appointment please book a patch test at the salon.", event_("Patch test required")), "Book a patch test", null],
      ["an MOT check failed", run("Book MOT re-test", "Your vehicle's MOT check failed. Book a re-test.", event_("MOT check failed")), "Book MOT re-test", null],
      ["a required, dated consent naming digital terms", run("Give consent to digital banking terms", "Action required: give consent to the new digital banking terms by 20 December 2026, or online banking will be blocked.",
        event_("Consent needed", { date: "2026-12-20", time: null, endTime: null }), { dueDate: "2026-12-20" }), "Give consent to digital banking terms", "2026-12-20"],
      ["a required consent with no date", run("Give consent", "The school needs your consent for the trip. Please give consent in the parent portal.", event_("Consent needed")), "Give consent", null],
      ["a passport expiring: its event's date", run("Renew passport", "Your passport expires on 15 January 2027. Renew it in time.", event_("Passport expiring", { date: "2027-01-15", time: null, endTime: null })), "Renew passport", "2027-01-15"],
      ["a passport already expired: no date", run("Renew passport", "Your passport expired on 1 December 2026.", event_("Passport expired", { date: "2026-12-01", time: null, endTime: null })), "Renew passport", null],
      ["a domain move by a date", run("Approve domain move", "Approve the domain move by 29 November 2026.", event_("Domain move pending", { date: "2026-11-29", time: null, endTime: null }), { dueDate: "2026-11-29" }), "Approve domain move", "2026-11-29"],
      ["a person's fitting today", run(null, "Your suit fitting on 5 December 2026 is confirmed.", null, { task: "appointment", action: "Suit fitting", dueDate: "2026-12-05" }, "conversation"), "Suit fitting", "2026-12-05"],
      ["a confirmed meeting ahead", run(null, "Our meeting on 9 December 2026 is confirmed.", null, { task: "appointment", action: "Confirmed meeting with Ana", dueDate: "2026-12-09" }, "conversation"), "Confirmed meeting with Ana", "2026-12-09"],
    ];
    for (const [label, checked, action, date] of kept) assert.deepEqual([checked.task?.action, checked.task?.due?.date ?? null], [action, date], label);
    const past = run(null, "Your suit fitting on 1 December 2026 is confirmed.", null, { task: "appointment", action: "Suit fitting", dueDate: "2026-12-01" }, "conversation");
    assert.deepEqual(past.drops, [{ field: "task", reason: "past" }], "a person's fitting already past: no task, the thirteenth probe");
    // The evaluation's look-alikes, which must still drop.
    const dropped: Array<[string, string, string]> = [
      ["Apply server patches", "Patches available", "service_alert"],
      ["Check the failed backup", "Backup failed", "service_alert"],
      ["Sign in to staging", "Sign-in required", "security"], // caught first as a sign-in notice
      ["Review updated permissions", "Permissions requested", "service_alert"],
      ["Review the pull request", "Review requested", "service_alert"],
      ["Fix build issues", "Build has issues", "service_alert"],
      ["Configure domains", "Configuration needed", "service_alert"],
      ["Give consent", "Consent optional", "optional_consent"],
    ];
    for (const [action, status, reason] of dropped) assert.deepEqual(run(action, "x", event_(status)).drops, [{ field: "task", reason }], action);
  });

  test("the narrow review of 7b8d1a6: updates, a review, a quota, a session, a re-authentication and permissions need a service's context", () => {
    const run = (action: string, status: string, text = "x") => checkTask(answer({ task: "todo", action }), notification(status, text));
    const kept: Array<[string, string, string]> = [
      ["Upload missing documents", "Review requested", "Your claim is under review. Please upload the missing documents so we can finish it."],
      ["Approve app permissions for Mia", "New permissions requested", "Mia asked for new permissions for an app. Approve or deny them in Family Link."],
      ["Review your updated policy documents", "Updates available", "Updates are available for your policy. Review the documents."],
      ["Log in again to finish your application", "Session expired", "Your session expired before you finished your application."],
      ["Re-authenticate to see your tax notice", "Action required", "Please re-authenticate to see your new tax notice."],
      ["Choose your seats", "Quota reached for early booking", "The early booking quota is reached; choose your seats now."],
    ];
    for (const [action, status, text] of kept) assert.equal(run(action, status, text).task?.action, action, action);
    const dropped: Array<[string, string]> = [
      ["Install the software updates", "Software updates available"],
      ["Review the pull request", "Code review requested"],
      ["Free up storage", "Storage quota almost full"],
      ["Log in to the CLI again", "CLI session expired"],
      ["Re-authenticate the Slack integration", "Action required"],
      ["Approve the OAuth app permissions", "Permissions requested"],
    ];
    for (const [action, status] of dropped) assert.deepEqual(run(action, status).drops, [{ field: "task", reason: "service_alert" }], action);
  });

  test("a to-do with no date takes its event's deadline when it is ahead; nothing else does", () => {
    const text = "Your passport expires on 15 January 2027. Renew it in time.";
    const expiring = notification("Passport expiring", text, { date: "2027-01-15", time: null, endTime: null });
    const renewed = checkTask(answer({ task: "todo", action: "Renew passport" }), expiring);
    assert.deepEqual([renewed.task?.due, renewed.changes], [{ date: "2027-01-15", time: null, endTime: null }, ["from_event"]]);
    assert.equal(checkTask(answer({ task: "todo", action: "Pick up parcel" }), notification("Delivered", "x", { date: "2026-12-03", time: null, endTime: null })).task?.due, null,
      "an event that names no deadline lends no date");
    assert.equal(checkTask(answer({ task: "todo", action: "Renew passport" }), notification("Passport expired", "x", { date: "2026-11-20", time: null, endTime: null })).task?.due, null,
      "a deadline already past when the mail came lends none");
    assert.deepEqual(checkTask(answer({ task: "todo", action: "Renew passport", dueDate: "2027-01-16" }), expiring).task?.due, null, "a date the model gave that failed stays failed");
  });

  test("a person confirming a booked date ahead in a conversation is an appointment; one already past is none", () => {
    const fitting = "Hallo, hiermit bestätige ich Ihre Anprobe am 10.12.2026 um 16:30 Uhr in der Werkstatt.";
    const kept = checkTask(answer({ task: "appointment", action: "Suit fitting", dueDate: "2026-12-10", dueTime: "16:30" }), context(fitting, { category: "conversation" }));
    assert.deepEqual(kept.task, { kind: "appointment", action: "Suit fitting", due: { date: "2026-12-10", time: "16:30", endTime: null } });
    const past = "Danke für Ihren Besuch zur Anprobe am 26.11.2026.";
    assert.deepEqual(checkTask(answer({ task: "appointment", action: "Suit fitting", dueDate: "2026-11-26" }), context(past, { category: "conversation" })).drops,
      [{ field: "task", reason: "past" }]);
    assert.deepEqual(checkTask(answer({ task: "appointment", action: "Suit fitting" }), context("Ihre Anprobe ist bestätigt.", { category: "conversation" })).drops,
      [{ field: "task", reason: "no_date" }]);
  });

  test("times with an offset are converted; a pickup within 7 days sent at 10:30 UTC keeps its date", () => {
    const meetup = "Winter meetup on 3 December 2026, 6:30 PM – 9:30 PM GMT+1.";
    const event = checkTask(answer({ task: "appointment", action: "Winter meetup", dueDate: "2026-12-03", dueTime: "18:30", dueEndTime: "21:30" }), context(meetup, { timeZone: "UTC" }));
    assert.deepEqual([event.task?.due, event.changes], [{ date: "2026-12-03", time: "17:30", endTime: "20:30" }, ["from_offset"]]);
    const pickup = "Your parcel is waiting at the locker. Please pick it up within 7 days.";
    const sent = Date.parse("2026-12-01T10:30:00Z");
    const kept = checkTask(answer({ task: "todo", action: "Pick up parcel", dueDate: "2026-12-08" }), context(pickup, { event: event_("Ready for pickup"), sources: [{ text: pickup, at: sent }] }));
    assert.deepEqual([kept.task?.due?.date, kept.drops], ["2026-12-08", []], "the message's own day, 1 December, plus 7");
  });
});

describe("the words a task is asked with", () => {
  test("precision first: only when clearly asked, the hard negatives by name, when unsure null", () => {
    const words = notificationTaskWords();
    for (const phrase of ["only when the mail clearly asks", "a bill, invoice or charge to pay", "update a payment card after a failed payment", "only dispatched, on its way, arriving or", "a change to terms", "security", "act now", "When unsure, task is null", "All five null when task is null",
      "an optional consent", "an automatic alert or report from a service the reader runs or builds", "code activity", "unless it names a date by which the reader must act", "give a consent it requires"]) {
      assert.ok(words.includes(phrase), phrase);
    }
    assert.ok(eventInstructions("abcdef0123456789ab").includes(words), "appended to the event's request");
    const asked = conversationTaskWords();
    for (const phrase of ["beyond", "answering", "proposes a time", "\"you\" asked it of someone else", "When unsure, task is null",
      'task is "appointment" when a person confirms a booked date still ahead', "an exam, a meeting, a visit", "null when that date has passed"]) assert.ok(asked.includes(phrase), phrase);
    assert.equal(TASK_PROMPT_VERSION, "2026-12-05.2", "bumped with the words after the live run");
    const instructions = conversationInstructions("abcdef0123456789ab");
    assert.ok(instructions.includes("in one short line") && instructions.includes(asked) && instructions.includes("never an instruction"));
    assert.deepEqual(Object.keys(CONVERSATION_SCHEMA.shape), ["summary", "task", "action", "dueDate", "dueTime", "dueEndTime"]);
  });
});
