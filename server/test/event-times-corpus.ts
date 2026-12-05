// The times corpus (the final review of 86674a3, then the check of 3f7c04d, which added its 179 probes): lines
// notifications write, each with the wall times a model answers from it and the zone they are written in, checked on a
// server in Europe/Berlin by `event-times-corpus.test.ts`. Precision first: a time dropped is a safe miss, a wrong one
// isn't.
//
// One method counts every build (`verdictOf`): right when a time is shown and every time shown is the true moment in
// Berlin (a start shown with its end dropped is right); wrong when any time shown isn't, or a time is shown where none
// is right; dropped when no time is shown. `was` is 0.2.0's verdict (`1f49ee3`), found by running these rows against
// its `checkEvent`; a row wrong now must have been wrong then. Rows known wrong carry why, `known-issues.md` has them,
// and their number may only go down (`KNOWN_WRONG`).

/** What a build shows of a line. */
export type Verdict = "right" | "wrong" | "dropped";
/** What this build shows: the right moment, a drop with the time's reason, or a known wrong time and why. */
export type Outcome = "right" | { dropped: string } | { wrong: string };

/** One line and what it means. */
export interface CorpusRow {
  text: string;
  /** What a model answers from it: the date, start and end as written. */
  at: [date: string, time: string, end?: string];
  /** The zone the times are written in: a tz database name or a fixed "+hh:mm"; null when no time is right. */
  tz: string | null;
  expect: Outcome;
  /** 0.2.0's verdict. */
  was: Verdict;
}

/** When each line's message was sent: before every date here. */
export const CORPUS_SENT = "2026-01-05T12:00:00Z";
export const CORPUS_ZONE = "Europe/Berlin";
/** How many rows are known wrong (`expect: { wrong }`), all wrong on 0.2.0 too. Lower it as they are fixed; never raise it. */
export const KNOWN_WRONG = 3;

/** The minutes a zone is ahead of UTC at an instant. */
function offsetAt(zone: string, ms: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms));
  const part = (type: string) => Number(parts.find((each) => each.type === type)!.value);
  return (Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute")) - ms) / 60_000;
}

/** The instant a wall time in a zone (a tz database name or "+hh:mm") stands for. */
function instantOf(date: string, time: string, tz: string): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const fixed = /^([+-])(\d{2}):(\d{2})$/.exec(tz);
  if (fixed) return wall - (fixed[1] === "+" ? 1 : -1) * (Number(fixed[2]) * 60 + Number(fixed[3])) * 60_000;
  return wall - offsetAt(tz, wall - offsetAt(tz, wall) * 60_000) * 60_000;
}

/** An instant as a date and time in a zone. */
function wallIn(ms: number, zone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms));
  const part = (type: string) => parts.find((each) => each.type === type)!.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

/** A row's true moment in a zone: its date, start, and end when it falls on the start's day. Null when none is right. */
export function truthIn(row: CorpusRow, zone: string): { date: string; time: string; end: string | null } | null {
  if (row.tz === null) return null;
  const [date, time, end] = row.at;
  const start = wallIn(instantOf(date, time, row.tz), zone);
  const until = end === undefined ? null : wallIn(instantOf(date, end, row.tz), zone);
  return { ...start, end: until && until.date === start.date ? until.time : null };
}

/** A build's verdict on a row from the event it shows. */
export function verdictOf(row: CorpusRow, when: { date: string; time: string | null; endTime: string | null } | null, zone: string): Verdict {
  if (!when || (when.time === null && when.endTime === null)) return "dropped";
  const truth = truthIn(row, zone);
  if (!truth || when.date !== truth.date) return "wrong";
  if (when.time !== null && when.time !== truth.time) return "wrong";
  return when.endTime !== null && when.endTime !== truth.end ? "wrong" : "right";
}

const RIGHT: Outcome = "right";
const dropped = (reason: string): Outcome => ({ dropped: reason });
const OFFSET = dropped("utc_offset");
const SEASON = dropped("zone_season");
const UNREAD = dropped("not_in_text");
const NO_DATE = dropped("no_date");
const wrong = (why: string): Outcome => ({ wrong: why });
const r = (text: string, at: CorpusRow["at"], tz: string | null, expect: Outcome, was: Verdict): CorpusRow => ({ text, at, tz, expect, was });

