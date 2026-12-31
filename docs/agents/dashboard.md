# Dashboard

`dashboard/` is the package `@usualmail/dashboard`: the web pages a person opens on their own server to set it
up. It exports one function, `createDashboard(deps: InterfaceDeps): FetchHandler`. Every page is rendered on the
server and works with scripts turned off; the one script, the copy buttons' (2026-12-01), is allowed by its hash, and
without it those buttons stay hidden. It has no data or behaviour of its own: everything goes through
`deps.service`. It follows the contract's fifth revision (2026-11-17, as amended): categories in rules and Handled,
the server's AI as an actor, the AI on Home when it needs a person, an AI page whose key form shows what is sent and
to whom (the consent, for every inbox, since the owner removed the per-inbox AI switch on 2026-11-17), each inbox's
icon and place, and Sign in with Google for Gmail (2026-11-17). The owner put the dashboard after the Mac app, so it grew only where setting the product up from a
browser needs it.

**The look was checked by eye on 2026-12-01** (the redesign, below): every page in headless Chrome at 1440 and 390
pixels wide, signed in to the server's demo mode, with the copy button working there; after the re-check of
2026-12-01, every page at 200% zoom too (640 × 360 CSS pixels at 2×, a 1280 × 720 window): none scrolls sideways, and
the open menu reaches Sign out. Screen readers and a real phone were not tried, keyboard use only for Tab past the open
menu, and dark mode only on a few pages. The other checks are type checks and tests
that call the handler directly against a fake service, and request-only runs against the server's demo mode (see
Checks).

## Run and check

All commands run in `dashboard/` after `npm install`.

| Command | What it does |
|---|---|
| `npm run check` | Fails if the embedded assets are stale, type-checks `src/` without Node types, type-checks `src/` and `test/` with them, and runs every test |
| `npm test` | The tests only (`node --test "test/*.test.ts"`) |
| `npm run embed` | Rewrites `src/generated/assets.ts` from `design/dist/web/`, `assets/dashboard.css` and `assets/copy.js` |

Run `npm run embed` after changing `assets/dashboard.css` or `assets/copy.js`, or after `design/` regenerates `dist/web/`. The generated
file is checked in, because the server imports the package from source.

