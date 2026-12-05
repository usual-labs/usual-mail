// The times a notification writes, for the server's checks on an event (docs/contract-ai.md, "Notification events"):
// every time the text writes, each with how it is marked: plain (local, kept as written), UTC or GMT (converted to the
// server's time zone on the event's date), with a UTC offset it states or a zone it names that has one ("GMT+1",
// "UTC+01:00", "+01:00", "CET": converted the same way, since the review of the live run of 2026-12-05; Central
// European time by name or as GMT+1 only in its own season, since the narrow review of 58da52d), or with a zone it can't
// read ("EST", "IST", and a Windows zone label such as "(UTC-05:00) Eastern Time", whose offset is the zone's standard
// one all year, in 24 hours or in Outlook's English "10:00 AM-11:00 AM": dropped, since the date is kept); and which
// times follow a word for resetting (a limit's reset is not its event's moment). Pure.

import { calendarDate } from "./payment-dates.ts";

const MERIDIEM = String.raw`(a\.?\s?m\.?|p\.?\s?m\.?)`;
/**
 * A time token: hours, then minutes after `:` or `.`, or `h` and minutes, or `Uhr`, `h`, am or pm; not part of an
 * offset ("+00:00") or a date ("07.11.2026", "2026-11-19"); a plain hyphen between two times is a window ("14:00-15:00"),
 * also after am or pm, as Outlook writes one in English ("10:00 AM-11:00 AM", "10:00 a.m. -11:00 a.m."; the final review
 * of 86674a3: its end wasn't read, so the start was kept as plain local time).
 */
const TOKEN = new RegExp(String.raw`(?<![\d.:/+−])(?<!(?<![:.]\d{2}|(?<![\p{L}])[ap]\.?m\.?\s?)-)(\d{1,2})(?:[:.](\d{2})(?![\d])(?![./]\d)(?!-\d(?!\d?[:.]\d{2}))|h(\d{2})(?![\d]))?\s*(?:${MERIDIEM}(?![\p{L}])|(uhr|h)(?![\p{L}\d]))?`, "giu");
/** What may join a window's two times. */
const JOIN = /^\s*(?:–|—|-|to|and|until|till|bis|à|a|al|tot|e|t\/m)\s*$/iu;
/** Seconds, and a fraction of one, after a time ("14:30:00", "00:00:00.000"). */
const SECONDS = String.raw`(?::\d{2}(?:[.,]\d{1,9})?)?`;
/** Right after a time: UTC or GMT with no offset, or one of zero ("14:30 UTC", "(GMT)", "UTC+00:00"). */
const UTC_MARK = new RegExp(String.raw`^\s*${SECONDS}\s*\(?(?:utc|gmt)(?:\s*[+±]\s*0{1,2}(?::?00)?)?(?![\p{L}\d+\-−±:])`, "iu");
/** ... or a "Z" against it, or a numeric offset of zero after its seconds, as ISO 8601 writes them ("T14:30:00.000Z", "T00:00:00+00:00"). */
const ZULU_MARK = new RegExp(String.raw`^${SECONDS}Z(?![\p{L}\d])|^:\d{2}(?:[.,]\d{1,9})?[+\-−]00:?00(?!\d)`, "u");
/**
 * ... or UTC or GMT with another offset, read as written ("GMT+1" is an hour ahead of UTC, as mail means it, not as the
 * tz database's reversed "Etc/GMT+1"): "UTC+1", "GMT-05:00", "(GMT+5:30)".
 */
