// The sign-in link the pill offers (docs/contract-ai.md, "The newest one-time code"; the owner's request of 2026-12-01:
// "give them a pill like codes instead of codes put the button with link there so user can click on it quick"). Found
// by fixed rules, never a model, in mail already sorted as a one-time code, and only where it can't easily be a trap:
//
// - `https`, with no user name, password or port, at most 2,048 characters as a URL parser writes it;
// - its host is the sender's registrable domain or under it, where the provider's checker proved that domain (the
//   caller's `proved`, as the screening gate and sender pictures take it); without one, no link;
// - its own words sign in or confirm ("Sign in to Lumen", "Confirm my email"), or the words just before it do ("Use the
//   button below to sign in", then "Continue"), and its own words don't unsubscribe, reset, report or lead elsewhere;
// - one such link: of two different ones whose own words sign in, or (with none) of two near such words, none.
//
// The link is a secret, like a code: nothing here logs it, and nothing fetches it (many work once). Everything is read
// in one pass, in bounded slices, as this runs under the server's lock.

import { RECENT_LINK_HOST_MAX } from "@usualmail/core";

export interface FoundLink {
  /** As a URL parser writes it. */
  url: string;
  /** Its host as the pill shows it, at most `RECENT_LINK_HOST_MAX` characters, cut in the middle. */
  host: string;
}

/** The most of the HTML and of the text read. */
const HTML_READ = 200_000;
const TEXT_READ = 20_000;
/** How much visible text before a link is read for its words, in characters. */
const BEFORE_READ = 160;
/** How much of that, nearest the link, may not say it leads elsewhere. */
const NEAR_READ = 60;
/** How much HTML around a link is read to find those words, and the link's own. */
const HTML_AROUND = 1_200;
/** The longest link taken. */
const URL_MAX = 2_048;

/** Words that sign in or confirm, whole, in any case: English, German, Spanish and French. */
const SIGN_IN = /(?<![\p{L}\p{N}])(?:sign[\s-]?in|sign[\s-]?on|log[\s-]?in|log[\s-]?on|magic[\s-]link|confirm\p{L}*|verify|verification|authenticat\p{L}*|anmeld\p{L}*|einlogg\p{L}*|best[äa]tig\p{L}*|verifizier\p{L}*|iniciar\s+sesi[oó]n|confirmar|verificar|se\s+connecter|connexion|confirmer|v[ée]rifier)(?![\p{L}\p{N}])/iu;

/** Words of a link that leads elsewhere than signing in: never the pill's, whatever is near. */
const ELSEWHERE = /(?<![\p{L}\p{N}])(?:unsubscribe|opt[\s-]?out|preferences?|privacy|terms|polic(?:y|ies)|help|support|contact|report|abmelden|abbestellen|datenschutz|impressum|not\s+you|(?:was|were)n'?t\s+(?:me|you)|didn'?t\s+(?:request|ask|try)|secure\s+your|reset|change\s+your|learn\s+more|view\s+(?:it\s+)?(?:in|online|this)|browser|cancel)(?![\p{L}\p{N}])/iu;

/** An anchor's opening tag, and its `href`. */
const ANCHOR = /<a\s[^>]*>/giu;
const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/iu;

/** A link in plain text. */
const TEXT_URL = /https?:\/\/[^\s<>"'`{}|\\^[\]]+/giu;

interface Candidate {
  raw: string;
  /** Its own words sign in or confirm. */
  own: boolean;
}

/**
 * The one sign-in link in a message, or null. `proved` is the sender's registrable domain where the provider's checker
 * proved it (lower-case ASCII), or null: then there is none. `text` and `html` are the message's as stored.
 */
export function findLink(text: string | null, html: string | null, proved: string | null): FoundLink | null {
  if (!proved) return null;
  const candidates = [...(html ? fromHtml(html) : []), ...(text ? fromText(text) : [])];
  const own = distinct(candidates.filter((candidate) => candidate.own), proved);
  if (own.size > 1) return null;
  const chosen = own.size === 1 ? own : distinct(candidates.filter((candidate) => !candidate.own), proved);
  if (chosen.size !== 1) return null;
  const url = [...chosen.values()][0]!;
  return { url: url.href, host: shortHost(url.hostname) };
}

/** The links that may be opened, by what a URL parser writes. */
function distinct(candidates: Candidate[], proved: string): Map<string, URL> {
  const found = new Map<string, URL>();
  for (const candidate of candidates) {
    const url = acceptable(candidate.raw, proved);
    if (url) found.set(url.href, url);
  }
  return found;
}

/** The link as a URL, when it may be opened from the pill: https, no user name, password or port, under `proved`. */
function acceptable(raw: string, proved: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > URL_MAX) return null;
  const host = url.hostname.replace(/\.$/u, "");
  return host === proved || host.endsWith(`.${proved}`) ? url : null;
}

/** Each anchor with an `href`: its own words, and whether they or the words just before it sign in or confirm. */
function fromHtml(html: string): Candidate[] {
  const read = html.slice(0, HTML_READ);
  const lower = read.toLowerCase();
  // Where every anchor closes, found once and walked in step, so a mail of anchors never closed is still one pass.
  const closes: number[] = [];
  for (let at = lower.indexOf("</a"); at !== -1; at = lower.indexOf("</a", at + 3)) closes.push(at);
  let next = 0;
  const found: Candidate[] = [];
  for (const match of read.matchAll(ANCHOR)) {
    const href = HREF.exec(match[0]);
    if (!href) continue;
    const start = match.index;
    const end = start + match[0].length;
    while (next < closes.length && closes[next]! < end) next++;
    const close = Math.min(closes[next] ?? read.length, end + HTML_AROUND);
    const words = visible(read.slice(end, close));
    const before = visible(read.slice(Math.max(0, start - HTML_AROUND), start)).slice(-BEFORE_READ);
    const candidate = judge(decode(href[1] ?? href[2] ?? href[3] ?? ""), words, before);
    if (candidate) found.push(candidate);
  }
  return found;
}

/** Each link in the text, with the words before it on its line and the line before. */
function fromText(text: string): Candidate[] {
  const read = text.slice(0, TEXT_READ);
  const found: Candidate[] = [];
  for (const match of read.matchAll(TEXT_URL)) {
    const raw = match[0].replace(/[.,;:!?)\]}'"»]+$/u, "");
    const lines = read.slice(Math.max(0, match.index - BEFORE_READ), match.index).split("\n");
    const before = lines.slice(-2).join(" ");
    const candidate = judge(raw, "", before);
    if (candidate) found.push(candidate);
  }
  return found;
}

/** A link worth weighing: its own words sign in, or the words just before it do; never one that leads elsewhere. */
function judge(raw: string, words: string, before: string): Candidate | null {
  if (ELSEWHERE.test(words)) return null;
  if (SIGN_IN.test(words)) return { raw, own: true };
  if (SIGN_IN.test(before) && !ELSEWHERE.test(before.slice(-NEAR_READ))) return { raw, own: false };
  return null;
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

/** HTML as the words a person sees, on one line: tags out, references made characters. */
function visible(fragment: string): string {
  return decode(fragment.replace(/<[^>]*>?/gu, " ")).replace(/\s+/gu, " ").trim();
}

/** A host at most `RECENT_LINK_HOST_MAX` characters, cut in the middle so its start and its domain both show. */
function shortHost(host: string): string {
  if (host.length <= RECENT_LINK_HOST_MAX) return host;
  const head = Math.floor((RECENT_LINK_HOST_MAX - 1) / 2);
  return `${host.slice(0, head)}…${host.slice(-(RECENT_LINK_HOST_MAX - 1 - head))}`;
}
