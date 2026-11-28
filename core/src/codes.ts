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
   * What it is for: its sender's display name as the mail gives it, on one line, at most `RECENT_CODE_NAME_MAX`
   * characters; "" when the mail gives none or it only repeats the domain ("Quillpad" from quillpad.example). Plain
   * text. **Not verified:** the sender writes it as they like, so an app always shows it with `domain`.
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

/**
 * `GET /v1/codes/recent`: the newest code whose mail arrived in the last five minutes, or null; and the server's time
 * as it answered, so an app whose clock is off still ends the code five minutes after it came by the server's clock.
 */
export interface RecentCodeAnswer {
  code: RecentCode | null;
  now: IsoTime;
}