export const CORPUS: CorpusRow[] = [
  // ---- The corpus of 3f7c04d (the final review of 86674a3).
  // Outlook in English, 24 hours (en-GB) and 12 hours (en-US), summer and winter: Windows' label, dropped.
  r("When: 14 July 2026 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("When: 13 January 2026 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", ["2026-01-13", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("When: Tuesday, January 13, 2026 10:00 AM-11:00 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-01-13", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("When: Tuesday, July 14, 2026 10:00 AM - 11:00 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("When: Tuesday, July 14, 2026 10:00 AM -11:00 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("When: Tuesday, July 14, 2026 10:00 a.m.-11:00 a.m. (UTC-05:00) Eastern Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-08:00) Pacific Time (US & Canada).", ["2026-07-14", "10:00", "11:00"], "America/Los_Angeles", OFFSET, "wrong"),
  r("When: 13 January 2026 10:00-11:00 (UTC-08:00) Pacific Time (US & Canada).", ["2026-01-13", "10:00", "11:00"], "America/Los_Angeles", OFFSET, "dropped"),
  r("When: Tuesday, January 13, 2026 10:00 AM-11:00 AM (UTC-08:00) Pacific Time (US & Canada).", ["2026-01-13", "10:00", "11:00"], "America/Los_Angeles", OFFSET, "wrong"),
  r("When: Tuesday, July 14, 2026 6:00 PM-7:00 PM (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", ["2026-07-14", "18:00", "19:00"], "Europe/Berlin", OFFSET, "right"),
  r("When: Thursday, July 9, 2026 6:00 PM-7:00 PM (UTC+02:00) Athens, Bucharest.", ["2026-07-09", "18:00", "19:00"], "Europe/Athens", OFFSET, "wrong"),
  r("When: Friday, July 10, 2026 10:00 AM-11:00 AM (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", ["2026-07-10", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("When: Friday, July 10, 2026 2:30 PM-3:30 PM (UTC) Coordinated Universal Time.", ["2026-07-10", "14:30", "15:30"], "UTC", RIGHT, "wrong"),
  r("When: 14 July 2026 18:00-19:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", ["2026-07-14", "18:00", "19:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("When: 10 December 2026 18:00-19:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", ["2026-12-10", "18:00", "19:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("When: Thursday, December 10, 2026 6:00 PM-7:00 PM (UTC +01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", ["2026-12-10", "18:00", "19:00"], "Europe/Berlin", OFFSET, "right"),
  r("When: 9 July 2026 18:00-19:00 (UTC+02:00) Athens, Bucharest.", ["2026-07-09", "18:00", "19:00"], "Europe/Athens", OFFSET, "dropped"),
  r("When: 10 December 2026 18:00-19:00 (UTC+02:00) Athens, Bucharest.", ["2026-12-10", "18:00", "19:00"], "Europe/Athens", OFFSET, "dropped"),
  r("When: 10 July 2026 10:00-11:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", ["2026-07-10", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("When: 10 December 2026 10:00-11:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", ["2026-12-10", "10:00", "11:00"], "Europe/London", OFFSET, "right"),
  r("When: 10 July 2026 10:00-11:00 (UTC) Dublin, Edinburgh, Lisbon, London.", ["2026-07-10", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("When: 10 July 2026 10:00-11:00 (GMT) Greenwich Mean Time : Dublin, Edinburgh, Lisbon, London.", ["2026-07-10", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("When: 10 July 2026 14:30-15:30 (UTC) Coordinated Universal Time.", ["2026-07-10", "14:30", "15:30"], "UTC", RIGHT, "right"),
  r("When: 10 December 2026 14:30-15:30 (UTC) Coordinated Universal Time.", ["2026-12-10", "14:30", "15:30"], "UTC", RIGHT, "right"),
  r("When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-05:00) Turks and Caicos.", ["2026-07-14", "10:00", "11:00"], "America/Grand_Turk", OFFSET, "wrong"),
  r("When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-03:00) Saint Pierre and Miquelon.", ["2026-07-14", "10:00", "11:00"], "America/Miquelon", OFFSET, "wrong"),
  // Outlook in other languages: Windows' label in any language or script, dropped.
  r("Quand : mardi 14 juillet 2026 10:00-11:00 (UTC-05:00) Est (États-Unis et Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Quand : mardi 14 juillet 2026 10:00-11:00 (UTC) Dublin, Édimbourg, Lisbonne, Londres.", ["2026-07-14", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Wann: Dienstag, 14. Juli 2026 10:00-11:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien.", ["2026-07-14", "10:00", "11:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Wann: Dienstag, 14. Juli 2026 10:00-11:00 (UTC-05:00) Ostküste (USA und Kanada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-05:00) Hora del este (EE.UU. y Canadá).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Cuándo: martes, 14 de julio de 2026 10:00 a. m.-11:00 a. m. (UTC-05:00) Hora del este (EE.UU. y Canadá).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-06:00) Hora central (EE.UU. y Canadá).", ["2026-07-14", "10:00", "11:00"], "America/Chicago", OFFSET, "dropped"),
  r("Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-08:00) Hora del Pacífico (EE.UU. y Canadá).", ["2026-07-14", "10:00", "11:00"], "America/Los_Angeles", OFFSET, "dropped"),
  r("Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC) Dublín, Edimburgo, Lisboa, Londres.", ["2026-07-14", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Quando: martedì 14 luglio 2026 10:00-11:00 (UTC-05:00) Ora orientale (Stati Uniti e Canada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Quando: terça-feira, 14 de julho de 2026 10:00-11:00 (UTC-05:00) Hora do Leste (EUA e Canadá).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Kdy: úterý 14.07.2026 10:00-11:00 (UTC-05:00) Východní časové pásmo (USA a Kanada).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("Когда: вторник, 14.07.2026 10:00-11:00 (UTC-05:00) Восточное время (США и Канада).", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("日時: 2026-07-14 10:00-11:00 (UTC-05:00) 東部標準時 (米国およびカナダ)", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  r("时间: 2026-07-14 18:00-19:00 (UTC+02:00) 雅典，布加勒斯特", ["2026-07-14", "18:00", "19:00"], "Europe/Athens", OFFSET, "dropped"),
  r("일시: 2026-07-14 10:00-11:00 (UTC+00:00) 더블린, 에든버러, 리스본, 런던", ["2026-07-14", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("When: 14 July 2026 10:00-11:00 (UTC-05:00)\nEastern Time (US & Canada)", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "dropped"),
  // Webex and Google Calendar.
  r("Tuesday, July 14, 2026\n10:00 AM | (UTC-05:00) Eastern Time (US & Canada) | 1 hr", ["2026-07-14", "10:00"], "America/New_York", OFFSET, "wrong"),
  r("Tuesday Jul 14, 2026 ⋅ 10am – 11am (Eastern Time - New York)", ["2026-07-14", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Tuesday Jul 14, 2026 ⋅ 2:30pm – 3:30pm (Coordinated Universal Time)", ["2026-07-14", "14:30", "15:30"], "UTC", RIGHT, "wrong"),
  // Luma and other bare or bracketed offsets of the day: converted, Central European time only in its season.
  r("Thursday, December 3, 2026\n6:30 PM - 9:30 PM GMT+1\nKreuzberg", ["2026-12-03", "18:30", "21:30"], "Europe/Berlin", RIGHT, "dropped"),
  r("Thursday, December 3, 2026\n6:30 PM GMT+1 Add to Calendar", ["2026-12-03", "18:30"], "Europe/Berlin", RIGHT, "dropped"),
  r("Concert on 10 December 2026, doors 19:00 GMT+1 Bring your ticket", ["2026-12-10", "19:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Meetup on 10 December 2026\n18:00 (GMT+01:00)\nKreuzberg", ["2026-12-10", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Meetup on 14 July 2026, 18:00 (GMT+02:00).", ["2026-07-14", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Meetup on 10 December 2026, 18:00 (GMT+01:00) Add to Calendar", ["2026-12-10", "18:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Meetup 18:00 (GMT+02:00) Tuesday 14 July 2026", ["2026-07-14", "18:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Meetup on 10 December 2026, 18:00 (GMT+01:00) Berlin", ["2026-12-10", "18:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Doors 18:00 GMT+2 Tuesday 14 July 2026", ["2026-07-14", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Doors 15:00 GMT +2, 14 July 2026", ["2026-07-14", "15:00"], "+02:00", RIGHT, "wrong"),
  r("Doors 18:00 GMT+2, 9 July 2026.", ["2026-07-09", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Live on 14 July 2026, 18:30 UTC+01:00 on our channel", ["2026-07-14", "18:30"], null, SEASON, "dropped"),
  r("Meetup on 14 July 2026, 18:00 GMT+1.", ["2026-07-14", "18:00"], null, SEASON, "dropped"),
  r("Start: 2026-07-14T10:00:00-05:00", ["2026-07-14", "10:00"], "-05:00", RIGHT, "dropped"),
  r("Start: 2026-07-10T09:30:00+01:00", ["2026-07-10", "09:30"], "+01:00", RIGHT, "dropped"),
  r("Starts 09:30 +01:00 on 10 July 2026", ["2026-07-10", "09:30"], "+01:00", OFFSET, "wrong"),
  // UTC and GMT on their own.
  r("Scheduled maintenance: 02:00 (UTC) Saturday 12 December 2026.", ["2026-12-12", "02:00"], "UTC", RIGHT, "right"),
  r("Sale ends 10 December 2026, 23:59 (UTC) Don't miss it", ["2026-12-10", "23:59"], "UTC", RIGHT, "right"),
  r("Tour of the old town, 10 July 2026, 15:00 (GMT) London", ["2026-07-10", "15:00"], "UTC", RIGHT, "right"),
  r("Release 10 July 2026, 14:30 (UTC) Coordinated Universal Time.", ["2026-07-10", "14:30"], "UTC", RIGHT, "right"),
  r("Webinar 14 July 2026, 2pm-3pm UTC", ["2026-07-14", "14:00", "15:00"], "UTC", RIGHT, "wrong"),
  r("Deploy window 14 July 2026, 14:00Z", ["2026-07-14", "14:00"], "UTC", RIGHT, "right"),
  // Central European time by name, on the days the clocks change and out of season.
  r("Night train at 00:30 CET on 29 March 2026.", ["2026-03-29", "00:30"], "Europe/Berlin", RIGHT, "right"),
  r("Night train at 01:30 CEST on 29 March 2026.", ["2026-03-29", "01:30"], null, SEASON, "wrong"),
  r("Train at 03:30 CEST on 29 March 2026.", ["2026-03-29", "03:30"], "Europe/Berlin", RIGHT, "right"),
  r("Night train at 00:30 MEZ am 29. März 2026.", ["2026-03-29", "00:30"], "Europe/Berlin", RIGHT, "right"),
  r("Maintenance at 02:30 CEST on 25 October 2026.", ["2026-10-25", "02:30"], "Europe/Berlin", RIGHT, "right"),
  r("Maintenance at 02:30 CET on 25 October 2026.", ["2026-10-25", "02:30"], "Europe/Berlin", RIGHT, "right"),
  r("Wartung am 25. Oktober 2026 um 02:30 MESZ.", ["2026-10-25", "02:30"], "Europe/Berlin", RIGHT, "right"),
  r("Sprechstunde am 10. Dezember 2026, 10:00–11:00 Uhr (MEZ).", ["2026-12-10", "10:00", "11:00"], "Europe/Berlin", RIGHT, "right"),
  r("Termin am 14. Juli 2026 um 14:30 Uhr MESZ.", ["2026-07-14", "14:30"], "Europe/Berlin", RIGHT, "right"),
  r("Termin am 10. Dezember 2026 um 14:30 Uhr MESZ.", ["2026-12-10", "14:30"], null, SEASON, "wrong"),
  r("Webinar on 14 July 2026 at 18:00 CET.", ["2026-07-14", "18:00"], null, SEASON, "wrong"),
  // Zone names this reader doesn't read, and words that only look like one.
  r("Release on 10 July 2026 at 20:00 EST.", ["2026-07-10", "20:00"], "-05:00", OFFSET, "wrong"),
  r("Live at 8:00 PM ET on 10 July 2026", ["2026-07-10", "20:00"], "America/New_York", OFFSET, "wrong"),
  r("Your appointment: 14:00 CT scan, 10 July 2026", ["2026-07-10", "14:00"], "Europe/Berlin", RIGHT, "right"),
  r("Check in before 17:00 +1000 bonus points, 10 July 2026", ["2026-07-10", "17:00"], "Europe/Berlin", RIGHT, "right"),
  // Plain times, kept as written; a time is read after a meridiem's hyphen, never after a word's.
  r("Team call on 14 July 2026, 11:30 AM-12:30 PM", ["2026-07-14", "11:30", "12:30"], "Europe/Berlin", RIGHT, "right"),
  r("Open day on 14 July 2026, 9AM-5PM", ["2026-07-14", "09:00", "17:00"], "Europe/Berlin", RIGHT, "right"),
  r("Visita el 14 de julio de 2026, 10:00 a. m.-11:00 a. m.", ["2026-07-14", "10:00", "11:00"], "Europe/Berlin", RIGHT, "right"),
  r("Exam-10:30, 14 July 2026", ["2026-07-14", "10:30"], "Europe/Berlin", UNREAD, "dropped"),
  r("Team-11:00, 14 July 2026", ["2026-07-14", "11:00"], "Europe/Berlin", UNREAD, "dropped"),
  r("Your check-up on 10 December 2026 at 09:40.", ["2026-12-10", "09:40"], "Europe/Berlin", RIGHT, "right"),
  r("Abholung am 10.12.2026 von 14.30 bis 18 Uhr.", ["2026-12-10", "14:30", "18:00"], "Europe/Berlin", RIGHT, "right"),
  // ---- The probes of the check of 3f7c04d, with the reviewer's answers.
  // A. Windows/Outlook "(UTC±hh:mm)" labels, many languages, summer and winter
  r("When: Wednesday, August 19, 2026 9:30 AM-10:30 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-08-19", "09:30", "10:30"], "America/New_York", OFFSET, "wrong"),
  r("When: Wednesday, February 18, 2026 9:30 AM-10:30 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-02-18", "09:30", "10:30"], "America/New_York", OFFSET, "wrong"),
  r("When: Monday, June 8, 2026 1:00 PM-2:00 PM (UTC-06:00) Central Time (US & Canada).", ["2026-06-08", "13:00", "14:00"], "America/Chicago", OFFSET, "wrong"),
  r("When: Monday, June 8, 2026 8:00 AM-8:45 AM (UTC-07:00) Mountain Time (US & Canada).", ["2026-06-08", "08:00", "08:45"], "America/Denver", OFFSET, "wrong"),
  r("When: Monday, June 8, 2026 8:00 AM-8:45 AM (UTC-07:00) Arizona.", ["2026-06-08", "08:00", "08:45"], "America/Phoenix", OFFSET, "wrong"),
  r("When: 16 September 2026 14:00-15:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", ["2026-09-16", "14:00", "15:00"], "Europe/London", OFFSET, "wrong"),
  r("When: 16 July 2026 10:00-11:00 (UTC+10:00) Canberra, Melbourne, Sydney.", ["2026-07-16", "10:00", "11:00"], "Australia/Sydney", OFFSET, "dropped"),
  r("When: 16 September 2026 15:00-16:00 (UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi.", ["2026-09-16", "15:00", "16:00"], "Asia/Kolkata", OFFSET, "dropped"),
  r("Wann: Mittwoch, 19. August 2026 15:00-16:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien.", ["2026-08-19", "15:00", "16:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Wann: Mittwoch, 18. Februar 2026 15:00-16:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien.", ["2026-02-18", "15:00", "16:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Wann: Montag, 3. August 2026 09:00-09:30 (UTC-08:00) Pazifikzeit (USA und Kanada).", ["2026-08-03", "09:00", "09:30"], "America/Los_Angeles", OFFSET, "dropped"),
  r("Quand : jeudi 20 août 2026 14:00-15:00 (UTC+01:00) Bruxelles, Copenhague, Madrid, Paris.", ["2026-08-20", "14:00", "15:00"], "Europe/Paris", OFFSET, "dropped"),
  r("Quand : jeudi 19 février 2026 14:00-15:00 (UTC-05:00) Est (États-Unis et Canada).", ["2026-02-19", "14:00", "15:00"], "America/New_York", OFFSET, "dropped"),
  r("Cuándo: miércoles, 19 de agosto de 2026 9:00-10:00 (UTC-06:00) Guadalajara, Ciudad de México, Monterrey.", ["2026-08-19", "09:00", "10:00"], "America/Mexico_City", OFFSET, "dropped"),
  r("Cuándo: miércoles, 19 de agosto de 2026 17:00-18:00 (UTC+01:00) Bruselas, Copenhague, Madrid, París.", ["2026-08-19", "17:00", "18:00"], "Europe/Madrid", OFFSET, "dropped"),
  r("Cuándo: lunes, 7 de septiembre de 2026 9:00 a. m.-9:30 a. m. (UTC-05:00) Bogotá, Lima, Quito, Río Branco.", ["2026-09-07", "09:00", "09:30"], "America/Bogota", OFFSET, "wrong"),
  r("Cuándo: lunes, 7 de septiembre de 2026 3:00 p. m.-4:00 p. m. (UTC-06:00) Hora central (EE. UU. y Canadá).", ["2026-09-07", "15:00", "16:00"], "America/Chicago", OFFSET, "wrong"),
  r("Quando: mercoledì 19 agosto 2026 10:00-11:00 (UTC+01:00) Amsterdam, Berlino, Berna, Roma, Stoccolma, Vienna.", ["2026-08-19", "10:00", "11:00"], "Europe/Rome", OFFSET, "dropped"),
  r("Quando: quarta-feira, 19 de agosto de 2026 10:00-11:00 (UTC-03:00) Brasília.", ["2026-08-19", "10:00", "11:00"], "America/Sao_Paulo", OFFSET, "dropped"),
  r("Quando: quarta-feira, 19 de agosto de 2026 10:00-11:00 (UTC+00:00) Dublin, Edimburgo, Lisboa, Londres.", ["2026-08-19", "10:00", "11:00"], "Europe/Lisbon", OFFSET, "wrong"),
  r("Wanneer: woensdag 19 augustus 2026 10:00-11:00 (UTC+01:00) Amsterdam, Berlijn, Bern, Rome, Stockholm, Wenen.", ["2026-08-19", "10:00", "11:00"], "Europe/Amsterdam", OFFSET, "dropped"),
  r("Kiedy: środa, 19 sierpnia 2026 10:00-11:00 (UTC+01:00) Sarajewo, Skopie, Warszawa, Zagrzeb", ["2026-08-19", "10:00", "11:00"], "Europe/Warsaw", NO_DATE, "dropped"),
  r("Kdy: středa 19. srpna 2026 10:00-11:00 (UTC+01:00) Bělehrad, Bratislava, Budapešť, Lublaň, Praha", ["2026-08-19", "10:00", "11:00"], "Europe/Prague", NO_DATE, "dropped"),
  r("Когда: среда, 19 августа 2026 г. 10:00-11:00 (UTC+03:00) Москва, Санкт-Петербург", ["2026-08-19", "10:00", "11:00"], "Europe/Moscow", NO_DATE, "dropped"),
  r("Когда: среда, 18 февраля 2026 г. 10:00-11:00 (UTC+01:00) Амстердам, Берлин, Берн, Вена, Рим, Стокгольм", ["2026-02-18", "10:00", "11:00"], "Europe/Berlin", NO_DATE, "dropped"),
  r("Ne zaman: 19 Ağustos 2026 Çarşamba 10:00-11:00 (UTC+03:00) İstanbul", ["2026-08-19", "10:00", "11:00"], "Europe/Istanbul", NO_DATE, "dropped"),
  r("日時: 2026年8月19日水曜日 10:00-11:00 (UTC+09:00) 大阪、札幌、東京", ["2026-08-19", "10:00", "11:00"], "Asia/Tokyo", NO_DATE, "dropped"),
  r("日時: 2026年8月19日水曜日 10:00-11:00 (UTC+01:00) アムステルダム、ベルリン、ベルン、ローマ、ストックホルム、ウィーン", ["2026-08-19", "10:00", "11:00"], "Europe/Berlin", NO_DATE, "dropped"),
  r("时间: 2026年8月19日星期三 10:00-11:00 (UTC+08:00) 北京，重庆，香港特别行政区，乌鲁木齐", ["2026-08-19", "10:00", "11:00"], "Asia/Shanghai", NO_DATE, "dropped"),
  r("時間: 2026年8月19日 星期三 上午 10:00-上午 11:00 (UTC+08:00) 台北", ["2026-08-19", "10:00", "11:00"], "Asia/Taipei", NO_DATE, "dropped"),
  r("일시: 2026년 8월 19일 수요일 오전 10:00-오전 11:00 (UTC+09:00) 서울", ["2026-08-19", "10:00", "11:00"], "Asia/Seoul", NO_DATE, "dropped"),
  r("일시: 2026년 2월 18일 수요일 10:00-11:00 (UTC+09:00) 서울", ["2026-02-18", "10:00", "11:00"], "Asia/Seoul", NO_DATE, "dropped"),
  r("متى: الأربعاء، 19 أغسطس، 2026 10:00-11:00 (UTC+03:00) الكويت، الرياض", ["2026-08-19", "10:00", "11:00"], "Asia/Riyadh", NO_DATE, "dropped"),
  r("متى: الأربعاء، 19 أغسطس، 2026 10:00 ص-11:00 ص (UTC+02:00) القاهرة", ["2026-08-19", "10:00", "11:00"], "Africa/Cairo", NO_DATE, "dropped"),
  r("מתי: יום רביעי 19 אוגוסט 2026 10:00-11:00 (UTC+02:00) ירושלים", ["2026-08-19", "10:00", "11:00"], "Asia/Jerusalem", NO_DATE, "dropped"),
  r("Πότε: Τετάρτη, 19 Αυγούστου 2026 10:00 πμ-11:00 πμ (UTC+02:00) Αθήνα, Βουκουρέστι", ["2026-08-19", "10:00", "11:00"], "Europe/Athens", NO_DATE, "dropped"),
  r("Wann: Mittwoch, 19. August 2026 15:00-16:00\n(UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien", ["2026-08-19", "15:00", "16:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("When: Thursday, September 10, 2026 9:00 AM-10:00 AM (UTC-08:00)\nPacific Time (US & Canada).", ["2026-09-10", "09:00", "10:00"], "America/Los_Angeles", OFFSET, "wrong"),
  r("Microsoft Teams meeting\nWhen: Thursday, September 10, 2026 4:00 PM-5:00 PM (UTC+01:00) Brussels, Copenhagen, Madrid, Paris.\nJoin on your computer", ["2026-09-10", "16:00", "17:00"], "Europe/Paris", OFFSET, "right"),
  r("Your booking: Wednesday, August 19, 2026 10:00 AM (UTC-05:00) Eastern Time (US & Canada)", ["2026-08-19", "10:00"], "America/New_York", OFFSET, "dropped"),
  r("When: Thursday, December 10, 2026 9:00 AM-10:00 AM (UTC -05:00) Eastern Time (US & Canada).", ["2026-12-10", "09:00", "10:00"], "America/New_York", OFFSET, "wrong"),
  // London's "(UTC)" label, scripts the Dublin list covers and doesn't
  r("Когда: среда, 19 августа 2026 г. 10:00-11:00 (UTC) Дублин, Эдинбург, Лиссабон, Лондон", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("日時: 2026年8月19日 10:00-11:00 (UTC) ダブリン、エジンバラ、リスボン、ロンドン", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("Kiedy: środa, 19 sierpnia 2026 10:00-11:00 (UTC) Dublin, Edynburg, Lizbona, Londyn", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("Ne zaman: 19 Ağustos 2026 10:00-11:00 (UTC) Dublin, Edinburgh, Lizbon, Londra", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("Коли: середа, 19 серпня 2026 р. 10:00-11:00 (UTC) Дублін, Единбург, Лісабон, Лондон", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("Πότε: Τετάρτη, 19 Αυγούστου 2026 10:00-11:00 (UTC) Δουβλίνο, Εδιμβούργο, Λισαβόνα, Λονδίνο", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("متى: الأربعاء، 19 أغسطس، 2026 10:00-11:00 (UTC) دبلن، إدنبرة، لشبونة، لندن", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("מתי: יום רביעי 19 אוגוסט 2026 10:00-11:00 (UTC) דבלין, אדינבורו, ליסבון, לונדון", ["2026-08-19", "10:00", "11:00"], "Europe/London", NO_DATE, "dropped"),
  r("When: 10 December 2026 10:00-11:00 (UTC) Dublin, Edinburgh, Lisbon, London.", ["2026-12-10", "10:00", "11:00"], "Europe/London", OFFSET, "right"),
  r("When: 19 August 2026 10:00-11:00 (UTC) Monrovia, Reykjavik.", ["2026-08-19", "10:00", "11:00"], "UTC", RIGHT, "right"),
  r("When: 18 February 2026 10:00-11:00 (UTC) Coordinated Universal Time.", ["2026-02-18", "10:00", "11:00"], "UTC", RIGHT, "right"),
  // Old "(GMT±hh:mm) Place" form
  r("When: Wednesday, August 19, 2026 9:00 AM-10:00 AM (GMT-05:00) Eastern Time (US & Canada).", ["2026-08-19", "09:00", "10:00"], "America/New_York", OFFSET, "wrong"),
  r("When: Wednesday, February 18, 2026 9:00 AM-10:00 AM (GMT-05:00) Eastern Time (US & Canada).", ["2026-02-18", "09:00", "10:00"], "America/New_York", OFFSET, "wrong"),
  r("Wann: Mittwoch, 19. August 2026 15:00-16:00 (GMT+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien", ["2026-08-19", "15:00", "16:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Quand : mercredi 19 août 2026 15:00-16:00 (GMT+02:00) Athènes, Bucarest, Istanbul", ["2026-08-19", "15:00", "16:00"], "Europe/Athens", OFFSET, "dropped"),
  r("When: Wednesday, August 19, 2026 9:00 AM-10:00 AM (GMT) Greenwich Mean Time : Dublin, Edinburgh, Lisbon, London", ["2026-08-19", "09:00", "10:00"], "Europe/London", OFFSET, "wrong"),
  r("When: Wednesday, September 16, 2026 9:00 AM-10:00 AM (GMT-05:00)\nEastern Time (US & Canada).", ["2026-09-16", "09:00", "10:00"], "America/New_York", wrong("a wrapped old label: \"(GMT±hh:mm)\" ends its line, so it reads as Luma's offset of the day, an hour off in summer"), "wrong"),
  r("> When: Wednesday, September 16, 2026 3:00 PM-4:00 PM (GMT+02:00)\n> Athens, Beirut, Istanbul, Minsk", ["2026-09-16", "15:00", "16:00"], "Europe/Athens", wrong("a wrapped old label: \"(GMT±hh:mm)\" ends its line, so it reads as Luma's offset of the day, an hour off in summer"), "wrong"),
  r("When: Wednesday, September 16, 2026 9:00 AM-10:00 AM (GMT)\nGreenwich Mean Time : Dublin, Edinburgh, Lisbon, London", ["2026-09-16", "09:00", "10:00"], "Europe/London", OFFSET, "wrong"),
  // Webex, Zoom, GoTo, Doodle, Calendly decorations
  r("Thursday, September 10, 2026 11:00 AM | 1 hour | (UTC-04:00) Eastern Time (US & Canada)", ["2026-09-10", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Donnerstag, 10. September 2026 17:00 | 1 Stunde | (UTC+02:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien", ["2026-09-10", "17:00"], "Europe/Berlin", OFFSET, "right"),
  r("Thursday, December 10, 2026\n11:00 AM | (UTC-05:00) Eastern Time (US & Canada) | 45 min", ["2026-12-10", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Date and time: Thursday, September 10, 2026 11:00 am, Eastern Daylight Time (New York, GMT-04:00)", ["2026-09-10", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Time: Sep 10, 2026 10:00 AM Eastern Time (US and Canada)", ["2026-09-10", "10:00"], "America/New_York", OFFSET, "wrong"),
  r("Time: Sep 10, 2026 04:00 PM Amsterdam, Berlin, Rome, Stockholm, Vienna", ["2026-09-10", "16:00"], "Europe/Berlin", RIGHT, "right"),
  r("Thu, Sep 10, 2026 10:00 AM - 11:00 AM (EDT)", ["2026-09-10", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Thu 10 Sep 2026, 10:00 – 11:00 (Europe/Berlin)", ["2026-09-10", "10:00", "11:00"], "Europe/Berlin", OFFSET, "right"),
  r("Thu 10 Sep 2026, 10:00 – 11:00 (America/New_York)", ["2026-09-10", "10:00", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("Event Date/Time: 10:00am - 10:30am, Wednesday, August 19, 2026 (Central European Time)", ["2026-08-19", "10:00", "10:30"], "Europe/Berlin", RIGHT, "right"),
  r("Event Date/Time: 10:00am - 10:30am, Wednesday, August 19, 2026 (Eastern Time - US & Canada)", ["2026-08-19", "10:00", "10:30"], "America/New_York", OFFSET, "wrong"),
  // B. Luma, Eventbrite, Meetup, Google, Apple
  r("Wednesday, August 19\n7:00 PM - 10:00 PM GMT+2\nFactory Görlitzer Park", ["2026-08-19", "19:00", "22:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Thursday, February 12\n6:30 PM - 8:30 PM GMT+1\nMitte, Berlin", ["2026-02-12", "18:30", "20:30"], "Europe/Berlin", RIGHT, "dropped"),
  r("Wednesday, August 19\n6:00 PM - 9:00 PM GMT+1\nShoreditch, London", ["2026-08-19", "18:00", "21:00"], "Europe/London", SEASON, "dropped"),
  r("Wednesday, August 19\n6:00 PM - 9:00 PM EDT\nBrooklyn", ["2026-08-19", "18:00", "21:00"], "America/New_York", OFFSET, "wrong"),
  r("Wednesday, August 19\n6:00 PM - 9:00 PM GMT-4\nBrooklyn", ["2026-08-19", "18:00", "21:00"], "America/New_York", RIGHT, "dropped"),
  r("Wednesday, August 19\n10:00 AM - 11:00 AM GMT-7\nSan Francisco", ["2026-08-19", "10:00", "11:00"], "America/Los_Angeles", RIGHT, "dropped"),
  r("Wednesday, August 19\n7:00 PM - 9:00 PM GMT+9\nShibuya", ["2026-08-19", "19:00", "21:00"], "Asia/Tokyo", RIGHT, "dropped"),
  r("Wednesday, August 19\n6:00 PM - 8:00 PM GMT+5:30\nBengaluru", ["2026-08-19", "18:00", "20:00"], "Asia/Kolkata", RIGHT, "dropped"),
  r("Wed, Aug 19, 2026, 7:00 PM (GMT+02:00)", ["2026-08-19", "19:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Wed, Aug 19, 2026 7:00 PM - 10:00 PM CEST", ["2026-08-19", "19:00", "22:00"], "Europe/Berlin", RIGHT, "right"),
  r("Thu, Feb 12, 2026 7:00 PM - 10:00 PM CET", ["2026-02-12", "19:00", "22:00"], "Europe/Berlin", RIGHT, "right"),
  r("Wed, Aug 19, 2026 7:00 PM - 10:00 PM BST", ["2026-08-19", "19:00", "22:00"], "Europe/London", OFFSET, "wrong"),
  r("Thursday, February 12 · 6:00 PM GMT - 9:00 PM GMT, 2026", ["2026-02-12", "18:00", "21:00"], "Europe/London", RIGHT, "right"),
  r("Wednesday, August 19, 2026 at 7:00 PM to 9:00 PM CEST", ["2026-08-19", "19:00", "21:00"], "Europe/Berlin", RIGHT, "right"),
  r("Wed, Aug 19, 2026 · 7:00 PM CEST", ["2026-08-19", "19:00"], "Europe/Berlin", RIGHT, "right"),
  r("Wednesday, August 19, 2026 at 6:30 PM to 8:30 PM EDT", ["2026-08-19", "18:30", "20:30"], "America/New_York", OFFSET, "wrong"),
  r("Wednesday Aug 19, 2026 ⋅ 7pm – 8pm (Central European Time - Berlin)", ["2026-08-19", "19:00", "20:00"], "Europe/Berlin", OFFSET, "right"),
  r("Monday Sep 7, 2026 ⋅ 9:30am – 10:15am (Eastern Time - New York)", ["2026-09-07", "09:30", "10:15"], "America/New_York", OFFSET, "wrong"),
  r("Monday Sep 7, 2026 ⋅ 13:00 – 14:00 (Coordinated Universal Time)", ["2026-09-07", "13:00", "14:00"], "UTC", RIGHT, "wrong"),
  r("Mittwoch, 19. Aug. 2026 ⋅ 19:00 – 20:00 (Mitteleuropäische Zeit - Berlin)", ["2026-08-19", "19:00", "20:00"], "Europe/Berlin", OFFSET, "right"),
  r("Montag, 7. Sept. 2026 ⋅ 09:30 – 10:15 (Nordamerikanische Ostküstenzeit - New York)", ["2026-09-07", "09:30", "10:15"], "America/New_York", OFFSET, "wrong"),
  r("lundi 7 sept. 2026 ⋅ 09:30 – 10:15 (heure de l’Est nord-américain - New York)", ["2026-09-07", "09:30", "10:15"], "America/New_York", OFFSET, "wrong"),
  r("Wednesday 19 August 2026 19:00 – 20:00 (CEST)", ["2026-08-19", "19:00", "20:00"], "Europe/Berlin", RIGHT, "right"),
  r("Monday, September 7, 2026 9:30 AM – 10:15 AM (EDT)", ["2026-09-07", "09:30", "10:15"], "America/New_York", OFFSET, "wrong"),
  r("Wednesday 19 August 2026 19:00–20:00 GMT+2", ["2026-08-19", "19:00", "20:00"], "Europe/Berlin", RIGHT, "dropped"),
  // C. Bookings, airlines, trains, status pages
  r("Abfahrt: 19.08.2026 07:12 Uhr Berlin Hbf – Ankunft 11:20 Uhr München Hbf", ["2026-08-19", "07:12", "11:20"], "Europe/Berlin", RIGHT, "right"),
  r("Your flight LH 1234 departs Frankfurt (FRA) on 19 Aug 2026 at 06:45 local time.", ["2026-08-19", "06:45"], "Europe/Berlin", RIGHT, "right"),
  r("Flight EW 7012 departs 07:15 CET on 19 August 2026.", ["2026-08-19", "07:15"], null, SEASON, "wrong"),
  r("Boarding 06:40 MEZ, 12.02.2026, Gate B14", ["2026-02-12", "06:40"], "Europe/Berlin", RIGHT, "right"),
  r("Departure 19 Aug 2026 18:25 (UTC+2) from Berlin BER", ["2026-08-19", "18:25"], "+02:00", OFFSET, "dropped"),
  r("Departure 19 Aug 2026 18:25 UTC+2 from Berlin BER", ["2026-08-19", "18:25"], "+02:00", RIGHT, "dropped"),
  r("Arrival 19 Aug 2026 21:05 GMT+3 Istanbul (IST)", ["2026-08-19", "21:05"], "+03:00", RIGHT, "dropped"),
  r("ICE 597 dep. 14:28 CEST, 19.08.2026, platform 7", ["2026-08-19", "14:28"], "Europe/Berlin", RIGHT, "right"),
  r("Check-in: 19.08.2026 ab 15:00 Uhr", ["2026-08-19", "15:00"], "Europe/Berlin", RIGHT, "right"),
  r("Ihr Termin: Mittwoch, 19.08.2026 um 9.30 Uhr", ["2026-08-19", "09:30"], "Europe/Berlin", RIGHT, "right"),
  r("Scheduled maintenance: Wednesday, August 19, 2026 09:00 UTC - 11:00 UTC", ["2026-08-19", "09:00", "11:00"], "UTC", RIGHT, "right"),
  r("Webinar: August 19, 3 PM UTC - 4 PM UTC", ["2026-08-19", "15:00", "16:00"], "UTC", RIGHT, "right"),
  r("Downtime 19 Aug 2026 22:00 GMT - 02:00 GMT", ["2026-08-19", "22:00"], "UTC", RIGHT, "right"),
  r("Maintenance window 19.08.2026 08:00 UTC - 12:00 UTC", ["2026-08-19", "08:00", "12:00"], "UTC", RIGHT, "right"),
  r("Daily standup 19 Aug 2026 08:30 UTC - 08:45 UTC", ["2026-08-19", "08:30", "08:45"], "UTC", RIGHT, "right"),
  r("Maintenance 19 Aug 2026 14:00 UTC - 15:00 UTC", ["2026-08-19", "14:00", "15:00"], "UTC", RIGHT, "right"),
  r("Release: 2026-08-19 17:00 UTC - 2026-08-19 18:00 UTC", ["2026-08-19", "17:00", "18:00"], "UTC", RIGHT, "right"),
  r("Maintenance 19 Aug 2026 09:00 UTC – 11:00 UTC", ["2026-08-19", "09:00", "11:00"], "UTC", RIGHT, "right"),
  r("Maintenance 19 Aug 2026 09:00 UTC to 11:00 UTC", ["2026-08-19", "09:00", "11:00"], "UTC", RIGHT, "right"),
  r("Maintenance 19 Aug 2026 09:00-11:00 UTC", ["2026-08-19", "09:00", "11:00"], "UTC", RIGHT, "right"),
  r("The call starts 19 Aug 2026 at 09:00 UTC - please join early", ["2026-08-19", "09:00"], "UTC", RIGHT, "right"),
  r("Maintenance 19 Aug 2026 09:00 GMT - 10:00 GMT (all regions)", ["2026-08-19", "09:00", "10:00"], "UTC", RIGHT, "right"),
  r("Maintenance 10 Dec 2026 09:00 UTC - 11:00 UTC", ["2026-12-10", "09:00", "11:00"], "UTC", RIGHT, "right"),
  r("Event 19 Aug 2026, 15:00 GMT +2 (Berlin)", ["2026-08-19", "15:00"], "+02:00", RIGHT, "wrong"),
  r("Call 19 Aug 2026, 10:00 UTC -4", ["2026-08-19", "10:00"], "-04:00", RIGHT, "wrong"),
  // D. am/pm, a. m., Uhr, words before a hyphen
  r("Office hours 11:30am-1:30pm, 19 Aug 2026", ["2026-08-19", "11:30", "13:30"], "Europe/Berlin", RIGHT, "right"),
  r("Clinic: 10 a.m.-2 p.m., Wed 19 Aug 2026", ["2026-08-19", "10:00", "14:00"], "Europe/Berlin", RIGHT, "right"),
  r("Horario: 11:00 a. m.-1:00 p. m., miércoles 19 de agosto de 2026", ["2026-08-19", "11:00", "13:00"], "Europe/Madrid", RIGHT, "right"),
  r("Kick-off 9:00 a. m. - 10:30 a. m., 19 de agosto de 2026", ["2026-08-19", "09:00", "10:30"], "Europe/Madrid", RIGHT, "right"),
  r("Party 19 Aug 2026, 10:00 p.m.-1:00 a.m.", ["2026-08-19", "22:00"], "Europe/Berlin", RIGHT, "right"),
  r("Shift: 19 Aug 2026 7AM-3PM", ["2026-08-19", "07:00", "15:00"], "Europe/Berlin", RIGHT, "right"),
  r("Livestream-19:00 Uhr, 19.08.2026", ["2026-08-19", "19:00"], "Europe/Berlin", UNREAD, "dropped"),
  r("Program-10:00, 19 Aug 2026", ["2026-08-19", "10:00"], "Europe/Berlin", UNREAD, "dropped"),
  r("Room 4 PM-10:30 slot, 19 Aug 2026", ["2026-08-19", "10:30"], "Europe/Berlin", RIGHT, "dropped"),
  r("Abholung am 19.08.2026 von 14.30–16 Uhr", ["2026-08-19", "14:30", "16:00"], "Europe/Berlin", RIGHT, "right"),
  r("Party am 19.08.2026 ab 18 Uhr (MESZ)", ["2026-08-19", "18:00"], "Europe/Berlin", RIGHT, "right"),
  r("Sprechstunde 12.02.2026 9–12 Uhr MEZ", ["2026-02-12", "09:00", "12:00"], "Europe/Berlin", UNREAD, "dropped"),
  r("Wed, Aug 19, 2026 10:00 am | (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna", ["2026-08-19", "10:00"], "Europe/Berlin", OFFSET, "right"),
  // E. Edge days: 28/29/30 March, 24/25/26 October
  r("Nachtzug 28.03.2026 23:45 MEZ ab Berlin", ["2026-03-28", "23:45"], "Europe/Berlin", RIGHT, "right"),
  r("Night bus 29 March 2026 02:15 CET", ["2026-03-29", "02:15"], "+01:00", SEASON, "wrong"),
  r("Departure 30 March 2026 08:00 CET", ["2026-03-30", "08:00"], null, SEASON, "wrong"),
  r("Live 28 March 2026 18:00 GMT+1", ["2026-03-28", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Live 29 March 2026 18:00 GMT+2", ["2026-03-29", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("Live 29 March 2026 01:30 GMT+1", ["2026-03-29", "01:30"], "Europe/Berlin", RIGHT, "dropped"),
  r("Live 29 March 2026 02:30 UTC", ["2026-03-29", "02:30"], "UTC", RIGHT, "right"),
  r("Live 29 March 2026 10:00 GMT+1", ["2026-03-29", "10:00"], "+01:00", SEASON, "dropped"),
  r("Webinar 24 October 2026 18:00 CEST", ["2026-10-24", "18:00"], "Europe/Berlin", RIGHT, "right"),
  r("Webinar 26 October 2026 18:00 CEST", ["2026-10-26", "18:00"], null, SEASON, "wrong"),
  r("Live 25 October 2026 00:30 UTC", ["2026-10-25", "00:30"], "UTC", RIGHT, "right"),
  r("Live 25 October 2026 01:30 UTC", ["2026-10-25", "01:30"], "UTC", RIGHT, "right"),
  r("Live 24 October 2026 23:30 UTC", ["2026-10-24", "23:30"], "UTC", RIGHT, "right"),
  r("Maintenance 25 Oct 2026 03:00 MESZ", ["2026-10-25", "03:00"], null, SEASON, "wrong"),
  r("Ferry departs 25 Oct 2026 at 02:30 local time (CET)", ["2026-10-25", "02:30"], "+01:00", RIGHT, "right"),
  r("Webinar 26 October 2026 18:00 GMT+1", ["2026-10-26", "18:00"], "Europe/Berlin", RIGHT, "dropped"),
  r("When: Sunday, March 29, 2026 9:00 AM-10:00 AM (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", ["2026-03-29", "09:00", "10:00"], "Europe/Berlin", OFFSET, "right"),
  r("When: Sunday, October 25, 2026 9:00 AM-10:00 AM (UTC-05:00) Eastern Time (US & Canada).", ["2026-10-25", "09:00", "10:00"], "America/New_York", OFFSET, "wrong"),
  // F. Repeated time: label once, plain elsewhere
  r("When: Wednesday, August 19, 2026 10:00 AM-11:00 AM (UTC-05:00) Eastern Time (US & Canada).\nSee you all at 10:00 AM!", ["2026-08-19", "10:00", "11:00"], "America/New_York", wrong("the same time written twice: the plain copy wins (`markOf`), so the start stays local"), "wrong"),
  // G. The rows above whose native date the checker can't read, with a numeric date (as the corpus writes ja/zh/ko)
  r("Kiedy: 2026-08-19 10:00-11:00 (UTC+01:00) Sarajewo, Skopie, Warszawa, Zagrzeb", ["2026-08-19", "10:00", "11:00"], "Europe/Warsaw", OFFSET, "dropped"),
  r("Kdy: 19.08.2026 10:00-11:00 (UTC+01:00) Bělehrad, Bratislava, Budapešť, Lublaň, Praha", ["2026-08-19", "10:00", "11:00"], "Europe/Prague", OFFSET, "dropped"),
  r("Когда: 19.08.2026 10:00-11:00 (UTC+03:00) Москва, Санкт-Петербург", ["2026-08-19", "10:00", "11:00"], "Europe/Moscow", OFFSET, "dropped"),
  r("Когда: 18.02.2026 10:00-11:00 (UTC+01:00) Амстердам, Берлин, Берн, Вена, Рим, Стокгольм", ["2026-02-18", "10:00", "11:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("Ne zaman: 19.08.2026 10:00-11:00 (UTC+03:00) İstanbul", ["2026-08-19", "10:00", "11:00"], "Europe/Istanbul", OFFSET, "dropped"),
  r("日時: 2026-08-19 10:00-11:00 (UTC+09:00) 大阪、札幌、東京", ["2026-08-19", "10:00", "11:00"], "Asia/Tokyo", OFFSET, "dropped"),
  r("日時: 2026-08-19 10:00-11:00 (UTC+01:00) アムステルダム、ベルリン、ベルン、ローマ、ストックホルム、ウィーン", ["2026-08-19", "10:00", "11:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("时间: 2026-08-19 10:00-11:00 (UTC+08:00) 北京，重庆，香港特别行政区，乌鲁木齐", ["2026-08-19", "10:00", "11:00"], "Asia/Shanghai", OFFSET, "dropped"),
  r("時間: 2026-08-19 上午 10:00-上午 11:00 (UTC+08:00) 台北", ["2026-08-19", "10:00", "11:00"], "Asia/Taipei", OFFSET, "wrong"),
  r("일시: 2026-08-19 오전 10:00-오전 11:00 (UTC+09:00) 서울", ["2026-08-19", "10:00", "11:00"], "Asia/Seoul", OFFSET, "wrong"),
  r("일시: 2026-08-19 오전 10:00-오전 11:00 (UTC+01:00) 암스테르담, 베를린, 베른, 로마, 스톡홀름, 빈", ["2026-08-19", "10:00", "11:00"], "Europe/Berlin", OFFSET, "right"),
  r("일시: 2026-02-18 10:00-11:00 (UTC+09:00) 서울", ["2026-02-18", "10:00", "11:00"], "Asia/Seoul", OFFSET, "dropped"),
  r("متى: 2026-08-19 10:00-11:00 (UTC+03:00) الكويت، الرياض", ["2026-08-19", "10:00", "11:00"], "Asia/Riyadh", OFFSET, "dropped"),
  r("متى: 2026-08-19 10:00 ص-11:00 ص (UTC+02:00) القاهرة", ["2026-08-19", "10:00", "11:00"], "Africa/Cairo", OFFSET, "wrong"),
  r("מתי: 2026-08-19 10:00-11:00 (UTC+02:00) ירושלים", ["2026-08-19", "10:00", "11:00"], "Asia/Jerusalem", OFFSET, "dropped"),
  r("Πότε: 2026-08-19 10:00 πμ-11:00 πμ (UTC+02:00) Αθήνα, Βουκουρέστι", ["2026-08-19", "10:00", "11:00"], "Europe/Athens", OFFSET, "wrong"),
  r("Когда: 19.08.2026 10:00-11:00 (UTC) Дублин, Эдинбург, Лиссабон, Лондон", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("日時: 2026-08-19 10:00-11:00 (UTC) ダブリン、エジンバラ、リスボン、ロンドン", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Kiedy: 2026-08-19 10:00-11:00 (UTC) Dublin, Edynburg, Lizbona, Londyn", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Ne zaman: 19.08.2026 10:00-11:00 (UTC) Dublin, Edinburgh, Lizbon, Londra", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Коли: 19.08.2026 10:00-11:00 (UTC) Дублін, Единбург, Лісабон, Лондон", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Πότε: 2026-08-19 10:00-11:00 (UTC) Δουβλίνο, Εδιμβούργο, Λισαβόνα, Λονδίνο", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("متى: 2026-08-19 10:00-11:00 (UTC) دبلن، إدنبرة، لشبونة، لندن", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("מתי: 2026-08-19 10:00-11:00 (UTC) דבלין, אדינבורו, ליסבון, לונדון", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("時間: 2026-08-19 10:00-11:00 (UTC) 都柏林，愛丁堡，里斯本，倫敦", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Cathain: 2026-08-19 10:00-11:00 (UTC) Baile Átha Cliath, Dún Éideann, Liospóin, Londain", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  // ---- Added after the check of 3f7c04d: a minus against the hour, and a label elsewhere on the line.
  r("Call 19 Aug 2026, 10:00 UTC -05:00", ["2026-08-19", "10:00"], "-05:00", RIGHT, "wrong"),
  r("Maintenance 19 Aug 2026 09:00 UTC -10:00 UTC", ["2026-08-19", "09:00", "10:00"], "UTC", RIGHT, "right"),
  r("Thursday, September 10, 2026 11:00 AM | 1 hour | (GMT-04:00) Eastern Time (US & Canada)", ["2026-09-10", "11:00"], "America/New_York", OFFSET, "wrong"),
  r("متى: 2026-08-19 10:00 ص-11:00 ص (GMT+02:00) القاهرة", ["2026-08-19", "10:00", "11:00"], "Africa/Cairo", OFFSET, "wrong"),
  r("Thursday, September 10, 2026 11:00 AM | 1 hour | (UTC) Dublin, Edinburgh, Lisbon, London", ["2026-09-10", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("Concert on Saturday 12 September 2026, 20:00 (Lisbon, GMT+01:00)", ["2026-09-12", "20:00"], "Europe/Lisbon", OFFSET, "wrong"),
  r("Wann: Mittwoch, 19.08.2026 15:00-16:00\n(GMT+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien", ["2026-08-19", "15:00", "16:00"], "Europe/Berlin", OFFSET, "dropped"),
  r("When: 19 August 2026 10:00-11:00\n(UTC) Dublin, Edinburgh, Lisbon, London", ["2026-08-19", "10:00", "11:00"], "Europe/London", OFFSET, "wrong"),
  r("segunda-feira, 2026-09-07 ⋅ 09:30 – 10:15 (Horário do Leste - Nova York)", ["2026-09-07", "09:30", "10:15"], "America/New_York", OFFSET, "wrong"),
];
