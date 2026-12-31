import SwiftUI
import UsualMailDesign
import UsualMailKit

/// Answering one by one: a window on the Mac, a sheet on the iPhone, with one mail that waits for the person's answer
/// after another (`ReplySession`), each in the composer with the mail over the words. The strips for what was just sent or
/// put away stand over its foot, with their Undo, which brings that mail back.
struct ReplySessionView: View {
    let session: ReplySession
    let leave: () -> Void
    @Environment(MailStore.self) private var store
    /// How tall the strips are, which the composer leaves room for, and the foot they stand over.
    @State private var strips: CGFloat = 0
    @State private var foot = ComposeFoot.height

    var body: some View {
        ZStack {
            Theme.sheet.ignoresSafeArea()
            if let model = session.composer {
                ComposeView(
                    model: model, session: session, room: strips > 0 ? strips + 2 * Self.gap : 0, footHeight: $foot,
                    leave: leave
                )
                .id(ObjectIdentifier(model))
                .transition(.blurReveal)
            } else if session.place > 0 {
                SessionEnd(session: session, leave: leave)
                    .transition(.blurReveal)
            }
        }
        .animation(Motion.move, value: session.place)
        .overlay(alignment: .bottom) {
            VStack(spacing: Self.gap) {
                SendStrip()
                UndoStrip()
            }
            .onGeometryChange(for: CGFloat.self) {
                $0.size.height
            } action: {
                strips = $0
            }
            .layoutMark(.strips)
            .padding(.horizontal, ComposeView.inset)
            .padding(.bottom, foot + Self.gap)
            .animation(Motion.move, value: foot)
        }
        .onAppear { session.start() }
        // Undo brings back a mail that was put away here.
        .onChange(of: session.returned) { _, item in
            if item != nil { Task { await session.showReturned() } }
        }
        .onChange(of: session.place) {
            AccessibilityNotification.Announcement(SessionWords.now(session)).post()
        }
    }

    static let gap: CGFloat = 8
}

/// The mail being answered, over the answer, as the mail page shows it: its subject, who wrote it and the conversation,
/// the newest mail first to read. One line while the iPhone's keyboard is up, which a press opens again.
struct SessionMail: View {
    let model: ComposeModel
    let folded: Bool
    /// How tall it is at most: on the Mac the rest scrolls, on the iPhone, where the whole page does, it is a press away.
    let height: CGFloat
    /// Puts the keyboard down.
    let unfold: () -> Void
    @Environment(MailStore.self) private var store
    /// The message whose details show, by id.
    @State private var details: String?
    /// On the iPhone, whether all of it shows, and how tall that is.
    @State private var whole = false
    @State private var tall: CGFloat = 0

    /// Of the composer's height, under its band.
    static let share: CGFloat = 0.42

    var body: some View {
        if folded, let original = model.original {
            Button(action: unfold) {
                HStack(spacing: 6) {
                    Icon.expand.view(size: 14, tint: Theme.time).rotationEffect(.degrees(-90))
                    Text(verbatim: AnsweredMail.line(original, kind: .reply))
                        .sans(ComposeType.note)
                        .foregroundStyle(Theme.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                }
                .grownFrame(height: ComposeType.row)
                .contentShape(Rectangle())
            }
            .buttonStyle(PlainControlStyle())
            .accessibilityHint("Shows the mail.")
            .overlay(alignment: .bottom) { rule }
        } else if let mail = model.conversation {
            #if os(iOS)
                let cut = Self.cuts(tall, at: height) && !whole
                VStack(alignment: .leading, spacing: 0) {
                    conversation(mail)
                        .fixedSize(horizontal: false, vertical: true)
                        .onGeometryChange(for: CGFloat.self) {
                            $0.size.height
                        } action: {
                            tall = $0
                        }
                        .frame(height: cut ? height : nil, alignment: .top)
                        .clipped()
                        .mask {
                            VStack(spacing: 0) {
                                Color.black
                                LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom)
                                    .frame(height: cut ? 40 : 0)
                            }
                        }
                    if cut {
                        SettingsView.link("Show the whole mail", size: ComposeType.note) {
                            withAnimation(Motion.move) { whole = true }
                        }
                        .padding(.bottom, 14)
                    }
                }
                .overlay(alignment: .bottom) { rule }
            #else
                FittedScroll(cap: height) { conversation(mail) }
                    .overlay(alignment: .bottom) { rule }
            #endif
        }
    }

