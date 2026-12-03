// How many messages the engine asks a provider for in each batch of one sync (docs/contract-sync.md, "The first sync is
// history"; 0.2.0). A batch is stored only once it is all fetched, and Gmail fetches about one message a second within
// its quota after a first burst of about ten, so a first sync asking for the host's whole batch (200 on Node) showed
// nothing for two and a half minutes. From its start, a first sync asks for `FIRST_BATCH` messages, the newest, then
// twice as many each batch up to the host's batch: on Node 10, 20, 40, 80, 160, then 200. That costs a few more batches,
// each one more cursor write and store transaction (five more on Node, two on Cloudflare), and nothing in quota. A sync
// that goes on from a cursor asks for the host's batch at once.

/** The first batch of a first sync, from its start: the newest mail, within Gmail's first burst. */
export const FIRST_BATCH = 10;

/** The limit for each batch in turn: `firstSyncStart` when the sync begins a first sync (no cursor yet). */
export function* batchLimits(firstSyncStart: boolean, full: number): Generator<number, never> {
  let limit = firstSyncStart ? Math.min(FIRST_BATCH, full) : full;
  for (;;) {
    yield limit;
    limit = Math.min(limit * 2, full);
  }
}
