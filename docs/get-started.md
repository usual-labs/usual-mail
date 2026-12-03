# From nothing to your first inbox

Usual Mail has two parts. **Your server** syncs your mailboxes, sorts them with your AI key and serves a web
dashboard where you set it up. **The Mac and iPhone apps** are where you read your mail. This page is the short path;
each step links to the details.

## 1. Look around first (optional)

The apps open with **Look around with sample mail**: the whole app on made-up mail, with no server, Google client or
AI key. **Connect your server** in the corner leaves it. [Get the app](#get-the-app)

## 2. Start a server

| You want mail on | Start it | Then open |
|---|---|---|
| This computer only | [Docker quick start](deploy.md#on-this-computer): two commands | `http://127.0.0.1:8484` |
| Your phone too, nothing to run | [Cloudflare](self-hosting.md#on-cloudflare): `sh deploy/cloudflare/setup.sh` from a checkout (Workers Paid; Gmail only) | the set-up link it prints |
| Your phone too, on a computer at home | The Docker quick start, then [Tailscale](deploy.md#with-tailscale) for an https address on your tailnet | `https://<computer>.<tailnet>.ts.net` |
| Your phone too, on another host | [A VPS, Coolify, Render, Railway, Azure or AWS](deploy.md) (files for each; not yet tried on those hosts) | your https address |
| A server you already run | Nothing to start | its address |

A phone's `127.0.0.1` is the phone itself: for the iPhone the server needs an address the phone reaches.

## 3. Claim it

On the server's own computer, the first visit sets the owner's password. **From any other computer** (a cloud host,
or your home server opened from your laptop) the server asks for its **set-up code** too, so nobody who finds the new
address first can take it. The code is the owner's code: the server's log shows it at its first start, with a set-up
link that fills it in once the server knows its public address (`docker compose logs usual-mail`, or your host's log
view), and it waits in the data folder (`docker compose exec usual-mail cat /data/owner-pairing-code`). The
Cloudflare script prints the link itself.
[Claiming your server](deploy.md#claiming-your-server)

The dashboard's **Check the server**, on Home, says what is set up and what is left.

## 4. Connect an inbox

- **Gmail.** Your server signs in to Gmail with a Google client of your own. On the dashboard, **Inboxes → Connect an
  inbox → Gmail** shows the server's redirect address, a prompt for a browser agent that can do the Google Cloud steps
  for you, the steps by hand, and a place to give your server the file Google downloads; then **Sign in with Google**
  for each mailbox. The apps' Gmail step shows the same. A new client starts in Testing, where Google asks each inbox
  to sign in again every seven days; [Leaving Testing](google-setup.md#leaving-testing) ends that.
  [Google set-up](google-setup.md) · [With your browser agent](google-setup-agent.md)
- **Any other mailbox** (Fastmail, iCloud, your own mail server): **IMAP and SMTP**, with the server names and an app
  password from your provider. On Docker and Node servers; Cloudflare connects Gmail only. If the server can't find
  your Sent folder, the inbox says so; give its name in the Sent folder field.

## 5. Add your AI key

The server sorts and summarizes mail with a key of yours: **Vercel's AI Gateway**, **OpenRouter**, **OpenAI** or
**Anthropic**. The dashboard's **AI** page and the apps' key step show exactly what is sent to the service before you
save, and a rough cost with the server's default models, on your own account there: about 40 US cents for every
1,000 messages on Vercel's AI Gateway (measured), an estimated 50 to 80 on the others. Without a key, mail still
syncs, unsorted. [Your AI key](self-hosting.md#7-your-ai-key)

## 6. Pair the app

On the dashboard's **Devices and agents**, **Make a code for an app**. Scan the QR code with your iPhone's camera, or
on a Mac choose **Open in the Usual Mail app**: the app opens with the address and the code filled in, and connects
when you say so. Or type the address and your password into the app's **Connect to your server**.

## Get the app

- **Mac** (macOS 26 or later): `brew install --cask usual-labs/tap/usual-mail`, or download `UsualMail-<version>.zip`
  from the [latest release](https://github.com/usual-labs/usual-mail/releases/latest), open it and move **UsualMail**
  to Applications. It is signed with the project's Developer ID and notarized by Apple.
- **iPhone** (iOS 26 or later): through TestFlight, for invited testers; not in the App Store yet.

To build from source, open
[UsualMail.xcodeproj](../apps/UsualMail.xcodeproj) in Xcode on a Mac: the `UsualMail` scheme for macOS 26 or later,
`UsualMailPhone` for iOS 26 or later. For a signed build, copy
[Local.xcconfig.example](../apps/Config/Local.xcconfig.example) to `apps/Config/Local.xcconfig` and set your development
team and a bundle ID prefix of your own. [App build notes](agents/apps.md#how-to-build-and-check)

## With your agent

Give an agent with a terminal on the server's machine the [prompt in the README](../README.md#run-your-server). It
can start the server, read the set-up code, and check `/healthz`. For the Google Cloud steps, use an agent that can
operate a browser you have signed in to yourself, with the [browser-agent prompt](google-setup-agent.md#the-prompt).
Passwords, Google's consent, the downloaded client file and your AI key go straight to Usual Mail, never into the
agent's chat.

## Check that it works

- **First sync.** The dashboard's **Inboxes** shows each inbox's first sync as it fetches ("Fetching your mail · 120
  of 340"); its newest mail shows within seconds.
- **The apps.** After pairing, the app asks how much old mail to bring in, connects your first inbox if there is none,
  and asks for an AI key if the server has none; then **Go to Home**.
- **Something wrong?** **Check the server** on the dashboard's Home, or `usual-mail doctor` on the server's machine.