Dependencies: `hono` 4.13.18 (the server's version) and `@usualmail/core` from `file:../core`. Dev: `typescript`
7.0.2 and `@types/node` 22.20.5.

## Mounting it

The server mounts the handler at its root, after its own routes, so `/healthz`, `/v1/...` and `/mcp` are answered
first and everything else goes to the dashboard. In the server's `package.json`:
`"@usualmail/dashboard": "file:../dashboard"`. With Hono:

```ts
import { createDashboard } from "@usualmail/dashboard";

const dashboard = createDashboard({
  service,                                        // the MailService
  authenticate: (token) => server.authenticate(token),
  basePath: "",                                   // or "/dashboard"
});
// ...REST routes, /healthz and /mcp first...
app.all("*", (c) => dashboard(c.req.raw));        // last
```

- The handler answers every path it is given: its pages, `/assets/...`, a sign-in redirect, or its own 404 page.
  So it must be the last route.
- With a `basePath`, the request may arrive with or without the base on its path. Both work. Links, form actions
  and the cookie's `Path` use the base.
- It needs no `node:` module and reads no files at run time. The type check of `src/` runs without Node types,
  so a `node:` import there fails it. It has not been run on Cloudflare.
- Behind a reverse proxy, keep the `Host` header. The cookie's `Secure` flag and the old-browser `Origin` check
  read the request's host. `X-Forwarded-Proto: https` only hides the "not on HTTPS" note on the sign-in page, and
  makes the address offered for the apps https.
- `createDashboard(deps, { where })` says where the server is, for that address (`ServerWhere`, exported): `publicUrl`
  (the host's public address) and, for a page opened at localhost, `local`: `network` with a function giving the
  machine's addresses, `this-machine`, or `container`. The Node server passes `serverWhere(config, env)`
  (`server/src/node/where.ts`); Cloudflare passes `USUAL_MAIL_PUBLIC_URL`'s origin alone. Without it, the address the
  page was opened at.
- The dashboard sends no `Strict-Transport-Security`. Set it at the proxy that terminates TLS.

## What is implemented

### Signing in and out

- `/sign-in` takes a pairing code and a name for the browser, and calls `service.pair`. A code made for an agent
  is refused: the new agent token is revoked at once with its own caller, and no cookie is set.
- The token goes into a cookie: `HttpOnly`, `SameSite=Strict`, no `Domain`, `Path` the base, `Max-Age` 30 days.
  It is `Secure` everywhere except plain HTTP on localhost (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`).
  Over HTTPS at the root its name has the `__Host-` prefix.
- Every other page needs a session. Without one, a page redirects to `/sign-in?next=<path>`. An unknown or revoked
  token is cleared and redirected the same way. An agent's token gets a 403 page and the cookie is cleared.
- Sign out (`POST /sign-out`) revokes this browser's device with `revokeDevice` and clears the cookie.
- A wrong, used or expired code (`unauthorized`) gets its own words. Too many tries (`rate_limited`) says how long
  to wait from the service's `retryAfter` ("Wait 10 minutes"; under a minute in seconds; minutes rounded up), or
  "up to ten minutes" when there is none. A `ServiceError` from another copy of core keeps its `retryAfter`.
- The sign-in page says where a code comes from: the server prints the owner's code and writes it to
  `owner-pairing-code` in its data folder whenever no app or browser is paired.
- **The owner's password** (2026-11-24, [server-owner.md](server-owner.md); `routes/owner.ts`, `pages/owner.ts`):
  - `GET /sign-in` reads `info().owner`: an unclaimed server redirects to `/claim`; one with a password shows the
    password form (`autocomplete="current-password"`, "Forgot your password?", "Sign in with a pairing code" as
    `?with=code`); one without shows the code form as before, which links back to the password when there is one.
    `POST /sign-in` takes `password` (`signInOwner`) or `code` (`pair`), with the same form token and refusals ("That
    password is wrong."; "Too many wrong codes or passwords. Wait …").
  - `/claim`: an unclaimed server's setup: email (optional), the password twice, the browser's name; since 0.2.0, for
    a visit from another computer (`claim: "code"`), the set-up code first, with where the owner's code waits in the
    host's words and filled in by a set-up link (`/claim?code=…`); a code the server refused isn't typed back; with the host's
    owner email, "Sign in with Google" (`POST /claim/google` answers a "Continue to Google" link, as Gmail's does)
    and, back with `?proof=`, the password form carrying the proof (`no-store`, `no-referrer`). The claim signs the
    browser in and goes to `/?done=claimed`; a server claimed meanwhile goes to `/sign-in`.
  - `/forgot`: what a recovery code is and where it goes (`ownerCodeWhere`), and a button; the answer says which code
    waits and until when, and links to `/sign-in?with=code&next=/account`. Never the code.
  - `/account` (signed in; "Account" in the nav): the owner's email and when the password was set, and a form to set
    one (twice); `?done=password-set`.
  - Every form before a session uses the sign-in form's double-submit token and `cameFromThisSite`.
- After signing in it goes to `next`, which `safePath` (`src/http/context.ts`) accepts only as a path on this
  site. A resolved path starting with `//` falls back (fixed 2026-11-17; tests in `test/auth.test.ts`).

### Pages

| Path | What it shows and does |
|---|---|
| `/` | What needs you: inboxes that need attention, the server's AI when its state is key refused, model not found or out of credit (with the service's words and a link to `/ai`), up to five proposals with Approve and Reject, changes that need a look (`handled` with `attentionOnly`), drafts that didn't send, and rules agents suggested with Accept and Dismiss. Says when nothing needs the person, and offers to connect a first inbox. Beside it (below on a phone, since 2026-12-01): "Get set up" until its three steps are done (an inbox; an AI key, from `aiStatus` not `not_set_up`; "Pair an app or another browser", from `listDevices`: a person's device other than this browser, which devices don't tell apart from a browser), each with its button; "Your server's address"; every inbox with its state |
| `/inboxes` | Every inbox, in its place: hat, address, provider, status and its reason (while a first sync runs and the inbox is connecting or ok, how far it has got in core's words, "Fetching your mail · 120 of 340", since 2026-11-23; also on an inbox's own page), trust, whether agents may read it, last sync |
| `/inboxes/new?provider=imap\|gmail` | Connect an inbox. IMAP: server, port, TLS, user and password for IMAP and SMTP (SMTP user and password fall back to IMAP's), the address when it differs, whether to save sent mail, and since 0.2.0 the Sent folder named by hand (blank: the server finds it; control characters, INBOX and names over 1,000 characters are refused; an inbox's page shows what the server found, or core's `NO_SENT_FOLDER_WORDS` with its connection details open, and keeps the named folder when the password changes). Gmail: first "Sign in with Google" (name and colour; shown only when the server has Google sign-in), otherwise (since 0.2.0) the server's guided set-up of its Google client (`pages/google-setup.ts`, from `MailService.googleSetup`): the redirect address with Copy, "Let your browser agent do it" (the prompt in a box with Copy), "Do it yourself, step by step" (core's steps with Open links to Google Cloud only and Copy for each value, the optional last step to leave Testing on an https server), and a multipart form that gives the server the downloaded file (`POST /inboxes/google/client` hands it to `setGoogleClient`; a conflict asks first and takes the file again with `replace`; nothing of the file is shown or kept). The form for a client ID, client secret and refresh token follows. Both: name, colour, trust. Since 0.2.0 only the kinds of mailbox the server connects (`ServerInfo.providers`): on a Gmail-only server no tabs and no IMAP; any other `provider` shows the first kind |
| `/check` | Since 0.2.0, the server check (`routes/check.ts`, `pages/check.ts`), linked from Home's heading: what `usual-mail doctor` checks that the server can say itself, from the same service calls as the other pages (the version; the address apps reach and whether the page is on https; the owner's password; Google sign-in; the inboxes, with those that need the person; the first sync's days; the AI's state; whether another device is paired), the worst first, each "Fine", "Worth a look" or "In the way" with what to do and a link to the page or guide. Read-only, `no-store`; a part the server can't say is left out |
| `/about`, `/privacy`, `/terms` | Since 0.2.0, open to anyone without a session (`pages/legal.ts`): the application home page, the privacy policy (the one Gmail permission, Microsoft's four, where mail is kept, what goes to the owner's AI service, what an agent sees, Google's Limited Use sentence; the website's policy says it in full, so change both) and the terms, which Google's Branding page asks for before a client leaves Testing; every page's footer links them and the source code (AGPL-3.0) |
| `/inboxes/:id` | One inbox, in its hat's tint: state, Sync now, Pause or Resume, Connection (the stored details, "Sign in with Google again" for a Gmail inbox when the server has it, and a form to give new secrets), and one form each for name and colour, icon and place, trust, agent access and the guide. This path is the contract's (`DASHBOARD_PATHS.inbox`): other interfaces may link to it |
| `/inboxes/:id/remove` | Says exactly what removing deletes and what it leaves alone, then removes |
| `/inboxes/:id/rules` | What the inbox learned, in the order the server checks rules: each rule's text, who made it (from `createdBy`: "You made it", "You taught it by correcting", or the agent by name, "Claude Code suggested it"; a rule from an older server that says `system` falls back to its source's words), how often it fired, its conditions and actions ("Put in Receipts, Mark done"), Turn on or off, Delete. Agents' suggestions first, with Accept and Dismiss. A form to add a rule, whose "Put it in" offers the six categories a person can choose (never "not sorted yet") |
| `/account` | The owner: email, when the password was set, and setting a first or new one (2026-11-24) |
| `/devices` | "Your server's address" first (2026-12-01); then apps and browsers, and agents with what each may do in every inbox (0.4.0), side by side. Marks this browser. Remove each. "Connect Claude or ChatGPT" with the address to paste (0.4.0). A code for a new app, and a code for a new agent with what it may do: the answer shows the code beside the server's address, as steps 1 and 2 in the app's own words ("Server address", "Pairing code"); since 0.2.0 for an app also step 3, "Or open it in the app": the pairing link as a QR code (inline SVG drawn from `uqr`'s matrix, `view/qr.ts`, with the address a phone reaches: the shared one, else Tailscale's, else the network's; none when no other device reaches the server) and "Open in the Usual Mail app on this Mac" (the shared address, else this machine's); for an agent, the server's address and its connector's (`/mcp`), never a link |
| `/devices/:id` | One agent (0.4.0, `pages/agent.ts`): what it may do in each inbox, saved as a whole; what it read and did, 50 entries at a time; removing it. The page of one that was removed stays for as long as its log does |
| `/oauth/authorize` | An assistant asks to be connected, and the person answers (0.4.0, `pages/assistant.ts`): below |
| `/handled` | Proposals waiting (all of them, up to 200) with Approve, Reject, and Approve all or Reject all; then history (applied, undone, rejected, failed) of rules, agents and the server's AI, 50 at a time, with Undo where the record is undoable. Filter by inbox with hat chips. `?silent=1` also lists silent records, which include every category the server's AI set ("Usual Mail's AI put it in Invoices, using example/decision-1") |
| `/ai` | The server's AI: its state and why there are no summaries when it isn't working, the service's own words, the last run, what waits (`pending`) and what it works through (all synced mail; the first sync's days), Test now and Pause or Resume; the connection with a key form (service and key; the key field is never filled; since 0.2.0 the services are core's `AI_SERVICE_CHOICES`, OpenRouter among them, with "Get a key from …" linking the service's key page, and the server's rough cost estimate under its words); each job's model with the server's default (empty means the default), and under "Draft answers" why it doesn't work, when it alone doesn't |

#### The server's address (2026-12-01)

The owner's words: "show the mail server ip in the web dashboard. when user is setting up the app and tries to connect
to the server, it might forget the ip or address there." Signed-in pages only: Home, Devices and agents, and the code
made for an app or an agent. `serverAddress(request, where)` (`src/http/address.ts`) chooses, and `view/address.ts`
shows each address in a monospace box (its scheme quieter) with a Copy button:

- **The host's public address** (`USUAL_MAIL_PUBLIC_URL`), when it isn't loopback, wherever the page was opened.
- **Else the address the page was opened at**, when that isn't this machine's own (`isLoopback`, the dashboard's own
  check since the review of 2026-12-01: `localhost`, `*.localhost`, a final dot, 127.0.0.0/8, `::1`, IPv4-mapped
  loopback, `0.0.0.0` and `::`; the cookie keeps its narrower `isLocalHost`): https when the proxy says
  `X-Forwarded-Proto: https`, never for this machine's own address.
- **Opened at localhost:** that address, "In the Usual Mail app on this computer" (as opened when that is
  `localhost`, 127.0.0.0/8 or `[::1]`; `localhost` for this machine's other names, `localhost.`, `app.localhost`,
  `0.0.0.0`, which the app refuses over plain http: `hereOf`, the re-check of 2026-12-01), and for a phone:
  - on a server that listens on its networks (`--host 0.0.0.0` or one address): each of the machine's addresses the
    app takes over plain http (`takesPlainHttp`, as the apps' `ServerAddress.isPrivate`: 10/8, 172.16/12, 192.168/16,
    Tailscale's 100.64/10, `*.ts.net` and fd7a:115c:a1e0::/48, fc00::/7, `.local` and single-label names; never a
    public one, which the app refuses, the review of 2026-12-01) with the port the page was opened at, up to six, the
    local network's first ("On the same Wi-Fi or network as this computer"), then Tailscale's ("Over Tailscale, from
    your devices on your tailnet"), and, with a local one, that there over plain http the app pairs with a code rather
    than the password (over Tailscale it takes the password); each written as the app reads it, lower case, without a
    final dot and IPv6 in brackets, and once (`nas.local.` is `nas.local`: the re-check of 2026-12-01); not when the
    page was opened over https (a proxy of its own); with only public addresses, that a phone needs HTTPS, and the
    guide; with only a link-local one (169.254/16, fe80::/10, from `--host`), that a phone usually can't reach it;
  - on one that listens on this machine only (the default): that a phone can't reach it, and the self-hosting guide's
    "Who can reach it" (Tailscale or HTTPS);
  - in the image (`USUAL_MAIL_CONTAINER`): that a phone needs this computer's own address on a shared network with
    the published port, or an HTTPS address, and the same guide;
  - on no network: that a phone can't reach it.
- **The copy button** is the one script (`assets/copy.js`), put inline into a page that says it has Copy buttons
  (`PageOptions.copy`: Home, Devices and agents, a code's page) and allowed by its SHA-256 in the policy. It copies with the clipboard API, or over plain http to another computer (no clipboard there)
  through a selection; "Copied" is said in a status region. Without scripts the button stays `hidden`, and a click on an
  address selects all of it (`user-select: all`).

#### What needs you (Home)

- Proposals: `handled` with `states: ["proposed"]`, limit 5. Proposals are never silent.
- **Changes that need a look:** `handled` with `attentionOnly: true` (newest 50): records that failed or carry an
  `error` (an undo the provider refused) or a `note`, in any state, whoever made them: since the final review's
  decisions (2026-11-17) the person's own change the provider refused shows here too ("You moved it to Receipts …
  It didn't go through: …"), while `/handled` stays rules' and agents' records. Silent records are never part of it: the
  dashboard never asks for them here, and drops any record marked silent. The heading counts them and says how many
  didn't go through; up to five are shown with the provider's words and Undo where it applies, then a link to
  Handled.
- **Drafts that didn't send:** `listDrafts` (limit 200), state `failed`, each with its inbox, subject, recipients,
  time and the provider's error. Nothing to do on the page: it says they stay drafts until sent again or deleted
  in the app.

#### The server's AI

- **The key, and the consent** (`GET /ai?service=…`, `POST /ai/key`): chips choose the service (Vercel's AI Gateway,
  OpenAI or Anthropic; default the one set). For that service the page shows what saving a key sends and to whom
  (the service's `aiDisclosure` answer, as `GET /v1/ai/disclosure` gives it, rendered by `disclosure()` in
  `src/view/ai.ts`; core's `aiDisclosure` and `AI_SENT_WORDS`: every inbox connected to the server,
  now and later; for a gateway, that it passes mail on to the company that runs each model; each job's model (the
  chosen ones for the service set, otherwise that service's defaults); that its terms apply; what is sent to categorize and to summarize; what is never sent; how far
  back history goes), then the key field (a password field that starts empty and is never filled again) and the
  button "Save the key and send every inbox's mail to …". The form carries the service the page showed, so the yes is
  to that service. It sends `updateAiSettings({ credentials })` and goes back to `/ai` ("From now on every inbox's
  mail goes to the AI"). A refusal is shown with the key taken out (`•••`). Nothing keeps the key.
- **Models** (`POST /ai/models`): one field per job, empty for the server's default (its id shown as the hint). For
  drafts the browser offers the models the server names (`AiJobSetting.choices`, a `datalist`; since 0.6.0). Only
  what changed is sent, since saving a model tests it at once. An id with spaces is refused before sending.
- **No history setting** (since 2026-11-18): the History card and `POST /ai/history` are gone (that address is 404).
  The Status card says in one line what the AI works through: all synced mail that isn't done, newest first, and how
  many days a new inbox's first sync takes (`GET /v1/first-sync`), with `usual-mail sync-days` when a person can change
  it, or that `USUAL_MAIL_SYNC_DAYS` sets it. The page has no form for the window (YAGNI).
- **Pause and test** (`POST /ai/pause`, `POST /ai/test`).
- **Removing the key** (since 2026-11-17): while a key is set, the AI page's Connection card has "Remove the key",
  which opens `GET /ai/remove`: what removing it does (all processing stops: nothing more of any inbox's mail is sent;
  threads keep their categories and summaries; the service and models are remembered; to use AI again, set a key
  again; pausing instead), then "Remove the key" (`POST /ai/remove`, `updateAiSettings({ credentials: null })`) or
  "Keep it". Done goes back to `/ai` with "The AI key is removed. Nothing more is sent, for any inbox."
  Without a key both go back to `/ai` and send nothing.
- **No per-inbox AI switch** (since 2026-11-17): the inbox's page and list show no AI state, and `POST
  /inboxes/:id/ai` is gone (it answers the dashboard's 404).
- **Icon and place** (`POST /inboxes/:id/place`): the six icons as choices and the place as a list from 1; only what
  changed is sent (`icon`, `position` from 0), and the server renumbers the others.

#### Handled

- Silent records (applied alone by a rule or an agent in an `act_silently` inbox, and every category the server's AI
  set) are left out of history unless the person follows "Show silent changes too" (`?silent=1`, sent as
  `includeSilent: true`). The server's AI is "Usual Mail's AI", with the icon Usual Mail uses for itself (the design
  system has no AI icon), and its line names the model in place of a reason, which the AI doesn't give. The choice is kept in
  the inbox chips, the pager and every form's return path. A silent record shown is marked "Done silently".
- Every record shows what the provider said: on a failed record "It didn't go through: <error>"; on any other
  record with an error "Undo didn't go through: <error>"; a note as "Note from the provider: <note>".
- A record whose thread is now in the trash stays listed, marked "In the trash", with Undo when it is undoable.
- A record whose thread skipped Screening while its sender isn't let in (`Thread.skippedScreening`, 2026-11-25) is
  marked with core's line, "Skipped Screening: a sign-in link" (`skippedScreeningLine`), as a badge beside the others.

#### An inbox's settings

- **Connection:** the stored details as facts (IMAP's and SMTP's server, port, TLS or STARTTLS and login, whether a
  copy of sent mail is saved; Gmail's client ID), from `Inbox.connection`. Then a disclosure, open when new details
  may fix the inbox (`needsNewDetails`: `statusReason` `needs_sign_in`, or none from a server before 0.1.2) or the
  form came back ("Give a new password…", "Give a new client secret and token…"). The attention alert above, and Home's
  list of inboxes that need attention, add the step for the reason (`attentionHint`; 0.1.2): new details or signing in
  again, the host's `usual-mail google set` or the Gmail API turned on in its client's project, or Sync now (`provider_error`, `not_syncing`, which Home offers as a
  button; a refused sign-in gets "Reconnect" there). Its form
  starts with the stored details (`connectionValues` in `src/pages/inboxes.ts`): servers, ports, TLS, the login,
  saving sent mail; the SMTP user only when it differs from IMAP's, and the address only when the login differs
  from it. So the person types the password (or the client secret and refresh token) and changes only what
  changed. Every field is sent again, because new credentials replace the stored ones whole. It posts to
  `/inboxes/:id/reconnect`, which calls `updateInbox(id, { credentials })` in the shape used to connect.
  - Missing fields are named and nothing is sent.
  - The server's answer is shown in words inside the form: the provider's words on `provider_error`, the server's
    on `invalid` (another address). Every secret typed is replaced by `•••` before a message is shown.
  - On success the page says the provider accepted the new details and the inbox syncs again unless paused.
- The attention note on a broken inbox points to Connection; the old "remove and connect again" text is gone.
- **Trust:** the three levels are explained as the contract's trust table has them: Suggest only proposes;
  Act with undo acts and every change shows in Handled with undo; Act silently acts quietly, Handled lists its
  changes only when asked, still with undo, and anything that went wrong is always shown. The form says a change
  applies from now on and earlier records stay as recorded. Trash and block always wait for a yes.
- **Removing:** the confirmation page says the server deletes its copy of the mail, the rules, the history in
  Handled, the drafts and the guide; agents lose access and briefs no longer show its section; nothing changes at
  the provider, labels and folders under "Usual Mail/" included; it can't be undone.

#### Devices

- Removing the last app or browser (this one or another) explains that the server then makes a new owner's code
  at once, prints it in its log and writes it to `owner-pairing-code` in its data folder.

#### Agents, and connecting an assistant (0.4.0)

What each may do and what is kept from all of them is in [the contract](../contract-agents.md).

- **`/devices/:id`** starts its form from what holds now (`agentLevelsNow`): saving a stored level for an inbox that was
  closed since would open it again.
- **`/oauth/authorize`** says who asks: the name the app gives itself, the host that proves it, and where the answer
  goes. It warns about a host it doesn't know and about an app on this computer. Then the inboxes, each Nothing, Read,
  or Read and draft; what holds whatever is chosen; a name; and whether to end an earlier connection of the same app.
- **Nothing is chosen for the person,** so one click, or one that another site aimed at the button, lets nothing in.
- **Only a yes goes back to the app by itself.** A no, or a request this server refuses, offers the way back as a link:
  anybody can send a person to this page with an address of their own.
- **An app that answers at this same host name would get the session's cookie** (`sharesCookies`): cookies don't know
  ports, so on localhost every app there gets them, and the cookie holds the person's whole token. A yes signs this
  browser out before it goes there (`endSession`) and the page says so; without a yes there is no link. The guide has
  Claude Code use `127.0.0.1` for the server, since it answers at `localhost` itself. Any other page on localhost still
  gets the cookie when it is opened in the same browser ([known-issues.md](known-issues.md)).
- **The way there and back is pages, not redirects.** Another site sent the person, so their browser kept back the
  `SameSite=Strict` cookie: `arrivingPage` goes on by itself (`<meta http-equiv="refresh">`) to this site's own sign-in,
  which has the cookie. The answer goes back the same way, since `form-action 'self'` stops a form whose answer
  redirects elsewhere. Both have a link too.
- **These pages answer `Cross-Origin-Opener-Policy: unsafe-none`** (`forAssistant`), and so does the sign-in on the way
  to them: the assistant's page may have opened them in a window it waits for.
- **The request is read twice,** for the question and for the answer. The form carries it, and the server checks it from
  the start each time. A parameter that is there twice is refused.
- `test/fake-agents.ts` is the fake's side of it. Every page and form is in the page-wide checks of `security.test.ts`.

#### Everywhere

- Form posts redirect back with `?done=<key>`. Only a fixed list of messages can be shown that way (`NOTICES` in
  `src/view/layout.ts`); nothing from the URL is printed.
- A pairing code is shown in the answer to its form, never in a URL of this site, and the page is not cached. Since
  0.2.0 an app's code also appears inside the `usualmail://` pairing link and its QR code on that same page; the
  link opens the app, which asks before it connects.
- After Undo, when `undo` returns a teach prompt, Handled shows the question with Yes and No, which call
  `answerTeach`. The prompt can't be fetched again, so that page is rendered in the answer to the form.
- Service errors re-render the page the form came from, with the service's message and the status from
  `ERROR_STATUS`. Forms keep what was typed, never a password, secret or token. `internal` errors are not shown as
  they are. `rate_limited` says how long to wait from `retryAfter`.
- Steps that can't be undone say what happens first: removing an inbox has its own page; deleting a rule,
  dismissing a suggestion and removing a device open a short explanation (a `details` element) first.
- Times are shown in UTC, and every page says so in its footer.
- **Outlook** (0.4.0) is connected and signed in again in the apps only: Microsoft sends a sign-in back to an address a
  browser page can't catch. Where the server offers it (`microsoftSignIn` in `/v1/info`), connecting an inbox says so
  (`OUTLOOK_IN_THE_APP`); an Outlook inbox has its facts and every other setting, and no form for new details
  (`OUTLOOK_AGAIN` says to use the app).

### Safety

- **Escaping:** pages are built with a small template tag (`src/html.ts`). Every string is escaped; only other
  templates go in as markup. Ids in paths are percent-encoded. Tests put hostile text in every name, address,
  subject, reason, error, note, failed draft (subject, recipient, error), guide, rule, device name, teach question,
  the AI service's `detail`, the models a person typed and the AI's model on its records, and in the provider's
  answer to new credentials, and a hostile cursor in Handled's query.
- **Secrets:** no page shows the session token or the AI key; the key field and every password field start empty;
  a service's answer that repeats a key or password typed in the same form is shown with it replaced by `•••`.
- **Cross-site forms:** every signed-in form carries a token derived from the session token (SHA-256 with a fixed
  prefix). The sign-in form uses a random value kept in its own `HttpOnly` cookie. Every post must also pass the
  browser's own check: when `Sec-Fetch-Site` is sent it must be `same-origin`; otherwise an `Origin` header, when
  sent, must name this host. A refused form changes nothing and gets a 403 page. Bodies over 256 KB get 413. A test
  finds every form on every page (Connection included) and fails on any form route not in its list; each listed
  route is posted without a token, with another session's token, and cross-site, and must change nothing.
- **Headers** on every response: `Content-Security-Policy: default-src 'self'; script-src 'sha256-…'; style-src
  'self'; img-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action
  'self'; frame-ancestors 'none'` (until 2026-12-01 `script-src 'none'`; the hash is the copy script's, `COPY_SCRIPT_HASH`,
  so no other script runs, from this site or inline; tests check the hash against `assets/copy.js` and that a page
  carries no script but that one, and only with a copy button), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, a
  `Permissions-Policy`, and `Cache-Control: no-store` on everything but assets.

### Look

- **The layout (the owner's request of 2026-12-01: "make it full screen and full width so menu wont wrap, also a bit
  better UI and UX"):** the top bar spans the window and stays at the top: the wordmark, the six sections on one row
  (they never wrap: from 60em they fit with room, and the row scrolls rather than wraps if text is larger), Sign out at
  the right. Below 60em the sections fold into a menu (a `details` element, no script) whose button names the current
  section. Open, the menu takes the screen wherever the page was scrolled to: the bar covers it from top to bottom
  (`position: fixed; inset: 0`), its panel on its own row under the wordmark, and scrolls on its own when the panel is
  taller than the screen (200% zoom, a phone on its side), so Sign out can always be reached; the page behind is hidden
  (`visibility: hidden`, so nothing there takes the focus, Skip to content included, and Tab after Sign out leaves the
  page) and held still (`overflow: hidden` on the root), so closing the menu returns to the same place. From 60em,
  where the menu is hidden, all of it is set back, so a menu left open as the window widens (an iPad turned) changes
  nothing. The reviews of 2026-12-01: an absolute panel ran past a short screen (`b942f09` put it in the page's flow);
  then the bar stopped sticking while open, so on a page scrolled down the menu opened at the page's top, off the
  screen (the re-check; fixed after `19ad92c`). Content takes the window's width inside a frame of 2.5 measures (1600 pixels), and each page uses it:
  Home and an inbox's rules a main column and a side one; Devices and agents, Account, the AI page and a code's page
  two columns; Inboxes a grid of cards with their hat's colour on top; an inbox's settings the cards beside an "On this
  page" list; Handled and Connect a list width (1.75 measures); questions and confirmations a narrow one. Pages before
  signing in are one card, centred. Page titles take the display role from 60em. Empty states are a dashed card with an
  icon; buttons, chips, fields and choices have hover states.
- `assets/dashboard.css` uses only the design system's variables. A test fails on any variable it doesn't define,
  any variable of its own, any colour literal, any length other than 0 and percentages, any font not set
  through a type role or family token, and any media query at a width other than 40, 60, 64 or 90em (variables can't go
  there). Sizes that aren't tokens are written as multiples of one, for example the 2px focus ring is
  `calc(var(--size-line) * 2)`.
- Headings are Geist Serif (title and heading roles); text and controls are Geist Sans. The wordmark is
  `Usual<span>mail</span>` in Prociono with the suffix colour, as in the design gallery. Light and dark follow the
  reader's setting through `tokens.css`. Surfaces are solid cards with the `raised` elevation.
- The pieces from `design/specs`: the hat label, small label and chip, the window tint inside one inbox, the
  attention line, and the reason line in Handled with its states. A provider's error is in the danger colour, a
  note in the body colour, each on its own line under the reason. The colour picker offers only the twelve hats.
- Every colour pairing used is one `design/test/contrast.test.mjs` checks.
- Accessibility the tests check: one `h1` per page, `lang`, a skip link, a label for every field, unique ids,
  hints and errors tied to fields with `aria-describedby` and `aria-invalid`, decorative icons hidden, visible
  focus (`:focus-visible`). Layout uses wrapping flex and grid with no fixed widths, so it reflows at phone width and
  at 200% zoom: every page was seen at 640 × 360 CSS pixels (2×) with nothing scrolling sideways (the re-check of
  2026-12-01).

### Assets

`scripts/embed.mjs` writes `src/generated/assets.ts`: `fonts.css`, `tokens.css` and `dashboard.css` joined into
one `app.css`; `assets/copy.js` as text (`COPY_SCRIPT`) with its hash (`COPY_SCRIPT_HASH`); the three fonts; the icon sprite; and the font and icon licences, each at a content-hashed path
under `/assets/` served with `Cache-Control: public, max-age=31536000, immutable`. Font links inside the stylesheet
are rewritten to the hashed names. It also exports the twelve hats (name and light fill, read from the light block
of `tokens.css`) and the icon names. `--check` fails when the file on disk differs from what it would write.

## Layout

```
src/index.ts         the export
src/app.ts           the Hono app: headers, assets, sign-in, the session guard, errors
src/html.ts          the escaping template tag
src/hats.ts          the twelve hats and nearest-hat matching (OKLab), as design/scripts/lib does it
src/http/            session cookie and form tokens, security headers and assets, form and error helpers; address.ts
                     the address to type into the apps
src/routes/          one file per section: home (and Handled), inboxes, rules, ai, devices (and one agent), assistant;
                     credentials.ts reads connection details for connecting and reconnecting
src/pages/           one file per page family; returns HTML. connect.ts also holds the shared IMAP and Gmail fields;
                     inbox-ai.ts the inbox's icon and place; google.ts the Sign in with Google pieces;
                     google-setup.ts the Google client's guided set-up; legal.ts the three public pages
src/view/            the page shell, shared pieces, the reason line, words; ai.ts the AI's words and what is sent;
                     address.ts the server's address with its copy buttons; levels.ts what an agent may do, as choices
src/generated/       assets.ts, written by scripts/embed.mjs
assets/dashboard.css the dashboard's own styles
assets/copy.js       the copy buttons' script, the only one
test/                fake-service.ts (an in-memory MailService) and fake-data.ts, helpers.ts, and the tests
```

## Decisions

- **One script, by its hash (2026-12-01).** The owner asked for a copy button beside the server's address; a button
  that copies needs a script. It is put inline, and the policy names its SHA-256 rather than `'self'`, so nothing else
  this site serves (an attachment, a picture) could ever run as a script. Every page still works without it.
- **The address is worked out per request, not stored** (2026-12-01): the host's public address when it has one, else
  the one the page was opened at, and for localhost what the host knows of the machine (`ServerWhere`). The dashboard
  reads nothing of the machine itself: it runs on Cloudflare too.
- **A full-width bar, not a sidebar** (2026-12-01): the owner asked for the menu on one row, and the apps use a row of
  tabs at the top.
- **No JSX.** The server runs from TypeScript source with Node's type stripping, which doesn't handle `.tsx`.
  Pages use a tagged template that escapes every string instead. Hono is used for routing, cookies and the body
  limit.
- **One stylesheet, one sprite.** The icon sprite is loaded by `<use href>` from this site; the policy's
  `default-src 'self'` covers it whichever directive a browser applies. The inbox icons (person, building, briefcase,
  house, shop, globe) come from the same sprite, re-embedded after `design/` added them.
- **`Referrer-Policy: same-origin`, not `no-referrer`.** With `no-referrer`, browsers send `Origin: null` on a
  site's own form posts, which would make them look cross-site.
- **Form tokens derived from the session,** so the dashboard keeps no state. They change when the session does.
- **Thirty-day cookie.** Device tokens don't expire on the server. A browser that never signs out stays in the
  device list until removed there.
- **UTC times.** A page rendered on the server doesn't know the reader's time zone, and there are no scripts.
- **A colour is only sent when a different hat is picked.** A stored colour that isn't a hat key shows as its
  nearest hat; saving the name alone doesn't change it.
- **New rules' actions are sent in a fixed order:** let the sender in, move, stack, read, done, block, trash.
  Stack and done together are refused, because a thread on a stack is never done.
- **An agent's pairing code typed into sign-in is used up.** Pairing happens before the kind is known, so the new
  agent device is revoked at once.
- **New credentials start from what was stored.** `Inbox.connection` gives the details that aren't secret, so the
  form fills them in and asks for the secrets; it still sends the whole connection, since credentials are replaced
  whole.
- **Silent records shown only by a link,** not a stored setting: the dashboard keeps no state, and the link keeps
  the choice in the URL.
- **The AI page is the one addition of the fifth revision,** because without it the product can't be set up from a
  browser.
- **Saving a key carries the service the person was shown,** so consent is to that service: the dashboard keeps no
  state, so the form does, and the service is chosen by a link (no script) so its words are on the page before the
  key is typed.
- **Sign in with Google links to Google instead of redirecting a form there:** the page's `form-action 'self'` would
  block a form whose answer redirects off-site. The form starts the sign-in and the answer is a page with "Continue to
  Google" (a new tab), how long it works, and Google's rules in core's words (`GOOGLE_RULES_WORDS`); only an http(s)
  address is linked. Google sends the person to the server's own page afterwards; this dashboard doesn't follow it
  (no scripts, no state), so the page says to come back and look.
- **"What needs you" includes notes,** because the contract says a record with a note is never silent and counts
  there; it asks `handled` with `attentionOnly`, so an older note or one on an undone record is found too.

## Checks (2026-11-17, this Mac, Node 22.23.2)

- **Agents, and connecting an assistant (2026-12-24, 0.4.0):** `npm run check`: assets current, both type checks clean,
  266 tests in 52 suites. New: `agents.test.ts` (the list, one agent, its log's pages, one that was removed) and
  `assistant.test.ts` (who asks, every answer, what comes back refused, the way there without a cookie, the headers). In
  workerd a test signs an assistant in through these pages (`server/test/cloudflare/agents.test.ts`). **Seen in headless
  Chrome 159** against the demo server: Devices and agents, an agent's page and the question at 1440 and 390 pixels, the
  question dark and light, none scrolling sideways. **And the whole way of an assistant's window,** opened by a stand-in
  for claude.ai's page that Chrome was given instead of the web: to the sign-in first, then the question with nothing
  chosen; allowing nothing refused on the same page; allowed, it went back by itself with the code, `state` and `iss`,
  and the page there still had the window that opened it; a second one went straight to the question; a no stayed until
  its link was pressed. In another site's frame the page doesn't show. The real Claude Code signed in through it too
  ([server-agents.md](server-agents.md)). What looking found: the lists in the cards were set in for bullets that didn't
  show, here and on the AI page (`.sent`, now with them).

- **After the reviews of the redesign (2026-12-01):** `npm run check`: assets current, both type checks clean, 199
  tests after the first review (`b942f09`, `77fffb8`: the menu in the page's flow, only addresses the app takes over
  plain http), 204 after the re-check. New: the open menu's rules and that every one is set back from 60em
  (`test/css.test.ts`); both code pages, answers to a form, in every page-wide check, so the Copy script there is
  tested (`test/security.test.ts`: removing `copy: true` from either fails); 172.16/12's lower bound, addresses
  without a final dot and IPv6 in brackets, the line for this computer, and a link-local address alone
  (`test/address.test.ts`). 21 changes to the new code each made a test fail. Measured in headless Chrome against the
  demo server on a scratch port, scrolling to 900 first and then tapping Menu: at 390 × 844 (2×), 640 × 360 (2×) and
  844 × 390 on Home, Handled and Devices, the button stays at 8 pixels and the panel at 68 to 419; Sign out is on
  screen at 390 × 844, and at 640 × 360 and 844 × 390 opens just below the bottom edge, one scroll of the menu or one
  Tab away, with nothing covering it once there (the re-check's correction: the script scrolled it into view before
  measuring); Tab after it leaves the page (or wraps to the wordmark), nothing scrolls sideways, and
  closing returns to 900 (until the fix: the button at −1,251 and the panel at −1,191 to −840). At the very bottom of
  a page closing lands one bar higher (61 pixels): with the bar out of the page's flow the page is that much shorter.
  Opened at 820 × 1180 and turned to 1180 × 820: the bar sticks at 0 with no extra padding, the sections show and the
  page is visible. At 960, 1024, 1280, 1440 and 1920 the bar, page and footer measure the same as before the fix.
  Every page at 200% zoom: above. Safari and Firefox not tried.

- **The redesign and the server's address (2026-12-01):** `npm run check`: assets current, both type checks clean, 186
  tests in 38 suites pass; 14 changes to the new code (the address's choice and places, the policy, the script, the
  media queries) each made a test fail. New `test/address.test.ts`: which address is offered (the public
  one wins; else the one opened at, https behind a proxy; a loopback public address isn't offered; at localhost the
  network's addresses with the port, Tailscale's last and marked; none over https; on no network; listening on this
  machine only; in a container; nothing known), and where (beside a code for an app, before it; an agent's with the
  connector's; Devices and Home; never before signing in; the words for a phone in each case). `test/security.test.ts`:
  the policy's script hash is the copy script's, as embedded and on disk, and no page has another script or one without
  a copy button. `test/css.test.ts`: the media queries' widths. Seen in headless Chrome against the demo server on a
  scratch port with `--public-url https://mail.example.org` and without: every page at 1440 and 390 pixels, no page
  scrolling sideways at 390, the menu open at 390.

- **First-sync progress (2026-11-23):** `npm run check`: assets current, both type checks clean, 161 tests in 31
  suites pass. New in `test/pages.test.ts`: an inbox whose first sync runs shows "Fetching your mail · 1,200 of 3,400"
  in the list and on its page, and "Paused" once paused (failed first).
- **Sign in with Google, then the removal of the per-inbox AI switch, then the disclosure route (2026-11-17):** `npm
  run check`: assets current, both type checks clean, 159 tests in 31 suites pass (the AI page shows the service's
  answer word for word, the fake building it with core's builder) (162 after Sign in with Google; the switch's tests went with
  it). New `test/google.test.ts` (6): the Gmail connect page offers Sign in with Google first and only when the server
  has it; starting answers with a "Continue to Google" link, the time it works until and Google's rules in core's
  words; a missing name or hat, and a server refusal in its words; an address that isn't http(s) is never linked; a
  Gmail inbox's page offers "Sign in with Google again", an IMAP inbox's doesn't; a signed-in inbox says so. The two
  new forms are in the security test's list (refused without the form token, with another session's, and
  cross-site). Rewritten for the switch's removal: the AI page shows core's words above the key field for the service
  its chips chose (another service's without models), the button names the service, removing the key "stops all
  processing", an inbox's page has no AI switch and its old form answers 404, the list shows no AI column. The fake
  service implements `startGoogleSignIn` and `info().googleSignIn` (`googleInfo`) and no longer turns inboxes off.
  No page was opened in a browser.

- **Fifth revision:** `npm run check`: assets current (re-embedded from `design/dist/web`, with the inbox icons), both
  type checks clean, 150 tests in 29 suites pass (123 in 25 before). The fake service follows the fifth revision
  (inboxes with icon, position and `aiProcessing`, on only with a key; the AI's settings without the key, another
  service turning AI off everywhere; the AI as an actor in Handled; split into `test/fake-service.ts` and
  `test/fake-data.ts`). New `test/ai.test.ts` (19): the AI page in each state, the key sent once and never in a page,
  a refusal repeating the key shown as `•••`, models and history sending only what changed, pause and test, the
  switch's words before the button, a changed service refused, no key, icon and place with renumbering, the AI on Home
  only for the three states that need a person, the AI's line in Handled, the rules form's categories. Every new form
  is in the security test's list (refused without the form token, with another session's, and cross-site, changing
  nothing), the AI page is among the pages checked for escaping (a hostile `detail` and model ids), headers, one `h1`,
  labels and unique ids, and no page shows the sample's AI key. Older tests now read the fifth revision's sample.
- **After the review's decisions (2026-11-17):** `npm run check`: assets current, both type checks clean, 154 tests in
  30 suites pass. New: removing the key (its page asks first; cross-site and token-less posts refused, the page among
  every page's checks), the disclosure in core's words (the test checks core's sentences whole; "out of your server"
  now, as the command says it), service names from core. The fake service follows the server on removal (inboxes
  off, the service and the chosen models remembered, no defaults without a connection).
- **Independent review (2026-11-17):** `npm run check` again: assets current, both type checks clean, 150 tests in 29
  suites pass. **Joined, with requests only** against the fifth revision's built server (`--dev-fake-ai`; no browser):
  signed in through the form with a code from `usual-mail pair`; Home showed "Usual Mail's AI needs you" for key
  refused, model not found and out of credit (with the scrubbed words and a link to `/ai`) and not for unavailable;
  `/ai` had an empty password field and no part of the key; posting a key cross-site or without the form token was
  refused (403, nothing changed), a key with a space came back 400 without the key in the page, a good one was saved
  (303); the inbox's page showed the words of what is sent and to whom above "Turn AI on and send its mail to Vercel's
  AI Gateway"; after the service moved to OpenAI, that form answered 409 with OpenAI's words and nothing changed, and
  the form with OpenAI turned it on; a cross-site post to the switch was refused; a model id with markup came back
  escaped; history above the most allowed was refused.
- After the final review's decisions (2026-11-17): `npm run check`: assets current, both type checks clean, 123
  tests in 25 suites pass. New: Home shows the person's own refused change, `/handled` doesn't (failed first against
  the fake service, which then followed the old rule; the fake now mirrors the contract). Joined: on the built server
  with an IMAP inbox on a local test server, a person's move the IMAP server refused showed on Home as "1 change needs
  a look … You moved it to Receipts … It didn't go through: …" (requests only, no browser).
- `npm run check` (fourth revision): assets current, both type checks clean, 122 tests in 25 suites pass. New:
  the stored connection shown and filled in (TLS and STARTTLS, a login that isn't the address, a separate SMTP
  user, sent mail not saved, Gmail's client ID), Home asking with `attentionOnly` and showing an undone record's
  note, and rules naming the agent that made them.
- Final review (2026-11-17): `npm run check` again: assets current, both type checks clean, 122 tests in 25 suites
  pass. **Joined, with requests only** (the built server on a scratch data directory with an IMAP inbox on a local
  test server; no browser): a signed-out `/` redirected to `/sign-in`; signing in through the form with a code from
  `usual-mail pair` set `usual-mail-session` and redirected; Home listed the three proposals (two an agent's, one a
  rule's) and Handled's Approve all applied them, each then seen at the mailbox; the trust form changed the inbox to
  act with undo, then act silently; Handled left the silent record out and showed it, marked "Done silently", with
  `?silent=1`; the Connection form came filled with the stored details and no password, a wrong password came back
  as 502 with the provider's words and without the typed password, a cross-site post and a post without the form
  token were refused with 403, and the new password was accepted (the inbox went `connecting`, then `ok`); Home's
  "1 change needs a look" showed an agent's move the IMAP server refused, with the provider's words; Sign out
  revoked the last person's device (the server then wrote a new owner's code); while pairing was rate-limited the
  sign-in page answered 429 with "Too many wrong codes. Wait 9 minutes, then try again."
- Third revision: 120 tests in 25 suites pass.
- Request-only run against the server's demo mode, from the server's source as it stood mid-round (scratch port
  and data, stopped afterwards; no browser): sign-in with the owner's code through the form; Home (attention,
  proposals; the sample's silent record left out); Handled without and with `?silent=1` (the silent record shown
  only with it, marked "Done silently"); the inbox page with Connection open for the inbox that needs attention;
  new IMAP and Gmail credentials refused by the demo's memory provider with its words shown and no secret in the
  page; the removal page's words; the trust words.

## Not done or not verified

- The window an assistant opens in Safari and Firefox, and one opened by claude.ai or chatgpt.com themselves: not tried.
- Screen readers and a real phone: the look was seen only in headless Chrome (2026-12-01), every page at 200% zoom
  too; keyboard use only for Tab past the open menu. The open menu in Safari and Firefox: not tried.
- The copy button on plain http from another computer (the selection's way) and in Safari and Firefox: not tried.
- Never run on Cloudflare.
- Times aren't in the reader's time zone.
- No live updates: pages show the state when loaded.
- Accepted new credentials were only checked against the fake: the demo's provider refuses real-shaped ones, and
  no real mailbox was used.
- Drafts: only failed ones are shown, on Home, without actions. A sent draft's `note` is kept in its thread for a
  day (`thread(id).drafts`), and the dashboard shows no threads, so it doesn't show draft notes: the apps' thread
  view and the connector's `read_thread` do.
- Not built: the brief, editing a rule's text or conditions, reading mail, sending or deleting drafts, counts or any
  thread list, following a Google sign-in's outcome on the page (no scripts: the person comes back and looks).
- **The AI page and switch were checked against the fake and, in the review of 2026-11-17, with requests against the
  built server.** No browser.
- **The service's `detail` is shown on `/ai` and Home as the server gives it.** The server scrubs the key from it
  (`scrubKey`), except the key written another way, such as base64 (see [known issues](known-issues.md)).
