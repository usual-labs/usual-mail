/**
 * The apps' pairing link (since 0.2.0; docs/contract.md, "Pairing links"): `usualmail://pair?server=<address>&code=<code>`.
 * The dashboard shows it beside a new code for an app, as a link and as a QR code; the iPhone's camera opens it in the
 * app, and on a Mac a click does. The app fills in the address and the code and waits for the person to connect: a
 * link never pairs, signs out or disconnects by itself. Nothing else goes in it.
 */

/** The apps' URL scheme. */
export const PAIRING_LINK_SCHEME = "usualmail";

/** The link for an app: the server's address as the app types it, and a pairing code made for an app. */
export function pairingLink(server: string, code: string): string {
  return `${PAIRING_LINK_SCHEME}://pair?server=${encodeURIComponent(server)}&code=${encodeURIComponent(code)}`;
}
