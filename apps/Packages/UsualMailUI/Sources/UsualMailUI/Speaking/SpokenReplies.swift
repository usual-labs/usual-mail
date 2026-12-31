import SwiftUI
import UsualMailKit

#if os(macOS)
    import AppKit
#else
    import UIKit
#endif

/// The reply being said aloud in a mail window: Reply opens a card that listens (`SpeakCard`), and once the person is
/// done its composer opens, where the AI writes the mail from their words. Reply opens the composer at once, as writing a
/// new mail does, where it can't go that way: the server's AI writes no answers, the answer is begun already, this device
/// doesn't listen, or the person would rather type (`key`).
@MainActor
@Observable
final class SpokenReplies {
    /// Whether Reply listens on this device. It does until the person turns that off.
    static let key = "speaking.replies"

    struct Reply {
        let target: ComposeTarget
        let speaking: Speaking
        /// Opens its composer.
        fileprivate let open: @MainActor (ComposeTarget) -> Void
    }

    private(set) var reply: Reply?
    /// Whether Reply was pressed on another mail while this one has words, which only the person puts away.
    private(set) var isInTheWay = false

    @ObservationIgnored let desk: ComposeDesk
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let hasVoiceOver: @MainActor () -> Bool

    init(
        desk: ComposeDesk = .shared, defaults: UserDefaults = .standard,
        hasVoiceOver: @escaping @MainActor () -> Bool = { VoiceOver.isOn }
    ) {
        self.desk = desk
        self.defaults = defaults
        self.hasVoiceOver = hasVoiceOver
    }

    /// Answers `target`, by voice (`listener`) where replies go that way, else in its composer, which `open` opens.
    func ask(
        _ target: ComposeTarget, in store: MailStore, by listener: any SpeechListener,
        open: @escaping @MainActor (ComposeTarget) -> Void
    ) {
        if let reply, reply.target == target {
            if !reply.speaking.isOn { reply.speaking.start() }
            return
        }
        guard isOn, desk.cannotListen == nil, !desk.holds(target), store.startsSpoken(target) else {
            reply?.speaking.pause()
            return open(target)
        }
        if let speaking = reply?.speaking, speaking.hasWords || speaking.phase == .finishing {
            isInTheWay = true
            return
        }
        close()
        let speaking = Speaking(listener: listener, language: defaults.string(forKey: SpokenLanguage.key) ?? "")
        reply = Reply(target: target, speaking: speaking, open: open)
        speaking.begin(withVoiceOver: hasVoiceOver())
    }

    private var isOn: Bool { defaults.object(forKey: Self.key) as? Bool ?? true }

    /// Return, as the card's dark button.
    func done() {
        if case .unable = reply?.speaking.phase { type() } else { write() }
    }

    /// The person has said it: the AI writes it out in the composer. While nothing was heard the card stays, and says so.
    func write() { finish(writesOut: true) }

    /// They would rather type, after what they have said so far.
    func type() {
        guard let reply else { return }
        if reply.speaking.hasWords { finish(writesOut: false) } else { compose(reply, with: nil) }
    }

    private func finish(writesOut: Bool) {
        guard let reply else { return }
        Task {
            guard let words = await reply.speaking.finish(), self.reply?.speaking === reply.speaking else { return }
            compose(reply, with: Said(words, writesOut: writesOut))
        }
    }

    private func compose(_ reply: Reply, with said: Said?) {
        close()
        if let said { desk.say(said, to: reply.target) }
        reply.open(reply.target)
    }

    /// Puts it away, with what was said.
    func close() {
        reply?.speaking.cancel()
        reply = nil
        isInTheWay = false
    }

    /// Its card is gone, however that happened: nothing listens unseen.
    func cardGone(_ speaking: Speaking) {
        if reply?.speaking === speaking { close() }
    }

    /// Ahead of the first Reply: whether the microphone may be used, and its sound, which is slow to start.
    func getReady(for store: MailStore, by listener: any SpeechListener) async {
        guard isOn, store.draftsAnswers else { return }
        if await listener.permission() == .refused { desk.learn(from: .unable(.refused)) }
        await listener.getReady()
    }
}

extension Speaking {
    /// Starts to listen. With VoiceOver, which the microphone would hear, it waits for the person to press its button.
    func begin(withVoiceOver: Bool = VoiceOver.isOn) {
        if withVoiceOver { wait() } else { start() }
    }

    /// The microphone's button.
    func toggle() {
        if isOn { pause() } else { start() }
    }
}

enum VoiceOver {
    @MainActor static var isOn: Bool {
        #if os(macOS)
            NSWorkspace.shared.isVoiceOverEnabled
        #else
            UIAccessibility.isVoiceOverRunning
        #endif
    }
}
