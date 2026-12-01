// The sign-in link the pill offers (docs/contract-ai.md, "The newest sign-in link"; the owner's request of 2026-12-01:
// "give them a pill like codes instead of codes put the button with link there so user can click on it quick"). Found
// by fixed rules, never a model, in mail already sorted as a one-time code, and only where it can't easily be a trap.
// Narrowed after the review of 2026-12-01, which found links that do the opposite of signing in ("Deny this sign-in",
// "Approve sign-in", "Confirm account deletion") taken for one, and again after its re-check (approvals worded around the
// words then refused, a typed title as a link's words, a style sheet's `display: block` refusing ordinary mail):
//
// - `https`, with no user name, password, port or final dot, at most 2,048 characters as a URL parser writes it;
// - its host is the sender's registrable domain or under it, where the provider's checker proved that domain (the
//   caller's `proved`, as the screening gate and sender pictures take it); without one, no link;
// - its path, query and fragment name nothing that leads elsewhere (approve, deny, lock, delete, revoke, cancel,
//   unsubscribe, authorize, grant, transfer, device, unlink, activate and the like), whatever its words;
// - in HTML, the link's own words (its text and its pictures' alt words, at most ten) sign in ("Sign in to Lumen", "Log
//   in", "magic link") or confirm an email, an address, an account or a sign-up, as the gate's evidence has it ("Confirm
//   my email address", "Activate your account"), and say nothing that leads elsewhere (deny, approve, lock, delete,
//   cancel, change, unsubscribe, join, open, accept, sign out, connect and the like). Words before a link never make it
//   one: they may be another person's, quoted in a platform's notice;
// - in a mail of plain text only, its line and the line before say so, with nothing that leads elsewhere in the 60
//   characters nearest it, and it is the mail's only link under the domain;
// - one such link, the same written twice being one, and never one that also stands under words leading elsewhere;
// - and the mail, as a person sees it (no style sheet, script, head or comment; the common "ignore or delete this
//   email" aside), asks to approve, deny, lock or delete nothing, names no attempt, new device or location, no "was
//   this you", no transfer, and shares nothing with or invites the person.
//
// When unsure, there is none. Those lists are lists: a mail worded around all of them can still get through, so the
// apps open a stranger's link only from its mail, and the residue is the contract's. The link is a secret, like a code:
// nothing here logs it, and nothing fetches it (many work once). Everything is read in one pass, in bounded slices, as
// this runs under the server's lock.

import { RECENT_LINK_HOST_MAX, type RecentLink } from "@usualmail/core";
import { withoutBlocks, withoutComments } from "../ai/text.ts";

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
/**
 * The most words a link's own words may have: a longer label is somebody's title or a sentence, not a button. Ten, not
 * eight, so the long buttons sending services write ("Click here to log in with this magic link", nine) still count.
 */
const OWN_WORDS_MAX = 10;

