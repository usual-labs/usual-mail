// What migrations can't do in SQL alone. Runs at every start and touches only rows that still need it.
//
// - Migration 0004: the thread states records keep for undo, and rules' and teach prompts' actions, from a store of the
//   fourth revision (piles; docs/contract-sync.md, "Earlier revisions' piles"): a pile becomes its category (people
//   conversation, reads newsletter, receipts receipt; screening is screened in unknown), the triage state becomes who
//   decided the category, a `move` becomes a `categorize`, and a move into screening, which has none, leaves its rule;
//   a rule left with no action is switched off.
// - Migration 0025: IMAP mail stored before 0.2.0 gets its `fingerprint` (sync/identity.ts), worked out from what each
//   row stores, since SQL can't hash. Gmail's rows keep none: Gmail matches by ref alone.

import type { ActionInput, Category, CategorySource } from "@usualmail/core";
import { and, asc, eq, gt, isNull, like, ne, sql } from "drizzle-orm";
import { actions, inboxes, messages, rules, teachPrompts } from "./index.ts";
import type { Ctx } from "../service/context.ts";
import type { Before, ThreadState } from "../service/state.ts";
import { fillFingerprints } from "../sync/identity.ts";

/** Rows given their fingerprint at once at a start. */
const FILL_CHUNK = 500;

const PILE_CATEGORY: Record<string, Category> = { people: "conversation", reads: "newsletter", receipts: "receipt", screening: "unknown" };
const TRIAGE_SOURCE: Record<string, CategorySource | null> = { by_rule: "rule", by_agent: "agent", by_person: "person", pending: null };

type LegacyState = Omit<ThreadState, "category" | "categorizedBy" | "screened" | "summary"> & { pile?: string; triage?: string };
type LegacyAction = ActionInput | { kind: "move"; pile: string };

/** A thread state from before the fifth revision, in today's shape. Nobody had decided a pending thread: it is unknown. */
export function upgradeState(state: ThreadState | LegacyState): ThreadState {
  if (!("pile" in state) || state.pile === undefined) return state as ThreadState;
  const { pile, triage, ...rest } = state as LegacyState;
  const categorizedBy = TRIAGE_SOURCE[triage ?? "pending"] ?? null;
  return {
    ...rest,
    category: categorizedBy === null ? "unknown" : PILE_CATEGORY[pile!] ?? "unknown",
    categorizedBy,
    screened: pile === "screening",
    screenedByMailbox: false,
    summary: null,
  };
}

/** A rule's or prompt's actions in today's shape: a move becomes a categorize, a move into screening goes. */
export function upgradeActions(list: LegacyAction[]): ActionInput[] {
  return list.flatMap((action): ActionInput[] => {
    if (action.kind !== "move") return [action as ActionInput];
    const category = PILE_CATEGORY[(action as { pile: string }).pile];
    return category && category !== "unknown" ? [{ kind: "categorize", category }] : [];
  });
}

/**
 * IMAP mail without a stored fingerprint (stored before migration 0025): each worked out once, a chunk at a time,
 * walking the store by id (the 0.2.0 review: asking again for rows without one re-read every row already filled), with
 * only what the fingerprint reads, and each chunk written at once.
 */
export async function fillStoredFingerprints(ctx: Ctx): Promise<void> {
  const imap = await ctx.db.select({ id: inboxes.id }).from(inboxes).where(ne(inboxes.provider, "gmail"));
  for (const inbox of imap) {
    let after = "";
    for (;;) {
      const rows = await ctx.db.select({
        id: messages.id,
        from: messages.from,
        to: messages.to,
        cc: messages.cc,
        subject: messages.subject,
        date: messages.date,
        text: messages.text,
        html: messages.html,
      }).from(messages)
        .where(and(eq(messages.inboxId, inbox.id), isNull(messages.fingerprint), gt(messages.id, after)))
        .orderBy(asc(messages.id)).limit(FILL_CHUNK);
      if (rows.length === 0) break;
      await fillFingerprints(ctx, rows);
      after = rows.at(-1)!.id;
    }
  }
}

export async function upgradeStore(ctx: Ctx): Promise<void> {
  await fillStoredFingerprints(ctx);
  const old = await ctx.db.select({ id: actions.id, before: actions.before }).from(actions).where(like(sql`${actions.before}`, '%"pile"%'));
  for (const row of old) {
    const before: Before = {
      ...row.before,
      threads: row.before.threads.map((entry) => ({
        ...entry,
        state: upgradeState(entry.state),
        ...(entry.after && { after: upgradeState(entry.after) }),
      })),
    };
    await ctx.db.update(actions).set({ before }).where(eq(actions.id, row.id));
  }
  const oldRules = await ctx.db.select().from(rules).where(like(sql`${rules.then}`, '%"move"%'));
  for (const rule of oldRules) {
    const then = upgradeActions(rule.then as LegacyAction[]);
    await ctx.db.update(rules).set({
      then,
      ...(then.length === 0 && { enabled: false }),
      version: rule.version + 1,
    }).where(eq(rules.id, rule.id));
  }
  const prompts = await ctx.db.select().from(teachPrompts).where(like(sql`${teachPrompts.rule}`, '%"move"%'));
  for (const prompt of prompts) {
    const then = upgradeActions(prompt.rule.then as LegacyAction[]);
    if (then.length === 0) await ctx.db.delete(teachPrompts).where(eq(teachPrompts.id, prompt.id));
    else await ctx.db.update(teachPrompts).set({ rule: { ...prompt.rule, then } }).where(eq(teachPrompts.id, prompt.id));
  }
}