const GMT_OFFSET = new RegExp(String.raw`^\s*${SECONDS}\s*\(?(?:utc|gmt)\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?(?![\d:])`, "iu");
/** A weekday's or a month's name in English, which begins a date, never a zone's name. */
const WEEKDAY_OR_MONTH = String.raw`(?:(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?![\p{L}])`;
/** A word of a place list, in capitals ("Amsterdam", "Mid-Atlantic", "Is."). */
const PLACE = String.raw`\p{Lu}[\p{L}'’.\-]*`;
/**
 * ... a zone's name after a bracketed offset, as Windows and Outlook label a zone: "(UTC-05:00) Eastern Time (US &
 * Canada)", "(UTC+02:00) Athens, Bucharest", "(UTC+00:00) Dublin, Edinburgh, Lisbon, London". The offset is the zone's
 * standard one, written all year, so in summer it is an hour off: such a time is dropped, as 0.2.0 dropped it (the narrow
 * review of 7b8d1a6). Only Windows' own shape (the final review of 86674a3): "(UTC±hh:mm)" or "(GMT±hh:mm)", then on the
 * same line a place list, words in capitals up to the end of the line, a comma, a bracket or punctuation; not a
 * weekday's or a month's name, nor "Coordinated Universal Time". So "(GMT+01:00) Add to Calendar" or "(GMT+01:00)
 * Tuesday 14 July" converts, and a bare "GMT+1" or "UTC+01:00" (Luma's, the offset on that date) converts whatever
 * follows it. A bare "(UTC)" or "(GMT)" means UTC ("02:00 (UTC) Saturday", "15:00 (GMT) London"), except before Windows'
 * own name for London's zone, which keeps British summer time: "(UTC) Dublin, Edinburgh, Lisbon, London" and "(GMT)
 * Greenwich Mean Time : Dublin, Edinburgh, Lisbon, London", as older Windows wrote it.
 */
const ZONE_LABEL = new RegExp(String.raw`^\s*${SECONDS}\s*(?:\((?:UTC|GMT)[+\-−±]\d{2}:\d{2}\)[ \t]+(?!${WEEKDAY_OR_MONTH}|Coordinated[ \t]+Universal[ \t]+Time)${PLACE}(?:[ \t]+${PLACE})*(?=[ \t]*(?:$|[\r\n,(.;:&]))|\((?:UTC|GMT)\)[ \t]+(?:Greenwich[ \t]+Mean[ \t]+Time[ \t]*:[ \t]*)?Dublin,[ \t]*Edinburgh)`, "u");
/** What may follow a numeric offset: the end of the text or a line, punctuation, a bracket or a date, never a word ("17:00 +1000 bonus points"). */
const AFTER_OFFSET = String.raw`(?=[ \t]*(?:$|[\r\n.,;:!?()\[\]{}<>"'“”‘’]|\d))`;
/**
 * ... or a numeric offset: against its seconds, as ISO 8601 writes it ("T09:30:00+01:00"), or after a space, with a plus
 * ("18:30 +01:00"), or with a minus after seconds, as a mail's date line writes it ("09:30:00 -0500"); only before
 * `AFTER_OFFSET` (the narrow review of 58da52d).
 */
const NUMERIC_OFFSET = new RegExp(String.raw`^(?::\d{2}(?:[.,]\d{1,9})?\s*\(?|\s*\(?(?=\+))([+\-−])(\d{2}):?(\d{2})(?![\d:])${AFTER_OFFSET}`, "u");
/** ... an offset written with a colon ("+01:00") that a word follows: an offset by its shape, but not one to convert by. */
const OFFSET_BEFORE_WORD = new RegExp(String.raw`^(?::\d{2}(?:[.,]\d{1,9})?\s*\(?|\s*\(?(?=\+))[+\-−]\d{2}:\d{2}(?![\d:])`, "u");
/**
 * ... or Central European time by name, in English and German: standard time ("CET", "MEZ") or summer time ("CEST",
 * "MESZ"). Each holds only in its season (`seasonFits`).
 */
const NAMED_ZONES: Record<string, "cet" | "cest"> = { CET: "cet", MEZ: "cet", CEST: "cest", MESZ: "cest" };
const NAMED_ZONE = new RegExp(String.raw`^\s*${SECONDS}\s*\(?(${Object.keys(NAMED_ZONES).join("|")})(?![\p{L}])`, "u");
/**
 * ... or a zone name it doesn't read, from a known list: one that names more than one offset ("IST", "CST", "BST") or
 * one this reader leaves alone (North American, Australian and Asian ones, in capitals as mail writes them), followed by
 * the end of the text or a line, punctuation, a bracket, or a word that goes on with the moment ("on", "at"…). Such a
 * time is dropped, not read as local. A word that only looks like one keeps its time ("14:00 CT scan", "10:35 WEST
 * GATE", "DE 10:00 ET 14:00": the narrow review of 58da52d).
 */
