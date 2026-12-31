import SwiftUI
import UsualMailKit

#if os(iOS)
    import UIKit
#endif

/// The card a reply is said in: whom it goes to and in which language, what the device has written down so far, how loud
/// it hears, and the two ways on, having the AI write the mail or typing it. It lies over the foot of the mail window or
/// of a composer, and the mail above it can be read and scrolled meanwhile. It listens until the person is done.
struct SpeakCard: View {
    let speaking: Speaking
    let title: String
    let inbox: Inbox?
    /// How tall the window or the composer is, which its words leave most of. Zero until that is known.
    let room: CGFloat
    /// Reply was pressed on another mail (`SpokenReplies.isInTheWay`).
    var isInTheWay = false
    /// Whether its buttons have keys of their own. In the mail window `KeyHand` hears them.
    var hasKeys = false
    var desk = ComposeDesk.shared
    let write: () -> Void
    /// Opens the composer to type instead. Nil in a composer, where closing the card does that.
    var type: (() -> Void)? = nil
    let close: () -> Void
    /// The language the person speaks, on this device.
    @AppStorage(SpokenLanguage.key) private var chosen = ""
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.scenePhase) private var scenePhase
    @AccessibilityFocusState private var isRead: Bool

    #if os(iOS)
        static let inset: CGFloat = 20
        static let radius: CGFloat = 26
        static let words: CGFloat = 17
        static let titled: CGFloat = 15
    #else
        static let inset: CGFloat = 18
        static let radius: CGFloat = 20
        static let words: CGFloat = 15
        static let titled: CGFloat = 13
    #endif
    static let width: CGFloat = 500
    /// The most lines of words that show at once, the most of `room` they take, and the lines that show in any case.
    static let lines: CGFloat = 6
    static let share: CGFloat = 0.28
    static let leastLines: CGFloat = 2

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Self.radius)
        VStack(alignment: .leading, spacing: 14) {
            header
            said
            foot
        }
        .padding(Self.inset)
        .grownFrame(maxWidth: Self.width)
        .layoutMark(.speakCard)
        .background(.white.opacity(0.92), in: shape)
        .background(.regularMaterial, in: shape)
        .overlay(shape.strokeBorder(Theme.hairline, lineWidth: 1))
        .shadow(color: .black.opacity(0.12), radius: 24, y: 8)
        .contentShape(shape)
        .accessibilityElement(children: .contain)
        .accessibilityAction(.escape, close)
        .onAppear { isRead = true }
        .onChange(of: speaking.phase, initial: true) { _, phase in
            desk.learn(from: phase)
            let news = SpeakWords.news(phase, hasWords: speaking.hasWords, language: speaking.language)
            if let news { AccessibilityNotification.Announcement(news).post() }
        }
        #if os(iOS)
            // The screen stays on as long as it listens, and nothing listens once the app has left it.
            .onChange(of: speaking.isOn, initial: true) { _, on in UIApplication.shared.isIdleTimerDisabled = on }
            .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
            .onChange(of: scenePhase) { _, phase in
                if phase == .background { speaking.pause(.interrupted) }
            }
        #endif
    }

    private var header: some View {
        HStack(spacing: 6) {
            Text(verbatim: title)
                .sans(Self.titled, weight: .semibold)
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            SpokenLanguageMenu(speaking: speaking, chosen: $chosen)
            Button(action: close) { CloseLabel() }
                .buttonStyle(PlainControlStyle())
                .tooltip("Close (Esc)", edge: .top)
                .accessibilityLabel("Close")
                .accessibilityHint(speaking.hasWords ? "What you said is thrown away." : "")
        }
        .barTextSize()
    }

    /// The words, or what to do; under them what else there is to know.
    private var said: some View {
        VStack(alignment: .leading, spacing: 8) {
            if speaking.hasWords {
                FittedScroll(cap: cap, floor: tall(Self.leastLines)) {
                    Text(SpeakWords.words(speaking))
                        .sans(Self.words)
                        .lineSpacing(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityLabel(speaking.words)
                }
                // The newest words stay in sight.
                .defaultScrollAnchor(.bottom)
            } else {
                Text(verbatim: SpeakWords.prompt(speaking.phase, language: speaking.language))
                    .sans(Self.words)
                    // Not before it hears.
                    .foregroundStyle(speaking.phase == .starting ? Theme.sectionTitle : Theme.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            let note = SpeakWords.note(speaking.phase, hasWords: speaking.hasWords, isInTheWay: isInTheWay)
            if let note {
                Text(verbatim: note)
                    .sans(ComposeType.note)
                    .foregroundStyle(isInTheWay ? Theme.ink : Theme.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .transition(.opacity)
            }
            if speaking.phase == .unable(.refused) {
                SettingsView.link(SpeakWords.settings, size: ComposeType.note) { Links.open(Links.microphoneSettings) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(Motion.leave, value: speaking.phase)
        .animation(Motion.leave, value: isInTheWay)
    }

    /// How tall the words may be.
    private var cap: CGFloat {
        let most = tall(Self.lines)
        return room > 0 ? min(most, max(tall(Self.leastLines), room * Self.share)) : most
    }

    /// How tall so many lines of words are.
    private func tall(_ lines: CGFloat) -> CGFloat {
        TextSize.grown(lines * (Self.words * 1.3 + 3), at: textSize)
    }

    // MARK: Its foot

    /// The microphone and the two ways on, on one line where it holds them.
    private var foot: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                voice
                typeButton
                mainButton
            }
            VStack(alignment: .leading, spacing: 14) {
                voice
                HStack(spacing: 8) {
                    typeButton
                    Spacer(minLength: 0)
                    mainButton
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                voice
                mainButton
                typeButton
            }
        }
        .animation(Motion.leave, value: speaking.phase)
    }

    private var isUnable: Bool {
        if case .unable = speaking.phase { true } else { false }
    }

    /// The dark button, for the thing to do now: having it written, or typing where the device doesn't listen.
    @ViewBuilder private var mainButton: some View {
        if !isUnable {
            let busy = speaking.phase == .finishing
            let ready = speaking.hasWords || speaking.phase == .listening
            Button(action: write) {
                DarkButtonLabel(title: SpeakWords.write, onPage: true, busy: busy, enabled: ready || busy)
            }
            .buttonStyle(PlainControlStyle())
            .disabled(!ready || busy)
            .modifier(CardKey(.defaultAction, on: hasKeys))
            .tooltip("\(SpeakWords.write) (⏎)", edge: .top)
        } else if let type {
            Button(action: type) { DarkButtonLabel(title: SpeakWords.type, onPage: true) }
                .buttonStyle(PlainControlStyle())
        }
    }

    @ViewBuilder private var typeButton: some View {
        if let type, !isUnable {
            Button(action: type) { PaperButtonLabel(title: SpeakWords.type) }
                .buttonStyle(PlainControlStyle())
                .disabled(speaking.phase == .finishing)
                .accessibilityHint("Opens your answer with what you have said so far.")
        }
    }

    /// The microphone's button, and beside it how loud it hears, or that it waits.
    private var voice: some View {
        HStack(spacing: 12) {
            let on = speaking.isOn
            Button {
                speaking.toggle()
            } label: {
                FootIcon(icon: on ? .pause : .microphone)
            }
            .buttonStyle(PlainControlStyle())
            .disabled(speaking.phase == .finishing)
            .modifier(CardKey(KeyboardShortcut(.space, modifiers: []), on: hasKeys))
            .tooltip("\(on ? SpeakWords.pause : SpeakWords.speak) (Space)", edge: .top)
            .accessibilityLabel(on ? SpeakWords.pause : SpeakWords.speak)
            .accessibilityFocused($isRead)
            Group {
                switch speaking.phase {
                case .starting, .listening, .finishing:
                    VoiceBars(levels: speaking.levels, ink: InboxTint.ink(inbox))
                case .fetching(let part):
                    ProgressView(value: part).progressViewStyle(.linear).tint(InboxTint.ink(inbox))
                case .paused where speaking.hasWords:
                    Text(verbatim: SpeakWords.paused)
                        .sans(ComposeType.field)
                        .foregroundStyle(Theme.secondary)
                case .paused, .unable:
                    Color.clear
                }
            }
            .frame(minWidth: 72, idealWidth: 72, maxWidth: .infinity, alignment: .leading)
            .frame(height: VoiceBars.height)
        }
        .barTextSize()
    }
}

/// A key of one of the card's buttons, where they have their own.
private struct CardKey: ViewModifier {
    let shortcut: KeyboardShortcut
    let on: Bool

    init(_ shortcut: KeyboardShortcut, on: Bool) {
        self.shortcut = shortcut
        self.on = on
    }

    func body(content: Content) -> some View {
        content.keyboardShortcut(on ? shortcut : nil)
    }
}

/// How loud it was in the last moments, a bar for each, the newest at the right: the microphone hears.
private struct VoiceBars: View {
    let levels: [Float]
    let ink: Color

    static let height: CGFloat = 24
    private static let bar: CGFloat = 3
    private static let gap: CGFloat = 3

    var body: some View {
        GeometryReader { place in
            let room = Int((place.size.width + Self.gap) / (Self.bar + Self.gap))
            let count = max(0, min(room, Speaking.moments))
            HStack(spacing: Self.gap) {
                ForEach(0..<count, id: \.self) { index in
                    let level = level(count - 1 - index)
                    Capsule()
                        .fill(ink.opacity(level > 0 ? 0.8 : 0.25))
                        .frame(width: Self.bar, height: Self.bar + (Self.height - Self.bar) * level)
                }
            }
            .frame(maxHeight: .infinity)
        }
        .animation(.linear(duration: 0.1), value: levels)
        .accessibilityHidden(true)
    }

    /// So many moments ago, from 0 to 1.
    private func level(_ ago: Int) -> CGFloat {
        ago < levels.count ? CGFloat(levels[levels.count - 1 - ago]) : 0
    }
}

/// The language it listens to, and the others: the device's own first.
private struct SpokenLanguageMenu: View {
    let speaking: Speaking
    @Binding var chosen: String

    var body: some View {
        if let language = speaking.language {
            let likely = SpokenLanguage.likely(offered: speaking.languages)
            let first = likely.contains(language) ? likely : [language] + likely
            let others = speaking.languages.filter { !first.contains($0) }
                .sorted { SpeakWords.full($0).localizedStandardCompare(SpeakWords.full($1)) == .orderedAscending }
            Menu {
                Picker("Language", selection: choice) { offered(first) }
                    .pickerStyle(.inline)
                    .labelsHidden()
                if !others.isEmpty {
                    Menu("Other languages") {
                        Picker("Language", selection: choice) { offered(others) }
                            .pickerStyle(.inline)
                            .labelsHidden()
                    }
                }
            } label: {
                LanguageLabel(name: SpeakWords.short(language))
            }
            .menuOrder(.fixed)
            .menuStyle(.button)
            .buttonStyle(PlainControlStyle())
            .menuIndicator(.hidden)
            .fixedSize()
            .disabled(speaking.phase == .finishing)
            .accessibilityLabel("Language, \(SpeakWords.full(language))")
        }
    }

    private func offered(_ languages: [Locale]) -> some View {
        ForEach(languages, id: \.self) { Text(verbatim: SpeakWords.full($0)).tag($0) }
    }

    /// Choosing one keeps it for the next time, and starts afresh: what was heard as another is no words.
    private var choice: Binding<Locale?> {
        Binding {
            speaking.language
        } set: { language in
            guard let language else { return }
            chosen = language.tag
            speaking.listen(to: language)
        }
    }
}

private struct LanguageLabel: View {
    let name: String
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        HStack(spacing: 3) {
            Text(verbatim: name)
                .sans(ComposeType.field)
                .foregroundStyle(Theme.secondary)
                .fixedSize()
            Icon.expand.view(size: 14, tint: Theme.secondary)
        }
        .padding(.leading, 9)
        .padding(.trailing, 6)
        .frame(height: CloseLabel.side)
        .background(Color.black.opacity(hovered ? 0.05 : 0), in: Capsule())
        .contentShape(Capsule())
    }
}

/// An x with nothing behind it but under the pointer.
private struct CloseLabel: View {
    @Environment(\.isControlHovered) private var hovered

    #if os(iOS)
        static let side: CGFloat = 34
        private static let size: CGFloat = 18
    #else
        static let side: CGFloat = 26
        private static let size: CGFloat = 14
    #endif

    var body: some View {
        Icon.close.view(size: Self.size, tint: Theme.secondary)
            .frame(width: Self.side, height: Self.side)
            .background(Color.black.opacity(hovered ? 0.05 : 0), in: Circle())
            .contentShape(Circle().inset(by: -5))
    }
}

/// In a mail window: the card of the reply being said, while there is one (`SpokenReplies`).
struct SpokenReplyCard: View {
    let spoken: SpokenReplies
    @Environment(MailStore.self) private var store
    @Environment(\.windowSize) private var window

    var body: some View {
        if let reply = spoken.reply {
            let speaking = reply.speaking
            SpeakCard(
                speaking: speaking, title: SpeakWords.title(reply.target, in: store),
                inbox: store.openMail(reply.target.threadId).flatMap { store.lists.inbox(id: $0.inboxId) },
                room: window.height, isInTheWay: spoken.isInTheWay, desk: spoken.desk, write: spoken.write,
                type: spoken.type, close: spoken.close
            )
            .id(ObjectIdentifier(speaking))
            .onDisappear { spoken.cardGone(speaking) }
            .transition(.blurReveal)
        }
    }
}
