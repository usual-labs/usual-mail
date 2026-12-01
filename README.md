# Usual Mail

One app for your inboxes, sorted on a server you run yourself. Usual Mail brings the conversations that need you
to Home, and gives the rest of your mail a place of its own.

## Get started

**Ask your agent to set up Usual Mail.** Use an agent with terminal access to the machine that will run the
server. For Gmail, you need **one Web application OAuth client in your own Google Cloud project**. Your server
uses it to ask Google for access when you connect each mailbox.

Copy this into your agent:

```text
Help me set up Usual Mail from https://github.com/usual-labs/usual-mail.
Ask which devices and mailbox providers I use and whether I already have a server.
Follow docs/get-started.md. Use local Docker Compose if I only need this computer.
Help me claim my server, connect my first inbox, and check that mail is syncing.
For Gmail, use docs/google-setup-agent.md with my server’s exact redirect address.
Leave sign-ins, consent, passwords, and keys to me. Ask before creating paid resources.
```

[See the setup paths](docs/get-started.md) · [Set up by hand](docs/get-started.md#set-up-by-hand) ·
[Get the Gmail browser-agent prompt](docs/google-setup-agent.md#the-prompt) · [Set up Google by hand](docs/google-setup.md#1-at-google-cloud)

Already have a server? [Get the Mac or iPhone app](docs/get-started.md#get-the-app) and use your server address and password or pairing code.

## Mail, with less to sort through

![Usual Mail's Home, showing conversations and their summaries with sample mail](docs/images/home.jpg)

- **Your inboxes together.** Connect your existing Gmail inboxes, switch between them or see them all at once. Your
  server keeps a synced copy of the mail in each mailbox.
- **The important things in view.** Home holds your conversations. Newsletters go to Feed, receipts and invoices
  have their own list, and notifications are grouped by when they happen.
- **Know what a message is about.** Your server uses your AI key to sort mail and write short summaries, so you can
  see what needs your attention at a glance. One-time codes are never summarized.
- **Choose who gets through.** First mail from new senders waits in Screening for you to let them in or block them.
  Important mail such as sign-in codes and certain verified service messages can still reach you.
- **Make room for later.** Pin a conversation, set it aside for a reply, or snooze it until you need it. Search your
  synced mail and, when you choose, find older mail in Gmail too.
- **Keep control.** You host the server and bring your own AI key. Your mailbox stays the main copy, and your own
  agent can connect to the server too. Once you add an AI key, the server processes mail from every inbox with it.
  In Gmail, sorting only adds labels: mail leaves your inbox only when you mark it done.

**Usual Mail is early.** Use a test mailbox for IMAP while the [known sync issues](docs/self-hosting.md#6-connect-gmail) are open.

## Deploy your own

For a local server, follow the [Docker Compose quick start](docs/deploy.md#on-this-computer). For a Mac and
iPhone together, use a [server address both can reach](docs/deploy.md).

For a public server, [reserve access for yourself](docs/deploy.md#claiming-your-server). Cloudflare requires Workers
Paid and supports Gmail only. Render and Azure use paid resources.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/usual-labs/usual-mail)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/usual-labs/usual-mail)
[![Deploy to Azure](https://aka.ms/deploytoazurebutton)](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2Fusual-labs%2Fusual-mail%2Fmain%2Fdeploy%2Fazure%2Fmain.json)

[Import on Railway](docs/deploy.md#railway) · [Set up on Coolify](docs/deploy.md#coolify) · [Launch a stack on AWS](docs/deploy-cloud-vms.md#aws)

## Contributing and licence

Usual Mail is free software under the [GNU AGPL-3.0](LICENSE). See [Contributing](CONTRIBUTING.md), the draft
[contributor agreement](CLA.md), and [third-party notices](THIRD_PARTY_NOTICES.md).
