// The sign-in link the pill offers (docs/contract-ai.md, "The newest sign-in link"; the owner's request of 2026-12-01:
// "give them a pill like codes instead of codes put the button with link there so user can click on it quick"). Found
// by fixed rules, never a model, in mail already sorted as a one-time code, and only where it can't easily be a trap.
// Narrowed after the review of 2026-12-01, which found links that do the opposite of signing in ("Deny this sign-in",
// "Approve sign-in", "Confirm account deletion") taken for one:
//
// - `https`, with no user name, password, port or final dot, at most 2,048 characters as a URL parser writes it;
// - its host is the sender's registrable domain or under it, where the provider's checker proved that domain (the
//   caller's `proved`, as the screening gate and sender pictures take it); without one, no link;
// - in HTML, the link's own words (its text and its pictures' alt words) sign in ("Sign in to Lumen", "Log in", "magic
//   link") or confirm an email, an address, an account or a sign-up, as the gate's evidence has it ("Confirm my email
//   address", "Activate your account"), and say nothing that leads elsewhere (deny, approve, lock, block, delete, cancel,
//   change, unsubscribe and the like). Words before a link never make it one: they may be another person's, quoted in a
//   platform's notice;
// - in a mail of plain text only, its line and the line before say so, with nothing that leads elsewhere in the 60
//   characters nearest it, and it is the mail's only link under the domain;
// - one such link, the same written twice being one;
// - and the mail asks to approve, deny, lock or delete nothing, nor names a new device or a transfer.
//
// When unsure, there is none. The link is a secret, like a code: nothing here logs it, and nothing fetches it (many
// work once). Everything is read in one pass, in bounded slices, as this runs under the server's lock.

import { RECENT_LINK_HOST_MAX, type RecentLink } from "@usualmail/core";

export interface FoundLink {
  /** As a URL parser writes it. */
  url: string;
  /** Its host as the pill shows it, at most `RECENT_LINK_HOST_MAX` characters, cut in the middle. */
  host: string;
  kind: RecentLink["kind"];
}

/** The most of the HTML and of the text read. */
const HTML_READ = 200_000;
const TEXT_READ = 20_000;
/** How much of a plain-text line before a link is read for its words, in characters. */
const BEFORE_READ = 160;
/** How much of that, nearest the link, may say nothing that leads elsewhere. */
const NEAR_READ = 60;
/** How much HTML after an anchor's opening tag is read for its own words. */
const WORDS_READ = 1_200;
/** The longest link taken. */
const URL_MAX = 2_048;

/** Any of the phrases, whole, in any case, a space standing for up to three spaces or hyphens, or none (as the gate's). */
function phrases(list: readonly string[]): RegExp {
  const alternatives = list.map((phrase) => phrase.split(" ").join("[\\s-]{0,3}"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})(?![\\p{L}\\p{N}])`, "iu");
}

/** Words that sign in: the gate's ("sign in", "log in", "magic link"), and German, Spanish and French ones. */
const SIGN_IN = phrases([
  "sign in", "sign on", "log in", "log on", "magic link", "anmelden", "einloggen", "iniciar sesi[oó]n", "se connecter",
]);
/** Words that confirm, which count only beside what is confirmed (`CONFIRMED`), as the gate's evidence has it. */
const CONFIRM = phrases([
  "confirm", "confirmation", "verify", "verification", "activate", "activation", "validate", "best[äa]tigen",
  "best[äa]tigung", "verifizieren", "aktivieren", "confirmar", "verificar", "activar", "confirmer", "v[ée]rifier", "activer",
]);
const CONFIRMED = phrases([
  "e mail", "email", "address", "account", "sign up", "registration", "subscription", "adresse", "konto", "registrierung",
  "correo", "cuenta", "registro", "direcci[oó]n", "compte", "inscription",
]);

/** A link's own words that lead elsewhere than signing in or confirming an address: never the pill's. */
const ELSEWHERE = phrases([
  "unsubscribe", "opt out", "preferences", "preference", "privacy", "terms", "policy", "policies", "help", "support",
  "contact", "report", "abmelden", "abbestellen", "datenschutz", "impressum", "not you", "not me", "it was me",
  "this was me", "it is me", "it's me", "this is me", "wasn't me", "wasn't you", "weren't you", "was not me",
  "didn't request", "didn't ask", "didn't try", "secure your", "reset", "change", "learn more", "view in", "view online",
  "open in", "deny", "denied", "block", "lock", "stop", "revoke", "decline", "reject", "disable", "remove", "delete",
  "deletion", "close", "cancel", "canceled", "cancelled", "cancellation", "approve", "approval", "allow", "authorize",
  "authorise", "authorization", "authorisation", "grant", "new device", "another device", "transfer", "payment", "pay",
]);

/**
 * Words anywhere in the mail that make any link in it unsure: a request to approve or deny a sign-in from elsewhere (one
 * tap would approve an attacker's), to lock, block or delete, a new device, a transfer.
 */
const UNSURE = phrases([
  "approve", "deny", "lock", "block", "delete", "deletion", "transfer", "authorize", "authorise", "grant access",
  "new device", "another device", "another computer", "was this you", "is this you", "was it you", "trying to sign in",
  "trying to log in",
]);

/** The longest opening tag read. */
const TAG_MAX = 4_096;
/** Each attribute of a tag: its name, and its value quoted either way or bare. */
const ATTRIBUTE = /\s([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gu;

/** A link in plain text. */
const TEXT_URL = /https?:\/\/[^\s<>"'`{}|\\^[\]]+/giu;

