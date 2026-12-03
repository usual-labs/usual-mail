/**
 * Fetching messages from one selected folder and turning them into ProviderMessages, or, for messages the
 * server already has, into ProviderChanges from their flags alone.
 */
import { createHash } from "node:crypto";
import type { ImapFlow } from "imapflow";
import { FILED_CATEGORIES, STACKS, type FiledCategory, type ProviderChange, type ProviderMessage, type ProviderPlacement, type Stack } from "@usualmail/core";
import { encodeRef, type FolderRole } from "./cursor.ts";
import { encodeUids } from "./uidset.ts";
import { parseOrNote } from "../message/parse.ts";
import { keywordFor, type Names } from "../names.ts";

export interface FetchedMessage {
  uid: number;
  flags: Set<string>;
  message: ProviderMessage;
}

export interface FetchedChange {
  uid: number;
  flags: Set<string>;
  change: ProviderChange;
}

export interface FolderContext {
  path: string;
  role: FolderRole;
  uidValidity: string;
  names: Names;
  ownAddresses: readonly string[];
  /** Whether this folder can keep custom keywords, so stacks. */
  keywordsAllowed: boolean;
  /** At most this many bytes of sources held at once (`FETCH_BYTES` unless a test says otherwise). */
  fetchBytes?: number;
}

/**
 * The most bytes of message sources one fetch holds before they are read (a message larger than this is fetched
 * alone). A batch of 200 newest messages can carry photos and documents of tens of megabytes each, and an IMAP
 * message comes whole, attachments included: fetched at once they could take gigabytes.
 */
export const FETCH_BYTES = 32 * 1024 * 1024;

/**
 * Fetches whole sources for `uids` in the selected folder, a group at a time within `fetchBytes` by their RFC822.SIZE,
 * each group read before the next is fetched. Missing UIDs (expunged meanwhile) are left out.
 */
export async function fetchMessages(client: ImapFlow, uids: readonly number[], context: FolderContext): Promise<FetchedMessage[]> {
  if (!uids.length) return [];
  const wanted = new Set(uids);
  const sizes = new Map<number, number>();
  // Only the UIDs asked for: a server may slip in another session's flag change as a FETCH of its own.
  for await (const item of client.fetch(encodeUids(uids), { uid: true, size: true }, { uid: true })) {
    if (wanted.has(item.uid)) sizes.set(item.uid, item.size ?? 0);
  }
  const out: FetchedMessage[] = [];
  for (const group of bySize([...sizes.keys()].sort((a, b) => a - b), sizes, context.fetchBytes ?? FETCH_BYTES)) {
    const raw: { uid: number; flags: Set<string>; internalDate?: Date; source: Buffer }[] = [];
    for await (const item of client.fetch(encodeUids(group), { uid: true, flags: true, internalDate: true, source: true }, { uid: true })) {
      if (!item.source) continue;
      const internalDate = item.internalDate ? new Date(item.internalDate) : undefined;
      raw.push({ uid: item.uid, flags: item.flags ?? new Set(), internalDate, source: item.source });
    }
    for (const item of raw.sort((a, b) => a.uid - b.uid)) out.push(await readMessage(item, context));
  }
  return out;
}

async function readMessage(item: { uid: number; flags: Set<string>; internalDate?: Date; source: Buffer }, context: FolderContext): Promise<FetchedMessage> {
  const ref = encodeRef({ path: context.path, uidValidity: context.uidValidity, uid: item.uid });
  // From naming the mailbox proves nothing (anyone can write it): only the Sent folder makes mail the mailbox's own.
  const { fromSelf: _fromSelf, ...parsed } = await parseOrNote(item.source, { ownAddresses: context.ownAddresses, receivedAt: item.internalDate }, ref);
  const message: ProviderMessage = {
    ...parsed,
    ref,
    // The bytes as the mailbox keeps them: a move or copy by any app keeps them, a delivery writes its own headers.
    sourceHash: createHash("sha256").update(item.source).digest("hex"),
    seen: hasFlag(item.flags, "\\Seen"),
    outgoing: context.role === "sent",
    placement: placementFor(context.role, item.flags, context.names, context.keywordsAllowed),
  };
  return { uid: item.uid, flags: item.flags, message };
}

/** UIDs in groups whose sizes add up to at most `budget`; one larger message makes a group of its own. */
export function bySize(uids: readonly number[], sizes: ReadonlyMap<number, number>, budget: number): number[][] {
  const groups: number[][] = [];
  let group: number[] = [];
  let bytes = 0;
  for (const uid of uids) {
    const size = Math.max(0, sizes.get(uid) ?? 0);
    if (group.length && bytes + size > budget) {
      groups.push(group);
      group = [];
      bytes = 0;
    }
    group.push(uid);
    bytes += size;
  }
  if (group.length) groups.push(group);
  return groups;
}

/** Fetches only the flags of `uids`: their content can't have changed, since IMAP messages never change. */
export async function fetchChanges(client: ImapFlow, uids: readonly number[], context: FolderContext): Promise<FetchedChange[]> {
  if (!uids.length) return [];
  const out: FetchedChange[] = [];
  for await (const item of client.fetch(encodeUids(uids), { uid: true, flags: true }, { uid: true })) {
    const flags = item.flags ?? new Set<string>();
    const ref = encodeRef({ path: context.path, uidValidity: context.uidValidity, uid: item.uid });
    out.push({
      uid: item.uid,
      flags,
      change: { ref, seen: hasFlag(flags, "\\Seen"), placement: placementFor(context.role, flags, context.names, context.keywordsAllowed) },
    });
  }
  return out.sort((a, b) => a.uid - b.uid);
}

/**
 * Where a message in a folder with this role sits, in Usual Mail's terms. A message has one folder, so a category's
 * folder is that category, and the Screening folder is screened with no `category` at all: the server keeps a
 * screened message's category itself. `stack` is the stack or null, and left out where the folder can't keep
 * keywords: there the server keeps the stack itself.
 */
export function placementFor(role: FolderRole, flags: Set<string>, names: Names, keywordsAllowed: boolean): ProviderPlacement {
  const placement: ProviderPlacement = { inInbox: role === "inbox", screened: role === "screening", trashed: role === "trash", spam: role === "junk" };
  if (role !== "screening") placement.category = isCategoryRole(role) ? role : null;
  if (keywordsAllowed) placement.stack = stackFromFlags(flags, names) ?? null;
  return placement;
}

export function isCategoryRole(role: FolderRole): role is FiledCategory {
  return (FILED_CATEGORIES as readonly string[]).includes(role);
}

export function stackFromFlags(flags: Set<string>, names: Names): Stack | undefined {
  return STACKS.find((stack) => hasFlag(flags, keywordFor(names[stack])));
}

export function hasFlag(flags: Set<string>, flag: string): boolean {
  if (flags.has(flag)) return true;
  const lower = flag.toLowerCase();
  for (const f of flags) if (f.toLowerCase() === lower) return true;
  return false;
}
