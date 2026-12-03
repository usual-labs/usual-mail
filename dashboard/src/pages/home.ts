// Home: what needs the person. Inboxes with a problem, the server's AI when it stopped for something a person must
// fix, proposals waiting for a yes or no, changes that went wrong or carry a note from the provider, drafts that
// didn't send, and rules agents suggested. Each part links to where it is handled in full. Silent records are never
// part of it (docs/contract.md, "Trust" and "Lists").
import type { AiSettings, AiStatus, Draft, HandledItem, Inbox, ProviderKind, Rule } from "@usualmail/core";
import type { ServerAddress } from "../http/address.ts";
import { html, type Child, type Html } from "../html.ts";
import { addressCard } from "../view/address.ts";
import { alert, href, icon, notice, page, pageHead, postForm, type View } from "../view/layout.ts";
import { hatLabel } from "../view/parts.ts";
import { handledItem } from "../view/reason.ts";
import { STATE_NAMES, stateWords } from "../view/ai.ts";
import { count, fullTime, statusName } from "../view/words.ts";
import { attentionHint, needsNewDetails } from "./inboxes.ts";
import { suggestionCard } from "./rules.ts";

/** How many changes that need a look Home shows; Handled has the rest. */
const TROUBLE_SHOWN = 5;

export interface HomeData {
  inboxes: Inbox[];
  waiting: HandledItem[];
  moreWaiting: boolean;
  /**
   * Records that failed, whose undo was refused, or that carry a note from the provider, whoever made them (the
   * person's own refused changes too). Newest first.
   */
  trouble: HandledItem[];
  /** True when more records need a look than were fetched. */
  moreTrouble: boolean;
  /** Drafts whose sending the provider refused. */
  failedDrafts: Draft[];
  suggestions: Rule[];
  /** The server's AI, only when it stopped for something a person must fix. */
  ai?: { status: AiStatus; settings: AiSettings };
  /** Getting set up, beside the inboxes: whether an AI key is set, and an app (not this browser) is paired. */
  setup: { aiKey: boolean; appPaired: boolean; kinds?: readonly ProviderKind[] };
  /** The address to type into the apps. */
  address: ServerAddress;
}

function failedDraft(draft: Draft, inbox: Inbox | undefined): Html {
  const to = draft.to.map((address) => (address.name ? `${address.name} <${address.email}>` : address.email)).join(", ");
  return html`<li class="card">
${inbox ? hatLabel(inbox, "small") : ""}
<p><strong>${draft.subject || "(no subject)"}</strong></p>
<p class="meta">To ${to || "nobody"} · ${fullTime(draft.updatedAt)}</p>
<p class="hat-attention">It didn't send: ${draft.error || "the provider gave no reason."}</p>
</li>`;
}

/**
 * The step that fits why an inbox needs attention, before its settings: new details for a refused sign-in (or a
 * reason a server before 0.1.2 didn't give), trying again for a provider that kept failing or a sync that stopped,
 * nothing here for the host's own setup (its hint says what the host does).
 */
function attentionAction(view: View, inbox: Inbox): Html | "" {
  const path = `/inboxes/${encodeURIComponent(inbox.id)}`;
  if (needsNewDetails(inbox)) {
    return html`<a class="button primary" href="${href(view, path)}#connection-title">Reconnect<span class="visually-hidden"> ${inbox.name}</span></a>`;
  }
  if (inbox.statusReason === "provider_error" || inbox.statusReason === "not_syncing") {
    return postForm(view, `${path}/sync`, html`<button class="button primary" type="submit">${icon(view, "down")}Sync now<span class="visually-hidden"> ${inbox.name}</span></button>`, "inline-form");
  }
  return "";
}

/** One step of getting set up: done, or what to do next. */
function setupStep(view: View, n: number, done: boolean, title: string, words: Child, action: Child): Html {
  return html`<li class="setup-step${done ? " done" : ""}"><span class="step-n" aria-hidden="true">${done ? icon(view, "done") : n}</span><div><b>${title}${done ? html`<span class="visually-hidden"> (done)</span>` : ""}</b>${done ? "" : html`<span class="meta">${words}</span>${action}`}</div></li>`;
}