interface Candidate {
  raw: string;
  kind: RecentLink["kind"];
}

/**
 * The one sign-in link in a message, or null. `proved` is the sender's registrable domain where the provider's checker
 * proved it (lower-case ASCII), or null: then there is none. `text` and `html` are the message's as stored.
 */
export function findLink(text: string | null, html: string | null, proved: string | null): FoundLink | null {
  if (!proved) return null;
  const htmlRead = html ? html.slice(0, HTML_READ) : "";
  const textRead = text ? text.slice(0, TEXT_READ) : "";
  if (UNSURE.test(htmlRead ? visible(htmlRead) : "") || UNSURE.test(words(textRead))) return null;
  // With HTML, the text is its other form: the person sees the HTML, so only its links count.
  const candidates = htmlRead ? fromHtml(htmlRead) : fromText(textRead, proved);
  const chosen = distinct(candidates, proved);
  if (chosen.size !== 1) return null;
  const [url, kind] = [...chosen.values()][0]!;
  return { url: url.href, host: shortHost(url.hostname), kind };
}

/** The links that may be opened, by what a URL parser writes, each with its kind. */
function distinct(candidates: Candidate[], proved: string): Map<string, [URL, RecentLink["kind"]]> {
  const found = new Map<string, [URL, RecentLink["kind"]]>();
  for (const candidate of candidates) {
    const url = acceptable(candidate.raw, proved);
    if (url && !found.has(url.href)) found.set(url.href, [url, candidate.kind]);
  }
  return found;
}

/** The link as a URL, when it may be opened from the pill: https, no user name, password, port or final dot, under `proved`. */
function acceptable(raw: string, proved: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > URL_MAX) return null;
  // A final dot ("lumen.example.") is neither the domain nor under it, so it is refused here as the apps refuse it.
  const host = url.hostname;
  return host === proved || host.endsWith(`.${proved}`) ? url : null;
}

/** What a link's own words say it does, or null: sign in, or confirm an address or an account; never one leading elsewhere. */
function kindOf(own: string): RecentLink["kind"] | null {
  if (ELSEWHERE.test(own)) return null;
  if (SIGN_IN.test(own)) return "sign_in";
  return CONFIRM.test(own) && CONFIRMED.test(own) ? "confirm" : null;
}

