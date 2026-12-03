// The owner's pairing code as a file, so the `usual-mail` command can read it without the log. A recovery code
// (docs/contract.md, "The owner's password") is written to the same file, the same way.
// `<data-dir>/owner-pairing-code` holds the code and a newline, readable only by the owner. It is removed once
// the code is used or has expired. The code is printed once, when it is made: a later start that finds it still
// waiting keeps it and says where the file is, without printing it again.

import type { PairingCode } from "@usualmail/core";
import type { OwnerCodeKind } from "../service/devices.ts";
import { chmod, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const OWNER_CODE_FILE = "owner-pairing-code";

export function ownerCodePath(dataDir: string): string {
  return join(dataDir, OWNER_CODE_FILE);
}

/** Writes the code to a temporary file with mode 0600, then moves it into place, so no reader sees half of it. */
export async function writeOwnerCode(dataDir: string, code: string): Promise<void> {
  const path = ownerCodePath(dataDir);
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${code}\n`, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, path);
}

export async function removeOwnerCode(dataDir: string): Promise<void> {
  await rm(ownerCodePath(dataDir), { force: true });
}

/** The code an earlier start wrote, for the service to keep while it is still valid; null without a file. */
export async function readOwnerCode(dataDir: string): Promise<string | null> {
  try {
    return (await readFile(ownerCodePath(dataDir), "utf8")).trim().split(/\s+/)[0] || null;
  } catch {
    return null;
  }
}

/**
 * What the log says about the owner's code. A code made just now is printed, once. A code kept from an earlier start
 * isn't printed again: the log says one waits, until when, and where its file is. `file` is null in demo mode, which
 * writes none.
 */
export function ownerCodeLines(
  code: PairingCode | null,
  made: boolean,
  file: string | null,
  kind: OwnerCodeKind = "owner",
  publicUrl: string | null = null,
): string[] {
  if (!code) return [];
  if (kind === "recovery") {
    // Asked for on the dashboard ("Forgot your password?"); written where the owner's code goes, and printed once.
    return [
      `A recovery code was asked for: ${code.code} (works once, until ${code.expiresAt}). Sign in with it, then set a new password.`,
      ...(file ? [`  It is also in ${file}, readable only by you.`] : []),
    ];
  }
  if (made) {
    // It is also the set-up code that claims a new server from another computer (since 0.2.0): with a public address
    // another computer reaches, as a set-up link that fills it in. This machine's own address (the Compose file's
    // default) would send another computer to itself, so it gets the words instead.
    const shared = publicUrl && !onThisMachine(publicUrl) ? publicUrl : null;
    return [
      `Pair your first device with the code ${code.code} (works once, until ${code.expiresAt}).`,
      shared
        ? `  To set up a new server from another computer, open ${shared}/claim?code=${encodeURIComponent(code.code)}`
        : "  To set up a new server from another computer, open /claim on its address and type it as the set-up code.",
      `  POST /v1/pair {"code": "${code.code}", "name": "My Mac"} returns the token.`,
    ];
  }
  return [
    `An owner's pairing code made at an earlier start is waiting, until ${code.expiresAt}; it isn't printed again.`,
    `  It is in ${file ?? "the data directory"}, readable only by you. \`usual-mail init\` pairs with it.`,
  ];
}

/** Whether an origin names this machine (localhost, 127.0.0.0/8, ::1). */
function onThisMachine(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "localhost" || host.endsWith(".localhost") || /^127\./.test(host) || host === "::1";
  } catch {
    return true;
  }
}