/** What the server can connect, as the first step names it. */
function inboxKindWords(kinds: readonly ProviderKind[] = ["imap", "gmail"]): string {
  if (kinds.includes("gmail") && kinds.includes("imap")) return "Gmail, or any mailbox with IMAP and SMTP.";
  return kinds.includes("gmail") ? "Gmail." : "Any mailbox with IMAP and SMTP.";
}

/** The three steps from a new server to the mail on a phone, until all are done. */
function setupCard(view: View, data: HomeData): Html | "" {
  const steps: Array<[boolean, string, Child, Child]> = [
    [data.inboxes.length > 0, "Connect an inbox", inboxKindWords(data.setup.kinds), html`<a class="button" href="${href(view, "/inboxes/new")}">${icon(view, "compose")}Connect an inbox</a>`],
    [data.setup.aiKey, "Add your AI key", "The server sorts and summarizes every inbox's mail with it.", html`<a class="button" href="${href(view, "/ai")}">${icon(view, "settings")}Open AI</a>`],
    [
      data.setup.appPaired,
      // Any other app or browser counts: devices don't say which they are.
      "Pair an app or another browser",
      "Type the server's address and a code into the Usual Mail app on your phone or Mac.",
      postForm(view, "/devices/pair-app", html`<button class="button" type="submit">Make a code for an app</button>`, "inline-form"),
    ],
  ];
  const done = steps.filter(([isDone]) => isDone).length;
  if (done === steps.length) return "";
  return html`<section class="card setup" aria-labelledby="setup-title">
<div class="card-head"><h2 id="setup-title">Get set up</h2><span class="meta">${done} of ${steps.length} done</span></div>
<ol class="steps">${steps.map(([isDone, title, words, action], index) => setupStep(view, index + 1, isDone, title, words, action))}</ol>
</section>`;
}

/** Every inbox at a glance, each linking to its page. */
function inboxesCard(view: View, inboxes: Inbox[]): Html | "" {
  if (!inboxes.length) return "";
  return html`<section class="card" aria-labelledby="home-inboxes-title">
<div class="card-head"><h2 id="home-inboxes-title">Inboxes</h2><a class="meta" href="${href(view, "/inboxes")}">All inboxes</a></div>
<div class="inbox-rows">${inboxes.map(
    (inbox) => html`<a class="inbox-row" href="${href(view, `/inboxes/${encodeURIComponent(inbox.id)}`)}">${hatLabel(inbox)}<span class="meta${inbox.status === "needs_attention" ? " status-attention" : ""}">${statusName(inbox)}</span></a>`,
  )}</div>
</section>`;
}

export function homePage(view: View, data: HomeData, o: { done?: string; error?: string } = {}): Html {
  const inboxes = new Map(data.inboxes.map((inbox) => [inbox.id, inbox]));
  const troubled = data.inboxes.filter((inbox) => inbox.status === "needs_attention");
  const nothing =
    !troubled.length && !data.waiting.length && !data.trouble.length && !data.failedDrafts.length && !data.suggestions.length && !data.ai;

  const welcome = html`<div class="card">
<h2>Connect your first inbox</h2>
<p>Usual Mail works with the mailbox you already have: IMAP with SMTP, or Gmail.</p>
<div class="actions"><a class="button primary large" href="${href(view, "/inboxes/new")}">${icon(view, "compose")}Connect an inbox</a></div>
</div>`;

  const problems = html`<section class="block" aria-labelledby="problems-title">
<h2 id="problems-title">${count(troubled.length, "inbox needs", "inboxes need")} attention</h2>
<ul class="list">${troubled.map(
    (inbox) => html`<li class="card inbox">
${hatLabel(inbox)}
<p class="hat-attention">${inbox.statusDetail || "Something is wrong with this inbox."}</p>
<p class="meta">${attentionHint(inbox)}</p>
<div class="actions">${attentionAction(view, inbox)}<a class="button" href="${href(view, `/inboxes/${encodeURIComponent(inbox.id)}`)}">${icon(view, "settings")}Open settings<span class="visually-hidden"> for ${inbox.name}</span></a></div>
</li>`,
  )}</ul>
</section>`;

  const waiting = html`<section class="block" aria-labelledby="waiting-title">
<div class="section-head"><h2 id="waiting-title">Waiting for your yes</h2><a class="meta" href="${href(view, "/handled")}">${data.moreWaiting ? "See all in Handled" : "Open Handled"}</a></div>
<ul class="handled">${data.waiting.map((item, index) => handledItem(view, item, inboxes.get(item.record.inboxId), index, "/"))}</ul>
</section>`;

  const failedCount = data.trouble.filter((item) => item.record.state === "failed").length;
  const shown = data.trouble.slice(0, TROUBLE_SHOWN);
  const trouble = html`<section class="block" aria-labelledby="trouble-title">
<div class="section-head"><h2 id="trouble-title">${count(data.trouble.length, "change needs", "changes need")} a look</h2><a class="meta" href="${href(view, "/handled")}">${data.trouble.length > shown.length || data.moreTrouble ? "See all in Handled" : "Open Handled"}</a></div>
<p class="note">${failedCount
    ? `${count(failedCount, "change", "changes")}${data.moreTrouble ? " or more" : ""} didn't go through at the provider. `
    : ""}Each says what the provider said.</p>
