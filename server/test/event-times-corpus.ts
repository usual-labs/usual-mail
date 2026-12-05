// The times corpus (the coordinator's request after the final review of 86674a3): lines notifications write, each with
// the moment it means for a person in Berlin and what the server shows of it, on a server in Europe/Berlin. Precision
// first: a time dropped is a safe miss, a wrong one isn't. `event-times-corpus.test.ts` checks this build against it;
// the same rows can be run against an older build's `checkEvent` to count the rows it gets wrong.

/** One line and what it means. */
export interface CorpusRow {
  text: string;
  /** What a model answers from it: the date, start and end as written. */
  answer: { date: string; time: string; endTime?: string };
  /**
   * The right moment in Berlin: its date when it isn't the answer's, start and end. Null when no time is right: one
   * that never existed, or a zone the text leaves open ("18:00 CET" in July).
   */
  truth: { date?: string; time: string; endTime?: string } | null;
  /** What this build shows: the right moment, or a drop with its reason. */
  expect: "truth" | { drop: string };
}

/** When each line's message was sent: before every date here. */
export const CORPUS_SENT = "2026-01-05T12:00:00Z";
export const CORPUS_ZONE = "Europe/Berlin";

const dropped = (reason: string) => ({ drop: reason });
const OFFSET = dropped("utc_offset");
const SEASON = dropped("zone_season");
const UNREAD = dropped("not_in_text");

