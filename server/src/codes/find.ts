// The code the pill shows (docs/contract-ai.md, "The newest one-time code"), found in the mail by fixed rules, never by
// a model, so it is always one the mail holds word for word. It reads what the screening gate reads (gate.ts): the
// subject, at most 1,000 characters, then the text as a model reads it (`modelText`: made from the HTML when needed,
// links cut to their site), at most 4,000. It takes more than the gate does (four and five digits, codes of capital
// letters and digits, a few more words for a code), since it only shows mail already sorted as a code; but every code
// must stand within 80 characters of a word for one, and a mail with none shows nothing: it never guesses.
//
// Every pattern is linear and each runs once over the reading; the nearest word is found in the same pass (0.1.3's
// lesson: each code against every word took minutes on a crafted message), because this runs under the server's lock.

import { CATEGORIZE_TEXT_LIMIT, RECENT_CODE_NAME_MAX, type Address } from "@usualmail/core";
import { modelText } from "../ai/text.ts";

/** The words that name a code, as whole words in any case: the gate's, and "pin", "2fa", "mfa", "authentication". */
const CODE_WORD = /(?<![\p{L}\p{N}])(?:code|codes|passcode|one-time|otp|verification|verify|pin|2fa|mfa|authentication)(?![\p{L}\p{N}])/giu;

/** Nothing a code stands next to: a letter or digit, or a sign that makes it part of an amount, a link or a number. */
const BEFORE = String.raw`(?<![\p{L}\p{N}#+$€£¥.,/:_=?&@%\-])`;
const AFTER = String.raw`(?![\p{L}\p{N}_%€$£¥]|[.,/:\-][\p{L}\p{N}])`;

/**
 * Digits: four to eight in a row, or two groups of three or four joined by one space or hyphen (`482 913`,
 * `4829-1375`), with no group of digits joined to them by a space or hyphen on either side (a phone number's parts).
 */
const DIGITS = new RegExp(
  String.raw`${BEFORE}(?<!\p{Nd}[ -])(?:\p{Nd}{3}[ -]\p{Nd}{3}|\p{Nd}{4}[ -]\p{Nd}{4}|\p{Nd}{4,8})(?![ -]\p{Nd})${AFTER}`,
  "gu",
);

/**
 * Capital letters and digits, with at least one of each: one to three groups joined by hyphens (`X7K-P2M`, `G-482913`,
 * `AB12CD`), four to twelve of them in all. Lower-case words never count.
 */
const MIXED = new RegExp(String.raw`${BEFORE}[A-Z0-9]{1,8}(?:-[A-Z0-9]{1,8}){0,2}${AFTER}`, "gu");

/** How near a code must be to a word that names one, in characters (the gate's). */
const NEAR = 80;

/** The most of a subject read (the gate's). */
const SUBJECT_READ = 1_000;

/** A four-digit year, from 1900 to 2099, which is never taken for a code. */
const YEAR = /^(?:19|20)\d\d$/;

interface Span {
  start: number;
  end: number;
}

/**
 * The code in a message, or null: of the codes within 80 characters of a word for one, one in the subject first, then
 * the one nearest such a word (the first of equals). `text` and `html` are the message's as stored.
 */
export function findCode(subject: string, text: string | null, html: string | null): string | null {
  const head = subject.slice(0, SUBJECT_READ);
  return pickCode(`${head}\n${modelText(text, html).slice(0, CATEGORIZE_TEXT_LIMIT)}`, head.length);
}

/** `findCode` on a reading whose first `subjectEnd` characters are the subject. Exported for the speed tests. */
export function pickCode(reading: string, subjectEnd: number): string | null {
  const words: Span[] = [...reading.matchAll(CODE_WORD)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  if (words.length === 0) return null;
  const codes = candidates(reading);
  let best: { code: string; subject: boolean; distance: number } | null = null;
  let next = 0;
  for (const code of codes) {
    // Words and codes both come in order: skip the words that end before this code; the nearest is that one or the
    // one before it.
    while (next < words.length && words[next]!.end <= code.start) next++;
    const after = words[next];
    const before = words[next - 1];
    const distance = Math.min(
      after ? Math.max(0, after.start - code.end) : Infinity,
      before ? Math.max(0, code.start - before.end) : Infinity,
    );
    if (distance > NEAR) continue;
    const subject = code.end <= subjectEnd;
    if (!best || (subject && !best.subject) || (subject === best.subject && distance < best.distance)) {
      best = { code: reading.slice(code.start, code.end), subject, distance };
    }
  }
  return best?.code ?? null;
}

/** Every code in the reading, in order, none overlapping another: where two would, the longer, else the first. */
function candidates(reading: string): Span[] {
  const found: Span[] = [];
  for (const match of reading.matchAll(DIGITS)) {
    if (!YEAR.test(match[0])) found.push({ start: match.index, end: match.index + match[0].length });
  }
  for (const match of reading.matchAll(MIXED)) {
    const characters = match[0].replaceAll("-", "");
    if (characters.length < 4 || characters.length > 12 || !/[A-Z]/.test(characters) || !/[0-9]/.test(characters)) continue;
    found.push({ start: match.index, end: match.index + match[0].length });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Span[] = [];
  for (const span of found) {
    const last = kept[kept.length - 1];
    if (last && span.start < last.end) {
      if (span.end - span.start > last.end - last.start) kept[kept.length - 1] = span;
      continue;
    }
    kept.push(span);
  }
  return kept;
}

/**
 * What a code is for: its sender's display name, else its address's domain, on one line with control and format
 * characters taken out, cut to `RECENT_CODE_NAME_MAX` characters with an ellipsis.
 */
export function codeName(from: Address): string {
  const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
  const name = clean(from.name ?? "") || clean(from.email.slice(from.email.lastIndexOf("@") + 1)).toLowerCase();
  const characters = [...name];
  return characters.length <= RECENT_CODE_NAME_MAX ? name : `${characters.slice(0, RECENT_CODE_NAME_MAX - 1).join("").trimEnd()}…`;
}