const UNREAD_ZONE = /^\s*(?::\d{2})?\s*\(?(?:[ECMP][SD]T|ET|PT|CT|MT|AK[SD]T|HST|BST|IST|A[ECW][SD]?T|JST|KST|HKT|SGT|WIB|NZ[SD]T|MSK|WES?T|EES?T)(?=[ \t]*(?:$|[\r\n.,;:!?()\[\]{}<>"'“”‘’/–—-]|(?:on|at|or|and|to|until|till|for|from|in|time|today|tomorrow|tonight)(?![\p{L}])))/u;
/** Right before a time: "UTC" or "GMT" ("resets daily at UTC 00:00"). */
const UTC_BEFORE = /(?<![\p{L}])(?:utc|gmt)\s*$/iu;
/**
 * A word for resetting shortly before a time, in the same sentence ("resets on 1 December at 00:00", "renews today
 * at 18:00"), in English, German and French: when a limit starts again, not when anything happens.
 */
const RESET_BEFORE = /(?<![\p{L}])(?:resets?|resetting|renews?|renewal|refresh(?:es)?|zurückgesetzt|erneuert|réinitialis\p{L}*|renouvel\p{L}*)(?![\p{L}])[^.\n]{0,30}$/iu;

/**
 * How a written time is marked: plain, UTC, a UTC offset it states or a zone's ("+01:00", "-05:30"), or a zone it
 * doesn't read (`offset`).
 */
export type TimeMark = "local" | "utc" | "offset" | "cet" | "cest" | `${"+" | "-"}${string}`;

/** An offset as a mark: zero is UTC; one beyond ±14 hours, or not in quarter hours, is no offset there is. */
function offsetMark(sign: string, hours: string, minutes: string | undefined): TimeMark {
  const [h, m] = [Number(hours), Number(minutes ?? 0)];
  if (h > 14 || m % 15 !== 0 || m > 45) return "offset";
  if (h === 0 && m === 0) return "utc";
  return `${sign === "+" ? "+" : "-"}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** How the text right after a time (and the few characters before it) mark its zone. */
function zoneOf(after: string, before: string): TimeMark {
  if (ZONE_LABEL.test(after)) return "offset";
  if (UTC_MARK.test(after) || ZULU_MARK.test(after) || UTC_BEFORE.test(before)) return "utc";
  const gmt = GMT_OFFSET.exec(after);
  if (gmt) {
    const mark = offsetMark(gmt[1]!, gmt[2]!, gmt[3]);
    // "GMT+1" and "UTC+01:00" are how mail and calendars write Central European time, often all year round.
    return mark === "+01:00" ? "cet" : mark;
  }
  const numeric = NUMERIC_OFFSET.exec(after);
  if (numeric) return offsetMark(numeric[1]!, numeric[2]!, numeric[3]);
  if (OFFSET_BEFORE_WORD.test(after)) return "offset";
  const named = NAMED_ZONE.exec(after);
  if (named) return NAMED_ZONES[named[1]!]!;
  return UNREAD_ZONE.test(after) ? "offset" : "local";
}

/** The minutes east of UTC a known offset mark stands for; null for any other mark. */
export function offsetMinutes(mark: TimeMark): number | null {
  if (mark === "cet") return 60;
  if (mark === "cest") return 120;
  const known = /^([+-])(\d{2}):(\d{2})$/.exec(mark);
  if (!known) return null;
  const minutes = Number(known[2]) * 60 + Number(known[3]);
  return known[1] === "+" ? minutes : -minutes;
}

interface Token {
  time: string;
  zone: TimeMark;
  start: number;
}

/**
 * Every time the text writes, in order, as HH:MM in 24 hours, with its mark: "15:15", "14.30 Uhr", "15 Uhr", "9h30",
 * "18h", "9:40 am", "12 pm", "14:30 UTC", "UTC 00:00", "T00:00:00.000Z". A bare number with no minutes and no mark
 * isn't a time; of a window's two times ("3:15–6:15 pm", "14:00–16:00 UTC", "GMT 14:00–16:00"), one without am or
 * pm, or without a zone, takes the other's.
 */
function tokensOf(text: string): Token[] {
  const tokens: Array<{ hour: number; minute: number; meridiem: "am" | "pm" | null; marked: boolean; zone: TimeMark; start: number; end: number }> = [];
  for (const match of text.matchAll(TOKEN)) {
    const [, hours, minutes, frenchMinutes, meridiem, mark] = match;
    const hasMinutes = minutes !== undefined || frenchMinutes !== undefined;
    if (!hasMinutes && !meridiem && !mark) continue;
    const end = match.index + match[0].length;
    const after = text.slice(end);
    tokens.push({
      hour: Number(hours),
      minute: Number(minutes ?? frenchMinutes ?? 0),
      meridiem: meridiem ? (meridiem.toLowerCase().startsWith("a") ? "am" : "pm") : null,
      marked: Boolean(meridiem || mark || hasMinutes),
      zone: zoneOf(after, text.slice(Math.max(0, match.index - 8), match.index)),
      start: match.index,
      end,
    });
  }
  for (let i = 0; i + 1 < tokens.length; i++) {
    const [first, second] = [tokens[i]!, tokens[i + 1]!];
    if (!JOIN.test(text.slice(first.end, second.start))) continue;
    if (!first.meridiem && second.meridiem && first.hour <= 12) first.meridiem = second.meridiem;
    if (first.zone === "local" && second.zone !== "local") first.zone = second.zone;
    else if (second.zone === "local" && first.zone !== "local") second.zone = first.zone;
  }
  const times: Token[] = [];
  for (const token of tokens) {
    let hour = token.hour;
    if (token.meridiem) {
      if (hour < 1 || hour > 12) continue;
      hour = token.meridiem === "pm" ? (hour % 12) + 12 : hour % 12;
    }
    if (!token.marked || hour > 23 || token.minute > 59) continue;
    times.push({ time: `${String(hour).padStart(2, "0")}:${String(token.minute).padStart(2, "0")}`, zone: token.zone, start: token.start });
  }
  return times;
}

/** Every time the text writes, with its marks. */
export function readTimes(text: string): Map<string, Set<TimeMark>> {
  const times = new Map<string, Set<TimeMark>>();
  for (const token of tokensOf(text)) times.set(token.time, (times.get(token.time) ?? new Set()).add(token.zone));
  return times;
}

/** The times the text writes shortly after a word for resetting (`RESET_BEFORE`). */
export function resetTimes(text: string): Set<string> {
  return new Set(tokensOf(text).filter((token) => RESET_BEFORE.test(text.slice(Math.max(0, token.start - 60), token.start))).map((token) => token.time));
}

/** Every time the text writes, however marked. */
export function timesIn(text: string): Set<string> {
  return new Set(readTimes(text).keys());
}

/**
 * How a time the text writes reads: UTC when any writing of it is so marked, else as written, else the one offset its
 * writings state, else a zone not read (`offset`: two offsets, or a zone name it doesn't read).
 */
export function markOf(time: string, times: Map<string, Set<TimeMark>>): TimeMark {
  const marks = times.get(time);
  if (!marks || marks.has("local")) return marks?.has("utc") ? "utc" : "local";
  if (marks.has("utc")) return "utc";
  const known = [...marks].filter((mark) => offsetMinutes(mark) !== null);
  return known.length === 1 && marks.size === 1 ? known[0]! : "offset";
}

/**
 * Whether a mark holds for a time on a date: Central European standard time ("CET", "MEZ", "GMT+1") only while Central
 * Europe keeps it, summer time ("CEST", "MESZ") only in summer (the narrow review of 58da52d: "18:00 CET" in July read an
 * hour late), judged at that very moment, so the days the clocks change read right (the narrow review of 7b8d1a6: on 29
 * March "00:30 CET" holds and "01:30 CEST" never existed; on 25 October "02:30 CEST" holds): the time at the mark's
 * offset is the same time in Europe/Berlin. A time whose mark doesn't hold is dropped, not converted: a wrong time is
 * worse than none. Other marks always hold.
 */
export function seasonFits(mark: TimeMark, date: string, time: string): boolean {
  if (mark !== "cet" && mark !== "cest") return true;
  const there = fromUtc(date, time, "Europe/Berlin", offsetMinutes(mark)!);
  return there.date === date && there.time === time;
}

/** A time at `offset` minutes east of UTC (UTC by default) on a date, as the date and time it is in `timeZone`. */
export function fromUtc(date: string, time: string, timeZone: string, offset = 0): { date: string; time: string } {
  const day = calendarDate(date)!;
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(Date.UTC(day.year, day.month - 1, day.day, hour, minute) - offset * 60_000));
  const part = (type: string) => parts.find((each) => each.type === type)!.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}
