// Where the Node server is, for the address its dashboard offers to type into the apps (the dashboard's `ServerWhere`,
// the owner's request of 2026-12-01): the public address its host set, and who else reaches it when a page is opened
// at localhost. On every address (0.0.0.0, the image's), this machine's own IPv4 addresses on its networks, read when a
// page asks; on one address, that one; on this machine only (127.0.0.1, the default), none. In the image
// (USUAL_MAIL_CONTAINER, set by the Dockerfile) the container's addresses aren't the machine's, so none either. The
// dashboard keeps of them only what the app takes over plain http (dashboard/src/http/address.ts): never a public one.

import type { ServerWhere } from "@usualmail/dashboard";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import type { Config } from "./config.ts";

/**
 * Interfaces another device doesn't reach the server through: Docker's and other containers' bridges, virtual
 * machines' networks, and the Mac's bridges for sharing and virtual machines. A VPN's (Tailscale's utun or tailscale0)
 * is kept.
 */
const VIRTUAL = /^(docker|br-|veth|virbr|vboxnet|vmnet|cni|flannel|cali|podman|lxc|lxd|bridge)/;

/**
 * The listen address as a URL writes it (the review of 2026-12-01): lower case, without a final dot, IPv4's short
 * forms written out (`127.1`) and IPv6 compressed in brackets (`0:0:0:0:0:0:0:1` is `[::1]`). What a URL can't read
 * stays as it was, lower case.
 */
function normalHost(host: string): string {
  const bare = host.trim().toLowerCase().replace(/^\[|\]$/gu, "").replace(/\.$/u, "");
  try {
    return new URL(bare.includes(":") ? `http://[${bare}]/` : `http://${bare}/`).hostname;
  } catch {
    return bare;
  }
}

/** This machine only: `localhost` and `*.localhost`, 127.0.0.0/8, `::1` and IPv4-mapped loopback (`::ffff:7f00:1`). */
function isLoopback(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || /^127\./u.test(host) || host === "[::1]" || /^\[::ffff:7f[0-9a-f]{2}:/u.test(host);
}

function isEveryAddress(host: string): boolean {
  return host === "0.0.0.0" || host === "[::]";
}

/** This machine's IPv4 addresses on its networks: not loopback, not link-local, not a virtual interface's. */
export function machineAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): string[] {
  const addresses: string[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const entry of entries ?? []) {
      if (entry.internal || entry.family !== "IPv4" || entry.address.startsWith("169.254.")) continue;
      addresses.push(entry.address);
    }
  }
  return addresses;
}

export function serverWhere(
  config: Pick<Config, "host" | "publicUrl">,
  env: NodeJS.ProcessEnv,
  interfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces,
): ServerWhere {
  const publicUrl = config.publicUrl;
  if (env.USUAL_MAIL_CONTAINER === "1") return { publicUrl, local: { reach: "container" } };
  const host = normalHost(config.host);
  if (isLoopback(host)) return { publicUrl, local: { reach: "this-machine" } };
  if (isEveryAddress(host)) return { publicUrl, local: { reach: "network", addresses: () => machineAddresses(interfaces()) } };
  // One address of its own (a Tailscale address, say): only that one reaches it. The dashboard offers it only when the
  // app takes plain http to it (a private network's, Tailscale's, a local name), never a public one.
  return { publicUrl, local: { reach: "network", addresses: () => [host] } };
}