export const CORPUS: CorpusRow[] = [
  // Outlook in English, 24 hours (en-GB) and 12 hours (en-US), summer and winter: Windows' label, dropped.
  { text: "When: 14 July 2026 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: 13 January 2026 10:00-11:00 (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-01-13", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, January 13, 2026 10:00 AM-11:00 AM (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-01-13", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 AM - 11:00 AM (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 AM -11:00 AM (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 a.m.-11:00 a.m. (UTC-05:00) Eastern Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-08:00) Pacific Time (US & Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "19:00", endTime: "20:00" }, expect: OFFSET },
  { text: "When: 13 January 2026 10:00-11:00 (UTC-08:00) Pacific Time (US & Canada).", answer: { date: "2026-01-13", time: "10:00", endTime: "11:00" }, truth: { time: "19:00", endTime: "20:00" }, expect: OFFSET },
  { text: "When: Tuesday, January 13, 2026 10:00 AM-11:00 AM (UTC-08:00) Pacific Time (US & Canada).", answer: { date: "2026-01-13", time: "10:00", endTime: "11:00" }, truth: { time: "19:00", endTime: "20:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 6:00 PM-7:00 PM (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", answer: { date: "2026-07-14", time: "18:00", endTime: "19:00" }, truth: { time: "18:00", endTime: "19:00" }, expect: OFFSET },
  { text: "When: Thursday, July 9, 2026 6:00 PM-7:00 PM (UTC+02:00) Athens, Bucharest.", answer: { date: "2026-07-09", time: "18:00", endTime: "19:00" }, truth: { time: "17:00", endTime: "18:00" }, expect: OFFSET },
  { text: "When: Friday, July 10, 2026 10:00 AM-11:00 AM (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", answer: { date: "2026-07-10", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: Friday, July 10, 2026 2:30 PM-3:30 PM (UTC) Coordinated Universal Time.", answer: { date: "2026-07-10", time: "14:30", endTime: "15:30" }, truth: { time: "16:30", endTime: "17:30" }, expect: "truth" },
  { text: "When: 14 July 2026 18:00-19:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", answer: { date: "2026-07-14", time: "18:00", endTime: "19:00" }, truth: { time: "18:00", endTime: "19:00" }, expect: OFFSET },
  { text: "When: 10 December 2026 18:00-19:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", answer: { date: "2026-12-10", time: "18:00", endTime: "19:00" }, truth: { time: "18:00", endTime: "19:00" }, expect: OFFSET },
  { text: "When: Thursday, December 10, 2026 6:00 PM-7:00 PM (UTC +01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna.", answer: { date: "2026-12-10", time: "18:00", endTime: "19:00" }, truth: { time: "18:00", endTime: "19:00" }, expect: OFFSET },
  { text: "When: 9 July 2026 18:00-19:00 (UTC+02:00) Athens, Bucharest.", answer: { date: "2026-07-09", time: "18:00", endTime: "19:00" }, truth: { time: "17:00", endTime: "18:00" }, expect: OFFSET },
  { text: "When: 10 December 2026 18:00-19:00 (UTC+02:00) Athens, Bucharest.", answer: { date: "2026-12-10", time: "18:00", endTime: "19:00" }, truth: { time: "17:00", endTime: "18:00" }, expect: OFFSET },
  { text: "When: 10 July 2026 10:00-11:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", answer: { date: "2026-07-10", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: 10 December 2026 10:00-11:00 (UTC+00:00) Dublin, Edinburgh, Lisbon, London.", answer: { date: "2026-12-10", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: 10 July 2026 10:00-11:00 (UTC) Dublin, Edinburgh, Lisbon, London.", answer: { date: "2026-07-10", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: 10 July 2026 10:00-11:00 (GMT) Greenwich Mean Time : Dublin, Edinburgh, Lisbon, London.", answer: { date: "2026-07-10", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: 10 July 2026 14:30-15:30 (UTC) Coordinated Universal Time.", answer: { date: "2026-07-10", time: "14:30", endTime: "15:30" }, truth: { time: "16:30", endTime: "17:30" }, expect: "truth" },
  { text: "When: 10 December 2026 14:30-15:30 (UTC) Coordinated Universal Time.", answer: { date: "2026-12-10", time: "14:30", endTime: "15:30" }, truth: { time: "15:30", endTime: "16:30" }, expect: "truth" },
  { text: "When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-05:00) Turks and Caicos.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "When: Tuesday, July 14, 2026 10:00 AM-11:00 AM (UTC-03:00) Saint Pierre and Miquelon.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "14:00", endTime: "15:00" }, expect: OFFSET },
  // Outlook in other languages: Windows' label in any language or script, dropped.
  { text: "Quand : mardi 14 juillet 2026 10:00-11:00 (UTC-05:00) Est (États-Unis et Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Quand : mardi 14 juillet 2026 10:00-11:00 (UTC) Dublin, Édimbourg, Lisbonne, Londres.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "Wann: Dienstag, 14. Juli 2026 10:00-11:00 (UTC+01:00) Amsterdam, Berlin, Bern, Rom, Stockholm, Wien.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "10:00", endTime: "11:00" }, expect: OFFSET },
  { text: "Wann: Dienstag, 14. Juli 2026 10:00-11:00 (UTC-05:00) Ostküste (USA und Kanada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-05:00) Hora del este (EE.UU. y Canadá).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Cuándo: martes, 14 de julio de 2026 10:00 a. m.-11:00 a. m. (UTC-05:00) Hora del este (EE.UU. y Canadá).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-06:00) Hora central (EE.UU. y Canadá).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "17:00", endTime: "18:00" }, expect: OFFSET },
  { text: "Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC-08:00) Hora del Pacífico (EE.UU. y Canadá).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "19:00", endTime: "20:00" }, expect: OFFSET },
  { text: "Cuándo: martes, 14 de julio de 2026 10:00-11:00 (UTC) Dublín, Edimburgo, Lisboa, Londres.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "Quando: martedì 14 luglio 2026 10:00-11:00 (UTC-05:00) Ora orientale (Stati Uniti e Canada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Quando: terça-feira, 14 de julho de 2026 10:00-11:00 (UTC-05:00) Hora do Leste (EUA e Canadá).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Kdy: úterý 14.07.2026 10:00-11:00 (UTC-05:00) Východní časové pásmo (USA a Kanada).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Когда: вторник, 14.07.2026 10:00-11:00 (UTC-05:00) Восточное время (США и Канада).", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "日時: 2026-07-14 10:00-11:00 (UTC-05:00) 東部標準時 (米国およびカナダ)", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "时间: 2026-07-14 18:00-19:00 (UTC+02:00) 雅典，布加勒斯特", answer: { date: "2026-07-14", time: "18:00", endTime: "19:00" }, truth: { time: "17:00", endTime: "18:00" }, expect: OFFSET },
  { text: "일시: 2026-07-14 10:00-11:00 (UTC+00:00) 더블린, 에든버러, 리스본, 런던", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "11:00", endTime: "12:00" }, expect: OFFSET },
  { text: "When: 14 July 2026 10:00-11:00 (UTC-05:00)\nEastern Time (US & Canada)", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  // Webex and Google Calendar.
  { text: "Tuesday, July 14, 2026\n10:00 AM | (UTC-05:00) Eastern Time (US & Canada) | 1 hr", answer: { date: "2026-07-14", time: "10:00" }, truth: { time: "16:00" }, expect: OFFSET },
  { text: "Tuesday Jul 14, 2026 ⋅ 10am – 11am (Eastern Time - New York)", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: OFFSET },
  { text: "Tuesday Jul 14, 2026 ⋅ 2:30pm – 3:30pm (Coordinated Universal Time)", answer: { date: "2026-07-14", time: "14:30", endTime: "15:30" }, truth: { time: "16:30", endTime: "17:30" }, expect: "truth" },
  // Luma and other bare or bracketed offsets of the day: converted, Central European time only in its season.
  { text: "Thursday, December 3, 2026\n6:30 PM - 9:30 PM GMT+1\nKreuzberg", answer: { date: "2026-12-03", time: "18:30", endTime: "21:30" }, truth: { time: "18:30", endTime: "21:30" }, expect: "truth" },
  { text: "Thursday, December 3, 2026\n6:30 PM GMT+1 Add to Calendar", answer: { date: "2026-12-03", time: "18:30" }, truth: { time: "18:30" }, expect: "truth" },
  { text: "Concert on 10 December 2026, doors 19:00 GMT+1 Bring your ticket", answer: { date: "2026-12-10", time: "19:00" }, truth: { time: "19:00" }, expect: "truth" },
  { text: "Meetup on 10 December 2026\n18:00 (GMT+01:00)\nKreuzberg", answer: { date: "2026-12-10", time: "18:00" }, truth: { time: "18:00" }, expect: "truth" },
  { text: "Meetup on 14 July 2026, 18:00 (GMT+02:00).", answer: { date: "2026-07-14", time: "18:00" }, truth: { time: "18:00" }, expect: "truth" },
  { text: "Meetup on 10 December 2026, 18:00 (GMT+01:00) Add to Calendar", answer: { date: "2026-12-10", time: "18:00" }, truth: { time: "18:00" }, expect: OFFSET },
  { text: "Meetup 18:00 (GMT+02:00) Tuesday 14 July 2026", answer: { date: "2026-07-14", time: "18:00" }, truth: { time: "18:00" }, expect: OFFSET },
  { text: "Meetup on 10 December 2026, 18:00 (GMT+01:00) Berlin", answer: { date: "2026-12-10", time: "18:00" }, truth: { time: "18:00" }, expect: OFFSET },
  { text: "Doors 18:00 GMT+2 Tuesday 14 July 2026", answer: { date: "2026-07-14", time: "18:00" }, truth: { time: "18:00" }, expect: "truth" },
  { text: "Doors 15:00 GMT +2, 14 July 2026", answer: { date: "2026-07-14", time: "15:00" }, truth: { time: "15:00" }, expect: "truth" },
  { text: "Doors 18:00 GMT+2, 9 July 2026.", answer: { date: "2026-07-09", time: "18:00" }, truth: { time: "18:00" }, expect: "truth" },
  { text: "Live on 14 July 2026, 18:30 UTC+01:00 on our channel", answer: { date: "2026-07-14", time: "18:30" }, truth: null, expect: SEASON },
  { text: "Meetup on 14 July 2026, 18:00 GMT+1.", answer: { date: "2026-07-14", time: "18:00" }, truth: null, expect: SEASON },
  { text: "Start: 2026-07-14T10:00:00-05:00", answer: { date: "2026-07-14", time: "10:00" }, truth: { time: "17:00" }, expect: "truth" },
  { text: "Start: 2026-07-10T09:30:00+01:00", answer: { date: "2026-07-10", time: "09:30" }, truth: { time: "10:30" }, expect: "truth" },
  { text: "Starts 09:30 +01:00 on 10 July 2026", answer: { date: "2026-07-10", time: "09:30" }, truth: { time: "10:30" }, expect: OFFSET },
  // UTC and GMT on their own.
  { text: "Scheduled maintenance: 02:00 (UTC) Saturday 12 December 2026.", answer: { date: "2026-12-12", time: "02:00" }, truth: { time: "03:00" }, expect: "truth" },
  { text: "Sale ends 10 December 2026, 23:59 (UTC) Don't miss it", answer: { date: "2026-12-10", time: "23:59" }, truth: { date: "2026-12-11", time: "00:59" }, expect: "truth" },
  { text: "Tour of the old town, 10 July 2026, 15:00 (GMT) London", answer: { date: "2026-07-10", time: "15:00" }, truth: { time: "17:00" }, expect: "truth" },
  { text: "Release 10 July 2026, 14:30 (UTC) Coordinated Universal Time.", answer: { date: "2026-07-10", time: "14:30" }, truth: { time: "16:30" }, expect: "truth" },
  { text: "Webinar 14 July 2026, 2pm-3pm UTC", answer: { date: "2026-07-14", time: "14:00", endTime: "15:00" }, truth: { time: "16:00", endTime: "17:00" }, expect: "truth" },
  { text: "Deploy window 14 July 2026, 14:00Z", answer: { date: "2026-07-14", time: "14:00" }, truth: { time: "16:00" }, expect: "truth" },
  // Central European time by name, on the days the clocks change and out of season.
  { text: "Night train at 00:30 CET on 29 March 2026.", answer: { date: "2026-03-29", time: "00:30" }, truth: { time: "00:30" }, expect: "truth" },
  { text: "Night train at 01:30 CEST on 29 March 2026.", answer: { date: "2026-03-29", time: "01:30" }, truth: null, expect: SEASON },
  { text: "Train at 03:30 CEST on 29 March 2026.", answer: { date: "2026-03-29", time: "03:30" }, truth: { time: "03:30" }, expect: "truth" },
  { text: "Night train at 00:30 MEZ am 29. März 2026.", answer: { date: "2026-03-29", time: "00:30" }, truth: { time: "00:30" }, expect: "truth" },
  { text: "Maintenance at 02:30 CEST on 25 October 2026.", answer: { date: "2026-10-25", time: "02:30" }, truth: { time: "02:30" }, expect: "truth" },
  { text: "Maintenance at 02:30 CET on 25 October 2026.", answer: { date: "2026-10-25", time: "02:30" }, truth: { time: "02:30" }, expect: "truth" },
  { text: "Wartung am 25. Oktober 2026 um 02:30 MESZ.", answer: { date: "2026-10-25", time: "02:30" }, truth: { time: "02:30" }, expect: "truth" },
  { text: "Sprechstunde am 10. Dezember 2026, 10:00–11:00 Uhr (MEZ).", answer: { date: "2026-12-10", time: "10:00", endTime: "11:00" }, truth: { time: "10:00", endTime: "11:00" }, expect: "truth" },
  { text: "Termin am 14. Juli 2026 um 14:30 Uhr MESZ.", answer: { date: "2026-07-14", time: "14:30" }, truth: { time: "14:30" }, expect: "truth" },
  { text: "Termin am 10. Dezember 2026 um 14:30 Uhr MESZ.", answer: { date: "2026-12-10", time: "14:30" }, truth: null, expect: SEASON },
  { text: "Webinar on 14 July 2026 at 18:00 CET.", answer: { date: "2026-07-14", time: "18:00" }, truth: null, expect: SEASON },
  // Zone names this reader doesn't read, and words that only look like one.
  { text: "Release on 10 July 2026 at 20:00 EST.", answer: { date: "2026-07-10", time: "20:00" }, truth: { date: "2026-07-11", time: "03:00" }, expect: OFFSET },
  { text: "Live at 8:00 PM ET on 10 July 2026", answer: { date: "2026-07-10", time: "20:00" }, truth: { date: "2026-07-11", time: "02:00" }, expect: OFFSET },
  { text: "Your appointment: 14:00 CT scan, 10 July 2026", answer: { date: "2026-07-10", time: "14:00" }, truth: { time: "14:00" }, expect: "truth" },
  { text: "Check in before 17:00 +1000 bonus points, 10 July 2026", answer: { date: "2026-07-10", time: "17:00" }, truth: { time: "17:00" }, expect: "truth" },
  // Plain times, kept as written; a time is read after a meridiem's hyphen, never after a word's.
  { text: "Team call on 14 July 2026, 11:30 AM-12:30 PM", answer: { date: "2026-07-14", time: "11:30", endTime: "12:30" }, truth: { time: "11:30", endTime: "12:30" }, expect: "truth" },
  { text: "Open day on 14 July 2026, 9AM-5PM", answer: { date: "2026-07-14", time: "09:00", endTime: "17:00" }, truth: { time: "09:00", endTime: "17:00" }, expect: "truth" },
  { text: "Visita el 14 de julio de 2026, 10:00 a. m.-11:00 a. m.", answer: { date: "2026-07-14", time: "10:00", endTime: "11:00" }, truth: { time: "10:00", endTime: "11:00" }, expect: "truth" },
  { text: "Exam-10:30, 14 July 2026", answer: { date: "2026-07-14", time: "10:30" }, truth: { time: "10:30" }, expect: UNREAD },
  { text: "Team-11:00, 14 July 2026", answer: { date: "2026-07-14", time: "11:00" }, truth: { time: "11:00" }, expect: UNREAD },
  { text: "Your check-up on 10 December 2026 at 09:40.", answer: { date: "2026-12-10", time: "09:40" }, truth: { time: "09:40" }, expect: "truth" },
  { text: "Abholung am 10.12.2026 von 14.30 bis 18 Uhr.", answer: { date: "2026-12-10", time: "14:30", endTime: "18:00" }, truth: { time: "14:30", endTime: "18:00" }, expect: "truth" },
];
