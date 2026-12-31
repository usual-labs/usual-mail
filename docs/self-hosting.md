# Running your own Usual Mail server

[The short path](get-started.md) takes you from nothing to your first inbox; with your own agent,
[copy the starter prompt](../README.md#run-your-server). This page is the reference: sections 1–3 run the server with
the `usual-mail` command from a copy of the repository, sections 4–9 hold for every server, and Cloudflare has
[its own part](#on-cloudflare). Most people start with [Docker Compose](deploy.md) instead of sections 1–3.

**Usual Mail is early.** Everything below is built; what has run outside this project's own tests: the Docker image
on Macs; the Cloudflare server, in daily use with several Gmail inboxes on the maintainer's own account since
2026-11-25, with Google sign-in and the AI through Vercel's AI Gateway. Not yet with a real key: OpenRouter, OpenAI and
Anthropic. Not yet with a real mail provider: IMAP (it passes the tests against Dovecot and GreenMail in Docker; what
held it back from real mail was fixed in 0.2.0), and Outlook, new in 0.4.0 (it passes the tests against a stand-in made
from Microsoft's documentation). Expect rough edges, and keep your mailbox's own app at hand.

## 1. What you need first

These prerequisites are for installing the optional CLI from source. The Compose setup above uses the published image.

- **A computer that stays on** while you want your mail sorted: your Mac is fine to start with. The server only
  works while it runs.
- **Node.js 22.18 or newer** (`node --version` says which you have), or **Docker** if you prefer containers.
- **Outbound access to the web** (http and https, ports 80 and 443) for the server, beside your mail provider and AI
  service: it fetches the pictures in your mail for your apps (see "Pictures in your mail" below). Without it, mail
  still works and pictures from the web don't show.
- **A copy of Usual Mail's repository** on that computer. There is no installer yet: you build the `usual-mail`
  command and the server from it.

In the repository's folder, build the command:

```
cd cli && npm install && npm run build && cd ..
alias usual-mail="node $PWD/cli/dist/usual-mail.mjs"
```

(The alias lasts until you close the terminal; add it to your shell's settings to keep it.) `usual-mail --help`
lists every command, and `usual-mail <command> --help` explains one.

## 2. Get the server running

`usual-mail init` sets up a server on this computer, starts it, waits until it answers, and pairs the command with
it. In a terminal it asks how to run the server, where to keep its data, which port to use, and how many days of mail
a new inbox's first sync takes (below). Running it again with the same settings changes nothing, unless a newer build of
the server is there by then: that one takes the older one's place ([updating](#10-updating)).

**With Node** (the way this project has tried):

```
for part in core mail dashboard mcp server; do (cd $part && npm install); done
(cd server && npm run build)
usual-mail init --mode node
```

**With Docker** (tried with Docker Desktop on a Mac):

```
usual-mail init --mode docker
```

The CLI builds a missing image from the checkout. For the published image, follow the [Compose setup](deploy.md).

In a container the server works in UTC unless it is given `TZ`, a time zone name like `Europe/Berlin`: the day each
message was sent, as the AI reads it, and the times in its words (an inbox that "hasn't synced since 25 Nov, 14:02").
With Compose, set `TZ` in the `.env` beside `compose.yaml`. `usual-mail init --mode docker` doesn't pass one yet; with Node the
server uses your computer's own.

Either way, by default:

- the **data** lives in `~/.local/share/usual-mail` (`--data-dir` chooses another folder). It holds your mail, the
  sealed passwords and keys, and the key that seals them, all readable only by you. Back it up: losing it means
  connecting every inbox and setting the AI key again. Its `pictures` folder holds copies of the pictures your mail
  showed (at most 256 MB; a copy goes after 30 days unseen, and an inbox's go when you remove it); it needn't be
  backed up.
- the server listens on **port 8484** (`--port` chooses another), at `http://127.0.0.1:8484`.
- a new inbox's **first sync takes the last 30 days** of its mail (`--sync-days` chooses another number). When you
  connect an inbox, the server first copies that much of its mail and sorts it; older mail stays in your mailbox, and
  new mail always arrives.

**The first sync's days are kept with the server's data,** in `settings.json` in its data directory, so every
`usual-mail start` uses them, with Node and with Docker alike. `usual-mail sync-days` says the number, and
`usual-mail sync-days 7` changes it and restarts the server so it takes effect:

- **Fewer days** take effect at once, also for an inbox whose first sync is still running: it stops fetching mail
  older than that, and what it fetched already stays.
- **More days** apply to inboxes you connect from then on. An inbox already connected keeps the mail it has: fetching
  more for it would be a new first sync, which only removing the inbox and connecting it again starts (and removing
  it deletes its rules and history on the server).

`USUAL_MAIL_SYNC_DAYS`, set where the server starts, wins over the saved number; with Docker Compose, set it in
`compose.yaml`. `usual-mail status` and `usual-mail doctor` show the number the server uses.

Afterwards:

| To | Run |
|---|---|
| Stop it | `usual-mail stop` |
| Start it again | `usual-mail start` |
| See whether it runs and answers | `usual-mail status` |
| Read its log | `usual-mail logs` (`--follow` keeps showing new lines) |
| Check everything and hear what to fix | `usual-mail doctor` |
| See or change how many days a first sync takes | `usual-mail sync-days`, `usual-mail sync-days <days>` |

With Node, the server doesn't start by itself when the computer restarts yet: run `usual-mail start`. With Docker it
starts with Docker until you stop it.

## 3. Who can reach it

**By default only this computer can reach the server:** it listens on `127.0.0.1`. That is the safe start, and it is
enough for the Mac app on the same Mac.

To use it from your phone or another computer, never open the port to every network. Instead:

- use a private network between your own devices, such as Tailscale or WireGuard, and make the server reachable on
  that network's address only; or
- put a reverse proxy that serves HTTPS (Caddy, nginx or Traefik) in front of it, and keep the server itself on
  `127.0.0.1` for the proxy to reach. The server should then count wrong passwords per client from the proxy's
  `X-Forwarded-For`, rather than all as the proxy's, which takes `USUAL_MAIL_TRUSTED_PROXIES=private` where the server
  starts ([deploy.md](deploy.md#behind-a-proxy)). `usual-mail` doesn't pass that setting on itself: **with Node**, the
  server takes the environment of the `usual-mail` command that starts it (`init`, `start`, and `sync-days` when it
  restarts the server), so export the variable in your shell's profile, not only for one command; **with Docker**, the
  container `usual-mail` makes is given only its address, so behind a proxy run the server with
  [`compose.yaml`](../compose.yaml) instead, which publishes it on `127.0.0.1:8484` the same way and has the setting
  available in `.env` ([use an existing HTTPS proxy](deploy.md#use-an-existing-https-proxy)). Without
  it, one client's wrong passwords can make everyone wait for ten minutes.

Pairing codes and tokens must never travel without HTTPS outside a private network. `usual-mail doctor` warns when
other devices can reach the port. Only Caddy has been tried, on one Mac ([deploy.md](deploy.md)).

### Pictures in your mail

Your apps never load a picture from the web themselves. The server fetches a picture the first time you open a
message, takes tracking pictures out before that (those on its list of known trackers, and invisible ones), and keeps
a copy, so opening it again tells the sender nothing. Mail from senders you haven't let in, and from senders you
blocked, shows no pictures from the web until you let them in.

What it doesn't hide: the first time you open a message, a picture made for you alone that isn't a known tracker still
tells its sender you opened it, and when. The site sees the server's address: if the server runs at home, that is your
home's address; if it runs on a rented server, it is that server's address, the same for every sender. Links in mail
still tell their sender when you click them.

The server fetches only pictures that appear in your mail, never from your own network or the computer it runs on,
and never more than 10 MB or 15 seconds for one. A picture it refuses shows blank and isn't asked for again; one
whose site keeps failing is tried at most three times. It looks names up with your DNS servers, not your hosts file.

## 4. Give the server its Google client (for Gmail)

For Gmail sign-in, create one Web application OAuth client in your own Google Cloud project. Every Gmail
inbox on your server uses it. In the paired Mac or iPhone app, **Connect your Gmail → Let my agent do it →
Copy the prompt** includes your server’s redirect address. The paired CLI prints it with `usual-mail google prompt`.
You can also [copy the Google browser-agent prompt here](google-setup-agent.md#the-prompt) or
[follow the manual steps](google-setup.md#1-at-google-cloud).

Give the downloaded JSON to the app with **Choose file…**, to the dashboard's Gmail page (**Inboxes → Connect an
inbox → Gmail**, which since 0.2.0 shows the same set-up and takes the file), or
[install the client on the host](google-setup.md#2-give-it-to-your-server). Then use **Sign in with Google** for each
mailbox. `usual-mail google` reports whether sign-in is available. A client in Testing asks each inbox to sign in
again every seven days; [Leaving Testing](google-setup.md#leaving-testing) ends that.

You can skip this and connect Gmail with a client id, secret and refresh token you made yourself, connect
[Outlook](#outlook-and-microsoft-365), or any other mailbox over IMAP.

## 5. Pair the Mac app

The app needs the server's address and a pairing code, or the server's password once it has one.

- **The address:** `http://127.0.0.1:8484` when the app runs on the server's Mac (with another port, that port).
- **A pairing code:** run `usual-mail pair`, or on the dashboard's **Devices and agents**, **Make a code for an app**.
  It works once, for 15 minutes. The dashboard shows it with a QR code (since 0.2.0): your iPhone's camera opens it in
  the app with the address and the code filled in, and on the Mac **Open in the Usual Mail app** does the same.
- **The password:** if you claimed the dashboard after starting Docker Compose, use that password in the app. If
  `usual-mail init` paired the command with the server, the server has an owner but no password yet. Once the app is paired, set one in the app's **Settings**, **Accounts** (or on the dashboard's **Account**
  page): from then on the app on another Mac, the iPhone app and the dashboard sign in with the address and it.

In the Mac app, press **Get started**, choose **Your own server** and press **Continue**. Under **Connect to your
server**, enter the address as **Server address**, press **Use a pairing code instead**, enter the code as **Pairing
code**, and press **Connect**. With a password set, enter it as **Password** instead.

**A server set up without `init`** (with Compose, or on a host in [deploy.md](deploy.md)) has no owner at first. On
the server's own computer, whoever opens its address and sets its password first owns it, in a browser or in the app
(**Connect** with a new password offers **Set up your server**: type it twice, and an email if you like). From any
other computer (since 0.2.0) the server also asks for its **set-up code**, the owner's code below, so nobody who finds
the address first can take it. With `USUAL_MAIL_OWNER_EMAIL` set before it first starts (the exact address your Google
account shows, including dots and a `+` suffix), a claim needs Google sign-in as that address instead. You can also
sign in with the owner's code and set the password on **Account**. [First sign-in](deploy.md#claiming-your-server). Once used (a password set, a device paired, even one since signed out,
or an inbox), a server can never be claimed again; claiming ends the owner's code, so pair the `usual-mail` command
afterwards with a code from the dashboard's **Devices and agents** page.

**Forgot the password?** On a device that is still signed in, set a new one: the dashboard's **Account** page, or
Settings, Accounts, in the app. With none at hand, open the address in a browser and choose **Forgot your
password?**: the server writes a recovery code where it writes the owner's code (below), never on the page. Sign in
with it, then set a new password.

**The owner's code.** Whenever no app or browser is paired, the server makes an owner's pairing code and writes it to
`owner-pairing-code` in its data directory, readable only by you. A new one is made when it expires unused (after 24
hours) and whenever the last app or browser is removed, so you are never locked out. The server prints a code in its
log once, when it makes it; when it starts again while the code still waits, its log only says so and where the file
is. So read the code from the file, not from `usual-mail logs`. `usual-mail init` pairs the command with it, which is
why the app then needs a code from `usual-mail pair`. If you set the server up without `init` (with Compose, say),
set its password as above, or pair the app with the owner's code from the file (`compose.yaml` says how to read it).

You can also open the server's address in a browser on the same computer for its dashboard, and sign in there with the
password or a pairing code.

**Forgot the address?** The dashboard shows it, with a Copy button, on Home and on **Devices and agents**, and next to
the code **Make a code for an app** makes, as the app asks for them: **Server address**, then **Pairing code**. Opened
at `localhost` or `127.0.0.1`, which on a phone is the phone itself, it says what a phone uses instead: this computer's
addresses on its networks when the server listens on them (`--host 0.0.0.0`; on a network you trust, or over Tailscale),
or that it listens on this computer only (the default; see [Who can reach it](#3-who-can-reach-it)). With
`USUAL_MAIL_PUBLIC_URL` set, it shows that address.

## 6. Connect Gmail

Right after pairing, the app asks **How much old mail?**: the last 7 days (recommended) or the last 30 days of the
mail already there, brought in when an inbox is connected, and every bit of it sorted and summed up with your AI key.
Then it shows **Connect your mail**: **Gmail**, where you press **Sign in with Google** (and **Add another Gmail** for
more, then **Continue**), [**Outlook or Microsoft 365**](#outlook-and-microsoft-365), or, where the server takes it,
**Another mailbox (IMAP)** with the details your provider gives other mail apps. Or run:

```
usual-mail inbox add --provider gmail
```

Your browser opens Google's sign-in. Choose the account; Google warns that it hasn't verified the app (your own client
in Testing isn't verified; continue past it); allow Usual Mail to read, compose and send your email. A page from
your own server then says "Gmail is connected"; go back to Usual Mail. The browser must be on the server's computer
when the server's address is `127.0.0.1`.

**Every week:** while your Google client's consent screen is in Testing, Google ends the sign-in after seven days.
The inbox then says it needs attention: the apps mark it with a warning and say it stopped syncing, with **Sign in
again**. Sign in again in place: that button, or in the app's **Settings**, under **Inboxes**, **Sign in with Google
again…** on that inbox, or `usual-mail inbox reconnect <inbox>`. Its rules and history stay. (**Add a mailbox…** there
connects another one later.)

Since 0.1.2 a short outage doesn't warn: a mailbox that can't be reached, times out or answers with errors needs
attention only once that has gone on for ten minutes, with **Try again**. A refused sign-in, or your server's Google
client gone or refused (which you fix with `usual-mail google set`; on Cloudflare, with the Worker's Google secrets),
needs it at once. An inbox none of whose syncs has finished for 15 minutes (or five poll intervals,
`USUAL_MAIL_POLL_SECONDS`) while the server runs says when it last synced; **Try again**, and if it stays, restart the
server.

Other mailboxes: `usual-mail inbox add --provider imap` asks for the IMAP and SMTP servers and the password.
Use an app password where your provider offers them (Fastmail and iCloud require one). If the server can't find your
mailbox's Sent folder, the dashboard and `usual-mail inbox list` say so; name it with the Sent folder field or
`usual-mail inbox reconnect <inbox> --sent-folder "Sent Items"`. A mail server on the same machine as Usual Mail,
reached at 127.0.0.1, is reached without STARTTLS: use its TLS port (usually 993) with TLS from the start. IMAP has so
far run against test servers only, not a real provider's.
`usual-mail inbox list` shows each inbox and how its first sync goes: it says "connecting" until the first sync is
done, which can take a few minutes for a busy mailbox.

### Outlook and Microsoft 365

Since 0.4.0, in the Mac or iPhone app: **Outlook or Microsoft 365** when you add a mailbox, then **Sign in with
Microsoft**. Your server needs an app registration at Microsoft for it, which you make once: free, without a secret, and
no address on the internet needed. [Microsoft set-up](microsoft-setup.md) has the steps, and what to do when an
organisation's administrator has to allow it. The command and the dashboard show these inboxes but can't sign in with
Microsoft. It hasn't been tried with a real Microsoft account yet.

## 7. Your AI key

The server can sort each mail by what it is (a conversation, a newsletter, an invoice and so on) and sum it up in a
line, with an AI key of your own: **Vercel's AI Gateway** or **OpenRouter** (each one key for several companies'
models), **OpenAI** or **Anthropic**. On OpenRouter the server asks for companies that, by OpenRouter's account,
don't collect what they receive (which isn't a promise of no retention at all). Before you save a key, every interface
shows what is sent, to whom, and a rough cost with the server's default models, on your own account at the service:
about 40 US cents for every 1,000 messages on Vercel's AI Gateway (measured on one person's mail in December 2026),
and an estimated 50 to 80 on the others.

In the apps, the step after connecting mail is **Add your AI key**; on the dashboard, its **AI** page. The AI sorts and
sums up all the mail the server brings in that isn't archived, new mail first, the rest at an even pace; when the
service asks it to slow down, it waits and goes on. From the command line:

```
usual-mail ai set
```

asks which service, shows exactly what is sent and to whom, asks for your yes, and only then asks for the key (unseen).
**Saving the key is your yes for every inbox's mail, now and later:** there is no switch per inbox. In short, for each
thread: to sort it, the subject, the newest incoming message's sender and its text (up to 4,000 characters); to sum it
up, the subject and the messages' text (up to 8,000 characters), with every email address removed; and once nobody has
answered its newest mail for a working day (three, when that mail is yours), that mail's text again, to ask whether it
waits for an answer. **When you ask for a draft,** and only then: the conversation (up to 8,000 characters), up to eight
mails you sent from that inbox, so the draft reads like you, the name on your mail and what you typed or said. What you
say becomes words on your device, and no recording is sent. **When you ask for a translation,** and only then: that
message's subject and text (up to 24,000 characters), without its links and email addresses. Never attachments, pictures, other recipients, your passwords, your rules, anything from a sender you
blocked, spam, threads in the trash, or threads that are done, except the receipts and invoices of the last two months,
whose amounts it reads, and what a draft or a translation you ask for needs. One-time codes are never summed up. The
whole list is in the contract's [what leaves the server](contract-ai.md#what-leaves-the-server). `usual-mail ai status`
says how the AI is doing; `usual-mail ai pause` stops sending for a while; `usual-mail ai remove` removes the key, and
nothing more is sent.

## 8. Connect Claude or ChatGPT

New in 0.4.0, and not needed for anything else here. Claude, ChatGPT and other assistants that speak the Model Context
Protocol (MCP) can look things up in your mail, and leave you drafts, in the inboxes you choose. You give the assistant
your server's address; it brings you to a page of your server, and there you choose, inbox by inbox, between nothing,
**Read**, and **Read and draft**. No password or token is copied.

**Not tried with Claude or ChatGPT itself yet.** It follows their documentation as read on 2026-12-24. Claude Code has
signed in to it and out again.

**Before you do:**

- **What an assistant reads leaves your server.** It goes to the company that runs it, under that company's terms. Give
  it only the inboxes it needs.
- **What it never does:** send mail, or see mail your server recognises as a one-time code, a sign-in link or a password
  reset. Letting it sort mail and mark it done is a third choice, **Read, draft and act**, given later, if at all, where
  the assistant is listed.
- **You can look up what it did.** In the apps under **Settings**, **AI**, **Agents**, and on the dashboard under
  **Devices and agents**: what it listed, searched, opened and wrote in the last 90 days. There you also change what it
  may do, or remove it, which locks it out at once.
- **Google's rules bind you.** The server reaches Gmail through Google's API with a Google client of your own. Google's
  [user data policy](https://developers.google.com/terms/api-services-user-data-policy) limits whom such an app may hand
  mail to, and from 2027-02-01 [an addendum](https://workspace.google.com/terms/ai-tools) adds rules for tools that work
  with AI models and agents. Read both before you let an assistant at a Gmail inbox.

**The address.** The apps and the dashboard show it in the places above: your server's address with `/mcp` after it.
Claude and ChatGPT come to your server from the internet, so it needs a public `https` address on the usual port (443),
and must know it: that is `USUAL_MAIL_PUBLIC_URL` ([what any host must give it](deploy.md#what-any-host-must-give-it)).
A server on Cloudflare has one already. An address only your own devices reach, such as Tailscale's, isn't enough for
them, but it is for an agent that runs on one of those devices, such as Claude Code. On the server's own computer,
Claude Code can use `http://127.0.0.1:8484/mcp`. (With `localhost` in its place it works too, but your browser is then
signed out of the dashboard: Claude Code answers at `localhost` itself, and a browser hands one address's sign-in to
everything that runs there.)

**Claude:**

1. Open [claude.ai/customize/connectors](https://claude.ai/customize/connectors), choose **Add**, then **Add custom
   connector**, paste the address and go on. Keep the sign-in settings it finds by itself (**Detected**).
2. Choose **Connect**. Your browser opens your server's page: sign in if it asks, choose what Claude may do in each
   inbox, and press **Allow**.

On a Team or Enterprise plan an Owner adds the connector first, under **Organization settings**, **Connectors**; then
each person connects it from their own list. The Free plan has room for one custom connector.

**ChatGPT, on the web:**

1. Open [chatgpt.com/plugins](https://chatgpt.com/plugins), press the plus and choose **Add custom MCP server**. Give it
   a name, the address as **Server URL**, and **OAuth** as the way to sign in. If it asks how ChatGPT should introduce
   itself, choose **CIMD** (a client id metadata document): your server registers no apps.
2. Read its warning, choose **Create as a plugin**, and install the plugin. Your server's page opens as above.
3. In a conversation, type `@` and pick it.

**Claude Code,** in a terminal, then `/mcp` inside it to sign in:

```
claude mcp add --transport http usual-mail <the address>
```

An agent that takes a token instead gets one from `usual-mail agent add` or the dashboard:
[letting your agent work on your mail](../mcp/AGENT-GUIDE.md).

**When it doesn't work.** Your server's page says what is wrong when the sign-in gets that far. If the assistant says it
can't reach the server, open the address without `/mcp` on a phone with Wi-Fi off: when that shows no Usual Mail page,
the address isn't public. A protection against bots in front of the server can also turn the assistant away while your
browser gets in.

## 9. When something goes wrong

Start with:

```
usual-mail doctor
```

It checks the settings, the server, the pairing, the data directory's permissions, each inbox, the first sync's
days, the AI, Google sign-in and who can reach the port, and says what to fix. Then:

- `usual-mail status` and `usual-mail logs` when the server doesn't answer or stopped;
- `usual-mail inbox list` for an inbox that needs attention, with its reason; `usual-mail inbox reconnect <inbox>`
  gives it new credentials or signs it in with Google again;
- `usual-mail ai status` when there are no summaries.

## 10. Updating

**Back up first.** At its first start a new version brings the database to its own form, and an older version may not
read it afterwards: updates go forward only, unless the release's notes say how to go back. Stop the server
(`usual-mail stop`), copy its data directory, and go on.

- **With Compose, or on another host:** each one's steps are in [deploy.md](deploy.md).
- **On Cloudflare:** [below](#deploy-it), under "Updating".
- **With `usual-mail init`:** bring your copy of the repository up to date (`git pull`) and build the command again as
  in section 1. Then build the server: with Node the two lines of section 2 (`npm install` in each part, `npm run build`
  in `server`), with Docker `docker build -t usual-mail .` in the repository's folder. Then run `usual-mail init`. It
  gives the running server time to store the mail in hand, stops it, and starts the new one on the same data. (Since
  0.4.0: before, it left the older one running.) It says so when the server is still another version than the command,
  and `usual-mail status` shows the server's.

**The apps:** TestFlight brings the iPhone's; for the Mac it is `brew upgrade --cask usual-labs/tap/usual-mail`, or the
new download. Apps and servers of different versions work together, and an app leaves out what the server doesn't have.

### From 0.5.0 to 0.6.0

No setting has to change. What is different without your doing anything:

- **Reply listens.** In the Mac and iPhone apps you say what you want to answer, and the AI writes the mail, which you
  read, change and send. The first time, your device asks whether Usual Mail may use the microphone. To type instead:
  **Type it myself** on the card, or switch **Reply by voice** off under **Settings**, **AI**, **Replies**. It needs the
  AI key of section 7; without one, Reply opens an empty answer as before.
- **Drafts are written by another model,** GPT-6.1 Terra, unless you chose one yourself or use Anthropic's own key. To
  choose: **Settings**, **AI**, **Replies**, **Model** in the apps, **Models** on the dashboard's AI page, or
  `usual-mail ai models --draft <model>`.

Update the server first, or the apps: the order doesn't matter. An older server takes what you said as if you had typed
it. Going back works: 0.5.0 opens the same data.

### From 0.4.0 to 0.5.0

No setting has to change. What is different without your doing anything:

- **Your AI key writes one thing more:** each conversation in a few words, for Home's **Short titles** (off until you turn
  it on under **Settings**, **Appearance**). It comes with the summary, in the same request. At the first start the server
  asks once for the conversations you haven't archived that it had summed up already, one request each, at the pace of the
  rest.
- **A mail can be translated when you ask.** Only then does its text go to the AI for that. Section 7 has what is sent.

Going back works: 0.4.0 opens the same data. Its first start then asks the AI once more about the details of the
receipts, invoices and updates you haven't archived.

### From 0.3.0 to 0.4.0

No setting and no file of your host's has to change, and Gmail needs no new sign-in. What is different from then on
without your doing anything:

- **Your AI key is asked two more things.** Whether a mail waits for an answer: the newest mail of a thread once nobody
  has answered it for a working day, also when you wrote it (after three), once for each such mail, and at the first
  start for the mail of the last 30 days. And the amounts of receipts and invoices of the last two months that you have
  archived. Section 7 has the whole list. Without a key the server's own rules see who waits.
- **Agents you connected may do what they could:** act in each of their inboxes. Lower that where it is too much, under
  **Agents**. They no longer see mail your server recognises as a one-time code, a sign-in link or a password reset, and
  what each reads and does is listed for 90 days.
- **Rules also sort mail that joins a thread,** not only a thread's first mail, when everything in that thread is the
  rule's mail.
- **Alerts are on in the Mac app,** for mail a person wrote and for sign-in codes, once macOS has asked you. Turn them
  off, or choose by inbox, under **Settings**, **Alerts**.

Going back works: 0.3.0 opens the same data. While it runs, mail you planned waits, Outlook inboxes stand still, and an
agent you had limited may act in its inboxes again and sees codes.

## On Cloudflare

Instead of a computer of your own, the server can run in your own Cloudflare account: one Worker in front of one
Durable Object that holds the whole server, with your mail in the object's own storage. Your apps reach it from
anywhere, over HTTPS, at its Cloudflare address.

**In daily use.** The maintainer's own server has run on Cloudflare since 2026-11-25 with several Gmail inboxes,
signing in with Google at a custom domain, with the AI through Vercel's AI Gateway, and updated in place with each
release. The set-up script below is how a new one starts; the Deploy button hasn't been tried
([what hasn't been tried](#what-hasnt-been-tried-on-cloudflare)). It connects **Gmail and Outlook**, no IMAP mailbox.

### What you need for Cloudflare

- **A Cloudflare account on Workers Paid** ($5 a month at least). For one person with three Gmail inboxes and 150
  messages a day, Cloudflare's prices (read 2026-11-21) give that minimum until the server stores 5 GB, then $0.20 a
  GB a month; this is an estimate, not measured. The Free plan lets each wake-up use 10 ms of CPU and 50 requests to
  other sites, far less than a sync needs; deploying to it hasn't been tried.
- **Node.js 22.18 or newer and a copy of the repository** on any computer, to deploy with Cloudflare's `wrangler`
  command (below). Or the [Deploy to Cloudflare button](deploy.md), which sets the Worker up from a copy of this
  repository in your own GitHub account and needs neither; it hasn't been tried yet.
- **A Google Cloud project of your own** for the Google client (below), and the Mac app.

Before deploying, in the Cloudflare dashboard: give your account a **workers.dev subdomain that isn't your name**
(it is part of the server's address, and may be shown to the sites pictures in your mail come from, below); and if
you want to watch the cost, use a usage alert, **not a Durable Objects spending limit**, which pauses the objects
when reached and so stops your mail server.

### Deploy it

In a copy of the repository (`git clone https://github.com/usual-labs/usual-mail.git`), signed in to Cloudflare:

```
npx wrangler login
sh deploy/cloudflare/setup.sh
```

The script (since 0.2.0) installs what the deploy needs, makes the server's two secrets (the key that seals your
mailboxes' credentials, and a set-up code), deploys the Worker `usual-mail` with both in the same step, so the server
has them from its first request, and prints:

- its address, `https://usual-mail.<your subdomain>.workers.dev`;
- the **set-up link**, `<address>/claim?code=…`: open it, set your password, and the server is yours. Nobody without
  the link can claim it;
- the sealing key, to keep in your password manager. You need it again only to move the server's data.

Give another name as its first word (`sh deploy/cloudflare/setup.sh my-mail`) for another Worker. It refuses a name
that exists, so a server in use never gets new secrets. Tried on 2026-12-03 from a clean copy, on Workers Paid: it
deployed in about a minute, the server answered at its workers.dev address unclaimed and Gmail only, a wrong code was
refused, the set-up link claimed it, and the same code was refused afterwards.

**By hand** instead: `npm ci`, then `npx wrangler deploy`, which bundles the server, uploads it as the Worker
`usual-mail` with its Durable Object, and prints its address. Without the script's set-up code, the server's own
set-up code is the owner's code in [Data Studio](#the-first-pairing-code).

**Updating:** bring your copy up to date with this repository (`git pull`), then:

```
npm ci
npx wrangler deploy --name usual-mail
```

with **your Worker's own name** after `--name`: the word you gave the script, or `usual-mail` if you gave none. Another
name there deploys a second, empty server and leaves yours as it is. The deploy restarts the server, which upgrades its
store when it starts; an older version may not read it afterwards. Variables you set in the Worker's settings survive
each deploy. [What changes from 0.5.0 to 0.6.0](#from-050-to-060)

### Its settings

All optional, set in the Cloudflare dashboard in the Worker's settings, as variables or secrets (a secret also with
`npx wrangler secret put <name>`). The server reads them when it starts; saving one deploys the Worker again, which
restarts the server. A value it can't use is left out with a line in its log, and it still starts; except a
`USUAL_MAIL_SECRET_KEY` that isn't 32 bytes in base64: then the server doesn't start (it answers 503), and its log
says why.

| Name | Kind | What it does |
|---|---|---|
| `USUAL_MAIL_SECRET_KEY` | secret | 32 random bytes in base64 (`openssl rand -base64 32`) that seal your mailboxes' sign-ins, the AI key and the Google client. Recommended: see below |
| `USUAL_MAIL_PUBLIC_URL` | variable | A custom domain's address, as `https://` and the name only (`https://mail.example.org`, no path). Not needed for the workers.dev address |
| `USUAL_MAIL_TIME_ZONE` | variable | The server's time zone, a name like `Europe/Berlin`, instead of the one it takes when you pair (below) |
| `USUAL_MAIL_SYNC_DAYS` | variable | How many days of mail a new inbox's first sync takes, 1 to 36,500. It wins over the number chosen in the app; with neither, 30 |
| `USUAL_MAIL_GOOGLE_CLIENT_ID` and `USUAL_MAIL_GOOGLE_CLIENT_SECRET` | secrets | Your Google client, both or neither, instead of giving it from the app. While they're set, no app can give another |
| `USUAL_MAIL_SETUP_CODE` | secret | The set-up code: 20 to 200 letters, digits or signs (`openssl rand -hex 16`) that claim the server while nobody has. The set-up script makes one and puts it in the set-up link. Without it, the owner's code claims the server (below) |
| `USUAL_MAIL_OWNER_EMAIL` | variable or secret | Your email, exactly as your Google account shows it: the server is then claimed only by signing in with Google as this address, no longer with the set-up link. Not needed, and only of use once the server has its Google client: until then nobody can claim it, and the owner's code is the way in. One that isn't an email address keeps the server from being claimed at all (the owner's code still pairs) |

**The secret key.** Without `USUAL_MAIL_SECRET_KEY`, the server makes a key when it first starts and keeps it in its
own storage, beside what it seals. **Set the secret before you first open the server's address** (that first request
starts the server), or at least before you connect an inbox, set the AI key or give the Google client: set later,
the server can't open what it sealed before, so every inbox needs connecting again, the AI key setting again and the
Google client giving again. Keep a copy of the value somewhere safe: Cloudflare never shows a secret again. To switch
later without losing anything, the key the server made (`usual-mail-secret-key` in its `_cf_KV` table, in Data
Studio, below) can be copied into the secret; how Data Studio shows that value hasn't been seen.

### Its address

The server's address is its workers.dev address, `https://usual-mail.<your subdomain>.workers.dev`, or a custom
domain of yours. Only these: after you sign in, Google sends your browser back to the address your request came to,
and the server takes as its own only its workers.dev address and the one in `USUAL_MAIL_PUBLIC_URL`, so no other name
pointed at it can receive your Google sign-ins. At any other address it still answers, but Google sign-in is off
there and the app says so in the server's words. Plain `http://` is refused (403), so codes and tokens travel only
over HTTPS; the Worker's version and preview addresses are off.

**A custom domain** (one whose DNS is on your Cloudflare account): add it to the Worker as a custom domain, set
`USUAL_MAIL_PUBLIC_URL` to its address, and register its redirect address at Google as well. The workers.dev address
keeps working.

### The first pairing code

**With the set-up link you don't need one.** Open the link the script printed, set your password, and sign in to the
apps with it. Nobody else can claim the server meanwhile, though its address is easy to guess: it asks for the set-up
code, which is in that link ([claiming your server](deploy.md#claiming-your-server)).

**A server deployed by hand or with the button** has no set-up link. Its owner's code claims it instead (since 0.2.0),
or signs you in without a password. A recovery code ("Forgot your password?") waits in the same table, and neither is
ever written to the log:

1. Open the server's address in a browser. The first request starts the server, which makes an owner's pairing
   code. The page, the dashboard's sign-in, says where the code waits; the code is never written to the log.
2. In the Cloudflare dashboard, go to **Durable Objects**, this Worker's namespace for the class `UsualMailServer`,
   **Data Studio**, the object named `server`, and the table `owner_pairing_code`. `code` is the code; `expires_at`
   says until when it works (in UTC, 24 hours after it was made).
3. In the Mac app, press **Get started**, choose **Your own server** and press **Continue**. Under **Connect to your
   server**, enter `https://usual-mail.<your subdomain>.workers.dev` as **Server address** and the code as **Pairing
   code**, and press **Connect**.

The code works once. A new one is made when it expires unused and whenever the last app or browser is removed. An
expired code can stay in the table until the server next starts: open the address again and it is replaced (pairing
with the old one is refused in words, not counted as a wrong code).

**Another device** needs a code from one already paired: the dashboard's **Devices and agents** page (sign in at the
server's address with a code), or the command, paired with `usual-mail init --server <the address> --code <code>`,
then `usual-mail pair`. The Mac app can't make a code yet. After five wrong codes or passwords from one network address
(an IPv6 address by its /64) in ten minutes, the server refuses pairing and signing in from it for a while; after
thirty from one IPv6 /48, from all of that /48; after a thousand from everyone together, it refuses them for everyone
for a while (paired devices keep working).

**The time zone.** The pairing of your first device gives the server its time zone, from where Cloudflare sees that
request come from (behind a VPN, the VPN's); later pairings don't change it. Until then the server works in UTC.
`USUAL_MAIL_TIME_ZONE` sets one instead.

### Google sign-in on Cloudflare

The server needs your Google client as in section 4 and [Setting up Sign in with Google](google-setup.md), with two
differences:

- **The redirect address to register** at Google is `https://usual-mail.<your subdomain>.workers.dev/v1/google/callback`,
  and with a custom domain also `https://<your domain>/v1/google/callback`. Whether Google's console takes a
  workers.dev address hasn't been tried; a custom domain is the way round it if not.
- **Give the client from the app**, not with `usual-mail google set`, which writes a file on the server's own computer.
  While the server has none, the app's **Connect your Gmail** step shows a guided set-up where **Sign in with Google**
  would be: **Let my agent do it** (a prompt for your browser agent, the redirect address filled in) or **Do it
  myself** (the steps), then **Give the file to your server**: drop the file Google downloaded, or press **Choose
  file…**. The app then says "Your server has its Google client." and offers **Sign in with Google**. The server keeps
  the file sealed. Or set the two Google secrets above. Some of the server's own messages about Google still name
  `usual-mail google set`; on Cloudflare, use the app instead.

Then connect Gmail and set your AI key as in sections 6 and 7. The browser you sign in with can be anywhere: the
redirect address is public.

### How it differs on Cloudflare

- **Gmail and Outlook, no IMAP.** The command still offers IMAP inboxes; the server refuses them.
- **Large messages.** The server keeps each message's text, formatted (HTML) version and headers within 1.9 MB
  together (a row of its storage holds at most 8 MB). Over that, overlong headers are cut first, then the formatted
  version is left out and the text kept, ending "[This message is too large to keep here in full, so its formatted
  version was left out. Open it in the mailbox to see all of it.]"; text still too long is cut, ending "[This message
  is too large to keep here in full, so its text was cut here. Open it in the mailbox to read all of it.]". Gmail
  keeps the whole message. Search finds these notes' words, and the AI reads them with the message. Attachments are
  never kept, on any host: the server asks Gmail when you open one.
- **Smaller steps.** The server takes 25 messages or label changes from Gmail at a time (200 on a computer), so a
  first sync, or catching up after thousands of conversations changed in Gmail at once, takes more rounds. Keep the
  first sync's window modest: with more than about 330,000 messages still to fetch, the sync can't save its place and
  stops (a known issue).
- **Search catches up in the background** after the server starts (after a deploy, or after Cloudflare restarted
  it); a search meanwhile waits until it is done.
- **It stops when idle and comes back by itself.** Cloudflare stops an idle server after a minute or two and restarts
  it after a deploy. While an inbox is connected, an alarm wakes it at least every minute, so Gmail is still checked
  every minute. Before that it runs only while answering.
- **Pictures in your mail and sender pictures** follow the rules in [Pictures in your mail](#pictures-in-your-mail),
  except: names are looked up with Cloudflare's resolver over HTTPS, and the connection can't be held to the address
  checked; a picture at a bare IP address is refused (shown blank); the server never fetches from its own addresses.
  Sites see a Cloudflare address, never yours, but Cloudflare adds a `CF-Worker` header naming the Worker's zone to
  each request, which for a workers.dev address may be your account's subdomain (not yet seen). The copies live in the
  server's storage (at most 256 MB), two fetched at a time.
- **Storage:** at most 10 GB for everything (mail, search, pictures); at 150 messages a day, years. Nothing warns as
  it fills yet, and once it is full, saving fails.
- **Every request wakes the server** and counts against your plan (Workers Paid includes a million Durable Object
  requests a month; one person's use is estimated at about 120,000). The Worker turns away requests under `/v1/`
  without a token, and their bodies or the dashboard's without a length, before the server wakes; but anyone who
  knows the address can open the dashboard's pages, ask `/v1/info` or try codes, and workers.dev has no rate limits.
  A Free plan's daily quota would go quickly.
- **For scripts:** a request with a body under `/v1/`, or a `POST` to the dashboard, must give its length
  (`Content-Length`), as apps and browsers do, or it gets 411 (the connector at `/mcp` takes bodies without one); a
  request under `/v1/` without a `Bearer` token gets 401, even at a path that doesn't exist (404 on a computer).
- **The log** is the Worker's Workers Logs (its **Logs** in the dashboard, or `npx wrangler tail`): the server's own
  lines, kept 7 days on Workers Paid. Cloudflare's per-request logs, which would keep each address asked for with
  Google's codes and search words, are off. `usual-mail start`, `stop`, `status`, `logs` and `doctor` are for a
  server on your computer.

**Who can get at it.** On a computer the boundary is the machine; here it is your Cloudflare account. Anyone with
edit access to the Worker can read every table in Data Studio (the waiting owner's code and the sealed credentials
among them, and the server's own key unless you set `USUAL_MAIL_SECRET_KEY`) and can deploy other code. Use
two-factor sign-in at Cloudflare. If you later connect a Git repository to deploy from (Workers Builds), whoever can
push to it deploys code; keep its builds for other branches (preview builds) off, since each would be a separate,
empty server anyone can reach.

### Backing up and moving

- **No backup or export is built.** Cloudflare keeps 30 days of point-in-time recovery for the server's storage, but
  restoring needs code run against Cloudflare's API, and nothing here does it yet. Keep your own copies of the secret
  key, the Google client file and the AI key.
- **Moving** between Cloudflare and a computer, or to another account, has no tool: set up the new server and connect
  your inboxes again. Your mailbox keeps what the server wrote to it (categories, Screening and stacks, as labels),
  and the new server reads them back; rules, blocked senders, each inbox's trust, devices, summaries (asked for again,
  at a cost), history, the AI key and the Google client stay behind. Don't then remove the inbox from the old server
  while both use the same Google client: removing it ends that Google account's sign-in for both.

### What hasn't been tried on Cloudflare

Every check runs in Cloudflare's runtime (workerd) on this project's machine; `npx wrangler deploy --dry-run` builds
the Worker. On a real account (Workers Paid): the maintainer's server since 2026-11-23, at a custom domain, with Gmail
synced, Google sign-in, the AI, and each release deployed over it with the object coming back on its own. Not seen on
Cloudflare yet:

- a deploy by the Deploy button (whose builds prepare the server through `package.json`);
- a Free account;
- Google taking a workers.dev redirect address (the maintainer's server uses a custom domain);
- that Cloudflare sends the Worker no request for another name, which the address rule relies on;
- how much memory (an object has 128 MB) and CPU real mail takes, and how Cloudflare counts the server's own
  background requests;
- how Data Studio shows the owner's code and the key;
- the time zone and network address Cloudflare gives a real request; variables surviving a deploy, and a setting
  saved in the dashboard restarting the server;
- the `CF-Worker` header's value, and fetching pictures through Cloudflare's resolver and network;
- opening an attachment;
- what it really costs, and how fast the store grows.

## Not built yet

An installer, starting the server when the computer starts (Node), public iPhone distribution (the project provides
internal TestFlight builds; the Mac app is a notarized download since 0.2.0), Gmail's push notifications (the server
checks every minute instead). On Cloudflare: IMAP mailboxes, a backup or export, a warning before the storage fills, and
moving a server between hosts.
