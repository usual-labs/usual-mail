/**
 * An answer the server's AI writes when a person asks for one (docs/contract-drafting.md; the owner's order of
 * 2026-12-23): from the conversation, what the person typed or said, and how they write in that inbox. The server saves
 * and sends nothing: an app puts the words in front of the person, who changes and sends them.
 */
import type { AiState } from "./ai.ts";
import type { Id } from "./domain.ts";

/** The most of the person's own words one ask takes. */
export const DRAFT_POINTS_LIMIT = 4_000;
/** The most of a conversation's text one ask sends, over all of its messages. */
export const DRAFT_THREAD_TEXT_LIMIT = 8_000;
/** The most mails of the person's own it reads for how they write, and how much of one and of all of them. */
export const DRAFT_SAMPLES_MAX = 8;
export const DRAFT_SAMPLE_LIMIT = 800;
export const DRAFT_SAMPLES_TEXT_LIMIT = 4_000;

export interface DraftAskInput {
  threadId: Id;
  /**
   * The message to answer, of that thread. Default: its newest one from somebody else, or the newest. One the inbox
   * itself wrote gets a nudge: a short mail that asks for the answer it never got.
   */
  messageId?: Id;
  /** What the person typed so far, or what they want said, in their own words. */
  points?: string;
  /**
   * True: they said `points` aloud, and their device wrote them down: loose thoughts, in the order they came, with words
   * it may have misheard. The answer then says what they meant. Default: they typed them. Only for a server that says
   * `ServerInfo.spokenDrafts`; an older one refuses the field.
   */
  spoken?: boolean;
  /** The person's time zone (IANA), for what "tomorrow" means. Default: the server's. */
  tz?: string;
}

export interface DraftAskResult {
  /** The words of the answer, plain text, without the inbox's signature. Empty when there is none: `detail` says why. */
  text: string;
  /** The places in `text` left open for something only the person knows, as they stand there: "[price]". */
  gaps: string[];
  /** What the person should look at before sending, each a short sentence: what the answer decided for them. */
  check: string[];
  /** Other answers they may want instead, a few words each: "Say no". One sent back in `points` asks for it. */
  instead: string[];
  /** How many mails the person sent from this inbox it read for how they write. */
  sentRead: number;
  /** How the service answered this ask: `working` when it did. Anything else, and `detail` says why. */
  ai: AiState;
  detail?: string;
}
