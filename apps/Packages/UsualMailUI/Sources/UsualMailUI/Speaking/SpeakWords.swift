import SwiftUI
import UsualMailKit

/// The words of saying a reply (`SpeakCard`).
enum SpeakWords {
    static let write = "Write it for me"
    static let type = "Type it myself"
    static let speak = "Speak"
    static let pause = "Pause"
    static let paused = "Paused"
    static let starting = "One moment…"
    /// On a composer's card.
    static let answer = "Say your answer"
    static let inTheWay = "Finish this reply first, or close it."
    static let privacy = "Your voice stays on \(SettingsWords.device). Only the words go to the AI."
    static let refused = "Usual Mail may not use the microphone."

    #if os(macOS)
        static let settings = "Open System Settings"
        private static let allow = "Allow it in System Settings, under Privacy & Security."
    #else
        static let settings = "Open Settings"
        private static let allow = "Allow it in Settings."
    #endif

    /// Whom the reply goes to.
    @MainActor
    static func title(_ target: ComposeTarget, in store: MailStore) -> String {
        let open = store.openThread?.thread.id == target.threadId ? store.openThread : nil
        let answered = open?.answered.flatMap { $0.outgoing ? nil : $0.from.displayName }
        let sender = store.openMail(target.threadId).flatMap {
            HomeWords.shownSender(of: $0, inbox: store.lists.inbox(id: $0.inboxId)).name
        }
        if target.newest == true { return sender.map { "Nudge \($0)" } ?? "Nudge" }
        if target.kind == .replyAll { return "Reply to everyone" }
        return (answered ?? sender).map { "Reply to \($0)" } ?? "Reply"
    }

    /// Where the words will stand: what to do, or why it doesn't listen.
    static func prompt(_ phase: Speaking.Phase, language: Locale?) -> String {
        let language = language.map(short) ?? "The language"
        return switch phase {
        case .starting, .listening, .finishing: "Say what you want to answer. A few loose thoughts are enough."
        case .fetching: "Getting \(language) ready. This happens once."
        case .paused(.asked): "Press the microphone, and say what you want to answer."
        case .paused(.interrupted): "It stopped listening. Press the microphone to try again."
        case .paused(.full): "There is as much here already as the AI takes at once."
        case .paused(.heardNothing): "Nothing was heard. Press the microphone and try again."
        case .unable(.refused): "\(refused) \(allow)"
        case .unable(.noMicrophone): "There is no microphone, or something else is using it."
        case .unable(.unsupported): "\(SettingsWords.deviceTitle) can't write down what is said."
        case .unable(.notFetched): "\(language) couldn't be fetched. Try again, or choose another language."
        case .unable(.failed), .unable(.interrupted): "Listening didn't work this time. Try again."
        }
    }

    /// The quiet line under that, or under the words.
    static func note(_ phase: Speaking.Phase, hasWords: Bool, isInTheWay: Bool) -> String? {
        if isInTheWay { return inTheWay }
        return switch phase {
        case .starting, .fetching, .listening, .paused(.asked): hasWords ? nil : privacy
        case .paused(.interrupted): hasWords ? "It stopped listening. Press the microphone to go on." : nil
        case .paused(.full): hasWords ? "That is as much as the AI takes at once." : nil
        case .paused(.heardNothing), .finishing, .unable: nil
        }
    }

    /// What VoiceOver says of a change. Nothing while the microphone is on, which would hear it.
    static func news(_ phase: Speaking.Phase, hasWords: Bool, language: Locale?) -> String? {
        switch phase {
        case .starting, .listening, .finishing, .paused(.asked): nil
        case .fetching(let part): part == 0 ? prompt(phase, language: language) : nil
        case .paused: note(phase, hasWords: hasWords, isInTheWay: false) ?? prompt(phase, language: language)
        case .unable: prompt(phase, language: language)
        }
    }

    /// A language by its name alone: "English".
    static func short(_ language: Locale) -> String {
        language.language.languageCode.flatMap { english.localizedString(forLanguageCode: $0.identifier) }
            ?? language.identifier
    }

    /// With where it is spoken so: "English (United States)".
    static func full(_ language: Locale) -> String {
        english.localizedString(forIdentifier: language.identifier) ?? language.identifier
    }

    private static let english = Locale(identifier: "en_GB")

    /// What was said, what may still change in grey.
    @MainActor
    static func words(_ speaking: Speaking) -> AttributedString {
        var words = AttributedString(speaking.words)
        words.foregroundColor = Theme.ink
        let loose = speaking.unsettled.trimmingCharacters(in: .whitespacesAndNewlines).count
        let start = words.index(words.endIndex, offsetByCharacters: -min(loose, words.characters.count))
        words[start...].foregroundColor = Theme.secondary
        return words
    }
}
