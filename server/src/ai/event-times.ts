// The times a notification writes, for the server's checks on an event (docs/contract-ai.md, "Notification events"):
// every time the text writes, each with how it is marked: plain (local, kept as written), UTC or GMT (converted to the
// server's time zone on the event's date), with a UTC offset it states or a zone it names that has one ("GMT+1",
// "UTC+01:00", "+01:00", "CET": converted the same way, since the review of the live run of 2026-12-05; Central
// European time by name or as GMT+1 only in its own season, since the narrow review of 58da52d), or with a zone it can't
// read ("EST", "IST", Google's "(Eastern Time - New York)", "Eastern Time (US and Canada)", "(America/New_York)", and
// Windows' zone label "(UTC-05:00) …", whose offset is the zone's standard one all year, in 24 hours or in Outlook's
// "10:00 AM-11:00 AM": dropped, since the date is kept; a line carrying such a label drops every time on it, since the
// check of 3f7c04d); and which times follow a word for resetting (a limit's reset is not its event's moment). Precision
// first: a time dropped is a safe miss, a wrong one isn't. Pure, and linear in the text's lines.

import { calendarDate } from "./payment-dates.ts";

const MERIDIEM = String.raw`(a\.?\s?m\.?|p\.?\s?m\.?)`;
/**
 * A time token: hours, then minutes after `:` or `.`, or `h` and minutes, or `Uhr`, `h`, am or pm; not part of an
 * offset ("+00:00") or a date ("07.11.2026", "2026-11-19"); a plain hyphen between two times is a window ("14:00-15:00"),
 * also after am or pm, as Outlook writes one ("10:00 AM-11:00 AM", "10:00 a.m. -11:00 a.m.", "10:00 a. m.-11:00 a. m.";
 * the final review of 86674a3: its end wasn't read, so the start was kept as plain local time).
 */
const TOKEN = new RegExp(String.raw`(?<![\d.:/+−])(?<!(?<![:.]\d{2}|(?<![\p{L}])[ap]\.?\s?m\.?\s?)-)(\d{1,2})(?:[:.](\d{2})(?![\d])(?![./]\d)(?!-\d(?!\d?[:.]\d{2}))|h(\d{2})(?![\d]))?\s*(?:${MERIDIEM}(?![\p{L}])|(uhr|h)(?![\p{L}\d]))?`, "giu");
/** What may join a window's two times. */
const JOIN = /^\s*(?:–|—|-|to|and|until|till|bis|à|a|al|tot|e|t\/m)\s*$/iu;
/** Seconds, and a fraction of one, after a time ("14:30:00", "00:00:00.000"). */
const SECONDS = String.raw`(?::\d{2}(?:[.,]\d{1,9})?)?`;
/**
 * Right after a time: UTC or GMT with no offset, or one of zero ("14:30 UTC", "(GMT)", "UTC+00:00"), or Google's
 * "(Coordinated Universal Time)". Not one a space parts from its offset: a plus ("15:00 GMT +2" is +02:00), or a minus
 * against the hour that no zone or am/pm follows ("10:00 UTC -4", "UTC -05:00"); a spaced hyphen is a window's
 * ("09:00 UTC - 11:00 UTC", "3 PM UTC - 4 PM UTC", "17:00 UTC - 2026-08-19 18:00 UTC": the check of 3f7c04d).
 */
const UTC_MARK = new RegExp(String.raw`^\s*${SECONDS}\s*(?:\(?(?:utc|gmt)(?:\s*[+±]\s*0{1,2}(?::?00)?)?(?![\p{L}\d+\-−±:])(?!\s*[+±]\s*\d|\s+[\-−]\d{1,2}(?::\d{2})?(?![\d:])(?!\s*(?:utc|gmt|uhr|h|[ap]\.?\s?m)(?![\p{L}])))|\(Coordinated Universal Time\))`, "iu");
/** ... or a "Z" against it, or a numeric offset of zero after its seconds, as ISO 8601 writes them ("T14:30:00.000Z", "T00:00:00+00:00"). */
const ZULU_MARK = new RegExp(String.raw`^${SECONDS}Z(?![\p{L}\d])|^:\d{2}(?:[.,]\d{1,9})?[+\-−]00:?00(?!\d)`, "u");
/**
 * ... or UTC or GMT with another offset, read as written ("GMT+1" is an hour ahead of UTC, as mail means it, not as the
 * tz database's reversed "Etc/GMT+1"): "UTC+1", "GMT-05:00", "(GMT+5:30)".
 */
