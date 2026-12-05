/**
 * The corrections log (the owner's request of 2026-12-05: "mark these mistakes when the human fixes them … after a month
 * we can take a retrospective look at what the human changed, so we can update our algorithm or prompts"): one row each
 * time a person, their agent or the mailbox overrides what the server's AI decided, with what the AI had said, what it
 * became, and the model and prompt version that said it. Ids and the AI's own values only, never mail. Person only
 * (docs/contract-ai.md, "Corrections").
 */
import type { Actor, Category, Id, IsoTime } from "./domain.ts";
import type { TaskDue, TaskKind } from "./tasks.ts";

/**
 * What kind of mistake: the AI's task that was no task (`task_false`: "Not a task"), a task it missed (`task_missed`:
 * "Add to Tasks" where it read none), a task it read wrong (`task_changed`: another kind, action or date), or a
 * category it decided that was moved to another (`category`).
 */
export type CorrectionKind = "task_false" | "task_missed" | "task_changed" | "category";
export const CORRECTION_KINDS = ["task_false", "task_missed", "task_changed", "category"] as const satisfies readonly CorrectionKind[];

/** Who corrected it: the person's device, an outside agent, or the mailbox (a label changed in Gmail, read back). */
export type CorrectionBy = "person" | "agent" | "mailbox";

/** A task as the log keeps it: the AI's words and date, or what a person or agent gave. */
export interface CorrectionTask {
  kind: TaskKind;
  action: string | null;
  due: TaskDue | null;
}

/** A value on either side of a correction: a task (null: none), or a category. */
export type CorrectionValue = { task: CorrectionTask | null } | { category: Category };

/** One correction. */
export interface Correction {
  id: Id;
  at: IsoTime;
  inboxId: Id;
  threadId: Id;
  kind: CorrectionKind;
  by: CorrectionBy;
  /** The person's device or the agent; absent for the mailbox. */
  actor?: Actor;
  /** The thread's category when it was corrected. */
  category: Category;
  /** What the AI had said, kept as it was then: `{ task: null }` for a task it missed. */
  ai: CorrectionValue;
  /** What it became. */
  to: CorrectionValue;
  /** The model that said it, when known. */
  model: string | null;
  /** The version of the words it was asked with (`TASK_PROMPT_VERSION`, `CATEGORY_PROMPT_VERSION` on the server). */
  prompt: string | null;
}

/** What `GET /v1/corrections` takes. Times are ISO; `since` defaults to 30 days back. */
export interface CorrectionsQuery {
  since?: IsoTime;
  until?: IsoTime;
  inboxId?: Id;
  cursor?: string;
  /** Default 200, at most 1,000. */
  limit?: number;
}

/** How many of each, for a review to start from numbers. Pairs and domains most first. */
export interface CorrectionsSummary {
  total: number;
  byKind: Record<CorrectionKind, number>;
  /** For category corrections: from the AI's category to the new one. */
  byCategoryPair: Array<{ from: Category; to: Category; count: number }>;
  /** By the domain of the thread's sender, while the thread is still held (else "unknown"). */
  bySenderDomain: Array<{ domain: string; count: number }>;
  /** By model and prompt version. */
  byModel: Array<{ model: string | null; prompt: string | null; count: number }>;
}

/** The corrections in a period, newest first, with the summary of the whole period (not only the page). */
export interface CorrectionsAnswer {
  since: IsoTime;
  until: IsoTime;
  items: Correction[];
  nextCursor?: string;
  summary: CorrectionsSummary;
}

/** How long corrections are kept, and the most kept: old ones go first. */
export const CORRECTIONS_KEPT_DAYS = 365;
export const CORRECTIONS_KEPT_MAX = 20_000;
