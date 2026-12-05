// What the summarize job asks about a task (docs/contract-ai.md, "Tasks"; the owner's request of 2026-12-05): the
// words appended to a notification's event request and a conversation's summary request, and the five flat fields
// asked with them. Precision before recall: a false task hides a notification from Updates, so the words ask for a
// task only when the mail clearly asks, name the hard negatives, and end with "when unsure, null"; the server's own
// checks (task.ts) drop what the words can't stop. The server's words, never mail. Pure, and imports nothing of
// prompt.ts, which builds the requests with these.

import { z } from "zod";

/**
 * The version of the words a task is asked with (this file's): the date of their last change, with a number after it
 * for a later change the same day. Kept with the AI's task and named by the corrections log (service/corrections.ts),
 * so a review can tell which words made which mistake. Change it whenever these words change. "2026-12-05.2": after the
 * first live run (services' alerts, optional consents, a person's confirmed appointment).
 */
export const TASK_PROMPT_VERSION = "2026-12-05.2";

/** How long a task's action is asked to be: a target in the prompt; the server shortens at `TASK_ACTION_LIMIT`. */
export const TASK_ACTION_AIM = 30;

/**
 * The fields a task is asked in, beside a notification's event or a conversation's summary: flat strings, every field
 * present and null when the mail doesn't say (as the payment details' state, a string the server checks rather than an
 * enum or a nested object, which providers' structured output handles differently).
 */
export const TASK_FIELDS = {
  task: z.string().nullable(),
  action: z.string().nullable(),
  dueDate: z.string().nullable(),
  dueTime: z.string().nullable(),
  dueEndTime: z.string().nullable(),
} as const;

/** The task's part of a notification's event request: a to-do or an appointment, or null. */
export function notificationTaskWords(): string {
  return [
    "task, action, dueDate, dueTime and dueEndTime: whether the mail asks the reader to do something themselves or to be",
    'somewhere. task is "todo" only when the mail clearly asks the reader to act: give a consent it requires, pick up or',
    'collect something waiting for them ("ready for pickup", "pick up by"), renew something that runs out, confirm or',
    "verify something by a date, send or upload what is asked for, update a payment card after a failed payment or",
    "before it expires, act by a date it names, or it says action is required of them. task is",
    '"appointment" only when the reader is booked to attend or do something at a set date: a doctor\'s or other',
    "appointment, a flight or its check-in, a reservation, a ticketed event, a course. task is null for everything else,",
    "and always for: a bill, invoice or charge to pay, even one due; a delivery that is only dispatched, on its",
    "way, arriving or delivered; a statement, report or document ready to view; a change to terms, prices or a policy; a",
    "security alert, new sign-in or password change; a newsletter, offer or sale, even one that says \"act now\" or gives a",
    "deadline; a receipt or order confirmation; a nudge to finish setting up, come back or buy; a survey or review",
    "request; an optional consent (to marketing, to documents or contact by email, a newsletter confirmation); an",
    "automatic alert or report from a service the reader runs or builds (a failed job, build, deployment or backup;",
    "patches or updates available; sign-in or re-authentication required; a usage or limit notice; configuration",
    'needed) and code activity (a pull request, a review, an app asking for permissions), even one marked "action',
    'required", unless it names a date by which the reader must act ("approve the domain move by 29 November");',
    "anything the mail says is already done. When unsure, task is null. action: what the reader has to do, a",
    `short plain imperative in English whatever the mail's language, under about ${TASK_ACTION_AIM} characters, starting`,
    'with a verb, without a date or a relative word ("Give consent", "Pick up parcel", "Update payment card"); for an',
    'appointment, what it is, as a short noun phrase ("Dentist appointment", "Flight to Lisbon"). dueDate: for a todo,',
    "the date by which it must be done; for an appointment, the day it takes place; as YYYY-MM-DD when the mail states",
    "it or says it relative to the day its message was sent, else null. dueTime and dueEndTime: as HH:MM in 24 hours,",
    "the deadline's time or the appointment's start and end, as the mail states them, without converting time zones.",
    "All five null when task is null.",
  ].join(" ");
}

/** The task's part of a conversation's request: a request from a person, an appointment a person confirms, or null. */
export function conversationTaskWords(): string {
  return [
    "task, action, dueDate, dueTime and dueEndTime: whether a person asks the reader to do something, or confirms a date",
    'the reader is booked for. task is "appointment" when a person confirms a booked date still ahead that the reader',
    "attends: an exam, a meeting, a visit, with its date; null when that date has passed. task is \"request\"",
    "only when a person writing in the thread clearly asks the reader to do something concrete for them beyond",
    "answering: send, sign, fill in, review or approve a document, call someone, bring, pay back or book something, often",
    "by a date; and only when it is still to do after the newest message. task is null when a message only asks a",
    "question or for an answer, an opinion or availability, invites the reader, proposes a time, shares news or says",
    'thanks; when "you" asked it of someone else; and when a later message shows it done. When unsure, task is null.',
    "action: what the reader has to do, a short plain imperative in English whatever the mail's language, under about",
    `${TASK_ACTION_AIM} characters, starting with a verb, without a date, a relative word or the sender's name ("Send the`,
    'signed contract", "Review the draft", "Book the venue"); for an appointment, what it is, as a short noun phrase',
    '("Piano lesson", "Meeting with the architect"). dueDate: the date by which it must be done, or the day the',
    "appointment takes place, as YYYY-MM-DD when the mail states it or says it relative to the day its message was sent",
    '("by Friday", "tomorrow"), else null. dueTime and dueEndTime: as HH:MM in 24 hours when the mail gives a time for',
    "it, as written. All five null when task is null.",
  ].join(" ");
}
