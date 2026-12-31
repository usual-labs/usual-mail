# Usual Mail

One app for your inboxes, sorted on a server you run yourself. Usual Mail brings the conversations that need you
to Home, and gives the rest of your mail a place of its own.

![Usual Mail's Home, showing conversations and their summaries with sample mail](docs/images/home.jpg)

- **Your inboxes together.** Connect Gmail, Outlook and Microsoft 365, or any mailbox with IMAP and SMTP, switch between
  them or see them all at once. Your server keeps a synced copy of each; the mailbox stays the main copy.
- **The important things in view.** Home holds your conversations. Newsletters go to Feed, receipts and invoices
  have their own list, and Updates lists deliveries, bookings and alerts as they arrive. Tasks keeps what your mail
  asks you to do, by when it's due, with a check to mark it done.
- **Know what a message is about.** Your server uses your own AI key (Vercel's AI Gateway, OpenRouter, OpenAI or
  Anthropic) to sort mail and write a line about each message. One-time codes are never summarized. Home can show each
  conversation as a few words and its sender, and any mail can be read in your language at a press.
- **Choose who gets through.** First mail from new senders waits in Screening for you to let them in or block them.
- **Say your reply.** Press Reply and say what you want to answer. Your device writes it down, your AI writes the mail the
  way you write, and you read it, change it and send it. Your voice never leaves the device. You can always type instead.
- **Answer from the right address.** A reply goes out from the address the mail came to, after ten seconds to take it
  back or at a time you choose. To reply lists who is waiting for you and whom you wait for.
- **Hear about what matters.** The Mac app tells you when a person writes or a code arrives, and is quiet about the
  rest.
- **Sort it your way.** Single keys on the Mac, many mails at once, a sender's whole mail in one step, and rules made
  from a mail. Save a month's receipts and invoices as one folder for your bookkeeping.
- **Make room for later.** Pin a conversation, set it aside for a reply, or snooze it. Search your synced mail and,
  when you choose, older mail in Gmail and Outlook too.
- **Keep control.** You host the server and bring your own AI key. Your own agent can connect too, or Claude and
  ChatGPT: you choose what each may do in every inbox, and see what it read. In Gmail and Outlook, sorting only adds
  labels: mail leaves your inbox only when you mark it done.

| Home | Feed | Screening |
|---|---|---|
| ![Home: a line on every conversation](docs/images/tour-home.gif) | ![Feed: newsletters as posts](docs/images/tour-feed.gif) | ![Screening: let a new sender in, or block them](docs/images/tour-screening.gif) |

## Get the app

The Mac app is a download, signed and notarized by Apple (macOS 26 or later):

```sh
brew install --cask usual-labs/tap/usual-mail
```

or `UsualMail-<version>.zip` from the [latest release](https://github.com/usual-labs/usual-mail/releases/latest). The
iPhone app is on TestFlight for invited testers. Both can **look around with sample mail** before you have a server.
[Get the app](docs/get-started.md#get-the-app).

## Run your server

**On this computer, with Docker** (two commands; then open http://127.0.0.1:8484 and set your password):

```sh
curl -fsSLO https://raw.githubusercontent.com/usual-labs/usual-mail/main/compose.yaml
docker compose up -d --no-build --wait
```

**For your phone too**, the server needs an address your phone reaches:

- **On Cloudflare** (Workers Paid; Gmail and Outlook): one script from a checkout of this repository deploys it and prints
  your set-up link. [On Cloudflare](docs/self-hosting.md#on-cloudflare)
- **On a computer at home, with Tailscale**: the Docker server above, reached from your phone over your own tailnet
  with https. [With Tailscale](docs/deploy.md#with-tailscale)
- **Elsewhere** (a VPS with Caddy, Coolify, Render, Railway, Azure, AWS): files and buttons for each, not yet tried
  on those hosts. [Other hosts](docs/deploy.md)

Then, on your server's dashboard: **set your password** (from another computer it asks for the set-up code your
server printed), **connect an inbox** (for Gmail, the dashboard walks you through the Google client your server needs,
about ten minutes at Google Cloud), **add your AI key**, and **pair the app** by scanning the QR code beside a pairing
code. [The whole path](docs/get-started.md)

**Prefer your agent to do it?** Give an agent with a terminal on the server's machine this:

```text
Help me set up Usual Mail from https://github.com/usual-labs/usual-mail.
Ask which devices and mailbox providers I use and whether I already have a server.
Follow docs/get-started.md. Use the Docker quick start if I only need this computer.
Help me claim my server, connect my first inbox, and check that mail is syncing.
For Gmail, use docs/google-setup-agent.md with my server's exact redirect address.
Leave sign-ins, consent, passwords, and keys to me. Ask before creating paid resources.
```

**Usual Mail is early.** Things that haven't been tried yet are marked as such in the guides.

## Contributing and licence

Usual Mail is free software under the [GNU AGPL-3.0](LICENSE). See [Contributing](CONTRIBUTING.md), the draft
[contributor agreement](CLA.md), and [third-party notices](THIRD_PARTY_NOTICES.md).