const GMT_OFFSET = new RegExp(String.raw`^\s*${SECONDS}\s*\(?(?:utc|gmt)\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?(?![\d:])`, "iu");
/** Before a bracketed label: a time's seconds, and Webex's " | " between a time and its zone. */
const BEFORE_LABEL = String.raw`^\s*${SECONDS}\s*(?:\|\s*)?`;
/** A UTC or GMT offset ("UTC-05:00", "GMT+01:00", "UTC +01:00"). */
const OFFSET_OF = (zone: string) => String.raw`${zone}\s*[+\-−±]\s*\d{1,2}(?::?\d{2})?`;
/** ... in brackets ("(UTC-05:00)", "(GMT+01:00)", "(UTC +01:00)"). */
const BRACKETED = (zone: string) => String.raw`\(\s*${OFFSET_OF(zone)}\s*\)`;
/**
 * ... Windows' and Outlook's zone label (the coordinator's rule after the final review of 86674a3, precision first). Its
 * offset is the zone's standard one, written all year, so in summer it is an hour off: such a time is dropped, as 0.2.0
 * dropped it. "(UTC±hh:mm)" in brackets is always the label, whatever follows, in any language or script, a line break
 * or nothing: Windows has written UTC so since 2015, and no other sender is known to mean the day's offset by it.
 */
const WINDOWS_LABEL = new RegExp(`${BEFORE_LABEL}${BRACKETED("UTC")}`, "iu");
/**
 * "(GMT±hh:mm)" in brackets: older Windows' label in any language when anything but punctuation follows on its line, so
 * dropped ("(GMT+01:00) Add to Calendar" and "(GMT+02:00) Tuesday 14 July" too: safe misses); converted when it ends
 * its line, as Luma writes the day's offset (`LineFacts.lastWord`).
 */
const GMT_BRACKET = new RegExp(`${BEFORE_LABEL}${BRACKETED("GMT")}`, "iu");
/**
 * A bare "(UTC)" or "(GMT)" is UTC ("02:00 (UTC) Saturday", "15:00 (GMT) London", "(UTC) Coordinated Universal Time"),
 * except before Dublin on its line or the next (`DUBLIN`): Windows' London label ("(UTC) Dublin, Edinburgh, Lisbon,
 * London", "(UTC) Dublín, Edimburgo, Lisboa, Londres", "9:00 AM (GMT)\nGreenwich Mean Time : Dublin…"), whose zone
 * keeps summer time.
 */
const BARE_UTC = new RegExp(String.raw`${BEFORE_LABEL}\(\s*(?:UTC|GMT)\s*\)`, "iu");
/**
 * Dublin as Windows' London label names it: Dublin or Dublín in Latin script, Дублин and Дублін, Δουβλίνο, دبلن, דבלין,
 * ダブリン, 都柏林, 더블린, and Irish's Baile Átha Cliath (the check of 3f7c04d named the ones missing).
 */
const DUBLIN = /dubl[ií]n|дублин|дублін|δουβλίνο|دبلن|דבלין|ダブリン|都柏林|더블린|baile [áa]tha cliath/giu;
/** A bracket's content, up to 120 characters: a zone label is short, and the bound keeps reading a line linear. */
const BRACKET = /\(([^()\r\n]{0,120})\)/gu;
const UTC_OFFSET_ONLY = new RegExp(String.raw`^\s*${OFFSET_OF("UTC")}\s*$`, "iu");
const GMT_OFFSET_ONLY = new RegExp(String.raw`^\s*${OFFSET_OF("GMT")}\s*$`, "iu");
const BARE_ONLY = /^\s*(?:UTC|GMT)\s*$/iu;
/** An offset among words in a bracket ("(New York, GMT-04:00)"). */
const OFFSET_AMONG = new RegExp(String.raw`(?<![\p{L}])(?:${OFFSET_OF("UTC")}|${OFFSET_OF("GMT")})`, "iu");
/**
 * Google Calendar's zone by name, a word for time, then " - " and a place ("(Eastern Time - New York)", "(Central
 * European Time - Berlin)", "(Nordamerikanische Ostküstenzeit - New York)", "(heure de l’Est nord-américain - New
 * York)"), which it can't read. The words: time, Zeit, heure, hora, horário, ora, tijd, tid, czas, čas, aika, время,
 * ώρα, saati, 時間, 时间, 시간, 표준시; inside a word too, as German and Dutch join them.
 */
