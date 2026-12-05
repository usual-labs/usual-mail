// `usual-mail corrections`: the corrections log, for a month's review of what the AI got wrong (docs/contract-ai.md,
// "Corrections"): each time a person, their agent or the mailbox overrode the AI's task or category, with what the AI
// had said. A person's own reading; JSON for the review, or the period's counts in lines.

import type { CorrectionsAnswer } from "@usualmail/core";
import { clientFor } from "../client.ts";
import { flag, text, type Command } from "../command.ts";
import { printJson, say } from "../context.ts";
import { UsageError } from "../errors.ts";
import { table } from "../format.ts";

/**
 * A day (2026-11-01) in this machine's time zone: `--since` from its start, `--until` to its end (its last millisecond,
 * which the server includes, so the whole day: the review of 24be613); a full ISO time as it is.
 */
function timeArg(value: string | undefined, name: "since" | "until"): string | undefined {
  if (value === undefined) return undefined;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const ms = day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + (name === "until" ? 1 : 0)).getTime() - (name === "until" ? 1 : 0)
    : Date.parse(value);
  if (Number.isNaN(ms) || (day && new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).getDate() !== Number(day[3]))) {
    throw new UsageError(`--${name} takes a day such as 2026-11-01, or an ISO time.`);
  }
  return new Date(ms).toISOString().replace(/\.000Z$/, "Z");
}

export const corrections: Command = {
  name: "corrections",
  summary: "export what people changed of the AI's decisions",
  usage: "usual-mail corrections [--since <day>] [--until <day>] [--summary] [--json]",
  details: `
--since <day>   from the start of this day (2026-11-01), in this machine's time zone, or an ISO time; default 30 days back
--until <day>   to the end of this day (the whole day), in this machine's time zone, or an ISO time; default now
--summary       only the counts: by kind of mistake, by who corrected it, by category pair, by sender domain, by model
--json          print the corrections (every page) and the summary as JSON

Each row is one time you, your agent or your mailbox overrode the AI: "Not a task" on its task, "Add to Tasks" where it
read none, a task changed, or a category it chose moved elsewhere. Ids and the AI's own values only, never mail. Kept
for a year.`,
  options: { since: { type: "string" }, until: { type: "string" }, summary: { type: "boolean" }, json: { type: "boolean" } },
  maxPositionals: 0,
  async run(ctx, { values }) {
    const client = clientFor(ctx);
    const query = { since: timeArg(text(values, "since"), "since"), until: timeArg(text(values, "until"), "until"), limit: "1000" };
    let page = await client.call<CorrectionsAnswer>("corrections", { query });
    const items = [...page.items];
    while (page.nextCursor && !flag(values, "summary")) {
      page = await client.call<CorrectionsAnswer>("corrections", { query: { ...query, cursor: page.nextCursor } });
      items.push(...page.items);
    }
    const { since, until, summary } = page;
    if (flag(values, "json")) return printJson(ctx, flag(values, "summary") ? { since, until, summary } : { since, until, items, summary });
    say(ctx, `Corrections from ${since} to ${until}: ${summary.total}`);
    if (summary.total === 0) return;
    say(ctx, "");
    say(ctx, table(["Kind", "Count"], Object.entries(summary.byKind).filter(([, count]) => count > 0).map(([kind, count]) => [kind, String(count)])));
    say(ctx, "");
    say(ctx, table(["Kind", "By", "Count"], summary.bySource.map((row) => [row.kind, row.by, String(row.count)])));
    if (summary.byCategoryPair.length) {
      say(ctx, "");
      say(ctx, table(["Category: the AI's → the new", "Count"], summary.byCategoryPair.map((pair) => [`${pair.from} → ${pair.to}`, String(pair.count)])));
    }
    say(ctx, "");
    say(ctx, table(["Sender's domain", "Count"], summary.bySenderDomain.slice(0, 15).map((row) => [row.domain, String(row.count)])));
  },
};
