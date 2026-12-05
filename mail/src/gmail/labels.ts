/**
 * Gmail labels for the filed categories, Screening, the stacks, a snooze and an open task, created on demand under
 * "Usual Mail/", and the reverse mapping from a message's label ids to Usual Mail's placement. Notifications' label is
 * renamed in place from its name before 2026-12-05 ("Usual Mail/Notifications") to today's ("Usual Mail/Updates"), so
 * mail already labelled keeps it with nothing relabelled; while both exist, both read as notifications.
 */
import { FILED_CATEGORIES, STACKS, type NotificationLabelChoice, type NotificationLabelFound, type NotificationLabelRenamed, type ProviderPlacement } from "@usualmail/core";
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
 * 2026-12-05, read as notifications too while both are the server's own (after an older server made the old name again).
 */
export type LabelIds = Partial<Record<LabelKey | "notification_old", string>>;

/**
 * How notifications' label was settled in this book: decided (renamed, made, kept, or given), refused (Gmail's words;
 * the old name used until the provider next opens), or not looked at yet.
 */
export type RenameState = { done: true } | { refused: string } | null;

/** How many times a merge lists the old label again before it gives up without deleting it (`#move`). */
const MERGE_ROUNDS = 5;

export class LabelBook {
  readonly client: GmailClient;
  readonly names: Names;
  #byName: Map<string, GmailLabel> | undefined;
  /** Labels Gmail refused to make (an invalid or reserved name), with its words: not asked for again. */
  readonly #refused = new Map<LabelKey, string>();
  #rename: RenameState = null;
  /** The server's choice for this inbox (`ProviderOptions.notificationLabel`); undefined while undecided. */
  #choice: NotificationLabelChoice | undefined;
  readonly #found: ((found: NotificationLabelFound) => void | Promise<void>) | undefined;
  /** Notifications' label under its name before 2026-12-05 (`LEGACY_NAMES`), with the default names only; else null. */
  readonly #legacy: string | null;