    private func conversation(_ mail: ThreadDetail) -> some View {
        let inbox = store.lists.inbox(id: mail.thread.inboxId)
        let latest = MailPage.latestIncoming(mail)
        return VStack(alignment: .leading, spacing: 16) {
            MailHeader(thread: mail.thread, latest: latest, inbox: inbox, detailsOf: $details)
            if let latest, details == latest.id {
                MessageDetails(message: latest, inbox: inbox).transition(.blurReveal)
            }
            MailMessages(
                messages: mail.messages, client: store.apiClient, inbox: inbox, headerMessageID: latest?.id, brief: true
            )
        }
        .padding(.vertical, 16)
    }

    private var rule: some View { Rectangle().fill(Theme.cardRule).frame(height: 1) }

    /// Whether a mail `tall` points high is cut at `height`: not for the sake of a line or two.
    static func cuts(_ tall: CGFloat, at height: CGFloat) -> Bool { tall > height + 60 }
}

#if os(iOS)
    /// A session's page on the iPhone: the mail and the people (`top`), the words, and what is under them, scrolling as one,
    /// so the whole answer can be read. While it is typed the words have what the keyboard leaves, and scroll by themselves
    /// under the cursor.
    struct SessionPage<Top: View, Words: View, Rest: View>: View {
        let typing: Bool
        /// The words, which say how tall their editor is: it doesn't by itself.
        let text: String
        @ViewBuilder let top: Top
        @ViewBuilder let words: Words
        @ViewBuilder let rest: Rest
        /// How tall what stands over the words is.
        @State private var above: CGFloat = 0
        @Environment(\.dynamicTypeSize) private var textSize

        var body: some View {
            let least = TextSize.grownInBars(ComposeView.leastWords, at: textSize)
            GeometryReader { place in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        VStack(alignment: .leading, spacing: 0) { top }
                            .onGeometryChange(for: CGFloat.self) {
                                $0.size.height
                            } action: {
                                above = $0
                            }
                            .zIndex(1)
                        // A space, so an empty last line counts.
                        ComposeView.set(Text(verbatim: text + " "))
                            // The editor's own margins, and a line to spare where it breaks lines otherwise.
                            .padding(.vertical, 20)
                            .frame(maxWidth: .infinity, minHeight: least, alignment: .topLeading)
                            .hidden()
                            .frame(height: typing ? max(least, place.size.height - above) : nil)
                            .overlay { words }
                        rest
                    }
                }
                .scrollDisabled(typing)
                .scrollIndicators(.never)
            }
        }
    }
#endif

/// The way through a session, in the composer's band: what puts a mail away that needs no answer, and the mails before
/// and after this one.
struct SessionControls: View {
    let session: ReplySession

    var body: some View {
        if let item = session.item {
            HStack(spacing: 8) {
                Button {
                    Task { await session.settle() }
                } label: {
                    PaperButtonLabel(title: SessionWords.settle(item), icon: item.owed ? .noReply : .archive)
                }
                .buttonStyle(PlainControlStyle())
                #if os(iOS)
                    Spacer(minLength: 0)
                #endif
                HStack(spacing: 0) {
                    step("Previous mail", key: "[", turn: 90, enabled: session.hasPrevious) { await session.previous() }
                    Text(verbatim: SessionWords.place(session))
                        .sans(ComposeType.note)
                        .foregroundStyle(Theme.secondary)
                        .monospacedDigit()
                        .fixedSize()
                    step("Next mail", key: "]", turn: -90) { await session.next() }
                }
            }
            .disabled(session.composer?.phase == .sending)
        }
    }

    private func step(
        _ title: String, key: KeyEquivalent, turn: Double, enabled: Bool = true, go: @escaping () async -> Void
    ) -> some View {
        Button {
            Task { await go() }
        } label: {
            StepLabel(turn: turn).opacity(enabled ? 1 : 0.3)
        }
        .buttonStyle(PlainControlStyle())
        .keyboardShortcut(key, modifiers: .command)
        .disabled(!enabled)
        .tooltip("\(title) (⌘\(String(key.character)))", edge: .bottom)
        .accessibilityLabel(title)
    }
}

