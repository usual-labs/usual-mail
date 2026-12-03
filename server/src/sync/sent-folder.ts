// The Sent folder an IMAP inbox's sync read (docs/contract-sync.md, "The Sent folder"; since 0.2.0). The provider says
// it with each batch (`SyncBatch.sentFolder`): the folder's path, or null when it found none, or the one named by hand
// isn't there. It is kept in the inbox's connection as `sentFound`, so every interface can say what a missing one means
// (`NO_SENT_FOLDER_WORDS`) beside the place to name it. A change raises the inbox's version and sends `inbox.changed`;
// the counts don't change with it. Runs under `ctx.lock`.

import { eq } from "drizzle-orm";
import { inboxes } from "../db/index.ts";
import type { Ctx } from "../service/context.ts";
import { toInbox } from "../service/rows.ts";
import { getInbox } from "../service/store.ts";

export async function sentFolderFound(ctx: Ctx, inboxId: string, found: string | null | undefined): Promise<void> {
  if (found === undefined) return;
  const row = await getInbox(ctx, inboxId);
  if (!row || row.connection?.kind !== "imap" || row.connection.sentFound === found) return;
  const connection = { ...row.connection, sentFound: found };
  const next = { ...row, connection, version: row.version + 1 };
  await ctx.db.update(inboxes).set({ connection, version: next.version }).where(eq(inboxes.id, inboxId));
  if (found === null) ctx.host.log.info(`Inbox ${inboxId} has no Sent folder the server can find: mail sent from other apps isn't synced.`);
  ctx.emit({ type: "inbox.changed", inbox: toInbox(next) }, { countsUnchanged: true });
}