  constructor(client: GmailClient, names: Names, options: { choice?: NotificationLabelChoice; onFound?: (found: NotificationLabelFound) => void | Promise<void> } = {}) {
    this.client = client;
    this.names = { ...names };
    this.#found = options.onFound;
    const legacy = LEGACY_NAMES.notification;
    this.#legacy = legacy && names.notification === DEFAULT_NAMES.notification && legacy.toLowerCase() !== names.notification.toLowerCase() ? legacy : null;
    // A host's own name is used as it is; otherwise the inbox's choice, and the old name while it keeps that.
    this.#choice = this.#legacy ? options.choice : "updates";
    if (this.#legacy && this.#choice === "notifications") this.names.notification = this.#legacy;
    if (this.#choice !== undefined) this.#rename = { done: true };
  }

  /** How notifications' label was settled (`#settle`), for the provider's report and the tests. */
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
    await this.#settle(byName);
    return byName;
  }

  /**
   * An undecided inbox's notifications label, at its first listing (the review of 1972de6): only the old name there →
   * reported `renamed`, then renamed in place (`labels.patch` on its id: every message keeps it); a `Usual Mail/Updates`
   * there already → the old name kept for this inbox and its label left alone, reported `not_ours`: an undecided inbox has
   * no word from the server that it renamed or made one, so it is the person's (the review of 24be613: beside the
   * server's other labels too); neither → `Updates` made when first needed, reported `created` then. Each report is
   * awaited, and goes before Gmail changes anything (the narrow review of 7b8d1a6, as `ensure` reports `created`): a
   * stop between the two leaves the server taking the old label as renamed, so its first write makes `Updates` beside it
   * and the old one still reads as notifications; nothing is lost and no label of the server's is taken for the
   * person's. A report the server couldn't keep changes nothing in Gmail: the old name is used until the provider next
   * opens (the server logs the failure once), so a store that keeps failing never has the label renamed back and forth.
   * A rename Gmail refuses after the report is reported `refused`, which takes the server's word back: the old name is
   * used, and the next opening tries again. Idempotent: a start cut off mid-rename finds it done or not.
   */
  async #settle(byName: Map<string, GmailLabel>): Promise<void> {
    if (this.#rename !== null || !this.#legacy) return;
    const old = byName.get(this.#legacy.toLowerCase());
    if (byName.has(this.names.notification.toLowerCase())) {
      // The person's: the old name, whether or not the server kept the report (made again at the next opening).
      const kept = await this.#kept({ label: "notifications", how: "not_ours" });
      this.#keepOld();
      if (!kept) this.#rename = { refused: "the server couldn't keep the label's name" };
      return;
    }
    if (!old) return;
    if (!await this.#kept({ label: "updates", how: "renamed" })) {
      this.#rename = { refused: "the server couldn't keep the label's name" };
      return;
    }
    this.#decided("updates");
    let renamed: GmailLabel;
    try {
      renamed = await this.client.request<GmailLabel>("PATCH", `/labels/${encodeURIComponent(old.id)}`, {
        cost: COST.labelsPatch,
        body: { name: this.names.notification },
      });
    } catch (error) {
      if (error instanceof GmailApiError && error.status === 409) {
        // A label under today's name made meanwhile: the person's, as above.
        await this.#report({ label: "notifications", how: "not_ours" });
        this.#keepOld();
        this.reset();
        return;
      }
      this.#choice = undefined;
      this.#rename = { refused: (error as Error)?.message ?? String(error) };
      await this.#report({ refused: true });
      return;
    }
    byName.delete(this.#legacy.toLowerCase());
    byName.set(this.names.notification.toLowerCase(), { ...old, ...renamed, name: this.names.notification });
  }

  /** A report to the server, awaited; whether it kept it. One it couldn't keep changes nothing here. */
  async #kept(found: NotificationLabelFound): Promise<boolean> {
    try {
      await this.#found?.(found);
      return true;
    } catch {
      return false;
    }
  }

  /** A report to the server, awaited; one it couldn't keep forgets the listing (the next lookup settles again) and fails this one. */
  async #report(found: NotificationLabelFound): Promise<void> {
    try {
      await this.#found?.(found);
    } catch (error) {
      this.reset();
      throw error;
    }
  }

  #decided(choice: NotificationLabelChoice): void {
    this.#choice = choice;
    this.#rename = { done: true };
  }

