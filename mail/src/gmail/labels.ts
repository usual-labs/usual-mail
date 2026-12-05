/**
 * Gmail labels for the filed categories, Screening, the stacks, a snooze and an open task, created on demand under
 * "Usual Mail/", and the reverse mapping from a message's label ids to Usual Mail's placement. Notifications' label is
 * renamed in place from its name before 2026-12-05 ("Usual Mail/Notifications") to today's ("Usual Mail/Updates"), so
 * mail already labelled keeps it with nothing relabelled; while both exist, both read as notifications.
 */
import { FILED_CATEGORIES, STACKS, type ProviderPlacement } from "@usualmail/core";
import { GmailApiError, type GmailClient } from "./client.ts";
import { COST } from "./limits.ts";
import { DEFAULT_NAMES, FILINGS, LEGACY_NAMES, type Filing, type Names } from "../names.ts";

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
}

export type LabelKey = Filing | (typeof STACKS)[number] | "snoozed" | "tasks";

/**
 * The label ids that exist, by what they hold, and `notification_old`: notifications' label under its name before
 * 2026-12-05, while it exists beside today's (a person made "Usual Mail/Updates" first) or the rename was refused.
 */
export type LabelIds = Partial<Record<LabelKey | "notification_old", string>>;

/** How the rename of notifications' label went in this book: done or not needed, refused (with Gmail's words), or not tried yet. */
export type RenameState = { done: true } | { refused: string } | null;

export class LabelBook {
  readonly client: GmailClient;
  readonly names: Names;
  #byName: Map<string, GmailLabel> | undefined;
  /** Labels Gmail refused to make (an invalid or reserved name), with its words: not asked for again. */
  readonly #refused = new Map<LabelKey, string>();
  #rename: RenameState = null;

  constructor(client: GmailClient, names: Names) {
    this.client = client;
    this.names = names;
  }

  /** How the rename of notifications' label went (`#renameOnce`), for the provider's log and the tests. */
  get rename(): RenameState {
    return this.#rename;
  }

  /** Forget what was listed, so the next lookup asks Gmail again. */
  reset(): void {
    this.#byName = undefined;
  }

  async #load(): Promise<Map<string, GmailLabel>> {
    if (this.#byName) return this.#byName;
    const result = await this.client.request<{ labels?: GmailLabel[] }>("GET", "/labels", { cost: COST.labelsList });
    const byName = new Map((result.labels ?? []).map((label) => [label.name.toLowerCase(), label]));
    this.#byName = byName;
    await this.#renameOnce(byName);
    return byName;
  }

