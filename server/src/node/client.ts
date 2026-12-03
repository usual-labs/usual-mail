// Who sent the request the Node server is answering (`Host.clientAddress`): the connection's own address, or, when that
// is a reverse proxy named in USUAL_MAIL_TRUSTED_PROXIES, the client its X-Forwarded-For names (client-address.ts).
// Without that setting X-Forwarded-For is ignored, so a client can't pick the address its wrong passwords count against.
// And whether the request was opened on this machine (`Host.requestLocal`, since 0.2.0): its Host is this machine's
// and that client is this machine or a private network's (a container's bridge). Kept for each request's whole run, the
// REST routes and every interface mounted beside them alike.

import { AsyncLocalStorage } from "node:async_hooks";
import type { IncomingMessage } from "node:http";
import { forwardedClient, inRanges, parseAddress, parseRanges, type AddressRange } from "../client-address.ts";

interface RequestWho {
  client: string | null;
  local: boolean;
}

const current = new AsyncLocalStorage<RequestWho>();

/** Loopback and private networks: where a browser on this machine connects from, through a container's port too. */
const NEAR = parseRanges("private");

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

/**
 * Whether a request is this machine's own: its Host names this machine and its client (after any trusted proxy) is
 * this machine or a private network's. A request through a proxy from elsewhere names a public client; one typed with
 * a forged Host from outside comes from a public address. Both are not.
 */
export function isLocalRequest(hostHeader: string | null, client: string | null): boolean {
  if (!isLoopbackHost(hostHeader) || !client) return false;
  const bytes = parseAddress(client);
  return bytes !== null && inRanges(bytes, NEAR);
}

/** Node's request handler, as `serve` calls it: the request, and the connection it came on. */
type NodeFetch<E> = (request: Request, env: E) => Response | Promise<Response>;

/** `fetch`, run with each request's client address known (`requestClient`) and whether it is this machine's. */
export function withRequestClient<E extends { incoming?: Pick<IncomingMessage, "socket"> }>(
  trusted: readonly AddressRange[],
  fetch: NodeFetch<E>,
): NodeFetch<E> {
  return (request, env) => {
    const peer = env?.incoming?.socket?.remoteAddress ?? null;
    const client = forwardedClient(peer, request.headers.get("x-forwarded-for"), trusted);
    const local = isLocalRequest(request.headers.get("host"), client);
    return current.run({ client, local }, () => fetch(request, env));
  };
}
