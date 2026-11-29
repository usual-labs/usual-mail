# From a fresh install to your first inbox

Usual Mail has two parts. Your server syncs your mailboxes and serves a web dashboard for configuration.
The Mac and iPhone apps are where you read your mail. You can set up the server from the dashboard before
installing either app. The **Usual hosted** option in the apps is marked **Coming soon**.

## Choose your starting point

```mermaid
flowchart TD
    Start{"Where are you starting?"}
    Start -->|Just looking| Sample["Preview sample mail in a Debug app"]
    Start -->|Only this computer| Local["Start Docker Compose on loopback"]
    Start -->|Phone or several devices| Remote["Choose an always-on host with HTTPS"]
    Start -->|Already run a server| Existing["Sign in with its address and password or pairing code"]
    Local --> Claim["Claim your server"]
    Remote --> Claim
    Claim --> Check["Check which inboxes are connected"]
    Existing --> Check
    Check -->|First or additional inbox| Connect["Connect a mailbox using the steps below"]
    Check -->|Inbox already connected| Finish["Finish setup on this device"]
    Connect --> Finish
```

| Starting point | What to do |
| --- | --- |
| I want to see the client first | In Xcode, run the Mac or iPhone **Debug** scheme with the launch arguments `-UsualMailSample YES`. It opens sample mail without a server, Google client or AI key. [Get the app](#get-the-app) |
| I want mail on this computer | Have your agent start the published image with Docker Compose. Open `http://127.0.0.1:8484` on that computer and set the owner password. The server syncs while the computer and Docker are running. [Local setup](deploy.md#on-this-computer) |
| I want mail on my iPhone or several devices | Use one always-on server and an HTTPS address reachable from every device. A phone’s `127.0.0.1` points to the phone itself. Use a machine you own, an existing proxy, or a cloud host. Follow the owner-email step for your host before opening the public dashboard. [Choose a host](deploy.md) · [Claim a public server](deploy.md#claiming-your-server) |
| I already run Usual Mail | Enter the existing server address in the app and sign in with your password or a device pairing code. Existing inboxes, Google client and AI settings carry over. If the server is already set up, a fresh device can go straight to Home. [Pair a device](self-hosting.md#5-pair-the-mac-app) |

## Set up with your agent

Start with the [prompt in the README](../README.md#get-started). Choose the mailbox provider before the host:
Cloudflare supports Gmail only, and an IMAP test needs a host that permits outbound SMTP. Your terminal agent can follow the host guide,
start or locate the server, and check that `/healthz` at its address returns `{"ok":true}`. Keep that address.
For an unclaimed public server with the owner email set and no Google client yet, read the host’s pairing code,
sign in with it and set a password under **Account**. This lets you finish Google setup after claiming the server.

For the Google Cloud steps, use an agent that can operate a browser you have signed in to yourself. A terminal-only
agent can hand you the [Google browser-agent prompt](google-setup-agent.md#the-prompt) or the
[manual Google steps](google-setup.md#1-at-google-cloud). Enter passwords, grant Google consent, and supply the
downloaded client file and any AI key directly to Usual Mail. Keep secrets out of the agent chat.

## Connect your mailbox

```mermaid
flowchart TD
    Mailbox{"Which mailbox?"}
    Mailbox -->|Gmail| Client{"Does this server have a Google client?"}
    Client -->|Yes| SignIn["Sign in with Google for each new Gmail inbox"]
    Client -->|No| Method{"Create the client in your Google Cloud project"}
    Method -->|Default| Agent["Give the prompt to your browser agent"]
    Method -->|By hand| Manual["Follow the Google console steps"]
    Agent --> File["Give the downloaded client JSON to your server"]
    Manual --> File
    File --> SignIn
    Mailbox -->|IMAP test mailbox| IMAP["Enter IMAP and SMTP settings in the dashboard or CLI"]
    SignIn --> Verify["Check the inbox sync status"]
    IMAP --> Verify
    Verify -->|Dashboard or CLI| Manage["Manage the synced inbox; AI is optional"]
    Verify -->|Mac or iPhone| Key["Use the existing AI key, or save and test your key"]
    Key --> Home["Go to Home and open a conversation"]
```

**Gmail.** Pair the app, choose how much old mail to fetch, then open **Connect your Gmail**. On a new server,
**Let my agent do it → Copy the prompt** gives you the Google setup prompt with the server’s redirect address filled
in. **Do it myself** shows the console steps instead. Create one **Web application** OAuth client for this server.
Use **Choose file…** to give it the JSON that Google downloads, then **Sign in with Google** for each mailbox.
Personal Gmail users choose **External** and list their accounts as test users. **Internal** is for accounts in
one Google Workspace organization. External apps in Testing need sign-in again after seven days.
[Google setup prompt](google-setup-agent.md#the-prompt) · [Reconnecting a test user](google-setup.md#4-every-week-while-in-testing) · [Google’s token expiry rules](https://developers.google.com/identity/protocols/oauth2#expiration)

**Dashboard or terminal.** Find the callback in `googleSignIn.redirectUri` at `/v1/info` on your server,
or run `usual-mail google prompt` on a paired CLI to print the prompt with that address. For a dashboard-only
installation, give the client to the host using its environment settings or data directory, then choose
**Inboxes → Connect an inbox → Gmail → Sign in with Google**. On Cloudflare, use the Worker’s secrets or a paired
app. With a loopback address, finish Google sign-in on the server’s computer.
[Install the Google client](google-setup.md#2-give-it-to-your-server) · [Cloudflare settings](self-hosting.md#google-sign-in-on-cloudflare)

**IMAP.** Use a disposable mailbox while the known IMAP sync issues are open. On a Docker or Node server,
choose **Inboxes → Connect an inbox → IMAP and SMTP** in the dashboard, or run
`usual-mail inbox add --provider imap` with a paired CLI. Enter your provider’s incoming and outgoing server
details. This path skips Google Cloud. Cloudflare supports Gmail only. [IMAP status](self-hosting.md#6-connect-gmail)

## Get the app

If you have an internal TestFlight invitation, install the Mac or iPhone build through TestFlight. To build from
source, open [UsualMail.xcodeproj](../apps/UsualMail.xcodeproj) in Xcode on a Mac. Choose the `UsualMail` scheme for
macOS 26 or later, or `UsualMailPhone` for iOS 26 or later. For a signed build, copy
[Local.xcconfig.example](../apps/Config/Local.xcconfig.example) to `apps/Config/Local.xcconfig` and set your development
team and a bundle ID prefix of your own for device signing. Build and run the selected scheme. On first launch choose **Get started → Your own server**, then enter
your server address. [App build notes](agents/apps.md#how-to-build-and-check)

## Finish and verify

- **First sync.** In the dashboard’s **Inboxes** or with `usual-mail inbox list`, check that your mailbox is
  connected and the first sync progresses. A busy inbox can take a few minutes. In the app, already connected
  inboxes appear after pairing.
- **Apple apps.** After the first inbox, onboarding asks for a Vercel AI Gateway key if the server has no AI key.
  Review what is sent, choose **Save and test**, then **Go to Home** and open a synced conversation. A key already
  configured and working on the server carries over. Saving a key enables AI processing for every inbox on that
  server. [Your AI key](self-hosting.md#7-your-ai-key)
- **Without an AI key.** You can connect and sync inboxes using the dashboard or CLI. The Apple apps currently
  require a configured key to finish first-run onboarding.

## Set up by hand

1. [Deploy the server](deploy.md) and [claim it](deploy.md#claiming-your-server), or sign in to your existing one.
2. For Gmail, [create your own Google Cloud client](google-setup.md#1-at-google-cloud),
   [install it](google-setup.md#2-give-it-to-your-server), and [connect Gmail](google-setup.md#3-connect-gmail).
   For an IMAP test mailbox, use the dashboard steps above.
3. [Get the app](#get-the-app), pair it with the same server, and [verify your first inbox](#finish-and-verify).