/** Any of the phrases, whole, in any case, a space standing for up to three spaces or hyphens, or none (as the gate's). */
function phrases(list: readonly string[], flags = "iu"): RegExp {
  const alternatives = list.map((phrase) => phrase.split(" ").join("[\\s-]{0,3}"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})(?![\\p{L}\\p{N}])`, flags);
}

/** Words that sign in: the gate's ("sign in", "log in", "magic link"), and German, Spanish and French ones. */
const SIGN_IN = phrases([
  "sign in", "sign on", "log in", "log on", "magic link", "anmelden", "einloggen", "inici(?:ar|a|e) sesi[oó]n",
  "se connecter", "connectez vous", "connexion",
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
  "didn't request", "didn't ask", "didn't try", "secure", "reset", "change", "learn more", "view in", "view online",
  "open", "deny", "denied", "block", "lock", "stop", "revoke", "decline", "reject", "disable", "remove", "delete",
  "deletion", "close", "cancel", "canceled", "cancelled", "cancellation", "approve", "approval", "allow", "authorize",
  "authorise", "authorization", "authorisation", "grant", "new device", "another device", "transfer", "payment", "pay",
  // A platform's own buttons around a name someone typed, and other things to sign in for (the re-check of 2026-12-01).
  "join", "invite", "invited", "invitation", "accept", "share", "shared", "unlink", "log out", "logout", "sign out",
  "signout", "end(?:[\\s-]{1,3}(?:this|the|all|your))?[\\s-]{1,3}sessions?", "switch accounts?", "connect",
  "link (?:an|a|your|this) (?:app|account|device)", "two step", "two factor", "2fa", "mfa", "turn off", "turn on",
  "purchase", "checkout",
]);

/**
 * Words anywhere in the mail that make any link in it unsure: a request to approve or deny a sign-in from elsewhere (one
 * tap would approve an attacker's), to lock, block or delete, a new device, a transfer.
 */
const UNSURE = phrases([
  "approve", "deny", "lock", "block", "delete", "deletion", "transfer", "authorize", "authorise", "grant access",
  "new device", "another device", "another computer", "was this you", "is this you", "was it you",
  // Approvals worded around those (the re-check of 2026-12-01): an attempt, a new place or device, "if this was you".
  "approval", "approving", "authorization", "authorisation", "attempt", "attempts", "attempted",
  "(?:trying|tried|attempting) to (?:sign|log) in(?:to)?", "new location", "unrecogni[sz]ed device", "unknown device",
  "different device", "other device", "this was you", "that was you", "this is you", "was that you", "is that you",
  "on your tv",
  // A platform's notice of something shared or an invitation, whose title someone typed.
  "invited you", "has shared", "shared(?![\\p{L}\\p{N}])[^.!?\\n]{0,120}?(?<![\\p{L}\\p{N}])with you",
  // The same in German, French and Spanish, as far as their sign-in words go.
  "neues ger[äa]t", "nouvel appareil", "nuevo dispositivo", "l[öo]schen", "supprimer", "sperren", "bloquer", "bloquear",
  "genehmigen", "approuver", "aprobar",
]);

/** The aside nearly every sign-in mail ends with ("ignore or delete this email"), which asks to delete nothing. */
const DELETE_THIS_MAIL = phrases([
  "delete this (?:e mail|email|mail|message)", "diese (?:e mail|email|nachricht) l[öo]schen",
  "supprimer (?:cet|ce) (?:e mail|email|courriel|message)",
], "giu");

/**
 * Words in a link's path, query or fragment that lead elsewhere than signing in, as parts of words (`approveLogin`,
 * `/devices`, `deactivate`; "lock" covers block, unblock and unlock): such a link is never the pill's, whatever its own
 * words say. It only ever refuses a link: an account activated at `/activate` gets none (the re-check of 2026-12-01).
 */
const PATH_ELSEWHERE = [
  "approv", "deny", "denie", "reject", "lock", "delet", "remov", "revok", "cancel", "unsubscrib", "authoriz", "authoris",
  "grant", "transfer", "device", "unlink", "activat",
];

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

/** A mail's links that may be its sign-in link, and those that stand under words leading elsewhere. */
interface Read {
  candidates: Candidate[];
  refused: string[];
}

/**
 * The one sign-in link in a message, or null. `proved` is the sender's registrable domain where the provider's checker
 * proved it (lower-case ASCII), or null: then there is none. `text` and `html` are the message's as stored.
 */
export function findLink(text: string | null, html: string | null, proved: string | null): FoundLink | null {
  if (!proved) return null;
  // The HTML as a person sees it: a style sheet, a script, the head and comments are no words of the mail's.
  const shown = html ? withoutComments(withoutBlocks(html.slice(0, HTML_READ))) : "";
  const textRead = text ? text.slice(0, TEXT_READ) : "";
  if (unsure(shown ? visible(shown) : "") || unsure(words(textRead))) return null;
  // With HTML, the text is its other form: the person sees the HTML, so only its links count.
  const { candidates, refused } = shown ? fromHtml(shown) : fromText(textRead, proved);
  const chosen = distinct(candidates, proved, new Set(refused.map(written)));
  if (chosen.size !== 1) return null;
  const [url, kind] = [...chosen.values()][0]!;
  return { url: url.href, host: shortHost(url.hostname), kind };
}

/** Whether a mail's words ask for something a sign-in link mustn't stand beside, its "delete this email" aside apart. */
function unsure(mail: string): boolean {
  return UNSURE.test(mail.replace(DELETE_THIS_MAIL, " "));
}

/** A link as a URL parser writes it, to compare two; as it is when it can't be read. */
function written(raw: string): string {
  try {
    return new URL(raw.trim()).href;
  } catch {
    return raw;
  }
}

/** The links that may be opened, by what a URL parser writes, each with its kind; none that is also `refused`. */
function distinct(candidates: Candidate[], proved: string, refused: ReadonlySet<string> = new Set()): Map<string, [URL, RecentLink["kind"]]> {
  const found = new Map<string, [URL, RecentLink["kind"]]>();
  for (const candidate of candidates) {
    const url = acceptable(candidate.raw, proved);
    if (url && !refused.has(url.href) && !leadsElsewhere(url) && !found.has(url.href)) found.set(url.href, [url, candidate.kind]);
  }
  return found;
}

/** Whether a link's path, query or fragment names something other than signing in (`PATH_ELSEWHERE`), once decoded. */
function leadsElsewhere(url: URL): boolean {
  let rest = `${url.pathname}${url.search}${url.hash}`;
  // Decoded until it stays the same, at most three times, so `%2564elete` reads as "delete" too.
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(rest);
    } catch {
      break;
    }
    if (decoded === rest) break;
    rest = decoded;
  }
  const lower = rest.toLowerCase();
  return PATH_ELSEWHERE.some((part) => lower.includes(part));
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

/**
 * What a link's own words say it does, or null: sign in, or confirm an address or an account; never one leading
 * elsewhere, and never more than `OWN_WORDS_MAX` words.
 */
function kindOf(own: string): RecentLink["kind"] | null {
  if (ELSEWHERE.test(own) || (own.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) > OWN_WORDS_MAX) return null;
  if (SIGN_IN.test(own)) return "sign_in";
  return CONFIRM.test(own) && CONFIRMED.test(own) ? "confirm" : null;
}

/**
 * Each anchor with an `href` whose own words (text and pictures' alt words) sign in or confirm; and each whose own words
 * lead elsewhere, whose link is then never the one.
 */
function fromHtml(read: string): Read {
  const lower = read.toLowerCase();
  // Where every anchor closes, found once and walked in step, so a mail of anchors never closed is still one pass.
  const closes: number[] = [];
  for (let at = lower.indexOf("</a"); at !== -1; at = lower.indexOf("</a", at + 3)) closes.push(at);
  let next = 0;
  const found: Read = { candidates: [], refused: [] };
  for (const { tag, end } of tags(read, "a")) {
    const href = attribute(tag, "href");
    if (href === null) continue;
    while (next < closes.length && closes[next]! < end) next++;
    const inside = read.slice(end, Math.min(closes[next] ?? read.length, end + WORDS_READ));
    const alts = [...tags(inside, "img")].map((image) => attribute(image.tag, "alt") ?? "").join(" ");
    const own = `${visible(inside)} ${decode(alts)}`;
    if (ELSEWHERE.test(own)) found.refused.push(decode(href));
    const kind = kindOf(own);
    if (kind) found.candidates.push({ raw: decode(href), kind });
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
function fromText(read: string, proved: string): Read {
  const all: string[] = [];
  const found: Read = { candidates: [], refused: [] };
  for (const match of read.matchAll(TEXT_URL)) {
    const raw = match[0].replace(/[.,;:!?)\]}'"»]+$/u, "");
    all.push(raw);
    const lines = read.slice(Math.max(0, match.index - BEFORE_READ), match.index).split("\n");
    const before = words(lines.slice(-2).join(" "));
    if (ELSEWHERE.test(before.slice(-NEAR_READ))) {
      found.refused.push(raw);
      continue;
    }
    const kind = SIGN_IN.test(before) ? "sign_in" : CONFIRM.test(before) && CONFIRMED.test(before) ? "confirm" : null;
    if (kind) found.candidates.push({ raw, kind });
  }
  // Counted as links that may be opened at all, whatever their words or path.
  const opened = new Set(all.map((raw) => acceptable(raw, proved)?.href).filter(Boolean));
  return opened.size === 1 ? found : { candidates: [], refused: [] };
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

/**
 * Tags that run on inside a word, as a browser shows them: `De<span>ny</span>` reads "Deny" (the re-check of
 * 2026-12-01). Each runs to its nearest ">" or the end, so a text full of unclosed ones is still one pass.
 */
const INLINE_TAG = /<\/?(?:span|b|i|em|strong|a|font|u|small|sup|sub)(?![\p{L}\p{N}-])[^>]*>?/giu;

/**
 * HTML as the words a person sees, on one line: inline tags out, other tags read as a space, references made
 * characters, format characters out.
 */
function visible(fragment: string): string {
  return words(decode(fragment.replace(INLINE_TAG, "").replace(/<[^>]*>?/gu, " "))).trim();
}

/** A host at most `RECENT_LINK_HOST_MAX` characters, cut in the middle so its start and its domain both show. */
function shortHost(host: string): string {
  if (host.length <= RECENT_LINK_HOST_MAX) return host;
  const head = Math.floor((RECENT_LINK_HOST_MAX - 1) / 2);
  return `${host.slice(0, head)}…${host.slice(-(RECENT_LINK_HOST_MAX - 1 - head))}`;
}
