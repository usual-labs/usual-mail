// The rules of the notification events' audit round (2026-11-19, 119 rows judged: 71 right, 29 vague, 19 misleading):
// a status that names what happens at its date and carries no relative word, deadlines and dates said "in 14 days" or
// written without a year, times marked UTC, and an `about` that keeps a place. (Mail joining's status and moment
// together: ai-event-groups.) Pure.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkEvent, YEARLESS_PAST_DAYS } from "../src/ai/event.ts";

const at = (iso: string) => Date.parse(iso);
const answer = (fields: Record<string, unknown>) => ({ summary: null, status: null, about: null, date: null, time: null, endTime: null, ...fields });
/** One message sent at `sent` (12:00 UTC on the 19th by default: the 19th in Berlin and in UTC). */
const check = (fields: Record<string, unknown>, text: string, options: { sent?: string; zone?: string; sender?: string | null } = {}) =>
  checkEvent(answer(fields), text, [{ text, at: at(options.sent ?? "2026-11-19T12:00:00Z") }], options.sender === undefined ? "Parcelway" : options.sender, options.zone ?? "UTC");

describe("a status names what happens at its date", () => {
  test("a dispatch with a date after the day its message was sent is Arriving; on that day, or with none, it stays", () => {
    const text = "Your parcel was dispatched and arrives on 21 November.";
    for (const status of ["Dispatched", "Shipped", "On its way", "In transit", "Order shipped", "dispatched."]) {
      const arriving = check({ status, date: "2026-11-21" }, text);
      assert.deepEqual([arriving.event.status, arriving.changes], ["Arriving", ["arriving"]], status);
    }
    assert.equal(check({ status: "Dispatched", date: "2026-11-19" }, "Dispatched today.").event.status, "Dispatched", "the day it was sent off");
    assert.equal(check({ status: "Dispatched" }, text).event.status, "Dispatched", "no date");
    assert.equal(check({ status: "Dispatched to the pickup point", date: "2026-11-21" }, text).event.status, "Dispatched to the pickup point", "only the dispatch words themselves");
  });

  test("a relative word is taken out of a status when a phrase is left, else the status is dropped", () => {
    const text = "Out for delivery today, arriving tomorrow, starts in 1 hour.";
    const cases: Array<[string, string | null]> = [
      ["Out for delivery today", "Out for delivery"],
      ["Arriving tomorrow", "Arriving"],
      ["Delivered on Monday", "Delivered"],
      ["Today: delivered", "Delivered"],
      ["Starts in 1 hour", "Starts"],
      ["Pick up by tomorrow", "Pick up by"],
      ["Arriving this evening", "Arriving"],
      ["Today", null],
      ["In 2 hours", null],
    ];
    for (const [status, kept] of cases) {
      const checked = check({ status }, text);
      assert.equal(checked.event.status, kept, status);
      if (kept === null) assert.deepEqual(checked.drops, [{ field: "status", reason: "relative_only" }], status);
      else assert.deepEqual(checked.changes, ["relative_word"], status);
    }
    assert.deepEqual(check({ status: "Out for delivery" }, text).changes, [], "nothing to take out");
  });
});

