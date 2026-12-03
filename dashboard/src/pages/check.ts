// The server check (since 0.2.0): what `usual-mail doctor` checks that the server itself can say, for a person who
// runs the server from a dashboard and never a terminal. Each line is fine, worth a look, or in the way, with what to
// do and where. Read-only: it changes nothing and sends nothing to any service.
import { html, type Html } from "../html.ts";
import { href, icon, page, pageHead, type View } from "../view/layout.ts";

export type CheckLevel = "ok" | "warn" | "fail";

export interface CheckLine {
  /** What is checked: "Google sign-in". */
  name: string;
  level: CheckLevel;
  /** What the server says about it. */
  text: string;
  /** What to do, and the dashboard path where, when it isn't fine. */
  fix?: { words: string; path?: string; link?: string };
}

const LEVEL_WORDS: Record<CheckLevel, string> = { ok: "Fine", warn: "Worth a look", fail: "In the way" };
/** The alerts' own icons: approve for fine, screening for a look, close for in the way. */
const LEVEL_ICONS: Record<CheckLevel, string> = { ok: "approve", warn: "screening", fail: "close" };

function line(view: View, item: CheckLine): Html {
  return html`<li class="check-line ${item.level}">
<span class="check-mark" aria-hidden="true">${icon(view, LEVEL_ICONS[item.level])}</span>
<div class="check-body">
<p><b>${item.name}</b> <span class="badge">${LEVEL_WORDS[item.level]}</span></p>
<p class="note">${item.text}</p>
${item.fix
  ? html`<p class="note">${item.fix.words}${item.fix.path ? html` <a href="${href(view, item.fix.path)}">Open it</a>` : ""}${item.fix.link ? html` <a href="${item.fix.link}">Read how</a>` : ""}</p>`
  : ""}
</div>
</li>`;
}

export function checkPage(view: View, lines: CheckLine[]): Html {
  const worst: CheckLevel = lines.some((item) => item.level === "fail") ? "fail" : lines.some((item) => item.level === "warn") ? "warn" : "ok";
  const lede = worst === "ok"
    ? "Everything the server can check is set up."
    : worst === "warn"
      ? "The server works; a few things are worth a look."
      : "Something stands in the way. It is first below.";
  const order: CheckLevel[] = ["fail", "warn", "ok"];
  const sorted = [...lines].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  return page(view, {
    title: "Server check",
    signedIn: true,
    width: "list",
    body: html`${pageHead(view, { title: "Server check", back: { path: "/", label: "Home" }, lede })}
<section class="card"><ul class="check-list">${sorted.map((item) => line(view, item))}</ul></section>
<p class="note">The command's <code>usual-mail doctor</code> checks the same, and the machine it runs on too.</p>`,
  });
}