/// An arrow to the mail before or after.
private struct StepLabel: View {
    let turn: Double
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        Icon.expand.view(size: FootIcon.size)
            .rotationEffect(.degrees(turn))
            .frame(width: FootIcon.side, height: FootIcon.side)
            .background(Color.black.opacity(hovered ? 0.05 : 0), in: Circle())
            .contentShape(Circle())
    }
}

/// After the last mail: how many were answered, and what still waits.
private struct SessionEnd: View {
    let session: ReplySession
    let leave: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Text(verbatim: SessionWords.over)
                .sans(16, weight: .medium)
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            Text(verbatim: SessionWords.outcome(sent: session.sentCount, left: session.leftCount))
                .sans(ComposeType.body)
                .foregroundStyle(Theme.secondary)
                .multilineTextAlignment(.center)
            HStack(spacing: 8) {
                if session.hasPrevious {
                    Button {
                        Task { await session.previous() }
                    } label: {
                        PaperButtonLabel(title: "Go back")
                    }
                    .buttonStyle(PlainControlStyle())
                }
                Button(action: leave) { DarkButtonLabel(title: "Close", onPage: true) }
                    .buttonStyle(PlainControlStyle())
                    .keyboardShortcut(.defaultAction)
            }
            .padding(.top, 14)
        }
        .padding(24)
        .background {
            Button("", action: leave)
                .keyboardShortcut(.cancelAction)
                .buttonStyle(.plain)
                .opacity(0)
                .accessibilityHidden(true)
        }
    }
}

/// The words of answering one by one.
@MainActor
enum SessionWords {
    static let title = "Answer one by one"
    static let over = "That was the last one."

    /// What the button on To reply does.
    static func explained(drafts: Bool) -> String {
        drafts
            ? "One mail after another, each with an answer drafted for you to change and send."
            : "One mail after another."
    }

    /// The word for putting a mail away unanswered: one the person owes an answer leaves that list; one under Reply later is
    /// archived.
    static func settle(_ item: ReplySession.Item) -> String {
        item.owed ? OwedWords.settled : BarAction.archive.title
    }

    static func place(_ session: ReplySession) -> String { "\(session.place + 1) of \(session.items.count)" }

    /// What VoiceOver says when another mail shows.
    static func now(_ session: ReplySession) -> String {
        guard let item = session.item else { return over }
        let sender = session.store.lists.thread(id: item.threadId).flatMap { thread in
            HomeWords.shownSender(of: thread, inbox: session.store.lists.inbox(id: thread.inboxId)).address?.displayName
        }
        return ["Mail \(place(session))", sender.map { "from \($0)" }].compactMap(\.self).joined(separator: ", ")
    }

    static func outcome(sent: Int, left: Int) -> String {
        let answered =
            switch sent {
            case 0: ""
            case 1: "You answered one mail."
            default: "You answered \(sent) mails."
            }
        let waits =
            switch left {
            case 0: sent == 0 ? "Nothing waits for your answer any more." : ""
            case 1: "One still waits in To reply."
            default: "\(left) still wait in To reply."
            }
        return [answered, waits].filter { !$0.isEmpty }.joined(separator: " ")
    }
}

/// Goes through mails that wait for an answer, one by one: a window of its own on the Mac, a sheet on the iPhone.
struct AnswerAllAction: Equatable {
    private let begin: @MainActor ([ReplySession.Item]) -> Void

    init(_ begin: @escaping @MainActor ([ReplySession.Item]) -> Void) {
        self.begin = begin
    }

    @MainActor
    func callAsFunction(_ items: [ReplySession.Item]) { begin(items) }

    /// As `ComposeAction`'s.
    static func == (lhs: AnswerAllAction, rhs: AnswerAllAction) -> Bool { true }
}

extension EnvironmentValues {
    /// Set by the window where mail can be written. Nil, and nothing offers it.
    @Entry var answerAll: AnswerAllAction? = nil
}
