// Starting a Google sign-in from the dashboard: for a new Gmail inbox, or to reconnect one in place. A form posts here
// and the answer is a page that links on to Google; a form redirecting off-site would break the page's form-action.
import { GOOGLE_CLIENT_FILE_MAX_BYTES, type GoogleSignInStart, type Inbox } from "@usualmail/core";
import type { Hono } from "hono";
import { hatByKey } from "../hats.ts";
import { messageOf, statusOf, text, type Deps, type Env } from "../http/context.ts";
import { notFoundPage } from "../pages/errors.ts";
import { continueToGooglePage } from "../pages/google.ts";
import { attempt, callerOf, findInbox, formOf, go, render, viewOf, type Ctx } from "./shared.ts";

const MAX_NAME = 80;

/** Google's address, linked only when it is a web address. */
function linkable(url: string): boolean {
  return /^https?:\/\//.test(url);
}

export function googleRoutes(app: Hono<Env>, deps: Deps, show: {
  connect: (c: Ctx, o: { name: string; color: string; error: string }, status: 400 | 409 | 403 | 404 | 500 | 502) => Promise<Response>;
  inbox: (c: Ctx, id: string, error: string, status: 400 | 409 | 403 | 404 | 500 | 502) => Promise<Response>;
  /** The Gmail page with the guided set-up, with a refusal of the file or the question before replacing a client. */
  setup: (c: Ctx, o: { error?: string; replace?: string }, status: 400 | 409 | 403 | 404 | 413 | 500 | 502) => Promise<Response>;
  /** The Gmail page once the client is saved, with the server's hint when the file lists other redirect addresses. */
  saved: (c: Ctx, hint: string) => Promise<Response>;
}): void {
  const { service } = deps;

  async function answer(c: Ctx, started: GoogleSignInStart, inbox: Inbox | undefined, failed: (error: string) => Promise<Response>) {
    if (!linkable(started.url)) return failed("The server answered with an address that isn't a web address, so it isn't shown. Try again.");
    c.header("cache-control", "no-store");
    return render(c, continueToGooglePage(viewOf(c), { url: started.url, expiresAt: started.expiresAt, ...(inbox ? { inbox } : {}) }));
  }

  app.post("/inboxes/google", async (c) => {
    const form = formOf(c);
    const name = text(form, "name").trim();
    const color = text(form, "color").trim().toLowerCase();
    const failed = (error: string, status: 400 | 409 | 403 | 404 | 500 | 502 = 502) => show.connect(c, { name, color, error }, status);
    if (!name || name.length > MAX_NAME) return failed(`Give the inbox a name of up to ${MAX_NAME} characters.`, 400);
    const hat = hatByKey(color);
    if (!hat) return failed("Choose a colour.", 400);
    const outcome = await attempt(() => service.startGoogleSignIn(callerOf(c), { name, color: hat.key }));
    if (!outcome.ok) return failed(messageOf(outcome.error), statusOf(outcome.error) as 409);
    return answer(c, outcome.value, undefined, (error) => failed(error));
  });

  // The Google client's file, as Google downloaded it, given to the server (`setGoogleClient`). The file is read once
  // and handed on; nothing of it is shown, logged or kept here. A conflict asks before replacing a client: the form
  // then takes the file again with `replace`.
  app.post("/inboxes/google/client", async (c) => {
    const form = formOf(c);
    const given = Array.isArray(form.file) ? form.file[0] : form.file;
    const replace = text(form, "replace") === "yes";
    if (!(given instanceof File) || given.size === 0) return show.setup(c, { error: "Choose the JSON file Google downloaded." }, 400);
    if (given.size > GOOGLE_CLIENT_FILE_MAX_BYTES) {
      return show.setup(c, { error: "That file is too large to be a Google client file. Choose the JSON file Google downloaded." }, 413);
    }
    const file = await given.text();
    const outcome = await attempt(() => service.setGoogleClient(callerOf(c), { file, ...(replace && { replace: true }) }));
    // Saved; when the file lists redirect addresses and not this server's, Google would refuse the sign-in: say so
    // now, in the server's words (the 0.2.0 review), rather than after Google's redirect_uri_mismatch.
    if (outcome.ok) {
      return outcome.value.redirectHint ? show.saved(c, outcome.value.redirectHint) : go(c, deps, "/inboxes/new?provider=gmail", "google-client-saved");
    }
    const status = statusOf(outcome.error) as 400 | 409 | 403 | 500;
    if (status === 409 && !replace) return show.setup(c, { replace: messageOf(outcome.error) }, 409);
    return show.setup(c, { error: messageOf(outcome.error) }, status);
  });

  app.post("/inboxes/:id/google", async (c) => {
    const caller = callerOf(c);
    const { inbox } = await findInbox(deps, caller, c.req.param("id"));
    if (!inbox) return render(c, notFoundPage(viewOf(c), true, "This inbox isn't on this server."), 404);
    const failed = (error: string, status: 400 | 409 | 403 | 404 | 500 | 502 = 502) => show.inbox(c, inbox.id, error, status);
    const outcome = await attempt(() => service.startGoogleSignIn(caller, { inboxId: inbox.id }));
    if (!outcome.ok) return failed(messageOf(outcome.error), statusOf(outcome.error) as 409);
    return answer(c, outcome.value, inbox, (error) => failed(error));
  });
}
