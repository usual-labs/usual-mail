/**
 * Finding the folders that matter: the inbox, archive, sent, trash, junk (special-use flags from RFC 6154,
 * else ImapFlow's match on common and localised names, else plain names), and the folders under "Usual Mail/" for
 * the filed categories and Screening. "All Mail" style folders are never used: they hold copies of everything. A Sent
 * folder named by hand (`ImapCredentials.sentFolder`) is the only one taken for Sent, and no other role takes it.
 */
import type { ImapFlow, ListResponse } from "imapflow";
import type { FolderRole } from "./cursor.ts";
import { FILINGS, type Filing, type Names } from "../names.ts";

export interface FolderMap {
  /** The existing folder for each role. */
  byRole: Partial<Record<FolderRole, string>>;
  /** Every selectable path, to tell whether a folder still exists. */
  paths: Set<string>;
  /** The path each category's or Screening's folder has, or would have once created. */
  filingPaths: Record<Filing, string>;
}

const SPECIAL_USE: Partial<Record<FolderRole, string>> = {
  archive: "\\Archive",
  sent: "\\Sent",
  trash: "\\Trash",
  junk: "\\Junk",
};

const FALLBACK_NAMES: Partial<Record<FolderRole, string[]>> = {
  archive: ["archive", "archives"],
  sent: ["sent", "sent items", "sent messages", "sent mail"],
  trash: ["trash", "deleted items", "deleted messages", "deleted"],
  junk: ["junk", "spam", "junk e-mail", "junk email", "bulk mail"],
};

/**
 * What a folder named as Sent by hand may not be (the 0.2.0 review): mail in the Sent folder is the inbox's own and
 * lets in everyone it went to, so a junk, trash, archive, drafts, flagged or all-mail folder can't be it. Told by the
 * server's special-use flag, or for junk and trash also by the names a server without flags gives them.
 */
const NOT_SENT_FLAGS: Record<string, string> = {
  "\\Junk": "junk", "\\Trash": "trash", "\\All": "all mail", "\\Archive": "archive", "\\Drafts": "drafts", "\\Flagged": "flagged",
};

/** Why a listed folder can't be the Sent folder ("junk", "trash", …), or null when it can. */
export function notSentRole(client: ImapFlow, entry: Pick<ListResponse, "path" | "specialUse" | "flags">): string | null {
  const flags = [entry.specialUse, ...(entry.flags ? [...entry.flags] : [])].filter((flag): flag is string => typeof flag === "string");
  for (const flag of flags) {
    const role = NOT_SENT_FLAGS[flag];
    if (role) return role;
  }
  const leaf = leafName(client, entry.path).toLowerCase();
  if (FALLBACK_NAMES.junk!.includes(leaf)) return "junk";
  if (FALLBACK_NAMES.trash!.includes(leaf)) return "trash";
  return null;
}

/** Names for folders this provider creates when the server has none. */
export const CREATE_NAMES: Partial<Record<FolderRole, string>> = { archive: "Archive", sent: "Sent", trash: "Trash" };

export async function discoverFolders(client: ImapFlow, names: Names, sentFolder?: string): Promise<FolderMap> {
  const listed = await client.list();
  const selectable = listed.filter((entry) => !hasFlag(entry, "\\Noselect") && !hasFlag(entry, "\\NonExistent"));
  const paths = new Set(selectable.map((entry) => entry.path));
  const filingPaths = {} as Record<Filing, string>;
  const byRole: Partial<Record<FolderRole, string>> = { inbox: "INBOX" };
  const taken = new Set(["INBOX"]);

  for (const filing of FILINGS) {
    const wanted = serverPath(client, names[filing]);
    const found =
      selectable.find((entry) => entry.path === wanted) ??
      selectable.find((entry) => entry.path.toLowerCase() === wanted.toLowerCase());
    filingPaths[filing] = found?.path ?? wanted;
    if (found) {
      byRole[filing] = found.path;
      taken.add(found.path);
    }
  }

  // Named by hand: that folder is Sent, or none is when the mailbox doesn't list it or it is one of Usual Mail's own;
  // nothing is guessed.
  const named = sentFolder === undefined ? undefined : findNamed(client, selectable, sentFolder);
  const namedEntry = named === undefined ? undefined : selectable.find((entry) => entry.path === named);
  if (named && !taken.has(named) && namedEntry && notSentRole(client, namedEntry) === null) {
    byRole.sent = named;
    taken.add(named);
  }

  for (const role of ["archive", "sent", "trash", "junk"] as const) {
    if (role === "sent" && sentFolder !== undefined) continue;
    const candidates = selectable.filter((entry) => !taken.has(entry.path));
    const flag = SPECIAL_USE[role]!;
    const bySource = (source: ListResponse["specialUseSource"]) =>
      candidates.filter((entry) => entry.specialUse === flag && entry.specialUseSource === source);
    const byName = candidates.filter((entry) => FALLBACK_NAMES[role]!.includes(leafName(client, entry.path).toLowerCase()));
    const pick = [...bySource("user"), ...bySource("extension"), ...bySource("name"), ...byName].sort(shallowFirst)[0];
    if (pick) {
      byRole[role] = pick.path;
      taken.add(pick.path);
    }
  }
  return { byRole, paths, filingPaths };
}

/**
 * The listed path a Sent folder named by hand stands for: as written, else with the server's namespace prefix and
 * delimiter ("Sent Items" on a server whose folders sit under "INBOX."), each exactly and then in any case. Not INBOX.
 */
function findNamed(client: ImapFlow, selectable: ListResponse[], name: string): string | undefined {
  const wanted = [...new Set([name, serverPath(client, name)])].filter((path) => path.toUpperCase() !== "INBOX");
  for (const exact of [true, false]) {
    for (const path of wanted) {
      const found = selectable.find((entry) => (exact ? entry.path === path : entry.path.toLowerCase() === path.toLowerCase()));
      if (found) return found.path;
    }
  }
  return undefined;
}

/** The selectable folders' paths, for saying which a name could have meant. */
export async function folderPaths(client: ImapFlow): Promise<string[]> {
  const listed = await client.list();
  return listed.filter((entry) => !hasFlag(entry, "\\Noselect") && !hasFlag(entry, "\\NonExistent")).map((entry) => entry.path).sort();
}

function shallowFirst(a: ListResponse, b: ListResponse): number {
  return a.parent.length - b.parent.length;
}

function hasFlag(entry: ListResponse, flag: string): boolean {
  for (const f of entry.flags) if (f.toLowerCase() === flag.toLowerCase()) return true;
  return false;
}

function leafName(client: ImapFlow, path: string): string {
  const delimiter = client.namespace?.delimiter;
  const parts = delimiter ? path.split(delimiter) : [path];
  return parts[parts.length - 1] ?? path;
}

/** "Usual Mail/Newsletters" as this server spells it: personal namespace prefix and its own delimiter. */
export function serverPath(client: ImapFlow, name: string): string {
  const prefix = client.namespace?.prefix ?? "";
  const delimiter = client.namespace?.delimiter;
  const segments = name.split("/").filter(Boolean);
  const joined = delimiter ? segments.join(delimiter) : segments.join("/");
  return prefix && !joined.startsWith(prefix) ? prefix + joined : joined;
}

/** Creates a folder by name (segments split on "/") and returns its path; fine if it already exists. */
export async function createFolder(client: ImapFlow, name: string): Promise<string> {
  const segments = name.split("/").filter(Boolean);
  const created = await client.mailboxCreate(segments);
  return created.path;
}