describe("a deadline's date", () => {
  test("said as in or within N days counts from the day its message was sent, in the matcher's languages", () => {
    // Sent 12:00 UTC on the 19th: its local day is the 19th or the 20th.
    const cases: Array<[string, string]> = [
      ["Please give your consent within 14 days.", "2026-12-03"],
      ["Your trial ends in 3 days.", "2026-11-22"],
      ["Bitte stimmen Sie innerhalb von 14 Tagen zu.", "2026-12-03"],
      ["Bitte binnen 7 Tagen abholen.", "2026-11-27"],
      ["À retirer sous 10 jours.", "2026-11-29"],
      ["Ritiro entro 5 giorni.", "2026-11-25"],
      ["Ophalen binnen 7 dagen.", "2026-11-26"],
      ["Recoger en 4 días.", "2026-11-23"],
      ["Levante em 2 dias.", "2026-11-21"],
    ];
    for (const [text, date] of cases) assert.equal(check({ status: "Action required", date }, text).event.when?.date, date, text);
    assert.equal(check({ date: "2026-12-04" }, "Please give your consent within 14 days.").event.when?.date, "2026-12-04", "the later of the two days");
    assert.deepEqual(check({ date: "2026-12-10" }, "Please give your consent within 14 days.").drops, [{ field: "date", reason: "not_in_text" }]);
    assert.deepEqual(check({ date: "2026-11-22" }, "We took 3 days to answer.").drops, [{ field: "date", reason: "not_in_text" }], "a number of days alone isn't a date");
  });

  test(`written as dd.mm. or dd/mm without a year: the message's year, or the next when that day lies more than ${YEARLESS_PAST_DAYS} days before it`, () => {
    assert.equal(check({ date: "2026-12-05" }, "Zustimmung bis 05.12. erforderlich.").event.when?.date, "2026-12-05");
    assert.equal(check({ date: "2026-12-05" }, "Reply by 05/12 please.").event.when?.date, "2026-12-05", "day first");
    assert.deepEqual(check({ date: "2026-05-12" }, "Reply by 05/12 please.").drops, [{ field: "date", reason: "not_in_text" }], "never month first");
    assert.equal(check({ date: "2027-01-15" }, "Abholung bis 15.01. möglich.").event.when?.date, "2027-01-15", "January from November: next year");
    assert.deepEqual(check({ date: "2026-01-15" }, "Abholung bis 15.01. möglich.").drops, [{ field: "date", reason: "not_in_text" }]);
    assert.equal(check({ date: "2026-09-20" }, "Zugestellt am 20.09.").event.when?.date, "2026-09-20", "two months back: this year");
    assert.equal(check({ date: "2027-08-10" }, "Termin am 10.08.").event.when?.date, "2027-08-10", "101 days back: next year");
    assert.deepEqual(check({ date: "2026-08-10" }, "Termin am 10.08.").drops, [{ field: "date", reason: "not_in_text" }]);
    assert.deepEqual(check({ date: "2026-12-05" }, "Version 05.12.3 released.").drops, [{ field: "date", reason: "not_in_text" }], "digits after it: no date");
  });
});

describe("a time marked UTC", () => {
  test("is converted to the server's time zone on its date, which may move the date", () => {
    const build = "Your build finished at 14:30 UTC on 19 November.";
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, build, { zone: "Europe/Berlin" }).event.when, { date: "2026-11-19", time: "15:30", endTime: null });
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, build, { zone: "UTC" }).event.when, { date: "2026-11-19", time: "14:30", endTime: null });
    const late = check({ date: "2026-11-19", time: "23:30" }, "Maintenance on 19 November at 23:30 GMT.", { zone: "Europe/Berlin" });
    assert.deepEqual([late.event.when, late.changes], [{ date: "2026-11-20", time: "00:30", endTime: null }, ["from_utc"]]);
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, "Started 2026-11-19T14:30:00Z.", { zone: "America/New_York" }).event.when, { date: "2026-11-19", time: "09:30", endTime: null });
    assert.deepEqual(check({ date: "2026-11-19", time: "14:00", endTime: "16:00" }, "Window on 19 November, 14:00–16:00 UTC.", { zone: "Europe/Berlin" }).event.when,
      { date: "2026-11-19", time: "15:00", endTime: "17:00" }, "a window's start takes its end's mark");
  });

  test("a time with a zone not read is dropped and the date kept; an end on another day after converting is dropped", () => {
    const unread = check({ date: "2026-11-19", time: "14:30" }, "Release on 19 November at 14:30 EST.", { zone: "Europe/Berlin" });
    assert.deepEqual([unread.event.when, unread.drops], [{ date: "2026-11-19", time: null, endTime: null }, [{ field: "time", reason: "utc_offset" }]]);
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, "Call on 19 November at 14:30 IST.", { zone: "Europe/Berlin" }).drops, [{ field: "time", reason: "utc_offset" }],
      "IST names more than one offset");
    assert.equal(check({ date: "2026-11-19", time: "14:30" }, "Um 14:30 ist alles fertig, am 19.11.2026.", { zone: "Europe/Berlin" }).event.when?.time, "14:30",
      "a German ist is no zone");
    const tokyo = check({ date: "2026-11-19", time: "14:00", endTime: "16:00" }, "Window on 19 November, 14:00–16:00 UTC.", { zone: "Asia/Tokyo" });
    assert.deepEqual([tokyo.event.when, tokyo.drops], [{ date: "2026-11-19", time: "23:00", endTime: null }, [{ field: "endTime", reason: "two_days" }]]);
    assert.deepEqual(check({ date: "2026-11-19", time: "15:30" }, "At 14:30 UTC (15:30 in Berlin) on 19 November.", { zone: "Europe/Berlin" }).event.when?.time, "15:30",
      "a time written without a mark stays as written");
  });
});

