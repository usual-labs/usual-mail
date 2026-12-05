// `usual-mail labels rename-back` and `rename-forward`: which Gmail label holds notifications (docs/contract-sync.md,
// "Providers"). Since the Tasks build the server renames `Usual Mail/Notifications` to `Usual Mail/Updates`; an older
// server knows only the old name, so before going back to one, rename it back here first, while this version still
// runs. Each Gmail inbox then keeps the old name until `rename-forward`. A person's token.

import type { NotificationLabelResult } from "@usualmail/core";
import { clientFor } from "../client.ts";
import { flag, type Command } from "../command.ts";
import { printJson, say } from "../context.ts";
import { Failure } from "../errors.ts";
import { table } from "../format.ts";

/**
 * How long to wait for the server: it renames each inbox in turn, after that inbox's sync running then, and a merge
 * moves every message under the label first (the review of 24be613: 30 seconds was too short for a big one).
 */
const RENAME_TIMEOUT_MS = 30 * 60_000;

const WORDS: Record<string, string> = {
  renamed: "renamed in place",
  merged: "moved onto the label already there",
  taken: "not renamed: the name is taken by another label",
  nothing: "nothing to rename",
  not_gmail: "IMAP keeps its folder",
  failed: "failed",
};

async function rename(ctx: Parameters<Command["run"]>[0], use: "notifications" | "updates", json: boolean): Promise<void> {
  const result = await clientFor(ctx).call<NotificationLabelResult>("renameNotificationLabel", { body: { use }, timeoutMs: RENAME_TIMEOUT_MS });
  if (json) return printJson(ctx, result);
  const name = use === "notifications" ? "Usual Mail/Notifications" : "Usual Mail/Updates";
  say(ctx, `Notifications' label: ${name}`);
  say(ctx, table(["Inbox", "Done"], result.inboxes.map((row) => [row.inboxId, `${WORDS[row.outcome] ?? row.outcome}${row.moved ? ` (${row.moved} messages)` : ""}${row.error ? `: ${row.error}` : ""}`])));
  if (result.inboxes.some((row) => row.outcome === "failed")) {
    throw new Failure("Some inboxes weren't renamed. Reconnect any that needs it, then run it again: it is safe to run again, and redoes only what is left.");
  }
}

export const labelsRenameBack: Command = {
  name: "labels rename-back",
  summary: "rename Gmail's Usual Mail/Updates back to Usual Mail/Notifications, before an older server",
  usage: "usual-mail labels rename-back [--json]",
  details: `
--json   print what was done for each inbox as JSON

Run it while this version still runs, before starting an older server (0.2.0 or before), which knows only
"Usual Mail/Notifications". Every Gmail inbox's label is renamed back in place (its mail keeps it); where an older server
already made "Usual Mail/Notifications" again, the mail is moved onto that label and the emptied one deleted. This
version, and any inbox connected to it later, then keeps the old name until \`usual-mail labels rename-forward\`. IMAP
inboxes keep their folder. It waits up to 30 minutes, inbox by inbox; an inbox that needs reconnecting says failed.
It is safe to run again: it redoes only what is left.`,
  options: { json: { type: "boolean" } },
  maxPositionals: 0,
  async run(ctx, { values }) {
    await rename(ctx, "notifications", flag(values, "json"));
  },
};

export const labelsRenameForward: Command = {
  name: "labels rename-forward",
  summary: "rename Gmail's Usual Mail/Notifications to Usual Mail/Updates again",
  usage: "usual-mail labels rename-forward [--json]",
  details: `
--json   print what was done for each inbox as JSON

After \`labels rename-back\`, when you are back on this version for good. A name already taken by another label is left
alone. What an older server changed meanwhile is not repaired: see docs/contract-sync.md, "Providers".`,
  options: { json: { type: "boolean" } },
  maxPositionals: 0,
  async run(ctx, { values }) {
    await rename(ctx, "updates", flag(values, "json"));
  },
};
