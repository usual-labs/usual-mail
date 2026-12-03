// The AI's queue (docs/contract-ai.md, "What the AI processes, and when"): new mail at once, as it arrives; then
// history in the background, newest first within the history window. One thread at a time. It runs only while the AI
// may send anything (credentials set, not paused, not waiting after a failure); a failure stops it until the wait
// ends, and the threads that were new then become history. While it can't run, a stranger's thread held at the
// screening gate is let go: screened in `unknown` and written back.
//
// Since 0.2.0 history is paced and a rate limit slows the queue down instead of failing it: a short pause between
// history threads (new mail never waits for it), longer after the service asked to slow down; a rate limit pauses
// the queue for what the service asked (its Retry-After) or a growing wait, and tries the same thread again, while
// the status stays as it was. Only rate limits that keep coming (`RATE_LIMIT_STRIKES` in a row) count as the service
// being unavailable.

import { eq } from "drizzle-orm";
import { inboxes, threads } from "../db/index.ts";
import type { AiQueue, Ctx } from "../service/context.ts";
import type { AiModels, AiServiceError } from "./models.ts";
import { processableNow, processThread, releaseGate } from "./process.ts";
import { loadState, mayRun, openCredentials } from "./state.ts";
import { recordFailure } from "./status.ts";
import { historyBatch } from "./work.ts";

/** Timers longer than this are re-armed, so a sleeping laptop can't drift too far. */
const MAX_TIMER_MS = 6 * 60 * 60_000;
/** The pause between two history threads, at least and at most: it grows after a rate limit and shrinks back. */
export const HISTORY_PAUSE_MS = { least: 500, most: 15_000 } as const;
/** The waits after rate limits in a row, when the service didn't say how long. */
export const RATE_LIMIT_WAITS_MS = [15_000, 30_000, 60_000, 120_000, 300_000] as const;
/** Rate limits in a row after which the service counts as unavailable, as any failure does. */
export const RATE_LIMIT_STRIKES = 6;

export class AiRunner implements AiQueue {
  readonly #ctx: Ctx;
  readonly #track: (work: Promise<unknown>) => void;
  #urgent: string[] = [];
  #started = false;
  #running = false;
  #again = false;
  #timer: (() => void) | null = null;
  #models: { version: number; models: AiModels } | null = null;
  /** The pause between history threads now: the host's pace, longer after a rate limit. */
  #historyPause: number;
  /** Rate limits in a row; any answer ends the run. */
  #strikes = 0;
  /** Until when the service asked the queue to wait, or 0. New mail waits too: the limit is the service's. */
  #slowUntil = 0;

  constructor(ctx: Ctx, track: (work: Promise<unknown>) => void) {
    this.#ctx = ctx;
    this.#track = track;
    this.#historyPause = ctx.options.aiHistoryPaceMs;
  }

