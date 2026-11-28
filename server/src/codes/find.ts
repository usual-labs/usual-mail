// The code the pill shows (docs/contract-ai.md, "The newest one-time code"), found in the mail by fixed rules, never by
// a model, so it is always one the mail holds word for word. It reads what the screening gate reads (gate.ts): the
// subject, at most 1,000 characters, then the text as a model reads it (`modelText`: made from the HTML when needed,
// links cut to their site), at most 4,000. It takes more than the gate does (four and five digits, codes of capital
// letters and digits, more words for a code), since it only shows mail already sorted as a code; but every code must
// stand within 80 characters of a word for one, and a mail with none shows nothing: it never guesses.
//
// Every pattern is linear and each runs once over the reading; the nearest word is found in the same pass (0.1.3's
// lesson: each code against every word took minutes on a crafted message), and what is read around a code is a few
// characters, because this runs under the server's lock.

import { CATEGORIZE_TEXT_LIMIT, RECENT_CODE_DOMAIN_MAX, RECENT_CODE_NAME_MAX, type Address } from "@usualmail/core";
import { ISO_4217_MINOR_UNITS } from "../ai/currencies.ts";
import { modelText } from "../ai/text.ts";
import { asciiHost } from "../avatars/host.ts";
import type { SuffixList } from "../avatars/suffixes.ts";

/**
 * The words that name a code, whole, in any case: the gate's ("code", "codes", "passcode", "one-time", "otp",
 * "verification", "verify"), any word ending in "code" ("Bestätigungscode", "Sicherheitscode"), and "pin", "2fa",
 * "mfa", "authentication", "password", "Passwort", "Kennwort" (and "Einmalpasswort", "Einmalkennwort"), "TAN",
 * "mTAN", "pushTAN" (with "TAN" in capitals only), "código", "verificación". Display only: the gate's list is narrower.
 */
const CODE_WORD = /(?<![\p{L}\p{N}])(?:\p{L}*codes?|one-time|otp|verification|verificaci[oó]n|verify|pin|2fa|mfa|authentication|password|(?:einmal)?passwort|(?:einmal)?kennwort|c[oó]digos?|(?:m|push|sms|chip|photo)?tan)(?![\p{L}\p{N}])/giu;

/**
 * Codes that are no one-time code, as a word ending in "code" ("postcode", "Strichcode") or the word before "code"
 * ("zip code", "QR-Code", "promo code", "error code"), and a code no longer good ("old code", "previous code"): such a
 * "code" names nothing here.
 */
const OTHER_CODES = new Set([
  "zip", "post", "postal", "area", "country", "promo", "discount", "voucher", "coupon", "gift", "gutschein", "rabatt",
  "aktions", "qr", "bar", "strich", "short", "dress", "source", "en", "de", "uni", "geo", "op", "error", "fehler",
  "status", "tax", "sort", "invite", "referral", "tracking", "product", "colour", "color", "dial", "old", "previous",
  "former", "alter", "alte", "alten", "vorherige", "vorheriger", "vorherigen", "anterior",
]);

/** Nothing a code stands next to: a letter or digit, or a sign that makes it part of an amount, a link or a number. */
const BEFORE = String.raw`(?<![\p{L}\p{N}#+$€£¥.,/:_=?&@%\-])`;
const AFTER = String.raw`(?![\p{L}\p{N}_%€$£¥]|[.,/:\-][\p{L}\p{N}])`;

/**
 * Digits, ASCII only: four to eight in a row, or two groups of three or four joined by one space or hyphen (`482 913`,
 * `4829-1375`), with no group of digits joined to them by a space or hyphen on either side (a phone number's parts).
 */
