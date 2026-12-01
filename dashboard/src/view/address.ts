// Piece: the server's address, to type into the apps' "Server address", each with a copy button. Shown on signed-in
// pages only: Home, Devices and agents, and next to a pairing code. Which address it is: http/address.ts.
import type { NetworkAddress, ServerAddress } from "../http/address.ts";
import { html, type Child, type Html } from "../html.ts";
import { icon, type View } from "./layout.ts";

/** The guide's part on reaching the server from a phone or another computer, safely. */
export const REACH_GUIDE = "https://github.com/usual-labs/usual-mail/blob/main/docs/self-hosting.md#3-who-can-reach-it";

/**
 * One address, its scheme quieter than its host, and a button that copies it. The button needs the page's one script
 * (layout.ts), so it starts hidden; without scripts, a click on the address selects all of it.
 */
export function copyable(url: string, id: string, what = "the address", size: "large" | "normal" = "normal"): Html {
  const scheme = /^[a-z]+:\/\//.exec(url)?.[0] ?? "";
  return html`<span class="copy-row"><code class="address${size === "large" ? " large" : ""}" id="${id}"><span class="scheme">${scheme}</span>${url.slice(scheme.length)}</code><button class="button copy" type="button" data-copy="${url}" aria-describedby="${id}" hidden>Copy<span class="visually-hidden"> ${what}</span></button><span class="copy-done" role="status"></span></span>`;
}

function networkLine(address: NetworkAddress, id: string): Html {
  return html`<li class="address-line"><span class="address-where">${address.tailscale ? "Over Tailscale, from your devices on your tailnet" : "On the same Wi-Fi or network as this computer"}</span>${copyable(address.url, id)}</li>`;
}

/** The port the page was opened at, for the words about a container's published port. */
function portOf(url: string): string {
  const parsed = new URL(url);
  return parsed.port || (parsed.protocol === "https:" ? "443" : "80");
}

/**
 * What to type, and from where: the shared address alone when there is one; otherwise, on this machine, the network's
 * addresses for a phone and this machine's for its own apps, and why a phone can't reach it when it can't.
 */
export function addressBody(view: View, address: ServerAddress, idPrefix: string, o: { large?: boolean } = {}): Html {
  const size = o.large ? "large" : "normal";
  if (address.shared) return html`<p class="address-lone">${copyable(address.shared, `${idPrefix}-shared`, "the address", size)}</p>`;
  if (!address.here) return html`<p class="meta">Open this page at the address your apps use, and it shows here.</p>`;
  const guide = html`<a href="${REACH_GUIDE}">the guide's “Who can reach it”</a>`;
  const limit: Record<NonNullable<ServerAddress["limit"]>, Child> = {
    "this-machine": html`A phone can't reach this server: it listens on this computer only, and on a phone ${new URL(address.here).hostname} is the phone itself. To use your phone, make the server reachable over Tailscale or behind HTTPS, as in ${guide}.`,
    container: html`On a phone, ${new URL(address.here).hostname} is the phone itself. The server runs in a container, so a phone needs this computer's own address on a network they share, such as its Tailscale address, with port ${portOf(address.here)}, once the port is published there; or an HTTPS address. See ${guide}.`,
    "no-network": html`This computer isn't on a network right now, so a phone can't reach it.`,
    "link-local": html`The server listens only on a link-local address (169.254.x.x or fe80::), which a phone usually can't reach. Have it listen on this computer's address on your network or on Tailscale, or put it behind HTTPS, as in ${guide}.`,
    public: html`This computer's addresses are public ones, and the app connects to a public address only over HTTPS, never plain http. Put the server behind HTTPS, as in ${guide}.`,
  };
  const local = address.network.some((line) => !line.tailscale);
  const tailnet = address.network.some((line) => line.tailscale);
  return html`${address.network.length
    ? html`<ul class="address-lines">${address.network.map((line, index) => networkLine(line, `${idPrefix}-net-${index}`))}</ul>`
    : ""}
<div class="address-line"><span class="address-where">In the Usual Mail app on this computer</span>${copyable(address.here, `${idPrefix}-here`, "this computer's address", address.network.length ? "normal" : size)}</div>
${address.limit
  ? html`<p class="address-limit">${icon(view, "screening")}<span>${limit[address.limit]}</span></p>`
  : local
    ? html`<p class="hint">On your local network, over plain http, the app pairs with a code rather than your password${tailnet ? "; over Tailscale it takes the password" : ""}.</p>`
    : ""}`;
}

/** The card on Home and Devices and agents: "Your server's address". */
export function addressCard(view: View, address: ServerAddress, o: { idPrefix?: string; extra?: Child } = {}): Html {
  const prefix = o.idPrefix ?? "address";
  return html`<section class="card address-card" aria-labelledby="${prefix}-title">
<h2 id="${prefix}-title">Your server's address</h2>
<p class="note">Type it as “Server address” when the Usual Mail app asks you to connect to your server.</p>
${addressBody(view, address, prefix)}
${o.extra ?? ""}
</section>`;
}
