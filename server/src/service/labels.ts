// Which Gmail label holds an inbox's notifications (docs/contract-sync.md, "Providers"; 2026-12-05, and the reviews of
// 1972de6 and 24be613): kept per inbox (`inboxes.notification_label`), decided by the provider at its first listing of
// labels and kept here before it goes on, and renamed back or forward only when a person asks (`PUT
// /v1/labels/notifications`, `usual-mail labels rename-back`), so going back to an older version that knows only `Usual
// Mail/Notifications` loses nothing; after a rename back no inbox renames forward by itself (`server_state`). Logged by
// inbox id and outcome only.

import { ServiceError, type Caller, type NotificationLabelChoice, type NotificationLabelFound, type NotificationLabelResult } from "@usualmail/core";
import { eq } from "drizzle-orm";
import { inboxes, serverState } from "../db/index.ts";
import type { MailProvider } from "@usualmail/core";
import { requirePerson } from "./access.ts";
import type { Ctx } from "./context.ts";

/** Refusals already logged in this process, so each inbox's is logged once. */
const loggedRefusals = new WeakMap<Ctx, Set<string>>();

/**
 * What a provider found for an undecided inbox: kept (`updates`: the label is the server's own; `notifications`: a
 * `Usual Mail/Updates` was already there, so the old name stays), each logged once; a refused rename logged once per
 * inbox and process, and tried again when the provider next opens. Awaited by the provider before it uses the label
 * (the review of 24be613: a stop right after a rename would otherwise leave a label the server doesn't know it renamed,
 * which it would then take for the person's). One statement, outside `ctx.lock`: the provider may be asked inside it.
 * A failed write isn't swallowed: it fails the lookup, and a rename is undone (mail's `LabelBook`).
 */
export async function notificationLabelFound(ctx: Ctx, inboxId: string, found: NotificationLabelFound): Promise<void> {
  if ("refused" in found) {
    const logged = loggedRefusals.get(ctx) ?? new Set<string>();
    loggedRefusals.set(ctx, logged);
    if (!logged.has(inboxId)) ctx.host.log.info(`Gmail refused to rename Usual Mail/Notifications to Usual Mail/Updates for ${inboxId}; the old name is kept for now`);
    logged.add(inboxId);
    return;
  }
  // A write that fails fails the provider's lookup, which undoes a rename first (the narrow review of 58da52d).
  await ctx.db.update(inboxes).set({ notificationLabel: found.label }).where(eq(inboxes.id, inboxId));
  ctx.host.log.info(found.label === "notifications"
    ? `Inbox ${inboxId} keeps Usual Mail/Notifications: a label Usual Mail/Updates was already there`
    : `Inbox ${inboxId} holds its notifications under Usual Mail/Updates (${found.how})`);
}

/**
 * A person's rename of every Gmail inbox's notifications label to `use`'s name (back to `Usual Mail/Notifications`
 * before an older version, or forward again). Back: only a label the server renamed or made itself is renamed, merged
 * onto an old-named label an older server made again (no label lost); forward: never merged onto a taken name. Either
 * way the inbox keeps `use` from then on, so this version doesn't rename it again by itself, and the server keeps
 * whether it was renamed back, for inboxes added later (`notificationsRenamedBack`). Each inbox's rename runs in its own
 * queue (`exclusive`): its sync and write-back wait meanwhile, so nothing labels mail with the name being merged away.
 * Paused inboxes too: the person asked. An IMAP inbox keeps its folder (`not_gmail`). Safe to run again: an inbox done
 * says `nothing`, one that failed is tried again.
 */
export async function renameNotificationLabels(
  ctx: Ctx,
  caller: Caller,
  use: NotificationLabelChoice,
  providers: {
    open(inboxId: string): Promise<MailProvider>;
    reopen(inboxId: string): Promise<void>;
    exclusive<T>(inboxId: string, work: () => Promise<T>): Promise<T>;
  },
): Promise<NotificationLabelResult> {
  requirePerson(caller, "rename the notifications label");
  if (use !== "notifications" && use !== "updates") throw new ServiceError("invalid", "use is notifications or updates");
  await ctx.lock.run(() => ctx.db.update(serverState).set({ notificationsRenamedBack: use === "notifications" }));
  const rows = await ctx.db.select({ id: inboxes.id, provider: inboxes.provider }).from(inboxes);
  const result: NotificationLabelResult = { use, inboxes: [] };
  for (const row of rows) {
    if (row.provider !== "gmail") {
      result.inboxes.push({ inboxId: row.id, outcome: "not_gmail", moved: 0 });
      continue;
    }
    try {
      const done = await providers.exclusive(row.id, async () => {
        // Read inside the inbox's queue: what it keeps now. Back: a label is the server's own only once it renamed or
        // made it. Forward: from the old name, whoever's.
        const kept = await ctx.db.select({ label: inboxes.notificationLabel }).from(inboxes).where(eq(inboxes.id, row.id)).get();
        if (!kept) return { outcome: "nothing" as const, moved: 0 };
        const ours = use === "notifications" ? kept.label === "updates" : kept.label !== "updates";
        const provider = await providers.open(row.id);
        const renamed = ours && provider.renameNotificationLabel
          ? await provider.renameNotificationLabel(use, { merge: use === "notifications" })
          : { outcome: "nothing" as const, moved: 0 };
        if (renamed.outcome !== "taken") await ctx.lock.run(() => ctx.db.update(inboxes).set({ notificationLabel: use }).where(eq(inboxes.id, row.id)));
        await providers.reopen(row.id);
        return renamed;
      });
      result.inboxes.push({ inboxId: row.id, outcome: done.outcome, moved: done.moved });
      ctx.host.log.info(`The notifications label of ${row.id} for ${use}: ${done.outcome}${done.moved ? `, ${done.moved} messages moved` : ""}`);
    } catch (error) {
      result.inboxes.push({ inboxId: row.id, outcome: "failed", moved: 0, error: error instanceof Error ? error.message : String(error) });
      ctx.host.log.info(`The notifications label of ${row.id} for ${use}: failed`);
    }
  }
  return result;
}