const DIGITS = new RegExp(
  String.raw`${BEFORE}(?<![0-9][ -])(?:[0-9]{3}[ -][0-9]{3}|[0-9]{4}[ -][0-9]{4}|[0-9]{4,8})(?![ -][0-9])${AFTER}`,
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

/** What comes right before a number that is a card's or an amount's, not a code. */
const CARD_BEFORE = /(?:ending(?:\s+in)?|endet\s+(?:auf|mit)|last\s+(?:4|four)(?:\s+digits)?|x{3,})[\s:.,#-]*$/iu;
/**
 * A masked card number before four digits (`•••• 4242`, `**** 4242`): bullets or middle dots, or three stars or more,
 * since two are Markdown's bold (`**482913**`, `**Code:** 4829`, the re-checks of 2026-11-28).
 */
const MASK_BEFORE = /(?:[•·]{2,}|\*{3,})[\s:.,#-]*$/u;
/**
 * ISO currency codes that are mostly English words in capitals ("ALL", "TOP"), so after a code with a lower-case word
 * after them they are no amount. Not CAD, TRY, COP and the like: after a number they are an amount, whatever follows
 * ("the 2500 CAD transfer", the re-check of 2026-11-28).
 */
const WORD_CURRENCIES = new Set(["ALL", "TOP"]);
const SYMBOL_BEFORE = /[$€£¥₹₽₩₺₪฿₫]\s*$/u;
const CODE_BEFORE = /(?<![\p{L}\p{N}])([A-Z]{3})\s*$/u;
const AFTER_AMOUNT = /^\s*(?:[$€£¥₹₽₩₺₪฿₫]|([A-Z]{3})(?![\p{L}\p{N}])(\s+\p{Ll})?)/u;

/**
 * Between a word for a code and the code that follows it: "code: 482913", "code is 482913", "Code lautet 482913", and
 * Markdown's bold around the word ("**Code:** 4829", the re-check of 2026-11-28).
 */
const FOLLOWS = /^[\s:=\-–—*]*(?:(?:is|was|ist|lautet|est|es)[\s:=\-–—*]*)?$/iu;

/** How much of the text before a code or a word is read to tell what it is. */
const LOOK = 24;

interface Span {
  start: number;
  end: number;
}

/**
 * The code in a message, or null: of the codes within 80 characters of a word for one, the best by, in turn: following
 * its word directly ("code: …", "code is …"); six characters or more; in the subject; nearest a word; first. So a
 * reference in the subject never beats a code in the text, nor four digits beat six. `text` and `html` are the
 * message's as stored.
 */
export function findCode(subject: string, text: string | null, html: string | null): string | null {
  const head = subject.slice(0, SUBJECT_READ);
  return pickCode(`${head}\n${modelText(text, html).slice(0, CATEGORIZE_TEXT_LIMIT)}`, head.length);
}

/** `findCode` on a reading whose first `subjectEnd` characters are the subject. Exported for the speed tests. */
export function pickCode(reading: string, subjectEnd: number): string | null {
  const words = codeWords(reading);
  if (words.length === 0) return null;
  let best: { span: Span; follows: boolean; long: boolean; subject: boolean; distance: number } | null = null;
  let next = 0;
  for (const span of candidates(reading)) {
    // Words and codes both come in order: skip the words that end before this code; the nearest is that one or the
    // one before it.
    while (next < words.length && words[next]!.end <= span.start) next++;
    const after = words[next];
    const before = words[next - 1];
    const gapBefore = before ? span.start - before.end : Infinity;
    const distance = Math.min(after ? Math.max(0, after.start - span.end) : Infinity, gapBefore);
    if (distance > NEAR) continue;
    const found = {
      span,
      follows: gapBefore <= LOOK && FOLLOWS.test(reading.slice(before!.end, span.start)),
      long: reading.slice(span.start, span.end).replace(/[ -]/g, "").length >= 6,
      subject: span.end <= subjectEnd,
      distance,
    };
    if (!best || better(found, best)) best = found;
  }
  return best ? reading.slice(best.span.start, best.span.end) : null;
}

type Ranked = { follows: boolean; long: boolean; subject: boolean; distance: number };

function better(a: Ranked, b: Ranked): boolean {
  if (a.follows !== b.follows) return a.follows;
  if (a.long !== b.long) return a.long;
  if (a.subject !== b.subject) return a.subject;
  return a.distance < b.distance;
}

/** The words for a code in the reading, in order, without the codes that name no one-time code. */
function codeWords(reading: string): Span[] {
  const words: Span[] = [];
  for (const match of reading.matchAll(CODE_WORD)) {
    const word = match[0];
    const lower = word.toLowerCase();
    if (lower.endsWith("tan") && !word.endsWith("TAN")) continue;
    const kind = /^(.*?)codes?$/u.exec(lower);
    if (kind) {
      const prefix = kind[1]!.replace(/-$/u, "");
      if (prefix && OTHER_CODES.has(prefix)) continue;
      const previous = /(\p{L}+)[\s-]*$/u.exec(reading.slice(Math.max(0, match.index - LOOK), match.index));
      if (!prefix && previous && OTHER_CODES.has(previous[1]!.toLowerCase())) continue;
      // A code of conduct, practice or ethics.
      if (/^\s+of\s+(?:conduct|practice|ethics)(?![\p{L}])/iu.test(reading.slice(match.index + word.length, match.index + word.length + LOOK))) continue;
    }
    words.push({ start: match.index, end: match.index + word.length });
  }
  return words;
}

/** Every code in the reading, in order, none overlapping another: where two would, the longer, else the first. */
function candidates(reading: string): Span[] {
  const found: Span[] = [];
  for (const match of reading.matchAll(DIGITS)) {
    if (YEAR.test(match[0]) || cardOrAmount(reading, match.index, match.index + match[0].length)) continue;
    found.push({ start: match.index, end: match.index + match[0].length });
  }
  for (const match of reading.matchAll(MIXED)) {
    const characters = match[0].replaceAll("-", "");
    if (characters.length < 4 || characters.length > 12 || !/[A-Z]/.test(characters) || !/[0-9]/.test(characters)) continue;
    // A masked card or account number ("Card XX1234", "a/c XX4242"), not a code.
    if (/^X+[0-9]{3,}$/.test(characters)) continue;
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
 * Whether the digits are a card's last four or an amount: right after "ending (in)", "last 4", or a masked card number
 * when they are four digits with no mask after them; or next to a currency's symbol or ISO code ("EUR 1500",
 * "1500 EUR"), across a space, though not an ISO code that is also an English word with a lower-case word after it
 * ("4829 TRY again").
 */
function cardOrAmount(reading: string, start: number, end: number): boolean {
  const before = reading.slice(Math.max(0, start - LOOK), start);
  if (CARD_BEFORE.test(before) || SYMBOL_BEFORE.test(before)) return true;
  // The re-check of 2026-11-28: Markdown's bold (`**482913**`) isn't a mask.
  if (MASK_BEFORE.test(before) && end - start === 4 && !/^\s*[•*·]/u.test(reading.slice(end, end + LOOK))) return true;
  const code = CODE_BEFORE.exec(before)?.[1];
  if (code && ISO_4217_MINOR_UNITS.has(code)) return true;
  const after = AFTER_AMOUNT.exec(reading.slice(end, end + 12));
  if (!after) return false;
  if (after[1] === undefined) return true;
  return ISO_4217_MINOR_UNITS.has(after[1]) && !(WORD_CURRENCIES.has(after[1]) && after[2] !== undefined);
}

/** Whole characters as a person sees them (grapheme clusters), so an emoji or an accent is never cut in two. */
const graphemes = (value: string): string[] =>
  [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].map((part) => part.segment);

/** Format characters taken out of a name (bidirectional controls, a byte order mark), though not the joiners. */
const FORMAT = /(?![‌‍])\p{Cf}/gu;

/**
 * Who a code is from: `domain`, the registrable domain of its From address (by the Public Suffix List; the host itself
 * without one, with control and format characters taken out), at most `RECENT_CODE_DOMAIN_MAX` characters, cut in the
 * middle so its start and its suffix both show; and `name`, its display name on one line,
 * at most `RECENT_CODE_NAME_MAX` characters, or "" when it gives none or only repeats the domain ("Quillpad" from
 * quillpad.example). Neither is proved here: the display name is the sender's own to write, and the domain is proved
 * only where the gate proved it (a Gmail inbox's code that skipped Screening).
 */
export function codeSender(from: Address, suffixes: SuffixList | null): { name: string; domain: string } {
  const email = from.email.trim().toLowerCase();
  const host = email.slice(email.lastIndexOf("@") + 1);
  const full = suffixes?.registrableDomain(host) ?? asciiHost(host) ?? host.replace(/[\p{Cc}\p{Cf}\s]/gu, "");
  const domainCharacters = graphemes(full);
  // Never its start alone nor its end alone: "evil-whatsapp.example" must not read as "…whatsapp.example".
  const head = Math.floor((RECENT_CODE_DOMAIN_MAX - 1) / 2);
  const domain = domainCharacters.length <= RECENT_CODE_DOMAIN_MAX
    ? full
    : `${domainCharacters.slice(0, head).join("")}…${domainCharacters.slice(-(RECENT_CODE_DOMAIN_MAX - 1 - head)).join("")}`;
  const name = (from.name ?? "").replace(/\p{Cc}/gu, " ").replace(FORMAT, "").replace(/\s+/gu, " ").trim();
  // The same but for case and spaces: "Quillpad" repeats quillpad.example, "Lumen Bank" doesn't repeat lumen.example.
  const bare = (value: string) => value.toLowerCase().replace(/\s/gu, "");
  if (!name || [full, host, full.split(".")[0]!].some((part) => bare(part) === bare(name))) return { name: "", domain };
  const characters = graphemes(name);
  return { name: characters.length <= RECENT_CODE_NAME_MAX ? name : `${characters.slice(0, RECENT_CODE_NAME_MAX - 1).join("").trimEnd()}…`, domain };
}
