// Gmail keeps labels beside its inbox, so the server's own sorting only labels there and never moves mail (the owner's
// words of 2026-12-01: "dont move them anywhere. just label them."; docs/contract-sync.md, "Providers"). Only done and
// trash move a thread; archiving it in Gmail is done here, putting it back in the inbox there is not done. IMAP keeps
// one folder per message and its placement as before. The pure rules: where a thread belongs and what a move at the
// provider means.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ProviderPlacement } from "@usualmail/core";
import { withGroups, type ThreadState } from "../src/service/state.ts";
import { followProvider, placementMoved } from "../src/sync/placement.ts";
import { belongsAt } from "../src/sync/writeback.ts";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const LATER = NOW + 3_600_000;

function state(extra: Partial<ThreadState> = {}): ThreadState {
  return {
    category: "conversation", categorizedBy: "person", categorizedByActor: null, screened: false, screenedByMailbox: false,
    skippedScreening: null, summary: null, done: false, stack: null, comeBackAt: null, comeBackIfNoReply: false,
    comeBackSetAt: null, unread: false, unreadMessageIds: [], readMessageIds: [], trashed: false, need: null, reason: null,
    keptOut: false, ...extra,
  };
}

const at = (extra: Partial<ProviderPlacement> = {}): ProviderPlacement =>
  ({ inInbox: true, category: null, screened: false, stack: null, trashed: false, spam: false, ...extra });

describe("where a thread belongs in Gmail: labels only", () => {
  test("each filed category, Screening, each stack and a snooze keep the inbox and add their label", () => {
    for (const category of ["newsletter", "invoice", "receipt", "notification", "otp"] as const) {
      assert.deepEqual(belongsAt(state({ category }), NOW, "gmail"), { inInbox: true, category, screened: false }, category);
    }
    assert.deepEqual(belongsAt(state({ category: "unknown", screened: true }), NOW, "gmail"), { inInbox: true, category: null, screened: true });
    assert.deepEqual(belongsAt(state({ category: "invoice", screened: true }), NOW, "gmail"), { inInbox: true, category: "invoice", screened: true });
    for (const stack of ["reply_later", "set_aside"] as const) {
      assert.deepEqual(belongsAt(state({ stack }), NOW, "gmail"), { inInbox: true, category: null, screened: false, stack });
    }
    assert.deepEqual(belongsAt(state({ comeBackAt: LATER }), NOW, "gmail"), { inInbox: true, category: null, screened: false, snoozed: true });
    assert.deepEqual(belongsAt(state({ comeBackAt: NOW - 1 }), NOW, "gmail"), { inInbox: true, category: null, screened: false }, "the time passed");
  });

  test("done takes it out of the inbox, whatever its category, keeping its label", () => {
    assert.deepEqual(belongsAt(state({ done: true }), NOW, "gmail"), { inInbox: false, category: null, screened: false });
    assert.deepEqual(belongsAt(state({ category: "newsletter", done: true }), NOW, "gmail"), { inInbox: false, category: "newsletter", screened: false });
    // Done clears a come-back time; should a state ever keep one, a done thread still carries no Snoozed label.
    assert.deepEqual(belongsAt(state({ done: true, comeBackAt: LATER }), NOW, "gmail"), { inInbox: false, category: null, screened: false });
  });

  test("a thread the old sorting left out of the inbox stays out until done changes or Gmail moves it", () => {
    assert.deepEqual(belongsAt(state({ category: "receipt", keptOut: true }), NOW, "gmail"), { inInbox: false, category: "receipt", screened: false });
    assert.deepEqual(belongsAt(state({ keptOut: true, stack: "reply_later" }), NOW, "gmail"), { inInbox: false, category: null, screened: false, stack: "reply_later" });
    assert.deepEqual(belongsAt(state({ keptOut: true, comeBackAt: LATER }), NOW, "gmail"), { inInbox: false, category: null, screened: false, snoozed: true });
  });

  test("IMAP keeps its folders as before and never a snooze", () => {
    assert.deepEqual(belongsAt(state(), NOW, "imap"), { inInbox: true, category: null, screened: false });
    assert.deepEqual(belongsAt(state({ category: "newsletter" }), NOW, "imap"), { inInbox: false, category: "newsletter", screened: false });
    assert.deepEqual(belongsAt(state({ screened: true }), NOW, "imap"), { inInbox: false, category: null, screened: true });
    assert.deepEqual(belongsAt(state({ stack: "set_aside" }), NOW, "imap"), { inInbox: false, category: null, screened: false, stack: "set_aside" });
    assert.deepEqual(belongsAt(state({ comeBackAt: LATER }), NOW, "imap"), { inInbox: false, category: null, screened: false });
    assert.deepEqual(belongsAt(state({ keptOut: true }), NOW, "imap"), { inInbox: true, category: null, screened: false }, "IMAP reads no kept-out mark");
  });
});

