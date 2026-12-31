// The three public pages Google's Branding page asks for before a Google client leaves Testing (since 0.2.0;
// docs/google-setup.md, "Leaving Testing"): a home page for the app, a privacy policy and terms, served by the
// server itself at its own address, so a person's server can name its own domain. Anyone may read them, signed in or
// not; they say what this one server does with mail, in plain words, and name no person.
import { html, type Html } from "../html.ts";
import { href, page, pageHead, type View } from "../view/layout.ts";

const SOURCE = "https://github.com/usual-labs/usual-mail";
const GOOGLE_POLICY = "https://developers.google.com/terms/api-services-user-data-policy";

/** The three pages' paths, as the guide and the set-up's step give them. */
export const LEGAL_PATHS = { about: "/about", privacy: "/privacy", terms: "/terms" } as const;

function links(view: View, here: keyof typeof LEGAL_PATHS): Html {
  const link = (key: keyof typeof LEGAL_PATHS, label: string) =>
    key === here ? html`<span aria-current="page">${label}</span>` : html`<a href="${href(view, LEGAL_PATHS[key])}">${label}</a>`;
  return html`<p class="note">${link("about", "About this server")} · ${link("privacy", "Privacy policy")} · ${link("terms", "Terms")} · <a href="${SOURCE}">Source code</a></p>`;
}

function legalPage(view: View, here: keyof typeof LEGAL_PATHS, title: string, lede: string, body: Html): Html {
  return page(view, {
    title,
    signedIn: false,
    narrow: true,
    body: html`${pageHead(view, { title, lede })}
<div class="card prose">
${body}
</div>
${links(view, here)}`,
  });
}

/** The application home page. */
export function aboutPage(view: View): Html {
  return legalPage(view, "about", "Usual Mail", "A mail app that one person runs for their own mailboxes.", html`
<p>This is a Usual Mail server. Its owner runs it for their own mail: it keeps a copy of each mailbox they connect, sorts and summarizes the mail with the AI service they chose, and shows it in the Usual Mail apps on their Mac and iPhone and on this server's dashboard.</p>
<p>It isn't a service for the public. Only its owner signs in, with their own password or a code from their own devices.</p>
<p>Usual Mail is free software under the GNU Affero General Public License, version 3, made by Usual Labs. Usual Labs don't run this server: its owner does. They receive nothing from it but what alerts on an iPhone need, which the <a href="${href(view, LEGAL_PATHS.privacy)}">privacy policy</a> says.</p>
<p><a href="${href(view, LEGAL_PATHS.privacy)}">How this server handles mail</a> · <a href="${href(view, "/sign-in")}">Sign in</a></p>`);
}

