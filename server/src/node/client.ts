// Who sent the request the Node server is answering (`Host.clientAddress`): the connection's own address, or, when that
// is a reverse proxy named in USUAL_MAIL_TRUSTED_PROXIES, the client its X-Forwarded-For names (client-address.ts).
// Without that setting X-Forwarded-For is ignored, so a client can't pick the address its wrong passwords count against.
// And whether the request was opened on this machine (`Host.requestLocal`, since 0.2.0), which decides whether a new
// server's first visitor may claim it without the set-up code. Kept for each request's whole run, the REST routes and
// every interface mounted beside them alike.

import { readFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import type { IncomingMessage } from "node:http";
import { forwardedClient, parseAddress, type AddressRange } from "../client-address.ts";

interface RequestWho {
  client: string | null;
  local: boolean;
}

const current = new AsyncLocalStorage<RequestWho>();

/** The client address of the request being answered, or null outside one. */
export function requestClient(): string | null {
  return current.getStore()?.client ?? null;
}

/** Whether the request being answered was opened on this machine; false outside one. */
export function requestLocal(): boolean {
  return current.getStore()?.local ?? false;
}

/** A Host header's name: `localhost`, `*.localhost`, 127.0.0.0/8 or ::1, with or without a port. */
export function isLoopbackHost(hostHeader: string | null): boolean {
  if (!hostHeader) return false;
  let name: string;
  try {
    name = new URL(`http://${hostHeader}`).hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  } catch {
    return false;
  }
  if (name === "localhost" || name.endsWith(".localhost")) return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name)) return true;
  return name === "::1";
}

/** Headers some proxy in front added: a request carrying any came through one, from wherever its client is. */
const PROXY_HEADERS = ["forwarded", "x-real-ip", "via", "cf-connecting-ip", "true-client-ip", "x-client-ip", "fly-client-ip", "fastly-client-ip"];
const PROXY_PREFIXES = ["x-forwarded-", "tailscale-", "x-original-", "x-envoy-"];

function throughProxy(headers: Headers): boolean {
  for (const [name] of headers) {
    if (PROXY_HEADERS.includes(name) || PROXY_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  }
  return false;
}

/** Two addresses the same, IPv4-mapped IPv6 read as IPv4. */
function sameAddress(a: string, b: string): boolean {
  const x = parseAddress(a);
  const y = parseAddress(b);
  return x !== null && y !== null && x.length === y.length && x.every((byte, index) => byte === y[index]);
}

function isLoopbackAddress(address: string): boolean {
  const bytes = parseAddress(address);
  if (!bytes) return false;
  if (bytes.length === 4) return bytes[0] === 127;
  return bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
}

/**
 * The default route's gateway in a container (Linux's /proc/net/route), as a dotted address, or null: a browser on the
 * machine reaches a container's published port through it (Docker's bridge), so for a container it stands for this
 * machine. Read once at start.
 */
export function containerGateway(routeTable: string | null = readRouteTable()): string | null {
  if (!routeTable) return null;
  for (const line of routeTable.split("\n").slice(1)) {
    const [, destination, gateway] = line.trim().split(/\s+/);
    if (destination !== "00000000" || !gateway || !/^[0-9A-Fa-f]{8}$/.test(gateway) || gateway === "00000000") continue;
    const n = Number.parseInt(gateway, 16);
    return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255].join(".");
  }
  return null;
}

function readRouteTable(): string | null {
  try {
    return readFileSync("/proc/net/route", "utf8");
  } catch {
    return null;
  }
}

/** What decides whether requests may count as this machine's: the host's settings, read once. */
export interface LocalRule {
  /**
   * Whether a request may count as this machine's at all: only while the server has no public address or a loopback
   * one. A server given a public address (behind a proxy, on Tailscale, on a host) is claimed with its set-up code,
   * whatever a request looks like.
   */
  allowed: boolean;
  /** The container's gateway, which stands for this machine in a container; null outside one. */
  gateway: string | null;
}

/**
 * Whether a request is this machine's own: the host allows it at all, the connection itself comes from this machine (a
 * loopback peer, or in a container its gateway), no proxy header says it came through a proxy, and its Host names this
 * machine. A proxy in front, a forged Host from another computer and a public address all make it not.
 */
export function isLocalRequest(request: { host: string | null; peer: string | null; headers: Headers }, rule: LocalRule): boolean {
  if (!rule.allowed || !request.peer || !isLoopbackHost(request.host)) return false;
  const fromHere = isLoopbackAddress(request.peer) || (rule.gateway !== null && sameAddress(request.peer, rule.gateway));
  return fromHere && !throughProxy(request.headers);
}

/** Node's request handler, as `serve` calls it: the request, and the connection it came on. */
type NodeFetch<E> = (request: Request, env: E) => Response | Promise<Response>;

/** `fetch`, run with each request's client address known (`requestClient`) and whether it is this machine's. */
export function withRequestClient<E extends { incoming?: Pick<IncomingMessage, "socket"> }>(
  trusted: readonly AddressRange[],
  fetch: NodeFetch<E>,
  rule: LocalRule = { allowed: false, gateway: null },
): NodeFetch<E> {
  return (request, env) => {
    const peer = env?.incoming?.socket?.remoteAddress ?? null;
    const client = forwardedClient(peer, request.headers.get("x-forwarded-for"), trusted);
    const local = isLocalRequest({ host: request.headers.get("host"), peer, headers: request.headers }, rule);
    return current.run({ client, local }, () => fetch(request, env));
  };
}
