// The address to type into the apps' "Server address" (the owner's request of 2026-12-01: people setting up the app
// forget what to type there). Worked out for each request, from what the host says of where the server is and the
// address the page was opened at. Nothing here reads the machine: a Node host passes its network addresses in
// (`ServerWhere.local`); Cloudflare has none.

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
  /**
   * This machine's own address, as the page was opened at it (`http://127.0.0.1:8484`), or `localhost` for a name the
   * app doesn't take (`hereOf`): for apps on this computer.
   */
  here: string | null;
  /**
   * The machine's addresses on its networks, for a phone on the same network: only when there is no `shared` one, and
   * only those the app takes over plain http (`ServerAddress.isPrivate` in the apps): a private network's, Tailscale's,
   * a `.local` or single-label name. Never a public address: the app refuses plain http to one.
   */
  network: NetworkAddress[];
  /**
   * Why other devices get nothing to type, when there is no `shared` address: it listens on this computer only, runs
   * in a container, this computer is on no network, it listens only on a link-local address, or its only addresses
   * are public (so a phone needs HTTPS).
   */
  limit: "this-machine" | "container" | "no-network" | "link-local" | "public" | null;
}

/** At most this many network addresses are listed. */
const MOST_ADDRESSES = 6;

/** A host as a URL writes it, lower case, without the brackets of IPv6 or a final dot. */
const bare = (host: string) => host.toLowerCase().replace(/^\[|\]$/gu, "").replace(/\.$/u, "");

/** A host as a URL writes it, as the app reads it: lower case, without a final dot, IPv6 in brackets. */
const urlHost = (host: string) => {
  const h = bare(host);
  return h.includes(":") ? `[${h}]` : h;
};

/** The four numbers of an IPv4 address, or null. */
function ipv4(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/u.test(part))) return null;
  const numbers = parts.map(Number);
  return numbers.every((n) => n <= 255) ? numbers : null;
}

/**
 * This machine, by any of its names (the review of 2026-12-01): `localhost` and `*.localhost`, 127.0.0.0/8, `::1`,
 * IPv4-mapped loopback (`::ffff:127.0.0.1`, which a URL writes `::ffff:7f00:1`), and the any-address (`0.0.0.0`, `::`),
 * which browsers open as this machine. The dashboard's own: the cookie's rule (`isLocalHost`) is narrower on purpose.
 */
export function isLoopback(hostname: string): boolean {
  const host = bare(hostname);
  if (host === "localhost" || host.endsWith(".localhost") || host === "0.0.0.0") return true;
  if (ipv4(host)?.[0] === 127) return true;
  return host === "::1" || host === "::" || /^::ffff:(?:7f[0-9a-f]{2}:[0-9a-f]{1,4}|127\.)/u.test(host);
}

/** Tailscale's: 100.64.0.0/10, `*.ts.net`, and its IPv6 range, fd7a:115c:a1e0::/48 (the apps' rule). */
function isTailscale(host: string): boolean {
  const h = bare(host);
  const v4 = ipv4(h);
  if (v4) return v4[0] === 100 && v4[1]! >= 64 && v4[1]! <= 127;
  return h.endsWith(".ts.net") || h.startsWith("fd7a:115c:a1e0:");
}

/** Link-local: 169.254.0.0/16 and fe80::/10, which reach only the same link; a phone usually can't use them. */
function isLinkLocal(host: string): boolean {
  const h = bare(host);
  const v4 = ipv4(h);
  if (v4) return v4[0] === 169 && v4[1] === 254;
  return /^fe[89ab][0-9a-f]:/u.test(h);
}

/**
 * Whether the app takes plain http to this host from a phone: a private network's (10/8, 172.16/12, 192.168/16, IPv6's
 * fc00::/7), Tailscale's, a `.local` or single-label name (`ServerAddress.isPrivate` in the apps). Not this machine's
 * own, nor a link-local one, which a phone can't use; and never a public one, which the app refuses over plain http.
 */
function takesPlainHttp(host: string): boolean {
  const h = bare(host);
  if (isLoopback(h)) return false;
  if (isTailscale(h) || h.endsWith(".local")) return true;
  const v4 = ipv4(h);
  if (v4) return v4[0] === 10 || (v4[0] === 172 && v4[1]! >= 16 && v4[1]! <= 31) || (v4[0] === 192 && v4[1] === 168);
  if (h.includes(":")) return h.startsWith("fc") || h.startsWith("fd");
  return !h.includes(".");
}

/**
 * This machine's address for the app on it: as the page was opened when that is `localhost`, 127.0.0.0/8 or `[::1]`,
 * and `localhost` for its other names (`localhost.`, `app.localhost`, `0.0.0.0`, `[::]`, IPv4-mapped), which the app
 * refuses over plain http (the re-check of 2026-12-01).
 */
function hereOf(url: URL): string {
  const host = url.hostname;
  const named = host === "localhost" || ipv4(host)?.[0] === 127 || host === "[::1]";
  return `${url.protocol}//${named ? host : "localhost"}${url.port ? `:${url.port}` : ""}`;
}

function isLocalOrigin(origin: string): boolean {
  try {
    return isLoopback(new URL(origin).hostname);
  } catch {
    return true;
  }
}

/**
 * The origin the page was opened at: https when the proxy in front says the person's connection was, unless it was
 * opened at this machine's own address, which no proxy of the person's stands in front of.
 */
function openedAt(request: Request): URL {
  const url = new URL(request.url);
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (url.protocol === "http:" && forwarded === "https" && !isLoopback(url.hostname)) return new URL(`https://${url.host}`);
  return url;
}

export function serverAddress(request: Request, where: ServerWhere): ServerAddress {
  const url = openedAt(request);
  const publicUrl = where.publicUrl && !isLocalOrigin(where.publicUrl) ? new URL(where.publicUrl).origin : null;
  if (!isLoopback(url.hostname)) return { shared: publicUrl ?? url.origin, here: null, network: [], limit: null };
  const here = hereOf(url);
  if (publicUrl) return { shared: publicUrl, here, network: [], limit: null };
  const local = where.local;
  if (!local) return { shared: null, here, network: [], limit: null };
  if (local.reach !== "network") return { shared: null, here, network: [], limit: local.reach };
  // A page opened over https here is behind a proxy of its own; the machine's addresses would be plain http.
  if (url.protocol !== "http:") return { shared: null, here, network: [], limit: null };
  const port = url.port ? `:${url.port}` : "";
  // Each as the app reads it, once: `nas.local.` is `nas.local`, and IPv6 goes in brackets (the re-check of 2026-12-01).
  const all = [...new Set(local.addresses().map(urlHost))];
  const hosts = all.filter(takesPlainHttp);
  // The local network's first, then Tailscale's.
  const ordered = [...hosts.filter((host) => !isTailscale(host)), ...hosts.filter(isTailscale)].slice(0, MOST_ADDRESSES);
  const network = ordered.map((host) => ({ url: `http://${host}${port}`, tailscale: isTailscale(host) }));
  if (network.length) return { shared: null, here, network, limit: null };
  return { shared: null, here, network, limit: !all.length ? "no-network" : all.every(isLinkLocal) ? "link-local" : "public" };
}