describe("a time marked with an offset or a zone that has one (the live run of 2026-12-05)", () => {
  test("is converted as a time marked UTC is: GMT+1, UTC+01:00, a bare +01:00, CET and CEST, MEZ and MESZ", () => {
    const meetup = "Winter meetup, Thursday 3 December 2026, 6:30 PM – 9:30 PM GMT+1, Kreuzberg.";
    const london = check({ date: "2026-12-03", time: "18:30", endTime: "21:30" }, meetup, { zone: "Europe/London" });
    assert.deepEqual([london.event.when, london.changes], [{ date: "2026-12-03", time: "17:30", endTime: "20:30" }, ["from_offset"]], "a window's start takes its end's mark");
    assert.deepEqual(check({ date: "2026-12-03", time: "18:30", endTime: "21:30" }, meetup, { zone: "Europe/Berlin" }).event.when, { date: "2026-12-03", time: "18:30", endTime: "21:30" });
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, "Release on 19 November at 14:30 UTC+01:00.", { zone: "UTC" }).event.when, { date: "2026-11-19", time: "13:30", endTime: null });
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, "Release on 19 November at 14:30 +01:00.", { zone: "UTC" }).event.when?.time, "13:30");
    assert.deepEqual(check({ date: "2026-11-19", time: "09:00" }, "Opens 19 November at 09:00 GMT-05:00.", { zone: "Europe/Berlin" }).event.when?.time, "15:00");
    assert.deepEqual(check({ date: "2026-07-19", time: "14:30" }, "Termin am 19.07.2026 um 14:30 Uhr MESZ.", { zone: "UTC" }).event.when?.time, "12:30");
    assert.deepEqual(check({ date: "2026-11-19", time: "14:30" }, "Webinar on 19 November at 14:30 CET.", { zone: "America/New_York" }).event.when?.time, "08:30");
    const late = check({ date: "2026-11-19", time: "23:30" }, "Live on 19 November at 23:30 GMT-1.", { zone: "Europe/Berlin" });
    assert.deepEqual(late.event.when, { date: "2026-11-20", time: "01:30", endTime: null }, "which may move the date");
  });

  test("Central European time only in its season: CET, MEZ and GMT+1 in winter, CEST and MESZ in summer; out of it the time goes", () => {
    const at = (text: string, date: string, time: string) => check({ date, time }, text, { zone: "Europe/Berlin" });
    // In season: converted, which in Berlin keeps the time.
    assert.deepEqual(at("Doors open at 18:00 CET on 10 December 2026.", "2026-12-10", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Beginn 18:00 Uhr MEZ am 10.12.2026.", "2026-12-10", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Starts 18:00 GMT+1 on 10 December 2026.", "2026-12-10", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Doors open at 18:00 CEST on 10 July 2026.", "2026-07-10", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Beginn 18:00 Uhr MESZ am 10.07.2026.", "2026-07-10", "18:00").event.when?.time, "18:00");
    assert.deepEqual(check({ date: "2026-07-10", time: "18:00" }, "Doors open at 18:00 CEST on 10 July 2026.", { zone: "UTC" }).event.when?.time, "16:00");
    // Out of season (the narrow review of 58da52d: "18:00 CET" in July read as 19:00): the time goes, the date stays.
    for (const [text, date] of [
      ["Doors open at 18:00 CET on 10 July 2026.", "2026-07-10"],
      ["Beginn 18:00 Uhr MEZ am 10.07.2026.", "2026-07-10"],
      ["Starts 18:00 GMT+1 on 10 July 2026.", "2026-07-10"],
      ["Starts 18:00 (UTC+01:00) on 10 July 2026.", "2026-07-10"],
      ["Maintenance at 18:00 CEST on 10 December 2026.", "2026-12-10"],
      ["Beginn 18:00 Uhr MESZ am 10.12.2026.", "2026-12-10"],
    ] as const) {
      const checked = at(text, date, "18:00");
      assert.deepEqual([checked.event.when, checked.drops], [{ date, time: null, endTime: null }, [{ field: "time", reason: "zone_season" }]], text);
    }
    // The days around the change: 29 March 2026 is summer time from 01:00 UTC; 25 October 2026 standard time again.
    assert.deepEqual(at("Starts 18:00 CEST on 29 March 2026.", "2026-03-29", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Starts 18:00 CET on 28 March 2026.", "2026-03-28", "18:00").event.when?.time, "18:00");
    assert.deepEqual(at("Starts 18:00 CET on 25 October 2026.", "2026-10-25", "18:00").event.when?.time, "18:00");
    // ... judged at the time written, not at noon (the narrow review of 7b8d1a6).
    assert.deepEqual(check({ date: "2026-03-29", time: "00:30" }, "Night train at 00:30 CET on 29 March 2026.", { zone: "UTC" }).event.when,
      { date: "2026-03-28", time: "23:30", endTime: null }, "before the change, 00:30 CET holds");
    const never = at("Night train at 01:30 CEST on 29 March 2026.", "2026-03-29", "01:30");
    assert.deepEqual([never.event.when, never.drops], [{ date: "2026-03-29", time: null, endTime: null }, [{ field: "time", reason: "zone_season" }]],
      "01:30 CEST never existed: Berlin's clocks went from 02:00 CET to 03:00 CEST");
    assert.deepEqual(check({ date: "2026-10-25", time: "02:30" }, "Maintenance at 02:30 CEST on 25 October 2026.", { zone: "UTC" }).event.when,
      { date: "2026-10-25", time: "00:30", endTime: null }, "before the change back, 02:30 CEST holds");
    // Other offsets are exact all year: an ISO +01:00 in July is an hour ahead of UTC.
    assert.deepEqual(check({ date: "2026-07-10", time: "09:30" }, "Start: 2026-07-10T09:30:00+01:00", { zone: "UTC" }).event.when?.time, "08:30");
  });

  test("a Windows zone label is dropped, as 0.2.0 dropped it: its offset is the zone's standard one all year (the narrow review of 7b8d1a6)", () => {
    const outlook = (text: string, date: string, time: string, endTime: string | null = null) => check({ date, time, endTime }, text, { zone: "Europe/Berlin" });
    for (const [text, date] of [
      ["When: Tuesday, 14 July 2026 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", "2026-07-14"],
      ["When: Tuesday, 12 January 2027 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", "2027-01-12"],
      ["When: Thursday, 9 July 2026 18:00-19:00 (UTC+02:00) Athens, Bucharest.", "2026-07-09"],
      ["When: Thursday, 10 December 2026 18:00-19:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", "2026-12-10"],
      ["When: Friday, 10 July 2026 10:00-11:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", "2026-07-10"],
      ["When: Friday, 10 July 2026 10:00-11:00 (GMT) Greenwich Mean Time : Dublin, Edinburgh, Lisbon, London.", "2026-07-10"],
    ] as const) {
      const start = /(\d{2}:\d{2})-(\d{2}:\d{2})/.exec(text)!;
      const checked = outlook(text, date, start[1]!, start[2]!);
      assert.deepEqual([checked.event.when, checked.drops], [{ date, time: null, endTime: null }, [{ field: "time", reason: "utc_offset" }, { field: "endTime", reason: "utc_offset" }]], text);
    }
    // Luma's bare offset, the one on that date, is converted; so are UTC itself and an ISO offset after the seconds.
    const luma = check({ date: "2026-12-03", time: "18:30", endTime: "21:30" }, "Thursday, December 3\n6:30 PM - 9:30 PM GMT+1\nKreuzberg", { zone: "UTC" });
    assert.deepEqual([luma.event.when, luma.changes], [{ date: "2026-12-03", time: "17:30", endTime: "20:30" }, ["from_offset"]]);
    assert.equal(check({ date: "2026-07-09", time: "18:00" }, "Doors 18:00 GMT+2, 9 July 2026.", { zone: "UTC" }).event.when?.time, "16:00");
    assert.equal(check({ date: "2026-07-10", time: "14:30" }, "Release 10 July 2026, 14:30 (UTC) Coordinated Universal Time.", { zone: "Europe/Berlin" }).event.when?.time, "16:30");
    assert.equal(check({ date: "2026-07-14", time: "10:00" }, "Start: 2026-07-14T10:00:00-05:00", { zone: "Europe/Berlin" }).event.when?.time, "17:00");
  });

  test("Outlook's English label in 12 hours is read whole and dropped (the final review of 86674a3: its end wasn't read, its start kept as local)", () => {
    for (const range of ["10:00 AM-11:00 AM", "10:00 AM - 11:00 AM", "10:00 AM -11:00 AM", "10:00 a.m.-11:00 a.m.", "10:00 a.m. - 11:00 a.m."]) {
      const text = `When: Tuesday, July 14, 2026 ${range} (UTC-05:00) Eastern Time (US & Canada).`;
      const checked = check({ date: "2026-07-14", time: "10:00", endTime: "11:00" }, text, { zone: "Europe/Berlin" });
      assert.deepEqual([checked.event.when, checked.drops], [{ date: "2026-07-14", time: null, endTime: null }, [{ field: "time", reason: "utc_offset" }, { field: "endTime", reason: "utc_offset" }]], range);
    }
    const plain = check({ date: "2026-07-14", time: "10:00", endTime: "11:00" }, "Tuesday, July 14, 2026 10:00 AM-11:00 AM at the office.", { zone: "Europe/Berlin" });
    assert.deepEqual([plain.event.when, plain.drops], [{ date: "2026-07-14", time: "10:00", endTime: "11:00" }, []], "with no zone, both kept as written");
    assert.equal(check({ date: "2026-07-14", time: "10:30" }, "Exam-10:30, 14 July 2026", { zone: "Europe/Berlin" }).drops[0]?.reason, "not_in_text",
      "a word ending in -am before a hyphen is still no meridiem");
  });

  test("only Windows' own label is one: a bare (UTC) or (GMT) is UTC, and an offset followed by other words converts (the final review of 86674a3)", () => {
    const berlin = (fields: Record<string, unknown>, text: string) => {
      const checked = check(fields, text, { zone: "Europe/Berlin" });
      return [checked.event.when, checked.drops, checked.changes];
    };
    const kept: Array<[string, Record<string, unknown>, { date: string; time: string; endTime: null }, string]> = [
      ["Scheduled maintenance: 02:00 (UTC) Saturday 12 December 2026.", { date: "2026-12-12", time: "02:00" }, { date: "2026-12-12", time: "03:00", endTime: null }, "from_utc"],
      ["Sale ends 10 December 2026, 23:59 (UTC) Don't miss it", { date: "2026-12-10", time: "23:59" }, { date: "2026-12-11", time: "00:59", endTime: null }, "from_utc"],
      ["Tour of the old town, 10 July 2026, 15:00 (GMT) London", { date: "2026-07-10", time: "15:00" }, { date: "2026-07-10", time: "17:00", endTime: null }, "from_utc"],
      ["Thursday, December 3\n6:30 PM GMT+1 Add to Calendar", { date: "2026-12-03", time: "18:30" }, { date: "2026-12-03", time: "18:30", endTime: null }, "from_offset"],
      ["Concert on 10 December 2026, doors 19:00 GMT+1 Bring your ticket", { date: "2026-12-10", time: "19:00" }, { date: "2026-12-10", time: "19:00", endTime: null }, "from_offset"],
      ["Doors 18:00 GMT+2 Tuesday 14 July 2026", { date: "2026-07-14", time: "18:00" }, { date: "2026-07-14", time: "18:00", endTime: null }, "from_offset"],
      // A bracketed offset with no place list after it: Luma's or a calendar's offset on that date, not Windows' label.
      ["Meetup 10 December 2026, 18:00 (GMT+01:00) Add to Calendar", { date: "2026-12-10", time: "18:00" }, { date: "2026-12-10", time: "18:00", endTime: null }, "from_offset"],
      ["Meetup 18:00 (GMT+02:00) Tuesday 14 July 2026", { date: "2026-07-14", time: "18:00" }, { date: "2026-07-14", time: "18:00", endTime: null }, "from_offset"],
    ];
    for (const [text, fields, when, change] of kept) assert.deepEqual(berlin(fields, text), [when, [], [change]], text);
    // Windows' London zone after a bare bracket, as older Windows wrote it, keeps British summer time: dropped.
    assert.deepEqual(berlin({ date: "2026-07-10", time: "10:00" }, "When: 10 July 2026 10:00 (UTC) Dublin, Edinburgh, Lisbon, London.")[1], [{ field: "time", reason: "utc_offset" }]);
    assert.deepEqual(berlin({ date: "2026-12-10", time: "18:00" }, "Meetup 10 December 2026, 18:00 (GMT+01:00) Berlin")[1], [{ field: "time", reason: "utc_offset" }],
      "a bracketed offset before a place's name is a label, whatever its season");
  });

  test("a numeric offset only before the end, punctuation, a bracket or a date; a zone name only from the list, before the same or a word for the moment", () => {
    const at = (text: string, time: string, zone = "Europe/Berlin") => check({ date: "2026-07-10", time }, text, { zone });
    assert.equal(at("Check in before 17:00 +1000 bonus points, 10 July 2026", "17:00").event.when?.time, "17:00", "points, not an offset");
    assert.equal(at("Open until 17:00 +44 20 7946 0000, 10 July 2026", "17:00").event.when?.time, "17:00", "a phone number");
    assert.equal(at("Starts 10 July 2026 at 09:30 +0100.", "09:30", "UTC").event.when?.time, "08:30", "before punctuation");
    assert.equal(at("Starts 09:30 +0100 (10 July 2026)", "09:30", "UTC").event.when?.time, "08:30", "before a bracket");
    assert.equal(at("Date: Fri, 10 Jul 2026 09:30:00 -0500", "09:30").event.when?.time, "16:30", "at the end of a date line");
    assert.deepEqual(at("Starts 09:30 +01:00 on 10 July 2026", "09:30").drops, [{ field: "time", reason: "utc_offset" }],
      "an offset by its shape before a word: not converted, and not kept as written either");
    assert.equal(at("Your appointment: 14:00 CT scan, 10 July 2026", "14:00").event.when?.time, "14:00", "a CT scan");
    assert.equal(at("BOARDING 10:35 WEST GATE, 10 JULY 2026", "10:35").event.when?.time, "10:35", "a gate");
    assert.equal(at("OUVERT DE 10:00 ET 14:00 LE 10 JUILLET 2026", "10:00").event.when?.time, "10:00", "French capitals");
    for (const text of ["Live at 8:00 PM ET on 10 July 2026", "Release on 10 July 2026 at 20:00 EST.", "Call at 20:00 (PT), 10 July 2026", "Interview 20:00 IST, 10 July 2026", "Appointment on 10 July 2026, 20:00 BST"]) {
      assert.deepEqual(at(text, "20:00").drops, [{ field: "time", reason: "utc_offset" }], text);
    }
  });
});

describe("about", () => {
  test("keeps the sender's name when taking it out would leave a single word or a place", () => {
    assert.equal(check({ about: "Parcelway: parcel from Fernhill Books" }, "x").event.about, "Parcel from Fernhill Books");
    assert.equal(check({ about: "Parcelway: Berlin" }, "x").event.about, "Parcelway: Berlin");
    assert.equal(check({ about: "Parcelway – Frankfurt am Main" }, "x").event.about, "Parcelway – Frankfurt am Main");
    assert.equal(check({ about: "Parcelway: parcel" }, "x").event.about, "Parcelway: parcel");
  });
});
