import SwiftUI
import UsualMailKit

/// The mail page (Figma frame "MacBook Pro 14" - 9"): inside the card, the subject and when, who wrote it, the AI's
/// summary in a white box, then the mail itself as the sender wrote it. Earlier messages of the thread are folded
/// above the newest, as Gmail shows a conversation. At the foot, the answers to it that haven't gone yet
/// (`ThreadDrafts`), and Reply, Reply all, Forward and Translate (`AnswerButtons`). Opening it marks it read.
///
/// The header (subject, when, who) stays put at the top as a bar; the summary and the mail scroll beneath it under
/// the system's own soft scroll edge effect, as under a toolbar (owner's direction of 2026-11-18: Apple's native
/// effect, after a custom blur looked wrong). The details the header's sender line opens (`MessageDetails`) come first
/// in what scrolls, right under the bar, so a long list of people scrolls with the mail rather than filling the bar;
/// opening them scrolls back to the top, where they are.
struct ReadingView: View {
    let threadID: String
    @Environment(MailStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// The message whose details the header's line opened, by id, so another mail, or a newer message in this one,
    /// starts closed.
    @State private var headerDetails: String?
    @State private var scroll = ScrollPosition(edge: .top)
    /// The mail in the person's language, once they ask, and the messages that stand open, which it is asked for.
    @State private var translation = MailTranslation()
    @State private var open: [Message] = []
    @AppStorage(TranslationLanguage.key) private var language = TranslationLanguage.standard
    /// The room over and under the summary in its box.
    @Grown private var boxRoom: CGFloat = 8

    var body: some View {
        let detail = store.openThread?.thread.id == threadID ? store.openThread : nil
        let thread = detail?.thread ?? store.lists.thread(id: threadID)
        let inbox = thread.flatMap { store.lists.inbox(id: $0.inboxId) }
        let latest = detail.flatMap(MailPage.latestIncoming)
        page(thread: thread, detail: detail, latest: latest, inbox: inbox)
            .scrollPosition($scroll)
            .modifier(EndStaysInSight(scroll: $scroll))
            .onChange(of: headerDetails) { _, opened in
                guard opened != nil else { return }
                // The very top, not the details' own: a few points further would draw the bar's edge over them.
                withAnimation(DetailsToggle.animation(reduceMotion: reduceMotion)) { scroll.scrollTo(edge: .top) }
            }
            // Another mail opens at its top.
            .onChange(of: threadID) {
                scroll = ScrollPosition(edge: .top)
                // Another mail in place (`Navigation.open`, the code pill) starts with its details closed, even one
                // whose details were open before (the review of 2026-12-05).
                headerDetails = nil
                forgetTranslation()
            }
            .onChange(of: language) { forgetTranslation() }
            .onChange(of: translation.phase) { old, new in
                if let news = TranslationWords.news(translation, in: language) {
                    AccessibilityNotification.Announcement(news).post()
                }
                // Other words stand in the mail's place: they are read from its start.
                guard old == .translated || new == .translated else { return }
                withAnimation(DetailsToggle.animation(reduceMotion: reduceMotion)) { scroll.scrollTo(edge: .top) }
            }
            .task(id: threadID) { await store.open(threadID: threadID) }
    }

    /// Another mail, or another language, starts from the original.
    private func forgetTranslation() {
        translation.stop()
        translation = MailTranslation()
    }

    /// Translate, where the server's AI does it.
    private func translateButton(for thread: MailThread) -> TranslateButton? {
        guard store.translates(thread) else { return nil }
        return TranslateButton(phase: translation.phase, language: language) {
            translation.press(open, into: language, on: store)
        }
    }

    private func page(thread: MailThread?, detail: ThreadDetail?, latest: Message?, inbox: Inbox?) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                if let latest, headerDetails == latest.id {
                    MessageDetails(message: latest, inbox: inbox)
                        .transition(.blurReveal)
                }
                if let thread {
                    // Its task, while open, with its check (`TaskLine`).
                    TaskLine(thread: thread, inbox: inbox)
                        .revealOnAppear(delay: Motion.delay(at: 1))
                }
                if let thread, let summary = MailPage.summaryLine(thread, inbox: inbox, now: store.now) {
                    // A model's plain text: shown as text, never as markup.
                    Text(verbatim: summary)
                        .sans(12)
                        .foregroundStyle(Theme.secondary)
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 8)
                        .padding(.vertical, boxRoom)
                        .background(.white, in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.hairline, lineWidth: 1))
                        .revealOnAppear(delay: Motion.delay(at: 1))
                }
                if let detail {
                    let files = MailFileList.conversation(detail.messages)
                    if !files.isEmpty {
                        ConversationFiles(files: files)
                            .id(threadID)
                            .revealOnAppear(delay: Motion.delay(at: 2))
                    }
                    MailMessages(
                        messages: detail.messages, client: store.apiClient, inbox: inbox, headerMessageID: latest?.id,
                        translation: translation, language: language
                    ) { messages in
                        open = messages
                        translation.follow(messages, into: language, on: store)
                    }
                    // Each mail its own folds and details.
                    .id(threadID)
                    .revealOnAppear(delay: Motion.delay(at: 2))
                    ThreadDrafts(drafts: ThreadDrafts.shown(detail.drafts))
                    AnswerButtons(
                        thread: detail.thread, detail: detail, inbox: inbox,
                        translate: translateButton(for: detail.thread),
                        note: TranslationWords.words(translation.note, in: language)
                    )
                    .revealOnAppear(delay: Motion.delay(at: 3))
                } else {
                    ProgressView().controlSize(.small).frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, Theme.pageInset)
            .padding(.top, 12)
            .padding(.bottom, 18)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollIndicators(.never)
        .scrollEdgeEffectStyle(.automatic, for: .top)
        .safeAreaBar(edge: .top, spacing: 0) {
            if let thread {
                MailHeader(
                    thread: thread, latest: latest, inbox: inbox, subject: translation.subject,
                    detailsOf: $headerDetails
                )
                .padding(.horizontal, Theme.pageInset)
                .padding(.top, 18)
                .padding(.bottom, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .revealOnAppear()
            }
        }
    }
}

