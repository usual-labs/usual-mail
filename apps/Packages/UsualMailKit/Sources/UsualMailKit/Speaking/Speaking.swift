import Foundation
import Observation

/// An answer being said instead of typed (docs/contract-drafting.md): the person's words as the device writes them down,
/// until they are done and the AI writes the answer from them (`ComposeModel.say`). The words are all it keeps.
@MainActor
@Observable
public final class Speaking {
    public enum Phase: Hashable, Sendable {
        /// The microphone is asked for, or being turned on.
        case starting
        /// The language is being fetched, this far, from 0 to 1.
        case fetching(Double)
        case listening
        case paused(Pause)
        /// The last words are being written down.
        case finishing
        /// It can't listen, and why.
        case unable(ListeningProblem)
    }

    /// Why it doesn't listen now. Whatever was said is still there, and the person can go on, but for `full`.
    public enum Pause: Hashable, Sendable {
        /// It waits for the person: they paused it, or haven't begun.
        case asked
        /// Something else took the microphone, or the app left the screen.
        case interrupted
        /// The AI takes no more than this at once.
        case full
        /// They were done before anything was heard.
        case heardNothing
    }

    /// One time of listening, from turning the microphone on to the last words.
    private final class Turn {
        var listening: Listening?
        /// It was told to stop: that it ends is no news.
        var isOver = false
    }

    public private(set) var phase = Phase.starting
    /// The words that stay as they are.
    public private(set) var settled = ""
    /// Those after them, which the next ones may still change.
    public private(set) var unsettled = ""
    /// How loud it was in the last moments, from 0 to 1, the newest last.
    public private(set) var levels: [Float] = []
    /// The language it listens to. Nil until the device has said which it can.
    public private(set) var language: Locale?
    /// The ones to choose from.
    public private(set) var languages: [Locale] = []

    @ObservationIgnored private let listener: any SpeechListener
    /// The tag of the language the person chose, if they did.
    @ObservationIgnored private let chosen: String
    /// The most it takes, counted as the server counts.
    @ObservationIgnored private let limit: Int
    @ObservationIgnored private var turn: Turn?
    @ObservationIgnored private var task: Task<Void, Never>?
    /// How long the last words may take; the tests' own.
    @ObservationIgnored var patience: Duration = .seconds(4)

    /// How many moments `levels` holds.
    public static let moments = 48

    public init(
        listener: any SpeechListener, language chosen: String = "", limit: Int = DraftAskInput.maxPoints
    ) {
        self.listener = listener
        self.chosen = chosen
        self.limit = limit
    }

    /// What was said, as far as it is written down.
    public var words: String { join(settled, unsettled).trimmingCharacters(in: .whitespacesAndNewlines) }

    public var hasWords: Bool { !words.isEmpty }

    /// Whether the microphone is on, or about to be.
    public var isOn: Bool {
        switch phase {
        case .starting, .fetching, .listening: true
        case .paused, .finishing, .unable: false
        }
    }

    // MARK: What the person does

    /// Listens, going on after what was said before.
    public func start() {
        guard turn == nil || !isOn, phase != .finishing else { return }
        guard words.utf16.count < limit else { return phase = .paused(.full) }
        let (turn, before) = (Turn(), task)
        self.turn = turn
        phase = .starting
        task = Task {
            // The last words of the time before come first.
            await before?.value
            await listen(turn)
        }
    }

    /// Waits for the person to begin (`start`): with VoiceOver, whose voice the microphone would hear.
    public func wait() {
        phase = .paused(.asked)
        Task { await findLanguage() }
    }

    /// Stops listening, and keeps what was said.
    public func pause(_ why: Pause = .asked) {
        guard isOn else { return }
        phase = .paused(why)
        stop()
    }

    /// Listens to another language, from the beginning: what was heard as the wrong one is no words.
    public func listen(to language: Locale) {
        guard language != self.language else { return }
        cancel()
        self.language = language
        start()
    }

    /// The person is done: their words, once the last are written down. Nil when there are none; it then waits for them.
    public func finish() async -> String? {
        switch phase {
        case .finishing, .unable: return nil
        case .starting, .fetching, .listening, .paused: phase = .finishing
        }
        stop()
        let late = Task {
            try await Task.sleep(for: patience)
            task?.cancel()
        }
        await task?.value
        late.cancel()
        // Closed meanwhile, or listening to another language.
        guard phase == .finishing else { return nil }
        settle()
        guard hasWords else {
            phase = .paused(.heardNothing)
            return nil
        }
        return cut(words)
    }

    /// Stops listening, and forgets what was said.
    public func cancel() {
        turn?.isOver = true
        turn = nil
        task?.cancel()
        task = nil
        (settled, unsettled, levels) = ("", "", [])
        phase = .paused(.asked)
    }

    // MARK: Listening

    /// Turns the microphone off; what it heard last still comes. One that isn't on yet never is.
    private func stop() {
        levels = []
        guard let turn, !turn.isOver else { return }
        turn.isOver = true
        if let listening = turn.listening { listening.finish() } else { task?.cancel() }
    }

    private func listen(_ turn: Turn) async {
        guard !Task.isCancelled else { return }
        if await listener.permission() != .allowed {
            guard await listener.askPermission() else { return end(turn, .refused) }
        }
        await findLanguage()
        guard !Task.isCancelled else { return }
        guard let language else { return end(turn, .unsupported) }
        let listening = listener.listen(in: language)
        turn.listening = listening
        do {
            for try await heard in listening.heard { take(heard, in: turn) }
            end(turn, .interrupted)
        } catch {
            end(turn, error as? ListeningProblem ?? .failed)
        }
    }

    private func findLanguage() async {
        if languages.isEmpty { languages = await listener.languages() }
        if language == nil { language = SpokenLanguage.pick(chosen, offered: languages) }
    }

    /// The microphone is off. Unless it was told to be, what was said counts more than why it stopped.
    private func end(_ turn: Turn, _ problem: ListeningProblem) {
        guard !Task.isCancelled else { return }
        settle()
        guard !turn.isOver else { return }
        turn.isOver = true
        levels = []
        phase = hasWords || problem == .interrupted ? .paused(.interrupted) : .unable(problem)
    }

    private func take(_ heard: Heard, in turn: Turn) {
        guard !Task.isCancelled else { return }
        switch heard {
        case .fetching(let part): if !turn.isOver { phase = .fetching(part) }
        case .listening: if !turn.isOver { phase = .listening }
        case .level(let level): if !turn.isOver { levels = levels.suffix(Self.moments - 1) + [level] }
        case .settled(let words):
            settled = join(settled, words)
            unsettled = ""
        case .unsettled(let words): unsettled = words
        }
        if words.utf16.count >= limit { pause(.full) }
    }

    private func settle() {
        settled = join(settled, unsettled)
        unsettled = ""
    }

    /// The words after others: they come in pieces, some with the space before them and some without.
    private func join(_ first: String, _ next: String) -> String {
        guard let end = first.last, let start = next.first, !end.isWhitespace, !start.isWhitespace,
            language.map(SpokenLanguage.spacesWords) ?? true
        else { return first + next }
        return "\(first) \(next)"
    }

    /// No more than the AI takes, up to a whole word.
    private func cut(_ words: String) -> String {
        guard words.utf16.count > limit else { return words }
        let part = String(words.utf16.prefix(limit)) ?? String(words.prefix(limit / 2))
        return part.lastIndex(where: \.isWhitespace).map { String(part[..<$0]) } ?? part
    }
}
