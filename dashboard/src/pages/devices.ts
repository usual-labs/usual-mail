// Devices and agents: what holds a token for this server, pairing codes for a new app or agent, and removing one.
import { pairingLink, type Device, type Inbox, type PairingCode } from "@usualmail/core";
import type { ServerAddress } from "../http/address.ts";
import { html, type Html } from "../html.ts";
import { addressBody, addressCard, copyable } from "../view/address.ts";
import { alert, href, icon, notice, ownerCodeWhere, page, pageHead, postForm, type View } from "../view/layout.ts";
import { checkbox, confirmStep, hatLabel } from "../view/parts.ts";
import { qrCode } from "../view/qr.ts";
import { clockTime, fullTime } from "../view/words.ts";

/** `lastPerson` is true when this is the only app or browser paired: removing it makes the server a new owner's code. */
function deviceCard(view: View, device: Device, inboxes: Map<string, Inbox>, ownId: string, lastPerson: boolean): Html {
  const own = device.id === ownId;
  const isAgent = device.kind === "agent";
  const given = (device.inboxIds ?? []).map((id) => inboxes.get(id)).filter((inbox): inbox is Inbox => Boolean(inbox));
  const blocked = given.filter((inbox) => !inbox.agentAccess);
  return html`<li class="card">
<p class="device-name">${icon(view, isAgent ? "agent" : "person")}${device.name}${own ? html` <span class="badge">This browser</span>` : ""}</p>
<p class="meta">${isAgent ? "Agent" : "App"} · paired ${fullTime(device.createdAt)}${device.lastSeenAt ? html` · last seen ${fullTime(device.lastSeenAt)}` : ""}</p>
${isAgent
  ? html`<div class="chips">${given.length ? given.map((inbox) => hatLabel(inbox, "small")) : html`<span class="meta">No inboxes</span>`}</div>
${blocked.length
  ? html`<p class="hint">Agent access is off for ${blocked.map((inbox) => inbox.name).join(", ")}, so it can't read ${blocked.length === 1 ? "that inbox" : "those inboxes"} yet.</p>`
  : ""}`
  : ""}
${confirmStep(view, {
  open: own ? "Sign out and remove…" : "Remove…",
  explain: lastPerson
    ? `${own ? "This browser's token stops working at once and you are signed out." : "Its token stops working at once."} No app or browser will be left paired, so the server makes a new owner's code at once: it ${ownerCodeWhere(view)}. Sign in with that code.`
    : own
      ? "This browser's token stops working at once and you are signed out. To use it again, sign in with a new code."
      : `Its token stops working at once. To use ${isAgent ? "this agent" : "this app"} again, pair it with a new code.`,
  action: `/devices/${encodeURIComponent(device.id)}/revoke`,
  confirm: own ? "Sign out and remove" : `Remove ${device.name}`,
})}
</li>`;
}

export function devicesPage(
  view: View,
  devices: Device[],
  inboxes: Inbox[],
  ownId: string,
  address: ServerAddress,
  o: { done?: string; error?: string; chosen?: string[] } = {},
): Html {
  const byId = new Map(inboxes.map((inbox) => [inbox.id, inbox]));
  const apps = devices.filter((device) => device.kind === "person");
  const agents = devices.filter((device) => device.kind === "agent");
  const chosen = new Set(o.chosen ?? []);
  return page(view, {
    title: "Devices and agents",
    section: "devices",
    signedIn: true,
    copy: true,
    body: html`${pageHead(view, {
      title: "Devices and agents",
      lede: "Everything that can reach your mail on this server. Each holds its own token; removing one ends it at once.",
    })}
${notice(view, o.done)}
${o.error ? alert(view, "error", o.error) : ""}
${addressCard(view, address)}
<div class="two">
<section class="block" aria-labelledby="apps-title"><h2 id="apps-title">Apps and browsers</h2>
${postForm(
  view,
  "/devices/pair-app",
  html`<div class="card-head"><h2>Pair an app</h2></div><p class="note">Make a code, then type it into the Usual Mail app on your Mac or iPhone with the address above, or on this dashboard's sign-in page in another browser.</p><div class="actions"><button class="button primary" type="submit">Make a code for an app</button></div>`,
  "card form",
)}
${apps.length ? html`<ul class="list">${apps.map((device) => deviceCard(view, device, byId, ownId, apps.length === 1))}</ul>` : html`<p class="meta">None.</p>`}
</section>
<section class="block" aria-labelledby="agents-title"><h2 id="agents-title">Agents</h2>
${postForm(
  view,
  "/devices/pair-agent",
  html`<div class="card-head"><h2>Connect an agent</h2></div>
<p class="note">An agent sees only the inboxes you give it here, and only while their agent access is on. It can propose and act under each inbox's trust; it can't connect or remove inboxes, change settings other than the guide, approve its own proposals or send mail.</p>
${inboxes.length
  ? html`<fieldset><legend>Inboxes it may see</legend>${inboxes.map((inbox, index) =>
      checkbox({
        id: `agent-inbox-${index}`,
        name: "inboxIds",
        value: inbox.id,
        checked: chosen.has(inbox.id),
        label: html`${hatLabel(inbox)}${inbox.agentAccess ? "" : html` <span class="meta">(agent access is off)</span>`}`,
      }),
    )}</fieldset>
<div class="actions"><button class="button primary" type="submit">Make a code for an agent</button></div>`
  : html`<p class="empty">Connect an inbox first.</p>`}`,
  "card form",
)}
${agents.length ? html`<ul class="list">${agents.map((device) => deviceCard(view, device, byId, ownId, false))}</ul>` : html`<p class="meta">No agents yet.</p>`}
</section>
</div>`,
  });
}

/**
 * For an app: the code as a pairing link (since 0.2.0), a QR code the iPhone's camera opens in the app, with the
 * address a phone reaches (the shared one, else Tailscale's, else the network's), and a link for the app on this Mac.
 * Nothing when no other device reaches the server and this page isn't on this machine either.
 */
function linkStep(code: PairingCode, address: ServerAddress): Html | "" {
  const phone = address.shared ?? address.network.find((item) => item.tailscale)?.url ?? address.network[0]?.url ?? null;
  const mac = address.shared ?? address.here;
  if (!phone && !mac) return "";
  return html`<section class="card pair-link" aria-labelledby="link-step-title">