describe("a move in Gmail", () => {
  const follow = (current: ThreadState, was: ProviderPlacement, after: ProviderPlacement) =>
    followProvider({ ...current }, current, was, after, NOW, "gmail");

  test("archived there is done here, for a filed thread too, and back in the inbox is not done, its label still its category", () => {
    const newsletter = state({ category: "newsletter", categorizedBy: "ai" });
    const archived = follow(newsletter, at({ category: "newsletter" }), at({ inInbox: false, category: "newsletter" }));
    assert.deepEqual([archived.done, archived.category, archived.categorizedBy], [true, "newsletter", "ai"]);
    const back = follow(archived, at({ inInbox: false, category: "newsletter" }), at({ category: "newsletter" }));
    assert.deepEqual([back.done, back.category, back.categorizedBy], [false, "newsletter", "ai"], "not a conversation: its label says what it is");
  });

  test("a screened thread or one on a stack archived there is done too", () => {
    const screened = follow(state({ screened: true }), at({ screened: true }), at({ inInbox: false, screened: true }));
    assert.equal(screened.done, true);
    const stacked = follow(state({ stack: "reply_later" }), at({ stack: "reply_later" }), at({ inInbox: false, stack: "reply_later" }));
    assert.deepEqual([stacked.done, stacked.stack], [true, null]);
  });

  test("moved out of the inbox to a label there is filed there, not done, and kept out", () => {
    const plain = state({ category: "unknown", categorizedBy: null });
    const toLabel = follow(plain, at(), at({ inInbox: false, category: "newsletter" }));
    assert.deepEqual([toLabel.done, toLabel.category, toLabel.categorizedBy, toLabel.keptOut], [false, "newsletter", "mailbox", true]);
    const toScreening = follow(plain, at(), at({ inInbox: false, screened: true }));
    assert.deepEqual([toScreening.done, toScreening.screened, toScreening.keptOut], [false, true, true]);
    const toStack = follow(plain, at(), at({ inInbox: false, stack: "set_aside" }));
    assert.deepEqual([toStack.done, toStack.stack, toStack.keptOut], [false, "set_aside", true]);
    const filed = state({ category: "invoice" });
    const archived = follow(filed, at({ category: "invoice" }), at({ inInbox: false, category: "invoice" }));
    assert.deepEqual([archived.done, archived.keptOut], [true, false], "the label it had: archived");
  });

  test("a Usual Mail label added there to a done thread out of the inbox files it there, kept out", () => {
    // Gmail's "Move to" seen in two syncs, the archive first, or the person filing it later (the review of 63d93b7).
    const done = state({ done: true });
    const toStack = follow(done, at({ inInbox: false }), at({ inInbox: false, stack: "reply_later" }));
    assert.deepEqual([toStack.done, toStack.stack, toStack.keptOut], [false, "reply_later", true]);
    const toCategory = follow(done, at({ inInbox: false }), at({ inInbox: false, category: "invoice" }));
    assert.deepEqual([toCategory.done, toCategory.category, toCategory.keptOut], [false, "invoice", true]);
    const toScreening = follow(done, at({ inInbox: false }), at({ inInbox: false, screened: true }));
    assert.deepEqual([toScreening.done, toScreening.screened, toScreening.keptOut], [false, true, true]);
    const untouched = follow(done, at({ inInbox: false, category: "invoice" }), at({ inInbox: false, category: null }));
    assert.deepEqual([untouched.done, untouched.keptOut], [true, false], "a label taken away leaves it done");
  });

  test("a label added there to an open thread's message out of the inbox keeps nothing out", () => {
    // A filtered message joining an open thread, before the server's write reaches it (the re-check of 8b56f62, F8).
    const open = state();
    const stacked = follow(open, at({ inInbox: false }), at({ inInbox: false, stack: "reply_later" }));
    assert.deepEqual([stacked.done, stacked.stack, stacked.keptOut], [false, "reply_later", false]);
  });

  test("a thread kept out of the inbox put back there is in the inbox from then on", () => {
    const kept = state({ category: "receipt", keptOut: true });
    const back = follow(kept, at({ inInbox: false, category: "receipt" }), at({ category: "receipt" }));
    assert.deepEqual([back.done, back.keptOut, back.category], [false, false, "receipt"]);
  });

  test("being out of the inbox is never read as done without a move out of it", () => {
    const kept = state({ category: "newsletter", keptOut: true });
    const labelled = follow(kept, at({ inInbox: false, category: "newsletter" }), at({ inInbox: false, category: "newsletter", stack: "set_aside" }));
    assert.deepEqual([labelled.done, labelled.stack, labelled.keptOut], [false, "set_aside", true]);
    const unlabelled = follow(kept, at({ inInbox: false, category: "newsletter" }), at({ inInbox: false, category: null }));
    assert.deepEqual([unlabelled.done, unlabelled.category], [false, "conversation"], "its label taken away: a conversation, not done");
  });

  test("the Snoozed label taken away there ends the snooze now; added there it does nothing", () => {
    const snoozed = state({ comeBackAt: LATER, comeBackSetAt: NOW - 1 });
    const ended = follow(snoozed, at({ snoozed: true }), at());
    assert.deepEqual([ended.comeBackAt, ended.comeBackSetAt, ended.done], [null, null, false]);
    const plain = state();
    const added = follow(plain, at(), at({ snoozed: true }));
    assert.deepEqual(added, plain);
  });

  test("a Snoozed label shown or taken away is a move; none reported before or after is none", () => {
    assert.equal(placementMoved(at({ snoozed: true }), at()), true);
    assert.equal(placementMoved(at(), at({ snoozed: true })), true);
    assert.equal(placementMoved(at(), at()), false);
  });
});