/** The privacy policy. */
export function privacyPage(view: View): Html {
  return legalPage(view, "privacy", "Privacy policy", "What this Usual Mail server does with the mail it reads.", html`
<h2>Who runs it</h2>
<p>This server is run by its owner, for their own mail. Usual Labs, who make the software, don't run it. They receive nothing from it but what alerts on an iPhone need (below).</p>
<h2>What it reads</h2>
<p>For each mailbox its owner connects, the server reads the mail and its labels or folders. For Gmail it uses Google's Gmail API with the one permission <code>https://www.googleapis.com/auth/gmail.modify</code>: to read mail, to add and remove the labels that sort it (without moving mail out of the inbox), to archive mail its owner marks done, to move mail to the trash only when its owner asks, and to send mail when its owner chooses to. It never deletes mail for good. Outlook.com and Microsoft 365 mailboxes connect through Microsoft Graph, with the permissions their owner accepts when signing in (<code>Mail.ReadWrite</code>, <code>Mail.Send</code>, <code>User.Read</code>, <code>offline_access</code>): there the labels are Outlook's categories, done mail moves to the archive folder and trashed mail to Deleted Items. Other mailboxes connect with IMAP, which keeps each message in one folder, so there sorting moves mail: into folders under "Usual Mail/" for its categories and Screening, and other mail to the archive when its owner marks it done, snoozes it or puts it in Reply Later or Set Aside. When the mailbox has no archive, sent or trash folder, the server creates one at the top level (Archive, Sent or Trash) the first time it needs it.</p>
<h2>Where it keeps it</h2>
<p>On this server only, in its own database. Mailbox passwords, keys, and Google's and Microsoft's access are stored encrypted, and its owner's password only as a salted hash. Files its owner adds to a draft are kept until it is sent or deleted. For each agent its owner connects, the server keeps what that agent read and did, for 90 days. The server also keeps a log of each time its owner corrects what its AI decided (a category, or whether a thread is a task): ids and what the AI said against what was chosen (for a task, the AI's short task line and date while the mail is kept), never mail text, for at most 365 days, and never sent anywhere. When all of a thread's mail is deleted from a mailbox, the server deletes its copy of the messages and everything it worked out from them: the subject, excerpt, participants and sender, the summary, payment details, event and task, its search entries, the highlights its briefs kept of it, the words its corrections and its history of actions kept, and the names of its files and drafts in what it keeps of each agent. Until the mailbox is removed it keeps only the thread's ids, its category and who chose it (the AI and its model, a rule, an agent and its name, one of its owner's devices, or a label changed in the mailbox), where it was (done, snoozed or set aside), what the AI said it needs (a reply, a decision, a payment or a read), whether it skipped Screening, and when its mail came, so mail joining the thread again finds it and starts it anew. For a sender its owner unsubscribes from, it keeps the sender's address and unsubscribe address or page until the mailbox is removed. Removing a mailbox from the server deletes its copy there, clears the task lines and dates from its corrections, and, for Gmail, ends the server's access at Google. Anyone can also end that access in their Google Account's security settings.</p>
<h2>Who else receives it</h2>
<p>To sort and summarize mail, to find what it asks its owner to do, and to see who is waiting for an answer, the server sends parts of each message (its subject, its sender, and some of its text, with links cut to their site) to the AI service its owner chose and pays for. Never attachments, never passwords. That service's own terms apply to what it receives. When its owner asks for a draft of an answer, the server sends the same service what that conversation says, a few mails its owner sent from the same mailbox (so the draft reads like them), and what its owner typed or said. The app turns speech into words on its owner's own device: no recording reaches this server or that service. When its owner asks for a mail in another language, the server sends the same service that one mail's subject and text, without its links and email addresses. When its owner searches in a sentence, only that sentence goes there. The server fetches pictures in mail and organisations' icons from their own websites, and when its owner unsubscribes from a sender, it asks that sender to stop (with a key its owner set, through Browser Use, which is sent only the sender's page and the inbox's address). Its owner may also connect an agent, or an assistant such as Claude or ChatGPT: it sees only the mailboxes its owner allows, never mail this server recognises as a one-time code, a sign-in link or a password reset, and what it reads goes to whoever runs it.</p>
<p>When its owner turns on alerts in the iPhone app, the server sends each alert to a relay run by whoever made that app (Usual Labs, for their own), which hands it to Apple, which brings it to the phone. The server seals it first, so that only that phone can read it. The relay learns the server's address, the phone's address and its device token at Apple, when an alert is sent and how large it is, and whether two are about the same conversation. It keeps none of it. On a Mac the app gets alerts from the server itself.</p>
<p>Nothing is sold, shown to advertisers, or used by this server to train AI models.</p>
<h2>Google user data</h2>
<p>This server's use and transfer to any other app of information received from Google APIs adheres to the <a href="${GOOGLE_POLICY}">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<h2>Questions</h2>
<p>Ask the owner of this server.</p>`);
}

/** The terms. */
export function termsPage(view: View): Html {
  return legalPage(view, "terms", "Terms", "The terms of this Usual Mail server.", html`
<p>This server is private. Its owner runs it for their own use, and only its owner may sign in.</p>
<p>It runs Usual Mail, free software under the <a href="${SOURCE}/blob/main/LICENSE">GNU Affero General Public License, version 3</a>, which comes with no warranty. Its owner may change it or stop it at any time.</p>
<p>Using Gmail through it is also subject to Google's terms, and its AI features to the terms of the AI service its owner chose.</p>`);
}