<h2 class="step-label" id="link-step-title"><span class="step-n" aria-hidden="true">3</span>Or open it in the app</h2>
${phone
  ? html`<div class="qr-box">${qrCode(pairingLink(phone, code.code), "A QR code that opens the Usual Mail app with this server's address and code")}</div>
<p class="note">Point your iPhone's camera at it: it opens the Usual Mail app with the address and the code filled in. Then tap Connect.</p>`
  : ""}
${mac ? html`<p><a class="button" href="${pairingLink(mac, code.code)}">Open in the Usual Mail app on this Mac</a></p>` : ""}
<p class="meta">The app asks before it connects. The link holds the same code, so it works once too.</p>
</section>`;
}

/**
 * A new code, shown once, beside the server's address: the two things the app's "Connect to your server" asks for, in
 * its order and with its words, and for an app the same as a link and a QR code. An agent gets the address of the
 * server and of its connector.
 */
export function pairingCodePage(view: View, code: PairingCode, kind: "person" | "agent", inboxes: Inbox[], address: ServerAddress): Html {
  const forAgent = kind === "agent";
  const blocked = inboxes.filter((inbox) => !inbox.agentAccess);
  // An agent most often runs on the server's own computer, so its address does when there is no other.
  const agentServer = address.shared ?? address.here;
  const addressStep = forAgent
    ? html`<section class="card" aria-labelledby="address-step-title">
<h2 class="step-label" id="address-step-title"><span class="step-n" aria-hidden="true">1</span>Server address</h2>
${agentServer
  ? html`<p class="address-lone">${copyable(agentServer, "agent-server", "the server's address", "large")}</p>
<p class="meta">The agent exchanges the code there, at <code>/v1/pair</code>. Its connector is at:</p>
<p>${copyable(`${agentServer}/mcp`, "agent-mcp", "the connector's address")}</p>`
  : html`<p class="meta">Open this page at the address the agent uses, and it shows here.</p>`}
</section>`
    : html`<section class="card" aria-labelledby="address-step-title">
<h2 class="step-label" id="address-step-title"><span class="step-n" aria-hidden="true">1</span>Server address</h2>
${addressBody(view, address, "pair-address", { large: true })}
</section>`;
  return page(view, {
    title: "Pairing code",
    section: "devices",
    signedIn: true,
    width: "list",
    copy: true,
    body: html`${pageHead(view, {
      title: forAgent ? "A code for your agent" : "A code for your app",
      back: { path: "/devices", label: "Devices and agents" },
      lede: forAgent
        ? html`Give your agent the server's address and this code. <a href="https://github.com/usual-labs/usual-mail/blob/main/mcp/AGENT-GUIDE.md">The guide for agents</a> says how each one is set up.`
        : html`In the Usual Mail app, under “Connect to your server”, type these two. If it asks for a password, choose “Use a pairing code instead”.`,
    })}
<div class="two pair">
${addressStep}
<section class="card" aria-labelledby="code-step-title">
<h2 class="step-label" id="code-step-title"><span class="step-n" aria-hidden="true">2</span>Pairing code</h2>
<p class="code">${code.code}</p>
<p>It works once and expires at ${clockTime(code.expiresAt)}.${forAgent ? "" : " You can also type it on the sign-in page of another browser."}</p>
${forAgent
  ? html`<p>It will see ${inboxes.map((inbox, i) => html`${i ? (i === inboxes.length - 1 ? " and " : ", ") : ""}${hatLabel(inbox)}`)}.</p>
${blocked.length ? alert(view, "attention", html`Agent access is off for ${blocked.map((inbox) => inbox.name).join(", ")}. Turn it on in the inbox's settings, or the agent can't read it.`) : ""}`
  : ""}
<p class="meta">This page shows the code once. Leave it and it isn't shown again; make a new one if you need it.</p>
</section>
</div>
${forAgent ? "" : linkStep(code, address)}
<div class="actions"><a class="button large" href="${href(view, "/devices")}">Done</a></div>`,
  });
}
