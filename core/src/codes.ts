/**
 * The newest one-time code, for the apps' code pill (docs/contract-ai.md, "The newest one-time code"; the owner's
 * request of 2026-11-28): "whenever I'm getting an OTP, I can quickly open the application, see that code on top and
 * do my job". The server finds the code in the mail by fixed rules, never by a model, so the code shown is always
 * one the mail holds word for word. Only a person's devices get it: `GET /v1/codes/recent` and `code.changed`.
 */
import type { Id, IsoTime } from "./domain.ts";

/** How long after its mail arrived a code is shown: five minutes. */
export const RECENT_CODE_MS = 5 * 60_000;

/** The longest `RecentCode.name`, in characters (whole ones, as a person sees them): a longer one ends in "…". */
export const RECENT_CODE_NAME_MAX = 32;

/** The longest `RecentCode.domain`, in characters: a longer one is cut in the middle ("…"), keeping start and suffix. */
export const RECENT_CODE_DOMAIN_MAX = 40;

export interface RecentCode {
  /** The code as the mail has it, word for word: `482913`, `482 913`, `X7K-P2M`, `G-482913`. */
  code: string;
  /**
   * Whether the person let the sender in (since 2026-12-01; an older server leaves it out, and an app then takes it as
   * false). A stranger's code mail reaches the pill when the screening gate let it skip Screening (`code`); then `name`
   * is "" and only `domain` says who it is from, as for a link.
   */
  letIn: boolean;
  /**
   * What it is for: its sender's display name as the mail gives it, on one line, at most `RECENT_CODE_NAME_MAX`
   * characters; "" when the mail gives none, it only repeats the domain ("Quillpad" from quillpad.example), or the
   * sender isn't let in (the re-check of 2026-12-01: a stranger signing as "WhatsApp" showed so). Plain text. **Not
   * verified:** the sender writes it as they like, so an app always shows it with `domain`.
   */
  name: string;
  /**
   * The registrable domain of its From address (`lumen.example`, `quillpad.example`), at most `RECENT_CODE_DOMAIN_MAX`
   * characters. Proved only where the screening gate proved it (a Gmail inbox's code from a sender who isn't let in);
   * otherwise, and always on IMAP, it is what the From address says.
   */
  domain: string;
  threadId: Id;
  inboxId: Id;
  /**
   * When its mail arrived: the earlier of the mail's own time and when the server stored it, so a first sync's old
   * mail never counts as new. A code is shown until `RECENT_CODE_MS` after it.
   */
  receivedAt: IsoTime;
}

/** The longest `RecentLink.host`, in characters: a longer one is cut in the middle ("…"), keeping start and suffix. */
export const RECENT_LINK_HOST_MAX = 40;

/**
 * The newest sign-in link, for the apps' link pill (2026-12-01; the owner's words: "give them a pill like codes instead
 * of codes put the button with link there so user can click on it quick"). Found like a code: by fixed rules, never a
 * model, in mail sorted as a one-time code that arrived in the last five minutes. Only where it can't easily be a trap:
 * an `https` link without a user name, password or port, whose host is the sender's registrable domain or under it,
 * where the mail's provider proved that domain (Gmail's checker, as the screening gate and sender pictures take it),
 * and whose own words say it signs in or confirms an address or an account, in a mail that asks to approve, deny or lock
 * nothing; when unsure, there is none. A secret like a code: only a person's devices get it, never a log, a
 * notification or a model, and the server never fetches it (many work once). **Not guarded:** an open redirect on the
 * proved domain itself; the domain's owner is trusted with its own links.
 */
export interface RecentLink {
  /** The link, as a URL parser writes it: always `https:`. An app opens it as it is; nothing fetches it first. */
  url: string;
  /**
   * The link's host, as the pill shows it ("accounts.lumen.example"): in ASCII, a name in another script as `xn--`,
   * at most `RECENT_LINK_HOST_MAX` characters, cut in the middle. It is `domain` or under it.
   */
  host: string;
  /**
   * What the link's own words say it does: `sign_in` ("Sign in to Lumen", "Log in", "magic link"), or `confirm` an
   * email address, an account or a sign-up ("Confirm my email address", "Activate your account"). The pill says so.
   */
  kind: "sign_in" | "confirm";
  /**
   * Whether nothing doubts it (since the second re-check of 2026-12-01): no words in the mail of an approval, an
   * attempt, a sign-in request, a browser or place, another device (a TV, a terminal, a pairing), an account action,
   * a transfer, something shared or an invitation, and no such word in the link's path or query. The apps open a link
   * in one tap only when it is direct **and** its sender is let in; otherwise a tap opens the mail, as for a stranger.
   * An app takes a missing one as false.
   */
  direct: boolean;
  /**
   * Whether the person let the sender in. A stranger's sign-in mail reaches the pill when the screening gate let it
   * skip Screening (`sign_in`, or `code` beside a code); then `name` is "" and only the proved `domain` says who it is
   * from. The apps may open such a link only after showing the mail (the owner's choice).
   */
  letIn: boolean;
  /** As `RecentCode.name`: the sender's display name, not verified, or "" (always "" while `letIn` is false). */
  name: string;
  /** The sender's registrable domain, which the provider's checker proved. */
  domain: string;
  threadId: Id;
  inboxId: Id;
  /** As `RecentCode.receivedAt`; a link is shown until `RECENT_CODE_MS` after it. */
  receivedAt: IsoTime;
}

/**
 * `GET /v1/codes/recent`: the newest code whose mail arrived in the last five minutes, or null; and the server's time
 * as it answered, so an app whose clock is off still ends the code five minutes after it came by the server's clock.
 * Since 2026-12-01 also the newest sign-in link, or null; an older server leaves `link` out, and an older app ignores it.
 * The two are chosen apart: `code` is the newest code whatever links came after, so an older app still shows it. An app
 * shows the newer of the two, and the code when they came at once.
 */
export interface RecentCodeAnswer {
  code: RecentCode | null;
  link?: RecentLink | null;
  now: IsoTime;
}