const TIME_WORD = /time|zeit|heure|hora|horário|ora|tijd|tid|czas|čas|aika|время|ώρα|saati|時間|时间|시간|표준시/iu;
/** A North American zone in words ("Eastern Time (US and Canada)", "Eastern Daylight Time"). */
const ZONE_IN_WORDS = /(?<![\p{L}])(?:Eastern|Central|Mountain|Pacific|Atlantic|Alaska|Hawaii(?:-Aleutian)?|Newfoundland)\s+(?:(?:Standard|Daylight|Prevailing)\s+)?Time(?![\p{L}])/iu;
/** A tz database name ("(America/New_York)", as Doodle writes it). */
const TZ_NAME = /(?<![\p{L}/])(?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\/[A-Z][A-Za-z_-]+/u;
/**
 * Whether a line carries a zone label, which drops every time on it, not only the one next to the label (the check of
 * 3f7c04d): "(UTC±hh:mm)", "(GMT±hh:mm)" with text after it, Windows' London label or Google's named zone. Webex writes
 * a duration between ("11:00 AM | 1 hour | (UTC-04:00) Eastern Time…"), and Korean, Chinese, Arabic and Greek put their
 * am and pm before the time or in their own words ("오전 10:00-오전 11:00 (UTC+09:00) 서울", "10:00 ص-11:00 ص"), so
 * the label isn't right after it. Also a zone it can't read anywhere on the line: an offset among words in a bracket,
 * a North American zone in words, or a tz database name. It only drops: a time dropped is a safe miss. Linear in the
 * line: each bracket is read once, and where Dublin and the last word fall is found before.
 */
function carriesLabel(line: string, lastDublin: number, lastWord: number): boolean {
  if (ZONE_IN_WORDS.test(line) || TZ_NAME.test(line)) return true;
  for (const bracket of line.matchAll(BRACKET)) {
    const [content, close] = [bracket[1]!, bracket.index + bracket[0].length];
    if (UTC_OFFSET_ONLY.test(content)) return true;
    if (GMT_OFFSET_ONLY.test(content)) {
      if (lastWord >= close) return true;
      continue;
    }
    if (BARE_ONLY.test(content)) {
      if (lastDublin >= close) return true;
      continue;
    }
    const offset = OFFSET_AMONG.exec(content);
    if (offset && /\p{L}/u.test(content.slice(0, offset.index) + content.slice(offset.index + offset[0].length))) return true;
    const word = content.search(TIME_WORD);
    const rest = word < 0 ? "" : content.slice(word);
    const dash = rest.search(/\s[-–]\s/);
    if (dash >= 0 && /\p{L}/u.test(rest.slice(dash + 3))) return true;
  }
  return false;
}

/** What a line carries: a zone label (`carriesLabel`), where it last names Dublin and last has a letter or digit, and where the next line starts. */
interface LineFacts {
  labelled: boolean;
  lastDublin: number;
  lastWord: number;
  next: number | null;
}

const LINE = /[^\r\n]*/y;

/** The facts of the line starting at `start`, with indexes in the whole text. */
function factsOf(text: string, start: number): LineFacts {
  LINE.lastIndex = start;
  const line = LINE.exec(text)![0];
  const end = start + line.length;
  let lastDublin = -1;
  for (const match of line.matchAll(DUBLIN)) lastDublin = match.index;
  let lastWord = -1;
  for (let i = line.length - 1; i >= 0 && lastWord < 0; i--) if (/[\p{L}\p{N}]/u.test(line[i]!)) lastWord = i;
  const next = end >= text.length ? null : text.startsWith("\r\n", end) ? end + 2 : end + 1;
  const absolute = (index: number) => (index < 0 ? -1 : start + index);
  return { labelled: carriesLabel(line, lastDublin, lastWord), lastDublin: absolute(lastDublin), lastWord: absolute(lastWord), next };
}

/** The facts of the line holding each index of a text, each line read once. */
function linesOf(text: string): (index: number) => LineFacts {
  const starts = [0];
  for (const match of text.matchAll(/\r\n|\r|\n/g)) starts.push(match.index + match[0].length);
  const facts = new Map<number, LineFacts>();
  return (index) => {
    let [low, high] = [0, starts.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= index) low = middle;
      else high = middle - 1;
    }
    const start = starts[low]!;
    let known = facts.get(start);
    if (!known) facts.set(start, (known = factsOf(text, start)));
    return known;
  };
}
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

/** How the text right after a time (from `at` in the text), and the few characters before it, mark its zone. */
function zoneOf(after: string, before: string, at: number, lineAt: (index: number) => LineFacts): TimeMark {
  if (WINDOWS_LABEL.test(after)) return "offset";
  const label = GMT_BRACKET.exec(after);
  if (label && lineAt(at + label[0].length - 1).lastWord >= at + label[0].length) return "offset";
  const bare = BARE_UTC.exec(after);
  if (bare) {
    const [close, line] = [at + bare[0].length, lineAt(at + bare[0].length - 1)];
    if (line.lastDublin >= close || (line.next !== null && lineAt(line.next).lastDublin >= 0)) return "offset";
  }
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
  const lineAt = linesOf(text);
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
      zone: lineAt(match.index).labelled ? "offset" : zoneOf(after, text.slice(Math.max(0, match.index - 8), match.index), end, lineAt),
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