<ul class="handled">${shown.map((item, index) => handledItem(view, item, inboxes.get(item.record.inboxId), data.waiting.length + index, "/"))}</ul>
</section>`;

  const drafts = html`<section class="block" aria-labelledby="drafts-title">
<h2 id="drafts-title">${count(data.failedDrafts.length, "draft", "drafts")} didn't send</h2>
<p class="note">Each stays a draft until it is sent again or deleted, in the Usual Mail app.</p>
<ul class="list">${data.failedDrafts.map((draft) => failedDraft(draft, inboxes.get(draft.inboxId)))}</ul>
</section>`;

  const ai = data.ai
    ? html`<section class="block" aria-labelledby="ai-title">
<h2 id="ai-title">Usual Mail's AI needs you</h2>
<div class="card">
<p class="hat-attention">${STATE_NAMES[data.ai.status.state]}: ${stateWords(data.ai.status, data.ai.settings)}</p>
${data.ai.status.detail ? html`<p class="meta">It said: ${data.ai.status.detail}</p>` : ""}
<div class="actions"><a class="button" href="${href(view, "/ai")}">${icon(view, "settings")}Open AI settings</a></div>
</div>
</section>`
    : "";

  const suggested = html`<section class="block" aria-labelledby="suggested-title">
<h2 id="suggested-title">Rules agents suggested</h2>
<p class="note">An agent's rule stays off until you accept it.</p>
<ul class="list">${data.suggestions.map((rule) => suggestionCard(view, rule, inboxes.get(rule.inboxId), "/"))}</ul>
</section>`;

  const calm = html`<div class="empty-card">${icon(view, "done", "md")}<div><p class="empty">Nothing needs you right now.</p><p class="meta">What rules, agents and Usual Mail's AI did is in <a href="${href(view, "/handled")}">Handled</a>.</p></div></div>`;

  return page(view, {
    title: "Usual Mail",
    section: "home",
    signedIn: true,
    copy: true,
    body: html`${pageHead(view, {
      title: "What needs you",
      lede: data.inboxes.length
        ? `${count(data.inboxes.length, "inbox", "inboxes")} on this server.`
        : "This server has no inboxes yet.",
      actions: html`<a class="button quiet" href="${href(view, "/check")}">${icon(view, "approve")}Check the server</a>`,
    })}
${notice(view, o.done)}
${o.error ? alert(view, "error", o.error) : ""}
<div class="columns">
<div class="main-col">
${data.inboxes.length ? "" : welcome}
${troubled.length ? problems : ""}
${ai}
${data.waiting.length ? waiting : ""}
${data.trouble.length ? trouble : ""}
${data.failedDrafts.length ? drafts : ""}
${data.suggestions.length ? suggested : ""}
${data.inboxes.length && nothing ? calm : ""}
</div>
<aside class="side-col" aria-label="This server">
${setupCard(view, data)}
${addressCard(view, data.address, {
  extra: data.setup.appPaired ? postForm(view, "/devices/pair-app", html`<div class="actions"><button class="button" type="submit">Make a code for an app</button></div>`) : "",
})}
${inboxesCard(view, data.inboxes)}
</aside>
</div>`,
  });
}