describe("a move in an IMAP mailbox, as before", () => {
  test("moved into the inbox there is a conversation in Home; out of it, done", () => {
    const filed = state({ category: "newsletter", categorizedBy: "ai" });
    const back = followProvider({ ...filed }, filed, at({ inInbox: false, category: "newsletter" }), at(), NOW, "imap");
    assert.deepEqual([back.category, back.categorizedBy, back.done], ["conversation", "mailbox", false]);
    const home = state();
    const archived = followProvider({ ...home }, home, at(), at({ inInbox: false }), NOW, "imap");
    assert.equal(archived.done, true);
  });
});

describe("undoing done", () => {
  const groups = ["done", "stack", "comeBack"] as const;
  const now = state({ done: true });

  test("puts back whether the thread was kept out of the inbox", () => {
    assert.equal(withGroups(groups, now, state({ category: "receipt", keptOut: true })).keptOut, true);
    assert.equal(withGroups(groups, now, state({ category: "receipt", keptOut: false })).keptOut, false);
  });

  test("a record from before the mark reads it as the old placement had it: out of the inbox unless in Home", () => {
    // The review of 63d93b7: undoing an old done on a filed newsletter put it in Gmail's inbox; before, it went back
    // under its label.
    const old = (extra: Partial<ThreadState>) => {
      const before = state(extra);
      delete before.keptOut;
      return before;
    };
    assert.equal(withGroups(groups, now, old({ category: "newsletter" })).keptOut, true, "filed: was out");
    assert.equal(withGroups(groups, now, old({ screened: true })).keptOut, true, "screened: was out");
    assert.equal(withGroups(groups, now, old({ stack: "set_aside" })).keptOut, true, "stacked: was out");
    assert.equal(withGroups(groups, now, old({ comeBackAt: LATER }), NOW).keptOut, true, "snoozed then: was out");
    // A snooze that had come back before the done was in the inbox (the re-check of 8b56f62): read at the record's time.
    assert.equal(withGroups(groups, now, old({ comeBackAt: NOW - 1 }), NOW).keptOut, false, "come back by then: was in");
    assert.equal(withGroups(groups, now, old({})).keptOut, false, "in Home: was in the inbox");
    assert.equal(withGroups(groups, now, old({ category: "newsletter", done: true })).keptOut, false, "done: never kept out");
  });
});