/// A message as its sender wrote it: its files, then its HTML, or its text with links that open in the browser. Its pictures from
/// the web come through the server, trackers taken out; one quiet line above says what the server took out or held
/// back, or that the HTML was too long to show (`PictureWords`), with who made the trackers on hover. The Feed's posts
/// show their mail with it too.
struct MessageBody: View {
    let message: Message
    let client: APIClient
    /// Set to the message's id once its HTML stands at its page's height (`HTMLMailView.laidOut`).
    var laidOut: Binding<String?>? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            MessageFiles(files: MailFileList.files(of: message))
            if let line = PictureWords.line(for: message.remotePictures, htmlTooLarge: message.htmlTooLarge) {
                let from = PictureWords.tooltip(for: message.remotePictures)
                Text(verbatim: line)
                    .sans(10)
                    .foregroundStyle(Theme.time)
                    .tooltip(from, edge: .trailing)
                    .accessibilityHint(from ?? "")
            }
            if let html = message.html, !html.isEmpty {
                HTMLMailView(message: message, client: client, laidOut: laidOut)
            } else {
                Text(MailPage.linked(message.text ?? ""))
                    .sans(12)
                    .foregroundStyle(Theme.body)
                    .tint(Theme.body)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// The mail page's words.
enum MailPage {
    /// "Maya Kim (maya@studio.example)", or the address alone when there is no name.
    static func senderLine(_ address: Address) -> String {
        guard let name = address.name, !name.isEmpty, name != address.email else { return address.email }
        return "\(name) (\(address.email))"
    }

    /// The summary box's words. A receipt's or an invoice's are its money words, the title over the subtitle
    /// (`PaymentWords`: "To be paid: €1,240.00 to Kestrel Roasters", then "October's bean delivery · due 30 Nov"),
    /// with or without a summary, which is then the same `what` and so shows once. A notification's with an event
    /// status are the event over what it is about, else the summary (`EventWords`: "Out for delivery · today,
    /// 3:15–6:15 pm", then "Parcel from Fernhill Books"), the day said against `now` where the person is (`timeZone`).
    /// Any other thread's are "Sender - summary"; nil without a summary.
    static func summaryLine(
        _ thread: MailThread, inbox: Inbox?, locale: Locale = .current, now: Date = .now,
        timeZone: TimeZone = .current
    ) -> String? {
        if let words = PaymentWords(thread, locale: locale) { return words.lines }
        if let words = EventWords(thread, inbox: inbox, now: now, timeZone: timeZone, locale: locale) {
            return words.lines
        }
        guard let summary = thread.summary?.trimmingCharacters(in: .whitespacesAndNewlines), !summary.isEmpty
        else { return nil }
        return HomeWords.line(for: thread, inbox: inbox)
    }

    /// The picture a message's line shows for its From: the message's own (`Message.avatar`), never on the inbox's
    /// own mail, whose "You" lines always show initials.
    static func picture(of message: Message) -> SenderPicture? {
        message.outgoing ? nil : message.avatar
    }

    /// The messages of a thread whose line on the mail page has its own details (`MessageLine`): every one but the
    /// message the header's sender line shows, whose details open there; none in a thread of one message, whose line
    /// is the header's alone.
    static func ownDetails(in messages: [Message], header: String?) -> Set<String> {
        guard messages.count > 1 else { return [] }
        return Set(messages.map(\.id).filter { $0 != header })
    }

    /// VoiceOver's name for an earlier message's details button: "Details of Maya Kim's message", "Details of your
    /// message".
    static func detailsLabel(for message: Message) -> String {
        message.outgoing ? "Details of your message" : "Details of \(message.from.displayName)'s message"
    }

    /// The line for a conversation's earlier messages where they are gathered: "1 earlier mail", "3 earlier mails".
    static func earlier(_ count: Int) -> String {
        count == 1 ? "1 earlier mail" : "\(count) earlier mails"
    }

    /// The newest message someone else wrote, or the newest of all.
    static func latestIncoming(_ detail: ThreadDetail) -> Message? {
        detail.messages.last { !$0.outgoing } ?? detail.messages.last
    }

    /// A folded message's first words.
    static func firstWords(of message: Message) -> String {
        let text = message.text ?? ""
        return text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }
            .first { !$0.isEmpty } ?? ""
    }

    /// Plain text with its web and mail addresses as links, underlined, as Gmail shows them.
    static func linked(_ text: String) -> AttributedString {
        var attributed = AttributedString(text)
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return attributed
        }
        let whole = NSRange(text.startIndex..., in: text)
        for match in detector.matches(in: text, range: whole) {
            guard let url = match.url, ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? ""),
                let range = Range(match.range, in: text), let linked = Range(range, in: attributed)
            else { continue }
            attributed[linked].link = url
            attributed[linked].underlineStyle = .single
        }
        return attributed
    }
}
