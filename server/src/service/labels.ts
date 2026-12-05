// Which Gmail label holds an inbox's notifications (docs/contract-sync.md, "Providers"; 2026-12-05, and the review of
// 1972de6): kept per inbox (`inboxes.notification_label`), decided by the provider at its first listing of labels and
// kept here, and renamed back or forward only when a person asks (`PUT /v1/labels/notifications`, `usual-mail labels
// rename-back`), so going back to an older version that knows only `Usual Mail/Notifications` loses nothing. Logged by
// inbox id and outcome only.

import { ServiceError, type Caller, type NotificationLabelChoice, type NotificationLabelFound, type NotificationLabelResult } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { inboxes } from "../db/index.ts";
import type { MailProvider } from "@usualmail/core";
import { requirePerson } from "./access.ts";
import type { Ctx } from "./context.ts";

/** Refusals already logged in this process, so each inbox's is logged once. */
const loggedRefusals = new WeakMap<Ctx, Set<string>>();

/**
 * What a provider found for an undecided inbox: kept (`updates`: the label is the server's own; `notifications`: a
 * `Usual Mail/Updates` it didn't make was there, so the old name stays), each logged once; a refused rename logged once
 * per inbox and process, and tried again when the provider next opens. Never awaited by the provider.
 */
export function notificationLabelFound(ctx: Ctx, inboxId: string, found: NotificationLabelFound): void {
  if ("refused" in found) {
    const logged = loggedRefusals.get(ctx) ?? new Set<string>();
    loggedRefusals.set(ctx, logged);
    if (!logged.has(inboxId)) ctx.host.log.info(`Gmail refused to rename Usual Mail/Notifications to Usual Mail/Updates for ${inboxId}; the old name is kept for now`);
    logged.add(inboxId);
    return;
  }
  void ctx.lock.run(async () => {
    await ctx.db.update(inboxes).set({ notificationLabel: found.label }).where(eq(inboxes.id, inboxId));
    ctx.host.log.info(found.label === "notifications"
      ? `Inbox ${inboxId} keeps Usual Mail/Notifications: a label Usual Mail/Updates was already there`
      : `Inbox ${inboxId} holds its notifications under Usual Mail/Updates (${found.how})`);
  }).catch((error: unknown) => ctx.host.log.error(`Couldn't keep the notifications label of ${inboxId}`, error));
}

/**
 * A person's rename of every Gmail inbox's notifications label to `use`'s name (back to `Usual Mail/Notifications`
 * before an older version, or forward again). Back: only a label the server renamed or made itself is renamed, merged
 * onto an old-named label an older server made again (no label lost); forward: never merged onto a taken name. Either
 * way the inbox keeps `use` from then on, so this version doesn't rename it again by itself. Paused inboxes too: the
 * person asked. An IMAP inbox keeps its folder (`not_gmail`).
 */
export async function renameNotificationLabels(
  ctx: Ctx,
  caller: Caller,
  use: NotificationLabelChoice,
  providers: { open(inboxId: string): Promise<MailProvider>; reopen(inboxId: string): Promise<void> },
): Promise<NotificationLabelResult> {
  requirePerson(caller, "rename the notifications label");
  if (use !== "notifications" && use !== "updates") throw new ServiceError("invalid", "use is notifications or updates");
  const rows = await ctx.db.select({ id: inboxes.id, provider: inboxes.provider, notificationLabel: inboxes.notificationLabel }).from(inboxes);
  const result: NotificationLabelResult = { use, inboxes: [] };
  for (const row of rows) {
    if (row.provider !== "gmail") {
      result.inboxes.push({ inboxId: row.id, outcome: "not_gmail", moved: 0 });
      continue;
    }
    // Back: a label is the server's own only once it renamed or made it. Forward: from the old name, whoever's.
    const ours = use === "notifications" ? row.notificationLabel === "updates" : row.notificationLabel !== "updates";
    try {
      const provider = await providers.open(row.id);
      const done = ours && provider.renameNotificationLabel
        ? await provider.renameNotificationLabel(use, { merge: use === "notifications" })
        : { outcome: "nothing" as const, moved: 0 };
      if (done.outcome !== "taken") await ctx.lock.run(() => ctx.db.update(inboxes).set({ notificationLabel: use }).where(eq(inboxes.id, row.id)));
      await providers.reopen(row.id);
      result.inboxes.push({ inboxId: row.id, outcome: done.outcome, moved: done.moved });
      ctx.host.log.info(`The notifications label of ${row.id} for ${use}: ${done.outcome}${done.moved ? `, ${done.moved} messages moved` : ""}`);
    } catch (error) {
      result.inboxes.push({ inboxId: row.id, outcome: "failed", moved: 0, error: error instanceof Error ? error.message : String(error) });
      ctx.host.log.info(`The notifications label of ${row.id} for ${use}: failed`);
    }
  }
  return result;
}
