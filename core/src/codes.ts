/**
 * The newest one-time code, for the apps' code pill (docs/contract-ai.md, "The newest one-time code"; the owner's
 * request of 2026-11-28): "whenever I'm getting an OTP, I can quickly open the application, see that code on top and
 * do my job". The server finds the code in the mail by fixed rules, never by a model, so the code shown is always
 * one the mail holds word for word. Only a person's devices get it: `GET /v1/codes/recent` and `code.changed`.
 */
import type { Id, IsoTime } from "./domain.ts";

/** How long after its mail arrived a code is shown: five minutes. */
export const RECENT_CODE_MS = 5 * 60_000;

/** The longest `RecentCode.name`, in characters: a longer name is cut, ending in an ellipsis. */
export const RECENT_CODE_NAME_MAX = 32;

export interface RecentCode {
  /** The code as the mail has it, word for word: `482913`, `482 913`, `X7K-P2M`, `G-482913`. */
  code: string;
  /**
   * What it is for: its sender's name as the mail gives it (the organisation's or the person's display name), else
   * its sender's domain; one line, at most `RECENT_CODE_NAME_MAX` characters. Plain text.
   */
  name: string;
  threadId: Id;
  inboxId: Id;
  /**
   * When its mail arrived: the earlier of the mail's own time and when the server stored it, so a first sync's old
   * mail never counts as new. A code is shown until `RECENT_CODE_MS` after it.
   */
  receivedAt: IsoTime;
}

/** `GET /v1/codes/recent`: the newest code whose mail arrived in the last five minutes, or null. */
export interface RecentCodeAnswer {
  code: RecentCode | null;
}
