/**
 * The server's owner and their password (docs/contract.md, "The owner's password"). One owner per server. An unclaimed
 * server is claimed by the first visitor on its own machine; from anywhere else (since 0.2.0) with its set-up code;
 * and when the host named the owner's email, only by whoever Sign in with Google proves has it. A password lets any
 * device of the owner's sign in; a person's paired device may set a new one.
 */
import type { IsoTime } from "./domain.ts";

/** The shortest password the server takes, in characters (after Unicode NFKC normalisation). */
export const OWNER_PASSWORD_MIN = 12;
/** The longest. */
export const OWNER_PASSWORD_MAX = 256;

/**
 * How an unclaimed server is claimed, as the request asking sees it: "password", by whoever comes first, for a page
 * opened on the server's own machine (at localhost); "code" (since 0.2.0), from anywhere else, with the server's
 * set-up code: the owner's code, which waits where its host keeps it (the log and the data folder's
 * `owner-pairing-code` on Node, Data Studio on Cloudflare), or the code its host set in `USUAL_MAIL_SETUP_CODE`;
 * "google", when the host named the owner's email (`USUAL_MAIL_OWNER_EMAIL`), by signing in with Google as that address
 * first, from anywhere.
 */
export type OwnerClaim = "password" | "code" | "google";

/** What `GET /v1/info` says of the owner. A server from before the owner's password sends none: treat it as `NO_OWNER_INFO`. */
export interface OwnerInfo {
  /** Whether the owner has set a password, so a device may sign in with it (`POST /v1/owner/sign-in`). */
  password: boolean;
  /**
   * Whether the server can be claimed now: nobody has used it yet (no password, no device ever paired, revoked ones
   * included, and no inbox). One-way: once used it never can be again, even with every device revoked; then the owner's
   * code is the way back in, and a server paired before the password existed gets its password from a signed-in device.
   */
  claimable: boolean;
  /** How it is claimed, while it is claimable. */
  claim?: OwnerClaim;
}

/** What an older server's missing `owner` means. */
export const NO_OWNER_INFO: OwnerInfo = { password: false, claimable: false };

/** `POST /v1/owner/claim`, no token: makes the caller the owner and pairs its device as a person's. */
export interface OwnerClaimInput {
  password: string;
  /** What the person will see in the device list. */
  name: string;
  /** The owner's email, optional, shown on the dashboard. With `claim: "google"` it is Google's and this is ignored. */
  email?: string;
  /** With `claim: "google"`: the one-time proof the Google sign-in left (`startOwnerClaim`), for ten minutes. */
  proof?: string;
  /**
   * With `claim: "code"`: the server's set-up code. Wrong ones count with wrong pairing codes and passwords. Since
   * 0.2.0.
   */
  code?: string;
}

/** `POST /v1/owner/sign-in`, no token: pairs the caller's device as a person's with the owner's password. */
export interface OwnerSignInInput {
  password: string;
  /** What the person will see in the device list. */
  name: string;
}

/** `PUT /v1/owner/password`, a person: sets the owner's password, a first one or a new one. No old one is asked for. */
export interface OwnerPasswordInput {
  password: string;
}

/** `GET /v1/owner`, a person: the owner as the server keeps them. Never the password or its hash. */
export interface Owner {
  email: string | null;
  password: boolean;
  /** When the password was last set; absent without one. */
  passwordSetAt?: IsoTime;
}

/**
 * `POST /v1/owner/recovery-code`, no token: asks the server to make a recovery code, a pairing code for a person's
 * device, and to put it where its host puts the owner's code (a file in the data directory and its log on Node; the
 * owner's code's table in Data Studio on Cloudflare). It is never in the answer. While no person's device is paired,
 * the owner's code already waits there and no other is made. One recovery code at a time; it works once.
 */
export interface RecoveryCodeAnswer {
  /** "owner": the owner's code waits; "recovery": a recovery code waits. */
  kind: "owner" | "recovery";
  /** When the waiting code stops working. */
  expiresAt: IsoTime;
}

/** How long a recovery code works. */
export const RECOVERY_CODE_TTL_MS = 30 * 60_000;

/**
 * `POST /v1/owner/claim/google`, no token, while the server is claimable with `claim: "google"`: Google's address for
 * the browser. Google sends it back to `/v1/google/callback`; when the verified email is the host's owner email, the
 * server sends the browser on to the dashboard's `/claim?proof=<proof>`, where the password is set.
 */
export interface OwnerClaimStart {
  url: string;
  expiresAt: IsoTime;
}
