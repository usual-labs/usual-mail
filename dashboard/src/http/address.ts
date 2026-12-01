// The address to type into the apps' "Server address" (the owner's request of 2026-12-01: people setting up the app
// forget what to type there). Worked out for each request, from what the host says of where the server is and the
// address the page was opened at. Nothing here reads the machine: a Node host passes its network addresses in
// (`ServerWhere.local`); Cloudflare has none.
import { isLocalHost } from "./session.ts";

/** What the host knows of where the server is. Every part may be left out. */
export interface ServerWhere {
  /** The address its host says people reach it at (USUAL_MAIL_PUBLIC_URL), an origin; null or absent when none. */
  publicUrl?: string | null;
  /**
   * Who else reaches it, for a page opened on the server's own machine (at localhost):
   * - `network`: it listens on this machine's networks; `addresses` gives them as a URL writes a host (IPv6 in
   *   brackets), read when a page asks;
   * - `this-machine`: it listens on this machine only (127.0.0.1, the Node server's default);
   * - `container`: it runs in a container, whose own addresses aren't the machine's, nor its port the one published.
   * Absent: nothing is known (Cloudflare has no machine).
   */
  local?: { reach: "network"; addresses: () => string[] } | { reach: "this-machine" } | { reach: "container" };
}

/** One of the machine's addresses on a network, with the port. */
export interface NetworkAddress {
  url: string;
  /** In Tailscale's range (100.64.0.0/10): any of the person's devices on their tailnet reaches it, from anywhere. */
  tailscale: boolean;
}

/** What to show as "the address to type into the app". */
export interface ServerAddress {
  /** The address any device types: the host's public one, or the one this page was opened at when it isn't localhost. */
  shared: string | null;
  /** This machine's own address, as the page was opened at it (`http://127.0.0.1:8484`): for apps on this computer. */
  here: string | null;
  /** The machine's addresses on its networks, for a phone on the same network: only when there is no `shared` one. */
  network: NetworkAddress[];
  /**
   * Why other devices get nothing to type, when there is no `shared` address: it listens on this computer only, runs
   * in a container, or this computer is on no network.
   */
  limit: "this-machine" | "container" | "no-network" | null;
}

/** At most this many network addresses are listed. */
const MOST_ADDRESSES = 6;

function isTailscale(host: string): boolean {
  const parts = host.split(".").map(Number);
  return parts.length === 4 && parts[0] === 100 && parts[1]! >= 64 && parts[1]! <= 127;
}

function isLocalOrigin(origin: string): boolean {
  try {
    return isLocalHost(new URL(origin).hostname);
  } catch {
    return true;
  }
}

/** The origin the page was opened at: https when the proxy in front says the person's connection was. */
function openedAt(request: Request): URL {
  const url = new URL(request.url);
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (url.protocol === "http:" && forwarded === "https") return new URL(`https://${url.host}`);
  return url;
}

export function serverAddress(request: Request, where: ServerWhere): ServerAddress {
  const url = openedAt(request);
  const publicUrl = where.publicUrl && !isLocalOrigin(where.publicUrl) ? new URL(where.publicUrl).origin : null;
  if (!isLocalHost(url.hostname)) return { shared: publicUrl ?? url.origin, here: null, network: [], limit: null };
  const here = url.origin;
  if (publicUrl) return { shared: publicUrl, here, network: [], limit: null };
  const local = where.local;
  if (!local) return { shared: null, here, network: [], limit: null };
  if (local.reach !== "network") return { shared: null, here, network: [], limit: local.reach };
  // A page opened over https here is behind a proxy of its own; the machine's addresses would be plain http.
  if (url.protocol !== "http:") return { shared: null, here, network: [], limit: null };
  const port = url.port ? `:${url.port}` : "";
  const hosts = [...new Set(local.addresses())];
  // The local network's first, then Tailscale's.
  const ordered = [...hosts.filter((host) => !isTailscale(host)), ...hosts.filter(isTailscale)].slice(0, MOST_ADDRESSES);
  const network = ordered.map((host) => ({ url: `http://${host}${port}`, tailscale: isTailscale(host) }));
  return { shared: null, here, network, limit: network.length ? null : "no-network" };
}
