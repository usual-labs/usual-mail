// The server check (pages/check.ts): what the server can say of its own set-up, from the same service calls the other
// pages make, in the order a new server meets them. Nothing here changes anything or reaches a service.
import type { Hono } from "hono";
import type { AiStatus, Device, FirstSyncWindow, Inbox, Owner, ServerInfo } from "@usualmail/core";
import { isLoopback, serverAddress, type ServerAddress } from "../http/address.ts";
import { asServiceError, type Deps, type Env } from "../http/context.ts";
import { checkPage, type CheckLine } from "../pages/check.ts";
import { stateWords } from "../view/ai.ts";
import { callerOf, render, viewOf } from "./shared.ts";

const GUIDES = "https://github.com/usual-labs/usual-mail/blob/main/docs";

/** What the check reads. Each part may be missing when the server couldn't say. */
export interface CheckData {
  info: ServerInfo;
  inboxes: Inbox[] | null;
  ai: AiStatus | null;
  firstSync: FirstSyncWindow | null;
  owner: Owner | null;
  devices: Device[] | null;
  ownId: string;
  address: ServerAddress;
  /** Whether this page was opened over https or on this machine. */
  secure: boolean;
}

export function checkLines(data: CheckData): CheckLine[] {
  const lines: CheckLine[] = [];
  lines.push({ name: "Version", level: "ok", text: `Usual Mail ${data.info.version}.` });

  const { address } = data;
  if (address.shared) {
    lines.push({ name: "Address", level: data.secure ? "ok" : "warn", text: `Apps reach it at ${address.shared}.`, ...(!data.secure && {
      fix: { words: "Over plain http to another computer, browsers don't keep the sign-in and the apps send the password only on a private network. Put it behind https.", link: `${GUIDES}/deploy.md` },
    }) });
  } else if (address.network.length) {
    lines.push({ name: "Address", level: "ok", text: `Devices on the same network reach it at ${address.network[0]!.url}.` });
  } else {
    lines.push({
      name: "Address",
      level: "warn",
      text: "Only this computer reaches the server, so no phone can.",
      fix: { words: "For your phone, give it an address other devices reach: your network's, Tailscale, or a public https one.", link: `${GUIDES}/deploy.md` },
    });
  }

  const owner = data.owner;
  if (owner) {
    lines.push(owner.password
      ? { name: "Password", level: "ok", text: "The owner has a password; the apps and other browsers sign in with it." }
      : { name: "Password", level: "warn", text: "No password yet: other devices need a pairing code each time.", fix: { words: "Set one on the Account page.", path: "/account" } });
  }

  const google = data.info.googleSignIn;
  const missing = google?.missing ?? [];
  if (google?.available) {
    lines.push({ name: "Google sign-in", level: "ok", text: `Gmail connects by signing in with Google; Google sends people back to ${google.redirectUri}.` });
  } else if (missing.includes("address")) {
    lines.push({ name: "Google sign-in", level: "warn", text: "Off: the server doesn't know its own public address, so Google has nowhere to send people back.", fix: { words: "Its host sets USUAL_MAIL_PUBLIC_URL and restarts it.", link: `${GUIDES}/google-setup.md` } });
  } else if (data.info.providers?.includes("gmail") !== false) {
    lines.push({ name: "Google sign-in", level: "warn", text: "Off: the server has no Google client yet, so Gmail can't be connected by signing in.", fix: { words: "Set it up on the Gmail page: about ten minutes at Google Cloud.", path: "/inboxes/new?provider=gmail" } });
  }

  const inboxes = data.inboxes;
  if (inboxes) {
    const stuck = inboxes.filter((inbox) => inbox.status === "needs_attention");
    if (!inboxes.length) lines.push({ name: "Inboxes", level: "warn", text: "None connected yet.", fix: { words: "Connect one.", path: "/inboxes/new" } });
    else if (stuck.length) {
      lines.push({ name: "Inboxes", level: "fail", text: `${stuck.map((inbox) => inbox.name).join(", ")} ${stuck.length === 1 ? "needs" : "need"} you; the others sync.`, fix: { words: "Each inbox's page says why and what to do.", path: `/inboxes/${encodeURIComponent(stuck[0]!.id)}` } });
    } else {
      const paused = inboxes.filter((inbox) => inbox.status === "paused").length;
      const text = paused ? `${inboxes.length} connected, ${paused} paused; the others sync.` : `${inboxes.length} connected, all syncing.`;
      lines.push({ name: "Inboxes", level: "ok", text });
    }
  }

  if (data.firstSync) {
    lines.push({ name: "First sync", level: "ok", text: `A new inbox brings in the last ${data.firstSync.days} ${data.firstSync.days === 1 ? "day" : "days"} of mail.` });
  }

  const ai = data.ai;
  if (ai) {
    if (ai.state === "working") lines.push({ name: "AI", level: "ok", text: `Working; ${ai.pending ? `${ai.pending} ${ai.pending === 1 ? "thread waits" : "threads wait"}.` : "nothing waits."}` });
    else if (ai.state === "not_set_up") lines.push({ name: "AI", level: "warn", text: "No AI key: mail isn't sorted or summarized.", fix: { words: "Add a key on the AI page.", path: "/ai" } });
    else if (ai.state === "paused") lines.push({ name: "AI", level: "warn", text: "Paused: nothing is sent.", fix: { words: "Resume it on the AI page.", path: "/ai" } });
    else lines.push({ name: "AI", level: ai.state === "unavailable" ? "warn" : "fail", text: stateWords(ai), fix: { words: "The AI page says more.", path: "/ai" } });
  }

  const devices = data.devices;
  if (devices) {
    const apps = devices.filter((device) => device.kind === "person" && device.id !== data.ownId);
    lines.push(apps.length
      ? { name: "Apps", level: "ok", text: `${apps.length} other ${apps.length === 1 ? "device is" : "devices are"} paired.` }
      : { name: "Apps", level: "warn", text: "No app is paired yet.", fix: { words: "Make a code for the Usual Mail app on your Mac or iPhone.", path: "/devices" } });
  }
  return lines;
}

/** A part the server couldn't say becomes null, and its line is left out. */
async function maybe<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if (!asServiceError(error)) throw error;
    return null;
  }
}

export function checkRoutes(app: Hono<Env>, deps: Deps): void {
  const { service } = deps;
  app.get("/check", async (c) => {
    const caller = callerOf(c);
    const url = new URL(c.req.url);
    const [info, inboxes, ai, firstSync, owner, devices] = await Promise.all([
      service.info(),
      maybe(() => service.listInboxes(caller)),
      maybe(() => service.aiStatus(caller)),
      maybe(() => service.firstSyncWindow(caller)),
      maybe(() => service.owner(caller)),
      maybe(() => service.listDevices(caller)),
    ]);
    const secure = url.protocol === "https:" || c.req.header("x-forwarded-proto") === "https" || isLoopback(url.hostname);
    const lines = checkLines({ info, inboxes, ai, firstSync, owner, devices, ownId: c.get("deviceId"), address: serverAddress(c.req.raw, deps.where), secure });
    c.header("cache-control", "no-store");
    return render(c, checkPage(viewOf(c), lines));
  });
}
