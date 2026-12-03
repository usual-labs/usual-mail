// The Google client's guided set-up on the dashboard (since 0.2.0), where a Gmail inbox is connected while the server
// has no Google client: the server's redirect address, the prompt for the host's own browser agent, the same set-up by
// hand, and a form that gives the server the file Google downloads. Every word of the set-up is the server's (core's
// `googleSetup`, `GET /v1/google/setup`), so the dashboard, the apps and the command can't differ. The form posts the
// file to the dashboard, which hands it to the server's `setGoogleClient` (`PUT /v1/google/client`); the file and its
// secret are never shown or kept here.
import type { GoogleSetup, GoogleSetupStep } from "@usualmail/core";
import { html, type Html } from "../html.ts";
import { copyable } from "../view/address.ts";
import { alert, href, type View } from "../view/layout.ts";

const GUIDES = "https://github.com/usual-labs/usual-mail/blob/main/docs";

/** What the set-up card shows: the server's set-up, or why it couldn't say; a refusal of a file; a question. */
export interface GoogleSetupCardOptions {
  /** What `GET /v1/google/setup` answered, or null when the server couldn't say (`problem` says why). */
  setup: GoogleSetup | null;
  problem?: string;
  /** The server refused the file: its own words. */
  error?: string;
  /**
   * The server asked before replacing a client (its words): the form then asks for the file again, to replace it.
   * Replacing stops the inboxes signed in with the old client until each signs in again.
   */
  replace?: string;
}

/** Only Google Cloud's console, over https, with no port or user: any other address is shown without a link. */
function consoleLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "console.cloud.google.com" && !parsed.port && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function guideLinks(): Html {
  return html`<p class="note"><a href="${GUIDES}/google-setup-agent.md">The guide for your browser agent</a> · <a href="${GUIDES}/google-setup.md">The guide by hand</a></p>`;
}

function step(item: GoogleSetupStep, n: number): Html {
  return html`<li class="guide-step"><span class="step-n" aria-hidden="true">${n}</span><div class="guide-step-body">
<b>${item.title}</b>
${item.lines.map((line) => html`<p class="note">${line}</p>`)}
${(item.copy ?? []).map((value, index) => html`<div class="guide-copy"><span class="meta">${value.label}</span>${copyable(value.value, `google-step-${item.id}-${index}`, value.label.toLowerCase())}</div>`)}
${consoleLink(item.url) ? html`<p><a href="${item.url}" target="_blank" rel="noopener noreferrer">Open at Google Cloud<span class="visually-hidden">: ${item.title}</span></a></p>` : ""}
</div></li>`;
}

/** The form that gives the server the downloaded file: multipart, with the session's form token. */
function fileForm(view: View, replace: string | undefined): Html {
  return html`<form method="post" action="${href(view, "/inboxes/google/client")}" enctype="multipart/form-data" class="form guide-file">
<input type="hidden" name="_csrf" value="${view.csrf}">
${replace ? html`<input type="hidden" name="replace" value="yes">` : ""}
<h3>Give the file to your server</h3>
${replace ? alert(view, "attention", html`${replace} Choose the file again to replace it.`) : ""}
<div class="field">
<label for="google-client-file">The client file</label>
<input id="google-client-file" name="file" type="file" accept=".json,application/json" required>
<p class="hint">It's the JSON file Google downloaded. Its name starts with client_secret_. The server keeps it; this page never shows it again.</p>
</div>
<div class="actions"><button class="button primary" type="submit">${replace ? "Replace the server's Google client" : "Give the file to the server"}</button></div>
</form>`;
}

/** The set-up, where the Gmail page would show "Sign in with Google" once the server has its client. */
export function googleSetupCard(view: View, o: GoogleSetupCardOptions): Html {
  const setup = o.setup;
  const head = html`<h2>Set up Sign in with Google</h2>
<p>Your server signs in to Gmail with a Google client of your own. You make it once at Google Cloud, in about ten minutes, then give your server the file Google downloads.</p>`;
  if (!setup) {
    return html`<section class="card" aria-labelledby="google-setup-title">${head}
${alert(view, "error", html`The server couldn't say how to set up its Google client.${o.problem ? html` ${o.problem}` : ""}`)}
${guideLinks()}</section>`;
  }
  if (setup.noAddress) {
    return html`<section class="card">${head}${alert(view, "attention", setup.noAddress)}${guideLinks()}</section>`;
  }
  const redirect = setup.googleSignIn.redirectUri;
  return html`<section class="card google-setup">${head}
${o.error ? alert(view, "error", html`The file wasn't given to the server. ${o.error}`) : ""}
${setup.client.note ? html`<p class="note">${setup.client.note}</p>` : ""}
${redirect ? html`<div class="guide-copy"><span class="meta">The redirect address to register at Google</span>${copyable(redirect, "google-redirect", "the redirect address")}</div>` : ""}
${setup.prompt
  ? html`<details class="guide" open>
<summary>Let your browser agent do it</summary>
<div class="guide-body">
${setup.promptNote ? html`<p class="note">${setup.promptNote}</p>` : ""}
<div class="copy-row"><button class="button copy" type="button" data-copy="${setup.prompt}" aria-describedby="google-prompt" hidden>Copy the prompt</button><span class="copy-done" role="status"></span></div>
<pre class="prompt" id="google-prompt" tabindex="0">${setup.prompt}</pre>
</div>
</details>`
  : ""}
${setup.steps?.length
  ? html`<details class="guide">
<summary>Do it yourself, step by step</summary>
<ol class="guide-steps">${setup.steps.map((item, index) => step(item, index + 1))}</ol>
</details>`
  : ""}
${setup.client.changeable ? fileForm(view, o.replace) : alert(view, "attention", setup.client.reason ?? "Only the server's host can give it its Google client.")}
<p class="note">Your Google client starts in Testing, so Google asks each inbox to sign in again every seven days. <a href="${GUIDES}/google-setup.md#leaving-testing">Leaving Testing</a> ends that.</p>
${guideLinks()}
</section>`;
}