  /** Starts, first with any stranger's thread still held at the screening gate (a stop left it waiting). */
  start(): void {
    this.#started = true;
    this.#track((async () => {
      const held = await this.#ctx.db.select({ id: threads.id }).from(threads).where(eq(threads.gatePending, true));
      this.enqueue(held.map((row) => row.id));
    })());
  }

  stop(): void {
    this.#started = false;
    this.#timer?.();
    this.#timer = null;
  }

  enqueue(threadIds: string[]): void {
    for (const id of threadIds) if (!this.#urgent.includes(id)) this.#urgent.push(id);
    this.wake();
  }

  wake(): void {
    if (!this.#started) return;
    if (this.#running) {
      this.#again = true;
      return;
    }
    this.#running = true;
    this.#track(this.#loop());
  }

  async #loop(): Promise<void> {
    try {
      do {
        this.#again = false;
        await this.#drain();
      } while (this.#again && this.#started);
    } finally {
      this.#running = false;
    }
  }

  async #drain(): Promise<void> {
    const ctx = this.#ctx;
    // Each thread at most once a round, so nothing can loop on the service.
    const tried = new Set<string>();
    for (;;) {
      if (!this.#started) return;
      const gate = mayRun(await loadState(ctx), ctx.now());
      if (!gate.ok) {
        // New mail that couldn't be processed is history now.
        this.#urgent = [];
        await ctx.lock.run(() => this.#releaseGates(true));
        this.#arm(gate.retryAt);
        return;
      }
      // The service asked to slow down: everything waits until then, held threads included.
      if (this.#slowUntil > ctx.now()) return this.#arm(this.#slowUntil);
      await ctx.lock.run(() => this.#releaseGates(false));
      const next = await this.#next(tried);
      if (!next) return;
      tried.add(next.id);
      const outcome = await processThread(ctx, next.id, () => this.#open());
      if (typeof outcome === "object") return this.#slowDown(next, outcome.slowed);
      this.#answered();
      // History goes at an even pace; new mail that arrives meanwhile wakes the queue at once.
      if (!next.urgent && this.#urgent.length === 0 && this.#historyPause > 0) return this.#arm(ctx.now() + this.#historyPause);
    }
  }

  async #next(tried: Set<string>): Promise<{ id: string; urgent: boolean } | null> {
    while (this.#urgent.length) {
      const id = this.#urgent.shift()!;
      if (!tried.has(id)) return { id, urgent: true };
    }
    if (!this.#ctx.options.aiHistory) return null;
    for (const { id } of await historyBatch(this.#ctx)) if (!tried.has(id)) return { id, urgent: false };
    return null;
  }

  /** A request was answered (or the thread needed none): rate limits in a row end, history's pause shrinks back. */
  #answered(): void {
    this.#strikes = 0;
    this.#historyPause = Math.max(this.#ctx.options.aiHistoryPaceMs, Math.floor(this.#historyPause * 0.9));
  }

  /**
   * The service asked to slow down: wait what it asked (bounded), or a growing wait, then try the same thread first;
   * history's pause doubles. Rate limits that keep coming count as the service being unavailable, which records the
   * failure and stops the queue as any failure does.
   */
  async #slowDown(next: { id: string; urgent: boolean }, error: AiServiceError): Promise<void> {
    const ctx = this.#ctx;
    this.#strikes += 1;
    this.#historyPause = Math.min(HISTORY_PAUSE_MS.most, Math.max(this.#historyPause * 2, 2_000));
    if (this.#strikes >= RATE_LIMIT_STRIKES) {
      this.#strikes = 0;
      this.#slowUntil = 0;
      await ctx.lock.run(() => recordFailure(ctx, error, "categorize"));
      ctx.host.log.info(`AI: the service kept asking to slow down (${RATE_LIMIT_STRIKES} times in a row); it counts as unavailable for now`);
      this.#again = true;
      return;
    }
    const waited = RATE_LIMIT_WAITS_MS[Math.min(this.#strikes, RATE_LIMIT_WAITS_MS.length) - 1]!;
    const wait = Math.min(Math.max(error.retryAfterMs ?? waited, 1_000), 15 * 60_000);
    this.#slowUntil = ctx.now() + wait;
    if (next.urgent) this.#urgent.unshift(next.id);
    // A stranger's thread held at the screening gate doesn't wait out the pause (the 0.2.0 review): it is let go, in
    // Screening, as while the AI can't run at all.
    await ctx.lock.run(() => this.#releaseGates(true));
    ctx.host.log.info(`AI: the service asked to slow down; the queue waits ${Math.round(wait / 1000)} s`);
    this.#arm(this.#slowUntil);
  }

  /** Models for the stored credentials, opened once per version of the settings. */
  async #open(): Promise<AiModels | null> {
    const ctx = this.#ctx;
    const row = await loadState(ctx);
    if (this.#models?.version === row.settingsVersion) return this.#models.models;
    const credentials = await openCredentials(ctx, row);
    if (!credentials) return null;
    const models = ctx.models.open(credentials);
    this.#models = { version: row.settingsVersion, models };
    return models;
  }

  /**
   * Lets go of threads held at the screening gate that the AI won't answer for: all of them while it can't run, and
   * otherwise those it may not process (their inbox's AI processing is off, or they are done or trashed). Under the
   * lock.
   */
  async #releaseGates(all: boolean): Promise<void> {
    const ctx = this.#ctx;
    const held = await ctx.db.select({ thread: threads, inbox: inboxes }).from(threads)
      .innerJoin(inboxes, eq(inboxes.id, threads.inboxId))
      .where(eq(threads.gatePending, true));
    for (const { thread, inbox } of held) {
      if (all || !processableNow(thread, inbox)) await releaseGate(ctx, thread.id);
    }
  }

  #arm(retryAt: number | null): void {
    this.#timer?.();
    this.#timer = null;
    if (retryAt === null || !this.#started) return;
    const delay = Math.min(Math.max(0, retryAt - this.#ctx.now()), MAX_TIMER_MS);
    this.#timer = this.#ctx.host.scheduler.setTimer(delay, () => {
      this.#timer = null;
      this.wake();
    });
  }
}