  /** Notifications' label under its name before 2026-12-05, while the book uses today's default for it; else null. */
  #legacyName(): string | null {
    const legacy = LEGACY_NAMES.notification;
    return legacy && this.names.notification === DEFAULT_NAMES.notification && legacy.toLowerCase() !== this.names.notification.toLowerCase() ? legacy : null;
  }

  /**
   * Renames notifications' label in place (`labels.patch` on its id: every message keeps it), once per book: when the
   * old name exists and today's doesn't. A person's own label under today's name is adopted instead, and the old one
   * kept and still read. A refusal leaves the old name in use (written and read) until a later start tries again; a
   * label the person deleted is simply made anew when needed. Idempotent: a start cut off mid-rename finds it done or not.
   */
  async #renameOnce(byName: Map<string, GmailLabel>): Promise<void> {
    if (this.#rename !== null) return;
    const legacy = this.#legacyName();
    const old = legacy ? byName.get(legacy.toLowerCase()) : undefined;
    if (!legacy || !old || byName.has(this.names.notification.toLowerCase())) {
      this.#rename = { done: true };
      return;
    }
    try {
      const renamed = await this.client.request<GmailLabel>("PATCH", `/labels/${encodeURIComponent(old.id)}`, {
        cost: COST.labelsPatch,
        body: { name: this.names.notification },
      });
      byName.delete(legacy.toLowerCase());
      byName.set(this.names.notification.toLowerCase(), { ...old, ...renamed, name: this.names.notification });
      this.#rename = { done: true };
    } catch (error) {
      // Someone made today's name meanwhile (409): list again next time and adopt theirs.
      if (error instanceof GmailApiError && error.status === 409) {
        this.reset();
        this.#rename = null;
        return;
      }
      this.#rename = { refused: (error as Error)?.message ?? String(error) };
    }
  }

  /** The label ids that exist for each category, Screening, stack, the snooze and an open task. Missing ones are absent. */
  async ids(): Promise<LabelIds> {
    const byName = await this.#load();
    const out: LabelIds = {};
    for (const key of [...FILINGS, ...STACKS, "snoozed", "tasks"] as const) {
      const label = byName.get(this.names[key].toLowerCase());
      if (label) out[key] = label.id;
    }
    const legacy = this.#legacyName();
    const old = legacy ? byName.get(legacy.toLowerCase()) : undefined;
    if (old) {
      // Refused: the old name is notifications' label, written and read. Beside today's: read as notifications too.
      if (out.notification === undefined) out.notification = old.id;
      else if (out.notification !== old.id) out.notification_old = old.id;
    }
    return out;
  }

  /**
   * The label id for `key`, or null when Gmail refuses to make it (400: an invalid or reserved name), remembered so it
   * isn't asked for again. For a label the rest of a write can go on without (the snooze). Other failures throw.
   */
  async ensureOrRefused(key: LabelKey): Promise<string | null> {
    if (this.#refused.has(key)) return null;
    try {
      return await this.ensure(key);
    } catch (error) {
      if (!(error instanceof GmailApiError) || error.status !== 400) throw error;
      this.#refused.set(key, error.message);
      return null;
    }
  }

  /**
   * The label id for a category, Screening, a stack, the snooze or an open task, creating the label when it doesn't
   * exist yet. While the rename was refused, notifications' label is the old one.
   */
  async ensure(key: LabelKey): Promise<string> {
    const name = this.names[key];
    const existing = (await this.#load()).get(name.toLowerCase());
    if (existing) return existing.id;
    if (key === "notification") {
      const kept = (await this.ids()).notification;
      if (kept) return kept;
    }
    try {
      const created = await this.client.request<GmailLabel>("POST", "/labels", {
        cost: COST.labelsCreate,
        body: { name, labelListVisibility: "labelShow", messageListVisibility: "show" },
      });
      (await this.#load()).set(name.toLowerCase(), created);
      return created.id;
    } catch (error) {
      // Someone made it meanwhile (Gmail answers 409): list again and use theirs.
      if (!(error instanceof GmailApiError) || error.status !== 409) throw error;
      this.reset();
      const found = (await this.#load()).get(name.toLowerCase());
      if (!found) throw error;
      return found.id;
    }
  }
}

/**
 * What Usual Mail reads from a message's labels, as bits, so a reset can keep many messages' state in the
 * cursor compactly. Gmail can always keep stacks, so a placement from labels has `stack` set or null.
 */
export const STATE_BITS = {
  INBOX: 1,
  UNREAD: 2,
  TRASH: 4,
  SPAM: 8,
  newsletter: 16,
  invoice: 32,
  receipt: 64,
  notification: 128,
  otp: 256,
  screening: 512,
  reply_later: 1024,
  set_aside: 2048,
  snoozed: 4096,
  // Since 2026-12-05: an open task's label, and notifications' label under its old name beside today's. Later bits,
  // so a cursor written before reads as it did.
  tasks: 8192,
  notification_old: 16384,
} as const;

export type StateKey = keyof typeof STATE_BITS;
export const STATE_KEYS = Object.keys(STATE_BITS) as StateKey[];

/**
 * The label id behind each state bit: system labels by name, categories, Screening, stacks and the snooze where their
 * labels exist.
 */
export function stateLabelIds(ids: LabelIds): Partial<Record<StateKey, string>> {
  return { INBOX: "INBOX", UNREAD: "UNREAD", TRASH: "TRASH", SPAM: "SPAM", ...ids };
}

export function stateBits(labelIds: readonly string[], ids: LabelIds): number {
  const has = new Set(labelIds);
  const byKey = stateLabelIds(ids);
  let bits = 0;
  for (const key of STATE_KEYS) if (byKey[key] !== undefined && has.has(byKey[key]!)) bits |= STATE_BITS[key];
  return bits;
}

/**
 * A message's labels in Usual Mail's terms. Gmail keeps every label on a message, so `category` is the filed
 * category whose label it carries (the first in `FILED_CATEGORIES` order if a person added two, with `categories`
 * naming them all) or null, also while it is screened, and `stack` is the stack or null. `snoozed` and `task` are there
 * only while the Snoozed and Tasks labels are. Notifications' old label counts as notifications'.
 */
export function placementFromBits(bits: number): ProviderPlacement {
  const has = (category: (typeof FILED_CATEGORIES)[number]) =>
    (bits & STATE_BITS[category]) !== 0 || (category === "notification" && (bits & STATE_BITS.notification_old) !== 0);
  const categories = FILED_CATEGORIES.filter(has);
  const placement: ProviderPlacement = {
    inInbox: (bits & STATE_BITS.INBOX) !== 0,
    category: categories[0] ?? null,
    screened: (bits & STATE_BITS.screening) !== 0,
    stack: STACKS.find((s) => (bits & STATE_BITS[s]) !== 0) ?? null,
    trashed: (bits & STATE_BITS.TRASH) !== 0,
    spam: (bits & STATE_BITS.SPAM) !== 0,
  };
  if ((bits & STATE_BITS.snoozed) !== 0) placement.snoozed = true;
  if ((bits & STATE_BITS.tasks) !== 0) placement.task = true;
  if (categories.length > 1) placement.categories = categories;
  return placement;
}

export function seenFromBits(bits: number): boolean {
  return (bits & STATE_BITS.UNREAD) === 0;
}

export function placementFromLabels(labelIds: readonly string[], ids: LabelIds): ProviderPlacement {
  return placementFromBits(stateBits(labelIds, ids));
}