  #keepOld(): void {
    this.names.notification = this.#legacy!;
    this.#decided("notifications");
  }

  /** The label ids that exist for each category, Screening, stack, the snooze and an open task. Missing ones are absent. */
  async ids(): Promise<LabelIds> {
    const byName = await this.#load();
    const out: LabelIds = {};
    for (const key of [...FILINGS, ...STACKS, "snoozed", "tasks"] as const) {
      const label = byName.get(this.names[key].toLowerCase());
      if (label) out[key] = label.id;
    }
    const old = this.#legacy && this.names.notification !== this.#legacy ? byName.get(this.#legacy.toLowerCase()) : undefined;
    if (old) {
      // A refused rename: the old name is notifications' label, written and read. Beside the server's own `Updates`
      // (an older server made the old name again): read as notifications too.
      if (out.notification === undefined && this.#rename !== null && "refused" in this.#rename) out.notification = old.id;
      else if (this.#choice === "updates" && out.notification !== old.id) out.notification_old = old.id;
    }
    return out;
  }

  /**
   * Renames notifications' label to `to`'s name from the other (the rename back before an older version, or forward
   * again): in place when the target name is free; when it is taken and `merge`, every message under the old label
   * moves to it (`batchModify`, a thousand at a time), listed again until none is left, and only then is the emptied old
   * label deleted, so no label is lost (the review of 24be613: mail labelled meanwhile); when it is taken and not
   * `merge`, nothing (`taken`). Afterwards this book uses `to`'s name. The server holds the inbox's sync and write-back
   * meanwhile (`renameNotificationLabels`).
   */
  async renameNotificationLabel(to: NotificationLabelChoice, options: { merge: boolean }): Promise<NotificationLabelRenamed> {
    const names = { updates: DEFAULT_NAMES.notification, notifications: LEGACY_NAMES.notification! };
    const [fromName, toName] = to === "notifications" ? [names.updates, names.notifications] : [names.notifications, names.updates];
    this.reset();
    const result = await this.client.request<{ labels?: GmailLabel[] }>("GET", "/labels", { cost: COST.labelsList });
    const byName = new Map((result.labels ?? []).map((label) => [label.name.toLowerCase(), label]));
    const from = byName.get(fromName.toLowerCase());
    const target = byName.get(toName.toLowerCase());
    let renamed: NotificationLabelRenamed;
    if (!from) renamed = { outcome: "nothing", moved: 0 };
    else if (!target) {
      await this.client.request("PATCH", `/labels/${encodeURIComponent(from.id)}`, { cost: COST.labelsPatch, body: { name: toName } });
      renamed = { outcome: "renamed", moved: 0 };
    } else if (!options.merge) {
      return { outcome: "taken", moved: 0 };
    } else {
      renamed = { outcome: "merged", moved: await this.#move(from.id, target.id) };
      await this.client.request("DELETE", `/labels/${encodeURIComponent(from.id)}`, { cost: COST.labelsDelete });
    }
    this.names.notification = toName;
    this.#decided(to);
    this.reset();
    return renamed;
  }

  /**
   * Every message under `from`, spam and trash included, moved to `to`, listed again after each round until none is
   * left (mail labelled `from` while it ran). Returns how many messages moved. After `MERGE_ROUNDS` rounds with mail
   * still there it throws, and the caller deletes nothing: run it again.
   */
  async #move(from: string, to: string): Promise<number> {
    const moved = new Set<string>();
    for (let round = 0; round < MERGE_ROUNDS; round++) {
      const ids: string[] = [];
      let pageToken: string | undefined;
      do {
        const page = await this.client.request<{ messages?: Array<{ id: string }>; nextPageToken?: string }>("GET", "/messages", {
          cost: COST.messagesList,
          query: { labelIds: from, includeSpamTrash: true, maxResults: 500, ...(pageToken ? { pageToken } : {}) },
        });
        ids.push(...(page.messages ?? []).map((message) => message.id));
        pageToken = page.nextPageToken;
      } while (pageToken);
      if (ids.length === 0) return moved.size;
      for (let start = 0; start < ids.length; start += 1000) {
        await this.client.request("POST", "/messages/batchModify", {
          cost: COST.messagesBatchModify,
          body: { ids: ids.slice(start, start + 1000), addLabelIds: [to], removeLabelIds: [from] },
        });
      }
      for (const id of ids) moved.add(id);
    }
    throw new Error(`Mail was still being labelled ${LEGACY_NAMES.notification} or ${DEFAULT_NAMES.notification} after ${MERGE_ROUNDS} rounds; nothing was deleted. Run it again.`);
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
      // While a refused rename leaves the old label in use, it is notifications' label: no second one is made.
      const kept = (await this.ids()).notification;
      if (kept) return kept;
    }
    // `Updates` made for an undecided inbox: the server's own from now on, reported before it is made (the narrow review
    // of 58da52d), so a report the server couldn't keep leaves no label behind that it would take for the person's. Made
    // or not after that, the inbox's label is `Updates`, as it is for one decided so with none there yet.
    const undecided = key === "notification" && this.#legacy !== null && this.#choice === undefined && name !== this.#legacy;
    if (undecided) {
      await this.#report({ label: "updates", how: "created" });
      this.#decided("updates");
    }
    try {
      const created = await this.client.request<GmailLabel>("POST", "/labels", {
        cost: COST.labelsCreate,
        body: { name, labelListVisibility: "labelShow", messageListVisibility: "show" },
      });
      (await this.#load()).set(name.toLowerCase(), created);
      return created.id;
    } catch (error) {
      // Someone made it meanwhile (Gmail answers 409): list again and use theirs; for an undecided inbox's
      // notifications a `Usual Mail/Updates` it didn't make is never adopted: the old name is kept instead.
      if (!(error instanceof GmailApiError) || error.status !== 409) throw error;
      if (undecided) {
        await this.#report({ label: "notifications", how: "not_ours" });
        this.#keepOld();
        this.reset();
        return this.ensure("notification");
      }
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