/** Each anchor with an `href` whose own words (text and pictures' alt words) sign in or confirm. */
function fromHtml(read: string): Candidate[] {
  const lower = read.toLowerCase();
  // Where every anchor closes, found once and walked in step, so a mail of anchors never closed is still one pass.
  const closes: number[] = [];
  for (let at = lower.indexOf("</a"); at !== -1; at = lower.indexOf("</a", at + 3)) closes.push(at);
  let next = 0;
  const found: Candidate[] = [];
  for (const { tag, end } of tags(read, "a")) {
    const href = attribute(tag, "href");
    if (href === null) continue;
    while (next < closes.length && closes[next]! < end) next++;
    const inside = read.slice(end, Math.min(closes[next] ?? read.length, end + WORDS_READ));
    const alts = [...tags(inside, "img")].map((image) => attribute(image.tag, "alt") ?? "").join(" ");
    const kind = kindOf(`${visible(inside)} ${decode(alts)}`);
    if (kind) found.push({ raw: decode(href), kind });
  }
  return found;
}

/**
 * Each opening tag of an element named `name`, read as a browser reads one: quoted attribute values whole, so a `>` in
 * one doesn't end the tag. One pass: a tag cut short by a `<` outside quotes is broken and the next is read from there;
 * an unclosed quote reads on to the tag's limit, and the next tag from there (what lies inside it is its value).
 */
function* tags(read: string, name: string): Generator<{ tag: string; end: number }> {
  const lower = read.toLowerCase();
  const open = `<${name}`;
  let at = lower.indexOf(open);
  while (at !== -1) {
    const after = read[at + open.length];
    if (after === undefined || !/\s/u.test(after)) {
      at = lower.indexOf(open, at + open.length);
      continue;
    }
    const limit = Math.min(read.length, at + TAG_MAX);
    let quote: string | null = null;
    let i = at + open.length;
    for (; i < limit; i++) {
      const ch = read[i]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">" || ch === "<") {
        break;
      }
    }
    if (i < limit && read[i] === ">") {
      yield { tag: read.slice(at, i + 1), end: i + 1 };
      at = lower.indexOf(open, i + 1);
    } else {
      at = i >= read.length ? -1 : lower.indexOf(open, Math.max(i, at + open.length));
    }
  }
}

/** A tag's attribute by name, read as a browser reads attributes, or null. */
function attribute(tag: string, name: string): string | null {
  for (const match of tag.matchAll(ATTRIBUTE)) {
    if (match[1]!.toLowerCase() === name) return match[2] ?? match[3] ?? match[4] ?? "";
  }
  return null;
}

/**
 * In plain text, each link whose line, and the line before, sign in or confirm within 160 characters, with nothing that
 * leads elsewhere in the 60 nearest; and only when it is the mail's only link under the domain.
 */
function fromText(read: string, proved: string): Candidate[] {
  const all: string[] = [];
  const found: Candidate[] = [];
  for (const match of read.matchAll(TEXT_URL)) {
    const raw = match[0].replace(/[.,;:!?)\]}'"»]+$/u, "");
    all.push(raw);
    const lines = read.slice(Math.max(0, match.index - BEFORE_READ), match.index).split("\n");
    const before = words(lines.slice(-2).join(" "));
    if (ELSEWHERE.test(before.slice(-NEAR_READ))) continue;
    const kind = SIGN_IN.test(before) ? "sign_in" : CONFIRM.test(before) && CONFIRMED.test(before) ? "confirm" : null;
    if (kind) found.push({ raw, kind });
  }
  return distinct(all.map((raw) => ({ raw, kind: "sign_in" })), proved).size === 1 ? found : [];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Character references made characters: `&amp;` in an `href` is `&`. */
function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/giu, (whole, name: string) => {
    if (name[0] === "#") {
      const point = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** Words as a person reads them: format characters (a zero-width space inside "Un​subscribe") out, on one line. */
function words(text: string): string {
  return text.replace(/\p{Cf}/gu, "").replace(/\s+/gu, " ");
}

/** HTML as the words a person sees, on one line: tags out, references made characters, format characters out. */
function visible(fragment: string): string {
  return words(decode(fragment.replace(/<[^>]*>?/gu, " "))).trim();
}

/** A host at most `RECENT_LINK_HOST_MAX` characters, cut in the middle so its start and its domain both show. */
function shortHost(host: string): string {
  if (host.length <= RECENT_LINK_HOST_MAX) return host;
  const head = Math.floor((RECENT_LINK_HOST_MAX - 1) / 2);
  return `${host.slice(0, head)}…${host.slice(-(RECENT_LINK_HOST_MAX - 1 - head))}`;
}
